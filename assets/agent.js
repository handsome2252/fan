/* ===================================================================
   内联 AI 课程助手 —— 常驻右下角，不跳转
   1) 悬浮球 + 侧滑面板，所有页面自动挂载
   2) 提问时从本地课程数据检索相关小节，作为材料送给模型
   3) 答案流式逐字上屏
   4) 未配 API 密钥时降级为教材原文摘录模式
   =================================================================== */

/* ===== 配置区 =====
   · 本地开发：python server.py 启动，前端自动请求 /api/chat（密钥填在 server.py，别提交真实密钥）
   · GitHub Pages 上线：静态托管不能运行 server.py，需要把代理地址填到下面的 chatUrl
     （Cloudflare Worker 示例见 serverless/cloudflare-worker.js，部署后把地址填进 chatUrl）
   · chatUrl 留空且不在本机运行时：AI 助手自动降级为「教材原文摘录」模式，不调用 API，
     页面照常可用
   ====================================== */
const AI_CONFIG = {
  chatUrl: 'https://nty-ai.workers.dev/chat',  // ← GitHub Pages 上线后填这里，例如 'https://ocs-ai.xxx.workers.dev/chat'（留空则线上为离线教材摘录模式）
  model: 'Xing4.1-Preview',  // 模型名，需与代理端（server.py / Worker）配置一致
  // 代理端转发到天翼AI开放平台：https://api-maas.teleai.com.cn/v1
  // 其他可用模型：deepseek-v4.1-flash-1017 / glm-5.4 / kimi-k3.1-pro / minimax-m4 / qwen4-max
};
/* ====================================== */

