# -*- coding: utf-8 -*-
"""
接触网课程学习站 - 本地服务器
1. 提供静态文件服务（替代 python -m http.server）
2. 代理 /api/chat 到天翼AI开放平台大模型（解决浏览器跨域限制）
   未配真实密钥时，自动降级为模拟流式回答，方便测试 UI
"""
import os, json, time, urllib.request, urllib.error
from http.server import HTTPServer, SimpleHTTPRequestHandler

PORT = 8000
ROOT = os.path.dirname(os.path.abspath(__file__))

# 天翼AI开放平台（中国电信）配置
# 获取 API Key：登录 https://console.teleai.com.cn → 创建应用 → 获取密钥
# 平台地址：https://www.teleai.com.cn
# 注意：server.py 只用于本地开发（python server.py）。GitHub Pages 不能运行它；
# 线上 AI 请用 serverless/cloudflare-worker.js，密钥配在 Worker 环境变量里。
# 本地填了真实密钥就不要再提交这个文件，避免密钥进入公开仓库。
TELEAI_API_KEY = os.environ.get('TELEAI_API_KEY', '')  # 推荐用环境变量；也可直接把密钥填在引号里，留空则走模拟模式
TELEAI_BASE_URL = 'https://api-maas.teleai.com.cn/v1'
TELEAI_MODEL = 'Xing4.1-Preview'


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def do_POST(self):
        if self.path == '/api/chat':
            self.handle_chat()
        else:
            self.send_error(404, 'Not Found')

    def handle_chat(self):
        try:
            length = int(self.headers.get('Content-Length', 0))
            body = self.rfile.read(length).decode('utf-8')
            data = json.loads(body)
        except Exception as e:
            self.send_json(400, {'error': '请求格式错误: ' + str(e)})
            return

        # 提取学生问题
        question = ''
        for m in data.get('messages', []):
            if m.get('role') == 'user':
                question = m.get('content', '')
                break

        if TELEAI_API_KEY and TELEAI_API_KEY.strip():
            # 在线模式：转发到天翼AI开放平台
            self.proxy_chat(data)
        else:
            # 模拟模式：返回模拟流式回答
            self.mock_chat(question)

    def proxy_chat(self, data):
        payload = json.dumps({
            'model': TELEAI_MODEL,
            'messages': data.get('messages', []),
            'stream': True,
            'temperature': 0.7,
            'max_tokens': 2000
        }).encode('utf-8')

        req = urllib.request.Request(
            TELEAI_BASE_URL + '/chat/completions',
            data=payload,
            headers={
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + TELEAI_API_KEY,
                'User-Agent': 'Mozilla/5.0'
            },
            method='POST'
        )

        self.send_response(200)
        self.send_header('Content-Type', 'text/event-stream')
        self.send_header('Cache-Control', 'no-cache')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.end_headers()

        try:
            resp = urllib.request.urlopen(req, timeout=120)
            while True:
                chunk = resp.read(4096)
                if not chunk:
                    break
                self.wfile.write(chunk)
                self.wfile.flush()
        except urllib.error.HTTPError as e:
            err_body = e.read().decode('utf-8', errors='replace')
            self.wfile.write(('data: ' + json.dumps({'error': 'API错误 ' + str(e.code) + ': ' + err_body[:200]}) + '\n\n').encode())
            self.wfile.flush()
        except Exception as e:
            self.wfile.write(('data: ' + json.dumps({'error': str(e)[:200]}) + '\n\n').encode())
            self.wfile.flush()

    def mock_chat(self, question):
        """模拟流式回答：逐字输出一段示例回答"""
        self.send_response(200)
        self.send_header('Content-Type', 'text/event-stream')
        self.send_header('Cache-Control', 'no-cache')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.end_headers()

        answer = (
            "这是一个模拟回答（当前未配置真实 API 密钥）。\n\n"
            "如果你问的是接触网施工相关的问题，我会基于课程内容回答。\n"
            "要启用真实 AI 回答，请为 server.py 配置天翼AI开放平台的 API Key"
            "（环境变量 TELEAI_API_KEY，或直接填在文件的 TELEAI_API_KEY）。\n\n"
            "**获取密钥步骤：**\n"
            "1. 打开 https://console.teleai.com.cn\n"
            "2. 激活模型服务\n"
            "3. 获取 API Key\n"
            "4. 本地：设环境变量 TELEAI_API_KEY 后重启 python server.py\n"
            "   线上（GitHub Pages）：部署 serverless/cloudflare-worker.js，把地址填进 assets/agent.js 的 AI_CONFIG.chatUrl\n\n"
            "→ 详见第1章 施工图例与测量"
        )

        # 逐字流式输出
        for i in range(0, len(answer), 3):
            chunk_text = answer[i:i+3]
            obj = {
                'choices': [{'delta': {'content': chunk_text}}]
            }
            self.wfile.write(('data: ' + json.dumps(obj) + '\n\n').encode('utf-8'))
            self.wfile.flush()
            time.sleep(0.03)

        # 发送结束标记
        self.wfile.write(b'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n')
        self.wfile.write(b'data: [DONE]\n\n')
        self.wfile.flush()

    def send_json(self, code, obj):
        self.send_response(code)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.end_headers()
        self.wfile.write(json.dumps(obj, ensure_ascii=False).encode('utf-8'))

    def end_headers(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(200)
        self.end_headers()


if __name__ == '__main__':
    mode = '在线模式' if (TELEAI_API_KEY and TELEAI_API_KEY.strip()) else '模拟模式（未配密钥）'
    print('服务器启动: http://127.0.0.1:' + str(PORT) + '/')
    print('静态目录: ' + ROOT)
    print('AI代理: /api/chat -> ' + TELEAI_BASE_URL + ' (model: ' + TELEAI_MODEL + ')')
    print('当前模式: ' + mode)
    server = HTTPServer(('0.0.0.0', PORT), Handler)
    server.serve_forever()
