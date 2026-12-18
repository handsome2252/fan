/**
 * 接触网课程学习站 · AI 代理（Cloudflare Worker）
 *
 * 作用：把浏览器的 /chat 请求转发到天翼AI开放平台，隐藏 API 密钥并解决跨域。
 * GitHub Pages 只能托管静态文件，不能运行 server.py，所以线上 AI 助手需要这个免费代理。
 *
 * 部署步骤（Cloudflare 控制台，免费套餐即可）：
 *   1. 登录 https://dash.cloudflare.com → Workers & Pages → 创建 Worker（Create Worker）
 *   2. 把本文件全部内容粘贴进在线编辑器，点「部署」（Deploy）
 *   3. 进入该 Worker → 设置 → 变量和机密（Variables and Secrets），添加：
 *        TELEAI_API_KEY = 你的天翼AI开放平台密钥   ← 务必点「加密 / Secret」，不要写进代码
 *        ALLOW_ORIGIN   = https://handsome2252.github.io   （可选，默认就是它；可填多个用英文逗号分隔，或 *）
 *        TELEAI_MODEL   = Xing4.1-Preview                  （可选，默认就是它）
 *   4. 浏览器打开 https://<Worker名>.<你的子域>.workers.dev/chat 应返回 405（说明已生效）
 *   5. 把这个完整地址填进 assets/agent.js 的 AI_CONFIG.chatUrl，提交并推送即可
 */

export default {
  async fetch(request, env) {
    const origin = pickOrigin(request, env);
    const cors = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Vary': 'Origin'
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    const url = new URL(request.url);
    if (url.pathname !== '/chat' && url.pathname !== '/') {
      return json(404, { error: 'Not Found' }, cors);
    }
    if (request.method !== 'POST') {
      return new Response('Method Not Allowed', { status: 405, headers: cors });
    }
    if (!env.TELEAI_API_KEY) {
      return json(500, { error: 'Worker 未配置 TELEAI_API_KEY' }, cors);
    }

    let data;
    try {
      data = await request.json();
    } catch (e) {
      return json(400, { error: '请求格式错误' }, cors);
    }

    // 只保留合法的对话消息，并限制条数与长度，防止被人滥用刷额度
    const messages = (Array.isArray(data.messages) ? data.messages : [])
      .filter(function (m) {
        return m && (m.role === 'system' || m.role === 'user' || m.role === 'assistant') &&
          typeof m.content === 'string';
      })
      .slice(-8)
      .map(function (m) { return { role: m.role, content: m.content.slice(0, 12000) }; });
    if (!messages.length) {
      return json(400, { error: '缺少 messages' }, cors);
    }

    const baseUrl = (env.TELEAI_BASE_URL || 'https://api-maas.teleai.com.cn/v1').replace(/\/+$/, '');
    let upstream;
    try {
      upstream = await fetch(baseUrl + '/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + env.TELEAI_API_KEY
        },
        body: JSON.stringify({
          model: env.TELEAI_MODEL || 'Xing4.1-Preview',
          messages: messages,
          stream: true,
          temperature: 0.7,
          max_tokens: 2000
        })
      });
    } catch (e) {
      return json(502, { error: '无法连接上游 API: ' + e.message }, cors);
    }

    if (!upstream.ok) {
      const text = await upstream.text();
      return json(upstream.status, { error: 'API错误 ' + upstream.status + ': ' + text.slice(0, 300) }, cors);
    }

    // 原样透传 SSE 流，前端逐块解析
    return new Response(upstream.body, {
      status: 200,
      headers: {
        'Access-Control-Allow-Origin': origin,
        'Vary': 'Origin',
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache'
      }
    });
  }
};

/* 允许的来源：默认 GitHub Pages 站点；ALLOW_ORIGIN 支持逗号分隔多个或 * */
function pickOrigin(request, env) {
  const conf = (env.ALLOW_ORIGIN || 'https://handsome2252.github.io').trim();
  if (conf === '*') return '*';
  const list = conf.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
  const reqOrigin = request.headers.get('Origin') || '';
  return list.indexOf(reqOrigin) >= 0 ? reqOrigin : list[0];
}

function json(code, obj, cors) {
  return new Response(JSON.stringify(obj), {
    status: code,
    headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, cors)
  });
}