(function () {
  'use strict';
  if (window.__ocsAgent) return;
  window.__ocsAgent = true;

  /* ---------- 课程索引 ---------- */
  var INDEX = null;  // [{id, chId, chName, secName, text, grams}]

  function stripTags(s) {
    return String(s || '')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function grams(s) {
    var t = String(s || '').replace(/[^\u4e00-\u9fa5A-Za-z0-9]/g, '').toLowerCase();
    var out = Object.create(null);
    for (var i = 0; i + 2 <= t.length; i++) out[t.substr(i, 2)] = 1;
    return out;
  }

  function buildIndex() {
    if (INDEX) return INDEX;
    var d = window.COURSE_DATA;
    if (!d || !d.chapters) return [];
    INDEX = [];
    d.chapters.forEach(function (ch) {
      (ch.sections || []).forEach(function (sec, si) {
        var texts = [];
        // 小节名 + 知识点
        texts.push(sec.name);
        (sec.points || []).forEach(function (p) { texts.push(p); });
        // 关联的正文内容
        var lesson = d.lessons && d.lessons[ch.id];
        if (lesson) {
          if (lesson.cardDesc) texts.push(lesson.cardDesc);
          if (lesson.tagline) texts.push(lesson.tagline);
          if (lesson.scene) texts.push(lesson.scene);
          (lesson.beginner || []).forEach(function (b) { texts.push(b); });
          if (lesson.pro && lesson.pro.definitions) {
            lesson.pro.definitions.forEach(function (def) {
              texts.push(def.term + '：' + def.def);
            });
          }
          if (lesson.pro && lesson.pro.params && lesson.pro.params.rows) {
            lesson.pro.params.rows.forEach(function (row) {
              texts.push(row.join(' '));
            });
          }
          if (lesson.pro && lesson.pro.steps) {
            lesson.pro.steps.forEach(function (s) {
              texts.push(s.step + '：' + s.detail);
            });
          }
          if (lesson.mistakes) {
            lesson.mistakes.forEach(function (m) {
              texts.push(m);
            });
          }
        }
        var fullText = texts.join('\n');
        INDEX.push({
          id: ch.id + '-' + si,
          chId: ch.id,
          chName: ch.name,
          secName: sec.name,
          text: fullText,
          grams: grams(fullText)
        });
      });
    });
    return INDEX;
  }

  function findSection(id) {
    var idx = buildIndex();
    for (var i = 0; i < idx.length; i++) if (idx[i].id === id) return idx[i];
    return null;
  }

  /* bigram 重合度打分，取 top3 */
  function retrieve(q) {
    var idx = buildIndex();
    if (!idx.length) return [];
    var qg = grams(q), keys = Object.keys(qg);
    if (!keys.length) return [];
    var scored = [];
    for (var i = 0; i < idx.length; i++) {
      var s = idx[i];
      var hit = 0;
      for (var k = 0; k < keys.length; k++) if (s.grams[keys[k]]) hit++;
      var ratio = hit / Math.min(keys.length, 24);
      if (ratio > 0.10) scored.push({ s: s, v: ratio * (hit >= 6 ? 1.25 : 1) });
    }
    scored.sort(function (a, b) { return b.v - a.v; });
    return scored.slice(0, 3).map(function (x) { return x.s; });
  }

  /* ---------- 当前页面上下文 ---------- */
  function pageInfo() {
    var file = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
    var sec = null;
    if (/^learn\.html$/.test(file)) {
      var m = (location.hash || '').match(/#ch(\d+)/);
      if (m) {
        var chId = parseInt(m[1], 10);
        var d = window.COURSE_DATA;
        var ch = d.chapters.find(function (c) { return c.id === chId; });
        if (ch) sec = { id: chId + '-0', chName: ch.name, secName: ch.sections[0].name };
      }
    }
    return { page: file, section: sec };
  }

  function pageLabel(sec) {
    if (sec) return '第' + sec.chId + '章 · ' + sec.secName;
    var file = (location.pathname.split('/').pop() || '').toLowerCase();
    if (/^learn\.html$/.test(file)) return '学习页';
    if (/^graph\.html$/.test(file)) return '知识图谱';
    if (/^cases\.html$/.test(file)) return '实验案例';
    if (/^sim\.html$/.test(file)) return '虚拟仿真';
    return '课程首页';
  }

  function buildMaterial(question, sec) {
    var parts = [], used = 0, LIMIT = 8000;
    function add(block) {
      if (used + block.length > LIMIT) return;
      parts.push(block); used += block.length;
    }
    function render(s) {
      var body = s.text.length > 2200 ? s.text.slice(0, 2200) + '…' : s.text;
      return '## ' + s.chName + ' · ' + s.secName + '\n' + body;
    }
    if (sec) {
      var s = findSection(sec.id);
      if (s) add('【学生当前正在看】\n' + render(s));
    }
    var rel = retrieve(question);
    if (rel.length) {
      add('【与本问题可能相关的小节】');
      rel.forEach(function (s) { add(render(s)); });
    }
    return parts.join('\n\n');
  }

  /* ---------- 样式 ---------- */
  var CSS = [
    '.ai-dock{position:fixed;right:14px;bottom:14px;z-index:9000;width:360px;max-width:calc(100vw - 28px);',
    'background:var(--panel);border:1px solid var(--blue-line);border-radius:12px;overflow:hidden;',
    'box-shadow:0 3px 10px rgba(20,24,20,.06),0 26px 60px -26px rgba(20,24,20,.46);',
    'transition:opacity .18s ease,transform .18s ease}',
    '.ai-dock::before{content:"";position:absolute;left:0;right:0;top:0;height:3px;',
    'background:linear-gradient(90deg,var(--blue),var(--blue-dark))}',
    '.ai-dock.hide{opacity:0;transform:translateY(10px) scale(.98);pointer-events:none}',
    '.ai-dock-hd{display:flex;align-items:center;gap:9px;padding:13px 10px 9px 15px;',
    'background:var(--blue-soft);cursor:pointer}',
    '.ai-live{width:8px;height:8px;flex:none;border-radius:50%;background:var(--blue);',
    'animation:ai-pulse 2.4s ease-out infinite}',
    '@keyframes ai-pulse{0%{box-shadow:0 0 0 0 rgba(37,99,235,.45)}70%{box-shadow:0 0 0 8px rgba(37,99,235,0)}',
    '100%{box-shadow:0 0 0 0 rgba(37,99,235,0)}}',
    '.ai-dock-tt{font-size:13.5px;font-weight:700;line-height:1.2;letter-spacing:.01em;min-width:0}',
    '.ai-dock-tt small{display:block;font-size:9.5px;font-weight:400;color:var(--text-dim);',
    'letter-spacing:.05em;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:248px}',
    '.ai-dock-up{margin-left:auto;width:26px;height:26px;flex:none;border:1px solid var(--blue-line);border-radius:6px;',
    'background:var(--panel);color:var(--blue);display:flex;align-items:center;justify-content:center;transition:.16s}',
    '.ai-dock-up:hover{background:var(--blue);color:#fff}',
    '.ai-dock-in{display:flex;gap:7px;align-items:flex-end;padding:10px 10px 0 15px}',
    '.ai-dock-in textarea{flex:1;resize:none;border:1px solid var(--line-2);border-radius:8px;padding:8px 10px;',
    'font-family:var(--font);font-size:12.5px;line-height:1.55;min-height:37px;max-height:92px;',
    'background:var(--bg);color:var(--ink);transition:border-color .16s,background .16s}',
    '.ai-dock-in textarea:focus{outline:none;border-color:var(--blue);background:var(--panel)}',
    '.ai-dock-send{width:37px;height:37px;flex:none;border:1px solid var(--blue-line);border-radius:8px;',
    'background:var(--blue);color:#fff;display:flex;align-items:center;justify-content:center;transition:.16s}',
    '.ai-dock-send:hover{background:var(--blue-dark)}',
    '.ai-dock-send:disabled{opacity:.45;cursor:default}',
    '.ai-dock-ft{display:flex;justify-content:space-between;align-items:center;gap:8px;',
    'padding:7px 12px 9px 15px;font-size:9px;color:var(--text-light);letter-spacing:.04em}',

    '.ai-panel{position:fixed;right:14px;bottom:14px;width:400px;max-width:calc(100vw - 28px);',
    'height:calc(100vh - 28px);max-height:680px;z-index:9002;background:var(--panel);',
    'border:1px solid var(--line-2);border-radius:14px;display:flex;flex-direction:column;overflow:hidden;',
    'box-shadow:0 34px 80px -40px rgba(20,24,20,.5),0 4px 14px rgba(20,24,20,.07);',
    'transform:translateY(12px) scale(.985);transform-origin:100% 100%;opacity:0;pointer-events:none;',
    'transition:transform .22s cubic-bezier(.3,.8,.3,1),opacity .16s ease}',
    '.ai-panel.on{transform:none;opacity:1;pointer-events:auto}',

    '.ai-head{padding:14px 16px;border-bottom:1px solid var(--line);display:flex;align-items:center;gap:10px;flex:none;background:var(--bg)}',
    '.ai-head h4{margin:0;font-size:14px;font-weight:600;letter-spacing:.02em}',
    '.ai-head .ai-sub{display:block;font-size:10px;color:var(--text-light);letter-spacing:.06em;margin-top:3px;font-weight:400}',
    '.ai-x{margin-left:auto;width:30px;height:30px;border:1px solid var(--line);border-radius:var(--radius-sm);background:var(--panel);',
    'color:var(--text-dim);display:flex;align-items:center;justify-content:center;line-height:1;cursor:pointer}',
    '.ai-x:hover{color:var(--ink);border-color:var(--line-2)}',

    '.ai-body{flex:1;overflow-y:auto;padding:16px;display:flex;flex-direction:column;gap:12px;scroll-behavior:smooth}',
    '.ai-msg{max-width:100%;font-size:13px;line-height:1.85;color:var(--text)}',
    '.ai-msg .ai-who{font-size:9.5px;letter-spacing:.1em;color:var(--text-light);margin-bottom:5px;text-transform:uppercase}',
    '.ai-msg .ai-bub{padding:10px 13px;border-radius:10px;white-space:pre-wrap;word-break:break-word}',
    '.ai-msg.me .ai-bub{background:var(--blue-soft);border:1px solid var(--blue-line);color:var(--ink);align-self:flex-end}',
    '.ai-msg.me{align-self:flex-end;max-width:88%}',
    '.ai-msg.ai .ai-bub{background:var(--bg);border:1px solid var(--line)}',
    '.ai-msg.ai .ai-bub .ai-link{color:var(--blue);font-size:11.5px;text-decoration:none;border-bottom:1px dotted currentColor;cursor:pointer}',
    '.ai-msg.ai .ai-bub .ai-link:hover{text-decoration:underline;border-bottom-color:transparent}',
    '.ai-msg .ai-bub b{color:var(--ink);font-weight:600}',
    '.ai-msg .ai-bub code{font-size:11.5px;background:var(--bg-soft);padding:1px 4px;border-radius:3px}',

    '.ai-tip{font-size:12px;line-height:1.8;color:var(--text-dim);padding:12px 14px;background:var(--bg);',
    'border:1px dashed var(--line-2);border-radius:var(--radius-sm)}',
    '.ai-tip b{color:var(--text)}',

    '.ai-chips{display:flex;flex-wrap:wrap;gap:6px;padding:0 16px 10px;flex:none}',
    '.ai-chips button{font-size:11.5px;padding:5px 10px;border:1px solid var(--line);border-radius:999px;',
    'background:var(--panel);color:var(--text);white-space:nowrap;cursor:pointer}',
    '.ai-chips button:hover{border-color:var(--blue-line);color:var(--blue);background:var(--blue-soft)}',

    '.ai-foot{flex:none;border-top:1px solid var(--line);padding:10px 12px 12px;background:var(--bg)}',
    '.ai-in{display:flex;gap:8px;align-items:flex-end}',
    '.ai-in textarea{flex:1;resize:none;border:1px solid var(--line-2);border-radius:var(--radius-sm);padding:9px 11px;',
    'font-size:13px;line-height:1.6;max-height:120px;min-height:40px;background:var(--panel);color:var(--ink)}',
    '.ai-in textarea:focus{outline:none;border-color:var(--blue)}',
    '.ai-send{width:38px;height:38px;flex:none;border:1px solid var(--blue-line);background:var(--blue);',
    'color:#fff;border-radius:var(--radius-sm);display:flex;align-items:center;justify-content:center;cursor:pointer}',
    '.ai-send:disabled{opacity:.4;cursor:default}',

    '.ai-cursor{display:inline-block;width:6px;height:13px;background:var(--blue);vertical-align:-1px;animation:ai-blink 1s steps(1) infinite}',
    '@keyframes ai-blink{50%{opacity:0}}',
    '.ai-spin{display:inline-block;width:11px;height:11px;border:1.5px solid var(--line-2);border-top-color:var(--blue);',
    'border-radius:50%;animation:ai-rot .8s linear infinite;vertical-align:-1px;margin-right:6px}',
    '@keyframes ai-rot{to{transform:rotate(360deg)}}',

    'body.ai-has-dock{padding-bottom:64px}',
    '@media(max-width:560px){',
    'body.ai-has-dock{padding-bottom:56px}',
    '.ai-dock{right:8px;left:8px;bottom:8px;width:auto;max-width:none;border-radius:11px}',
    '.ai-dock-hd{padding:9px 9px 6px 14px}',
    '.ai-dock-tt small{max-width:170px}',
    '.ai-dock-ft{display:none}',
    '.ai-dock-in textarea{min-height:35px}',
    '.ai-dock-send{width:35px;height:35px}',
    '.ai-panel{right:0;left:0;top:0;bottom:0;width:auto;max-width:none;height:100%;max-height:none;',
    'border:none;border-radius:0}',
    '}'
  ].join('');

  /* ---------- 状态 ---------- */
  var el = {};
  var busy = false;
  var meta = { mode: 'llm', configured: false };

  function h(tag, cls, html) {
    var d = document.createElement(tag);
    if (cls) d.className = cls;
    if (html != null) d.innerHTML = html;
    return d;
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* 模型输出转 HTML */
  function refLink(line) {
    var m = /^[ \t]*→[ \t]*详见[ \t]*第?(\d+)章[^\n]*$/.exec(line);
    if (!m) return '<span class="ai-link">' + line + '</span>';
    var chId = m[1];
    var d = window.COURSE_DATA;
    var ch = d.chapters.find(function (c) { return c.id === parseInt(chId, 10); });
    if (!ch) return '<span class="ai-link">' + line + '</span>';
    return '<a class="ai-link" href="learn.html#ch' + ch.id + '">' + line + '</a>';
  }

  function fmt(text) {
    var s = esc(text);
    s = s.replace(/\*\*([^*]{1,80})\*\*/g, '<b>$1</b>');
    s = s.replace(/`([^`]{1,80})`/g, '<code>$1</code>');
    s = s.replace(/^[ \t]*(→[^\n]*)$/gm, function (m, line) { return refLink(line); });
    return s;
  }

  /* ---------- UI 构建 ---------- */
  function build() {
    var st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);

    var dock = h('div', 'ai-dock');
    dock.setAttribute('role', 'region');
    dock.setAttribute('aria-label', 'AI 课程助手');
    dock.innerHTML =
      '<div class="ai-dock-hd" title="展开完整对话">' +
      '<span class="ai-live"></span>' +
      '<div class="ai-dock-tt">AI 助手<small id="aiDockSub">' + esc(pageLabel(pageInfo().section)) + '</small></div>' +
      '<button class="ai-dock-up" type="button" aria-label="展开完整对话" title="展开完整对话">' +
      '<svg width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5" ' +
      'stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 2H12v3.5M4 12H2V8.5"/></svg></button>' +
      '</div>' +
      '<div class="ai-dock-in">' +
      '<textarea id="aiDockTa" rows="1" maxlength="600" placeholder="问一句，例如：承力索架设的紧线步骤是什么？"></textarea>' +
      '<button class="ai-dock-send" type="button" aria-label="发送">' +
      '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" ' +
      'stroke-linecap="round" stroke-linejoin="round"><path d="M8 13V3M4 7l4-4 4 4"/></svg></button></div>' +
      '<div class="ai-dock-ft"><span id="aiDockStatus">—</span><span>AI 生成 · 以课本为准</span></div>';

    var panel = h('div', 'ai-panel');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'AI 课程助手');

    var head = h('div', 'ai-head');
    head.innerHTML =
      '<div><h4>AI 课程助手<span class="ai-sub" id="aiSub">' + esc(pageLabel(pageInfo().section)) + '</span></h4></div>' +
      '<button class="ai-x" type="button" aria-label="收起" title="收起">' +
      '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5" ' +
      'stroke-linecap="round" stroke-linejoin="round"><path d="M3 6V3h3M11 8v3H8"/></svg></button>';

    var body = h('div', 'ai-body');
    var chips = h('div', 'ai-chips');
    var foot = h('div', 'ai-foot');
    foot.innerHTML =
      '<div class="ai-in"><textarea id="aiTa" rows="1" maxlength="600" ' +
      'placeholder="问点具体的，例如：软横跨预制时横向承力索长度偏差怎么控制？"></textarea>' +
      '<button class="ai-send" type="button" aria-label="发送">' +
      '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" ' +
      'stroke-linecap="round" stroke-linejoin="round"><path d="M2 8l12-6-4 12-2.5-5L2 8Z"/></svg></button></div>';

    panel.appendChild(head); panel.appendChild(body); panel.appendChild(chips); panel.appendChild(foot);
    document.body.appendChild(dock); document.body.appendChild(panel);

    el = {
      dock: dock, panel: panel, body: body, chips: chips,
      dockTa: dock.querySelector('#aiDockTa'),
      dockSend: dock.querySelector('.ai-dock-send'),
      dockStatus: dock.querySelector('#aiDockStatus'),
      ta: foot.querySelector('#aiTa'),
      send: foot.querySelector('.ai-send'),
      sub: head.querySelector('#aiSub')
    };

    dock.querySelector('.ai-dock-hd').addEventListener('click', open);
    el.dockTa.addEventListener('input', function () { autoGrow(el.dockTa, 92); });
    el.dockTa.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); ask(el.dockTa.value); }
    });
    el.dockSend.addEventListener('click', function () { ask(el.dockTa.value); });

    head.querySelector('.ai-x').addEventListener('click', close);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && panel.classList.contains('on')) close();
    });

    el.ta.addEventListener('input', function () { autoGrow(el.ta, 120); });
    el.ta.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
    });
    el.send.addEventListener('click', send);

    buildChips();
    welcome();
    checkConfig();
  }

  /* ---------- 展开 / 收起 ---------- */
  function open() {
    el.panel.classList.add('on');
    el.dock.classList.add('hide');
    if (el.ta && !el.ta.value && el.dockTa.value) {
      el.ta.value = el.dockTa.value;
      autoGrow(el.ta, 120);
    }
    setTimeout(function () {
      if (!el.ta) return;
      el.ta.focus();
      try { el.ta.setSelectionRange(el.ta.value.length, el.ta.value.length); } catch (e) {}
    }, 260);
  }

  function close() {
    el.panel.classList.remove('on');
    el.dock.classList.remove('hide');
    if (el.ta && el.ta.value && el.ta.value !== el.dockTa.value) {
      el.dockTa.value = el.ta.value;
      autoGrow(el.dockTa, 92);
    }
  }

  function ask(text) {
    var q = String(text || '').trim();
    open();
    if (!q) return;
    el.ta.value = q;
    autoGrow(el.ta, 120);
    if (busy) { warnBusy(); return; }
    el.dockTa.value = '';
    autoGrow(el.dockTa, 92);
    send();
  }

  function warnBusy() {
    if (el.busyTip) return;
    var bw = h('div', 'ai-tip');
    bw.innerHTML = '<b>上一条还在回答</b><br>等它答完再问；如果一直没反应，刷新页面即可。';
    el.body.appendChild(bw);
    el.busyTip = bw;
    scrollBottom();
  }

  function buildChips() {
    var sec = pageInfo().section;
    var list = sec
      ? ['这节的重点是什么？', '举个具体例子', '这节最容易错的地方']
      : ['承力索架设的紧线步骤是什么？', '软横跨预制尺寸偏差怎么控制？', '送电前的检查清单有哪些？'];
    el.chips.innerHTML = '';
    list.forEach(function (t) {
      var b = h('button', null, esc(t));
      b.type = 'button';
      b.addEventListener('click', function () { el.ta.value = t; send(); });
      el.chips.appendChild(b);
    });
  }

  function autoGrow(ta, max) {
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = Math.min(ta.scrollHeight, max || 120) + 'px';
  }

  function scrollBottom() { el.body.scrollTop = el.body.scrollHeight; }

  function welcome() {
    var sec = pageInfo().section;
    var tip = h('div', 'ai-tip');
    tip.innerHTML = sec
      ? '我在。<br>你正在看 <b>' + esc(sec.secName) + '</b>，直接问就行——概念没听懂、和别的小节分不清、想知道为什么这么设计，都可以。'
      : '我在。<br>你可以问接触网施工的任何概念、工艺、参数和标准。想更准的话，先打开某一章再问，我会带着那章的内容回答。';
    el.body.appendChild(tip);
  }

  function addMsg(role, text) {
    var wrap = h('div', 'ai-msg ' + (role === 'u' ? 'me' : 'ai'));
    wrap.innerHTML = '<div class="ai-who">' + (role === 'u' ? '你' : 'AI 助手') + '</div><div class="ai-bub"></div>';
    var bub = wrap.querySelector('.ai-bub');
    bub.innerHTML = fmt(text || '');
    el.body.appendChild(wrap);
    scrollBottom();
    return { wrap: wrap, bub: bub, raw: text || '' };
  }

  function setStatus() {
    if (!el.dockStatus) return;
    if (meta.mode === 'offline') {
      el.dockStatus.textContent = '离线 · 教材原文';
    } else if (meta.configured) {
      el.dockStatus.textContent = '在线 · ' + AI_CONFIG.model;
    } else {
      el.dockStatus.textContent = '未配置 API';
    }
  }

  /* 决定请求哪个 AI 代理：
     1) AI_CONFIG.chatUrl 已填 → 用填的地址（GitHub Pages 上线走这里）
     2) 本机 localhost / 127.0.0.1 → 走 server.py 的 /api/chat
     3) 其余情况（如 GitHub Pages 未配置代理）→ 返回空，降级为离线教材摘录模式 */
  function resolveChatUrl() {
    var custom = (AI_CONFIG.chatUrl || '').trim();
    if (custom) return custom;
    var host = location.hostname;
    if (host === 'localhost' || host === '127.0.0.1') return '/api/chat';
    return '';
  }

  function checkConfig() {
    meta.apiUrl = resolveChatUrl();
    meta.configured = !!meta.apiUrl;
    meta.mode = meta.configured ? 'llm' : 'offline';
    setStatus();
    if (meta.configured) probeApi(meta.apiUrl);
  }

  /* 启动时轻量探测代理是否可达（GET 返回 404/405 也算通，拿到响应即说明地址可达且跨域允许）。
     连不上（如 workers.dev 在国内被屏蔽、CORS 未放行）→ 自动降级为教材原文模式，避免提问时只报 Failed to fetch */
  function probeApi(url) {
    if (typeof fetch !== 'function') return;
    var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) { try { ctrl.abort(); } catch (e) {} } }, 5000);
    fetch(url, { method: 'GET', mode: 'cors', cache: 'no-store', signal: ctrl ? ctrl.signal : undefined })
      .catch(function () {
        if (meta.apiUrl === url && meta.mode !== 'offline') {
          meta.configured = false;
          meta.mode = 'offline';
          setStatus();
        }
      })
      .then(function () { clearTimeout(timer); });
  }

  /* 离线模式：返回课程中与问题最相关的教材原文（未改写、未推断） */
  function offlineText(q) {
    var rel = retrieve(q);
    var text = '以下是课程中与你的问题最相关的原文内容（未改写、未推断）：\n\n';
    rel.forEach(function (s) {
      text += '【' + s.chName + ' · ' + s.secName + '】\n';
      text += s.text.slice(0, 800) + '\n\n';
    });
    if (!rel.length) text = '课程中没有找到与你的问题直接相关的内容。请换个问法，或试试这些话题：承力索架设、软横跨装配、接触悬挂调整、送电试验。';
    return text;
  }

  /* ---------- 发送 ---------- */
  function send() {
    if (busy) { warnBusy(); return; }
    var q = (el.ta.value || '').trim();
    if (!q) return;

    var pi = pageInfo();
    var material = buildMaterial(q, pi.section);

    busy = true;
    el.ta.value = '';
    autoGrow(el.ta, 120);

    addMsg('u', q);
    var ai = addMsg('a', '');
    ai.bub.innerHTML = '<span class="ai-spin"></span>';
    var acc = '';

    // 看门狗
    var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var watchdog = null;
    var armWatch = function () {
      if (!ctrl) return;
      clearTimeout(watchdog);
      watchdog = setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, 60000);
    };
    armWatch();

    if (!meta.configured) {
      // 离线模式：给教材原文
      ai.bub.innerHTML = fmt(offlineText(q));
      busy = false;
      return;
    }

    // 在线模式：调代理（本机是 server.py；线上是 AI_CONFIG.chatUrl 指向的 Worker），由代理转发到天翼词元，解决跨域并隐藏密钥
    var messages = [
      { role: 'system', content: '你是《接触网施工安装》课程助教。回答要基于课程内容，用中文，简洁准确。涉及标准数值时注明「以设计文件和现行标准为准」。' },
      { role: 'user', content: '课程参考材料：\n' + material + '\n\n学生问题：' + q }
    ];

    fetch(meta.apiUrl, {
      method: 'POST',
      signal: ctrl ? ctrl.signal : undefined,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: messages })
    }).then(function (res) {
      if (!res.ok) {
        return res.text().then(function (t) {
          throw new Error('API 错误 ' + res.status + '：' + t.slice(0, 200));
        });
      }
      return readStream(res, function (chunk) {
        armWatch();
        if (chunk.error) throw new Error(chunk.error);
        if (chunk.choices && chunk.choices[0] && chunk.choices[0].delta && chunk.choices[0].delta.content) {
          var t = chunk.choices[0].delta.content;
          acc += t;
          ai.bub.innerHTML = fmt(acc) + '<span class="ai-cursor"></span>';
          scrollBottom();
        }
        if (chunk.done) return 'stop';
      });
    }).then(function () {
      ai.bub.innerHTML = fmt(acc) || '<span style="color:var(--text-dim)">没有拿到回答，换个问法再试。</span>';
      scrollBottom();
    }).catch(function (e) {
      // 网络层失败（地址被屏蔽、跨域被拦等）：本次及之后降级为教材原文，不再只显示 Failed to fetch
      var isNet = e && (e.name === 'TypeError' || /Failed to fetch|NetworkError|Load failed/i.test(String(e.message || e)));
      if (isNet && !acc) {
        meta.configured = false;
        meta.mode = 'offline';
        setStatus();
        ai.bub.innerHTML = fmt('在线 AI 暂时连不上，已改用教材原文回答：\n\n' + offlineText(q));
        scrollBottom();
        return;
      }
      var msg = (e && e.name === 'AbortError')
        ? '等待回答超时，已中断。请再问一次。'
        : String(e && e.message || e);
      ai.bub.innerHTML = acc ? (fmt(acc) + '<br><br><b>（回答中断：' + esc(msg) + '）</b>')
        : '<span style="color:var(--amber)">' + esc(msg) + '</span>';
      scrollBottom();
    }).then(function () {
      clearTimeout(watchdog);
      busy = false;
      if (el.busyTip && el.busyTip.parentNode) el.busyTip.parentNode.removeChild(el.busyTip);
      el.busyTip = null;
      el.ta.focus();
    });
  }

  /* 逐块解析 SSE */
  function readStream(res, onChunk) {
    var reader = res.body.getReader();
    var dec = new TextDecoder('utf-8');
    var buf = '';
    var failed = null;

    function pump() {
      return reader.read().then(function (r) {
        if (r.done) return;
        buf += dec.decode(r.value, { stream: true });
        var parts = buf.split('\n\n');
        buf = parts.pop();
        for (var i = 0; i < parts.length; i++) {
          var lines = parts[i].split('\n');
          for (var j = 0; j < lines.length; j++) {
            var line = lines[j];
            if (line.indexOf('data:') !== 0) continue;
            var body = line.slice(5).trim();
            if (body === '[DONE]') { return 'stop'; }
            if (!body) continue;
            try {
              var obj = JSON.parse(body);
              if (onChunk(obj) === 'stop') {
                try { reader.cancel(); } catch (e2) {}
                return;
              }
            } catch (e) {
              if (!(e instanceof SyntaxError)) failed = e;
            }
          }
        }
        if (failed) throw failed;
        return pump();
      });
    }
    return pump();
  }

  /* ---------- 启动 ---------- */
  function boot() {
    build();
    document.body.classList.add('ai-has-dock');
    // 页面切换时更新上下文标签
    if (window.addEventListener) {
      window.addEventListener('hashchange', function () {
        if (el.sub) el.sub.textContent = pageLabel(pageInfo().section);
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
