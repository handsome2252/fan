/* ============================================================
   接触网施工安装 · 课程学习站 — 公共交互脚本
   普通脚本（非 module），无框架、无 fetch，file:// 双击可用
   依赖：assets/data.js 先于本文件加载（window.COURSE_DATA）
   ============================================================ */
(function () {
  'use strict';

  /* ---------- 常量 ---------- */
  // 说明：原单页 index.html 中未包含 localStorage 读写代码（进度条为静态数值）；
  // 拆页后新增统一进度键，旧的默认进度仍由 COURSE_DATA.lessons[id].defaultProgress 保留。
  // TODO 待定：若确认存在旧版/线上版进度 localStorage key 或数据结构，在此处增加兼容读取。
  var PROGRESS_KEY = 'ocs-course-progress-v1';

  /* ---------- 基础工具 ---------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function getData() { return window.COURSE_DATA || { chapters: [], lessons: {} }; }
  function getLesson(id) {
    var d = getData();
    return (d.lessons && d.lessons[id]) || null;
  }
  function getChapter(id) {
    var d = getData();
    for (var i = 0; i < d.chapters.length; i++) {
      if (String(d.chapters[i].id) === String(id)) return d.chapters[i];
    }
    return null;
  }
  function pointsOf(ch) {
    return (ch.sections || []).reduce(function (n, s) { return n + (s.points ? s.points.length : 0); }, 0);
  }
  function prefersReducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function scrollBehavior(smooth) {
    if (!smooth || prefersReducedMotion()) return 'auto';
    return 'smooth';
  }

  /* ---------- 学习进度（localStorage + file:// 跨页同步） ----------
     http(s) 下各页面共用同一份 localStorage；
     file:// 下 Chromium 系浏览器按文件隔离 localStorage，因此同时用 window.name
     作为同标签页跨页“进度携带器”，每次读写按 updatedAt 取较新的一份。 */
  var CARRIER_PREFIX = PROGRESS_KEY + '|';
  function normalizeStore(data) {
    if (!data || typeof data !== 'object') data = {};
    if (!data.chapters || typeof data.chapters !== 'object') data.chapters = {};
    if (!data.quiz || typeof data.quiz !== 'object') data.quiz = {};
    data.updatedAt = Number(data.updatedAt) || 0;
    return data;
  }
  function parseStore(raw) {
    if (!raw) return null;
    try { return normalizeStore(JSON.parse(raw)); } catch (e) { return null; }
  }
  function readLocalStore() {
    try { return parseStore(localStorage.getItem(PROGRESS_KEY)); } catch (e) { return null; }
  }
  function readCarrierStore() {
    try {
      if (typeof window.name === 'string' && window.name.indexOf(CARRIER_PREFIX) === 0) {
        return parseStore(window.name.slice(CARRIER_PREFIX.length));
      }
    } catch (e) { /* 忽略 */ }
    return null;
  }
  function persistRaw(data, localOnly) {
    var raw = JSON.stringify(data);
    try { localStorage.setItem(PROGRESS_KEY, raw); } catch (e) { /* 隐私模式/存储禁用时静默降级 */ }
    if (!localOnly) {
      try { window.name = CARRIER_PREFIX + raw; } catch (e) { /* 忽略 */ }
    }
  }
  function readStore() {
    var local = readLocalStore();
    var carrier = readCarrierStore();
    var lt = local ? local.updatedAt : -1;
    var ct = carrier ? carrier.updatedAt : -1;
    if (carrier && ct >= lt) {
      if (lt !== ct) persistRaw(carrier, true); // 把较新的进度同步到当前页面的 localStorage
      return carrier;
    }
    if (local) return local;
    return normalizeStore({});
  }
  function writeStore(data) {
    normalizeStore(data);
    data.updatedAt = Date.now();
    persistRaw(data, false);
  }
  function defaultProgressOf(id) {
    var lesson = getLesson(id);
    return lesson && typeof lesson.defaultProgress === 'number' ? lesson.defaultProgress : 0;
  }
  function getProgress(id) {
    var data = readStore();
    if (Object.prototype.hasOwnProperty.call(data.chapters, String(id))) {
      var v = Number(data.chapters[String(id)]);
      if (!isNaN(v)) return Math.max(0, Math.min(100, Math.round(v)));
    }
    return defaultProgressOf(id);
  }
  function setProgress(id, value) {
    var data = readStore();
    data.chapters[String(id)] = Math.max(0, Math.min(100, Math.round(value)));
    writeStore(data);
  }
  function statusOf(progress) {
    if (progress >= 100) return { text: '已完成', cls: 'done' };
    if (progress > 0) return { text: '学习中', cls: 'doing' };
    return { text: '未开始', cls: '' };
  }
  function getQuizAnswer(chapterId, qIndex) {
    var data = readStore();
    var key = String(chapterId) + '-' + String(qIndex);
    return Object.prototype.hasOwnProperty.call(data.quiz, key) ? data.quiz[key] : null;
  }
  function saveQuizAnswer(chapterId, qIndex, optIndex) {
    var data = readStore();
    data.quiz[String(chapterId) + '-' + String(qIndex)] = optIndex;
    writeStore(data);
  }
  function clearQuizAnswer(chapterId, qIndex) {
    var data = readStore();
    delete data.quiz[String(chapterId) + '-' + String(qIndex)];
    writeStore(data);
  }

  /* ---------- 顶部导航 ---------- */
  function initNav() {
    var navbar = $('.navbar');
    if (navbar) {
      var onScroll = function () {
        if (window.scrollY > 8) navbar.classList.add('scrolled');
        else navbar.classList.remove('scrolled');
      };
      window.addEventListener('scroll', onScroll, { passive: true });
      onScroll();
    }

    var toggle = $('.nav-mobile-toggle');
    var links = $('#navLinks');
    if (!toggle || !links) return;

    function setOpen(open) {
      links.classList.toggle('open', open);
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      toggle.setAttribute('aria-label', open ? '关闭导航菜单' : '打开导航菜单');
      toggle.textContent = open ? '✕' : '☰';
    }
    toggle.addEventListener('click', function (e) {
      e.stopPropagation();
      setOpen(!links.classList.contains('open'));
    });
    $$('.nav-link', links).forEach(function (a) {
      a.addEventListener('click', function () { setOpen(false); });
    });
    document.addEventListener('click', function (e) {
      if (!links.classList.contains('open')) return;
      if (navbar && !navbar.contains(e.target)) setOpen(false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && links.classList.contains('open')) {
        setOpen(false);
        toggle.focus();
      }
    });
  }

  /* ---------- 滚动渐入（IntersectionObserver） ---------- */
  function initReveal() {
    var els = $$('.reveal');
    if (!els.length) return;
    if (!('IntersectionObserver' in window) || prefersReducedMotion()) {
      els.forEach(function (el) { el.classList.add('in-view'); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('in-view');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -24px 0px' });
    els.forEach(function (el) { io.observe(el); });
  }

  /* ---------- 数字递增动画（首页 Hero） ---------- */
  function animateStats() {
    var nums = $$('.hero-stats .stat-num[data-count]');
    if (!nums.length) return;
    nums.forEach(function (el) {
      var target = parseInt(el.getAttribute('data-count'), 10);
      if (isNaN(target)) return;
      if (prefersReducedMotion()) { el.textContent = String(target); return; }
      var duration = 1000, start = null;
      function tick(now) {
        if (start === null) start = now;
        var p = Math.min((now - start) / duration, 1);
        var ease = 1 - Math.pow(1 - p, 3);
        el.textContent = String(Math.round(target * ease));
        if (p < 1) requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
  }

  /* ============================================================
     首页
     ============================================================ */
  function renderHomeCards() {
    var grid = $('#moduleGrid');
    if (!grid) return;
    var d = getData();
    var html = '';
    d.chapters.forEach(function (ch, idx) {
      var lesson = getLesson(ch.id) || {};
      var progress = getProgress(ch.id);
      var st = statusOf(progress);
      var pts = pointsOf(ch);
      var desc = lesson.cardDesc || '';
      var secs = (ch.sections || []).map(function (s, i) {
        return '<li><span class="sn">' + (i + 1) + '</span>' + esc(s.name) + '</li>';
      }).join('');
      var delay = (idx % 3) * 60;
      html += '<div class="reveal card-wrap" style="--reveal-delay:' + delay + 'ms">' +
        '<a class="chapter-card" href="learn.html#ch' + ch.id + '" data-chapter-card="' + ch.id + '" ' +
        'aria-label="第' + ch.id + '章 ' + esc(ch.name) + '，共 ' + ch.sections.length + ' 节，进入学习页">' +
        '<div class="card-num" aria-hidden="true">' + esc(ch.num) + '</div>' +
        '<div class="card-head">' +
        '<span class="card-index">第 ' + esc(ch.num) + ' 章</span>' +
        '<span class="card-status ' + st.cls + '" data-status="' + ch.id + '">' + st.text + '</span>' +
        '</div>' +
        '<div class="card-title">' + esc(ch.name) + '</div>' +
        '<div class="card-subtitle">' + esc(ch.en) + '</div>' +
        (desc ? '<div class="card-desc">' + esc(desc) + '</div>' : '') +
        '<ul class="card-sections">' + secs + '</ul>' +
        '<div class="card-foot">' +
        '<div class="card-meta"><span>' + ch.sections.length + ' 节</span><span class="count">' + pts + ' 个知识点</span></div>' +
        '<div class="progress" role="progressbar" aria-label="第' + ch.id + '章学习进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + progress + '" data-progress="' + ch.id + '">' +
        '<div class="progress-bar" style="width:' + progress + '%"></div></div>' +
        '<span class="card-more">进入学习 <span class="arrow" aria-hidden="true">→</span></span>' +
        '</div></a></div>';
    });
    grid.innerHTML = html;
  }

  function updateHomeProgress() {
    $$('[data-chapter-card]').forEach(function (card) {
      var id = card.getAttribute('data-chapter-card');
      var progress = getProgress(id);
      var st = statusOf(progress);
      var bar = $('[data-progress="' + id + '"] .progress-bar', card);
      var wrap = $('[data-progress="' + id + '"]', card);
      var pill = $('[data-status="' + id + '"]', card);
      if (bar) bar.style.width = progress + '%';
      if (wrap) wrap.setAttribute('aria-valuenow', String(progress));
      if (pill) { pill.textContent = st.text; pill.className = 'card-status ' + st.cls; }
    });
  }

  function renderHomeMetrics() {
    var grid = $('#metricsGrid');
    if (!grid) return;
    var d = getData();
    var lessons = d.lessons || {};
    var ids = Object.keys(lessons);
    var ready = ids.length > 0 && ids.every(function (k) {
      var l = lessons[k];
      return l && Array.isArray(l.terms) && Array.isArray(l.quiz) && !l.placeholder;
    });
    var termsCount = 0, quizCount = 0;
    ids.forEach(function (k) {
      var l = lessons[k];
      if (l && Array.isArray(l.terms)) termsCount += l.terms.length;
      if (l && Array.isArray(l.quiz)) quizCount += l.quiz.length;
    });
    var sections = d.chapters.reduce(function (n, c) { return n + c.sections.length; }, 0);
    var points = d.chapters.reduce(function (n, c) { return n + pointsOf(c); }, 0);
    var map = {
      chapters: d.chapters.length,
      sections: sections,
      points: points,
      terms: ready ? termsCount : '—',
      quiz: ready ? quizCount : '—',
      cases: 4
    };
    Object.keys(map).forEach(function (k) {
      $$('[data-metric="' + k + '"]', grid).forEach(function (el) { el.textContent = String(map[k]); });
    });
  }

  function initHome() {
    if (!$('#moduleGrid')) return;
    renderHomeCards();
    updateHomeProgress();
    renderHomeMetrics();
    window.addEventListener('storage', function (e) {
      if (e.key === PROGRESS_KEY) updateHomeProgress();
    });
    window.addEventListener('pageshow', function () { updateHomeProgress(); });
  }

  /* ============================================================
     学习页（learn.html）：9 章列表 + 章节详情 + 7 段结构
     ============================================================ */
  var currentLearnId = null;
  var chapterModalCtx = { term: null, trigger: null };

  function buildFigure(fig) {
    if (!fig) return '';
    return '<figure class="figure-placeholder">' +
      '<img src="' + esc(fig.src) + '" alt="' + esc(fig.alt || '配图占位') + '" loading="lazy" width="800" height="360">' +
      '<figcaption><span class="fig-badge">配图占位</span>' + esc(fig.need || '') +
      (fig.caption ? ' · ' + esc(fig.caption) : '') + '</figcaption></figure>';
  }

  function buildPro(lesson, ch) {
    var pro = lesson.pro || {};
    var inner = '';

    if (Array.isArray(pro.definitions) && pro.definitions.length) {
      inner += '<div class="pro-sub"><h4>术语定义</h4><dl class="def-list">' +
        pro.definitions.map(function (d) {
          return '<div class="def-item"><dt>' + esc(d.term) + '</dt><dd>' + esc(d.def) + '</dd></div>';
        }).join('') + '</dl></div>';
    }

    if (pro.params && Array.isArray(pro.params.rows)) {
      var p = pro.params;
      var head = (p.head || []).map(function (h) { return '<th scope="col">' + esc(h) + '</th>'; }).join('');
      var rows = p.rows.map(function (r) {
        return '<tr>' + r.map(function (cell) { return '<td>' + esc(cell) + '</td>'; }).join('') + '</tr>';
      }).join('');
      inner += '<div class="pro-sub"><h4>关键参数表</h4>' +
        (p.caption ? '<div class="table-caption">' + esc(p.caption) + '</div>' : '') +
        '<div class="table-scroll" tabindex="0" role="region" aria-label="关键参数表，可横向滚动">' +
        '<table class="data-table"><thead><tr>' + head + '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
        '<div class="table-hint">表格可左右滑动查看；标注「数值待核」的条目须以设计文件和现行验收标准为准。</div>' +
        '</div>';
    }

    if (Array.isArray(pro.process) && pro.process.length) {
      inner += '<div class="pro-sub"><h4>工艺流程步骤</h4><ol class="steps-list">' +
        pro.process.map(function (s) {
          if (typeof s === 'string') return '<li>' + esc(s) + '</li>';
          return '<li><strong>' + esc(s.step) + '</strong>：' + esc(s.detail) + '</li>';
        }).join('') + '</ol></div>';
    }

    if (Array.isArray(pro.acceptance) && pro.acceptance.length) {
      inner += '<div class="pro-sub"><h4>验收指标</h4><ul class="plain-list check">' +
        pro.acceptance.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul></div>';
    }

    if (Array.isArray(pro.defects) && pro.defects.length) {
      inner += '<div class="pro-sub"><h4>常见质量通病</h4><ul class="plain-list defect-list">' +
        pro.defects.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul></div>';
    }

    if (Array.isArray(pro.safety) && pro.safety.length) {
      inner += '<div class="pro-sub"><h4>安全红线</h4><div class="safety-box"><div class="safety-title">下列情形必须停工整改，不得带病作业</div>' +
        '<ul class="plain-list">' +
        pro.safety.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul></div></div>';
    }

    if (!inner) {
      inner = '<div class="gd-empty">专业版内容整理中。</div>';
    }

    return '<section class="lesson-block" data-block="4" aria-labelledby="proTitle-' + ch.id + '">' +
      '<div class="block-head"><span class="block-index">04</span><h3 id="proTitle-' + ch.id + '">专业版</h3>' +
      '<span class="block-hint">默认收起 · 面向技术人员与技能进阶</span></div>' +
      '<div class="pro-panel" data-pro-panel>' +
      '<button class="pro-toggle" type="button" aria-expanded="false" aria-controls="proCollapse-' + ch.id + '">' +
      '<span class="pro-toggle-icon" aria-hidden="true">专</span>' +
      '<span class="pro-toggle-text"><span class="pro-toggle-title">展开专业版：术语定义 · 关键参数表 · 工艺流程 · 验收指标 · 质量通病 · 安全红线</span>' +
      '<span class="pro-toggle-sub">点击展开 / 收起，专业细节不影响小白阅读</span></span>' +
      '<span class="pro-toggle-chevron" aria-hidden="true">▼</span>' +
      '</button>' +
      '<div class="pro-collapse" id="proCollapse-' + ch.id + '" inert>' +
      '<div class="pro-collapse-inner"><div class="pro-body">' + inner + '</div></div>' +
      '</div></div></section>';
  }

  function buildTerms(lesson, ch) {
    var terms = Array.isArray(lesson.terms) ? lesson.terms : [];
    if (!terms.length) return '<div class="gd-empty">术语卡整理中。</div>';
    return '<div class="terms-grid">' + terms.map(function (t, i) {
      return '<button class="term-card" type="button" data-term-index="' + i + '" aria-haspopup="dialog">' +
        '<span class="term-name">' + esc(t.term) + '</span>' +
        '<span class="term-hint">点击看解释 ›</span></button>';
    }).join('') + '</div>';
  }

  function buildMyths(lesson) {
    var myths = Array.isArray(lesson.myths) ? lesson.myths : [];
    if (!myths.length) return '<div class="gd-empty">常见误区整理中。</div>';
    return '<div class="myth-list">' + myths.map(function (m) {
      return '<div class="myth-card">' +
        '<div class="myth-wrong"><span class="myth-mark" aria-hidden="true">✗</span><strong>误区：</strong>' + esc(m.wrong) + '</div>' +
        '<div class="myth-right"><span class="myth-mark" aria-hidden="true">✓</span><strong>正解：</strong>' + esc(m.right) + '</div>' +
        '</div>';
    }).join('') + '</div>';
  }

  function buildQuiz(lesson) {
    var quiz = Array.isArray(lesson.quiz) ? lesson.quiz : [];
    if (!quiz.length) return '<div class="gd-empty">自测题整理中。</div>';
    var letters = ['A', 'B', 'C', 'D', 'E', 'F'];
    return '<div class="quiz-list">' + quiz.map(function (q, qi) {
      var opts = q.options.map(function (o, oi) {
        return '<button class="quiz-opt" type="button" data-opt="' + oi + '">' +
          '<span class="opt-letter" aria-hidden="true">' + letters[oi] + '</span>' +
          '<span class="opt-text">' + esc(o) + '</span></button>';
      }).join('');
      return '<div class="quiz-item" data-q="' + qi + '" data-answer="' + q.answer + '">' +
        '<div class="quiz-q"><span class="q-no">Q' + (qi + 1) + '</span><span>' + esc(q.q) + '</span></div>' +
        '<div class="quiz-options">' + opts + '</div>' +
        '<div class="quiz-result" hidden></div>' +
        '<div class="quiz-explain"><strong>解析：</strong>' + esc(q.explain) + '</div>' +
        '<button class="quiz-redo" type="button" hidden>重做本题</button>' +
        '</div>';
    }).join('') + '</div>';
  }

  function buildChapterHtml(ch, lesson) {
    var num = ch.num, id = ch.id;
    var secCount = ch.sections.length;
    var pointCount = pointsOf(ch);
    var progress = getProgress(id);
    var done = progress >= 100;

    var head = '<header class="chapter-head">' +
      '<div class="chapter-head-main">' +
      '<div class="chapter-kicker">CHAPTER ' + esc(num) + ' · ' + secCount + ' 节 · ' + pointCount + ' 个知识点</div>' +
      '<h2>' + esc(ch.name) + '<span class="chapter-en">' + esc(ch.en) + '</span></h2>' +
      (lesson.cardDesc ? '<p class="chapter-desc">' + esc(lesson.cardDesc) + '</p>' : '') +
      '</div>' +
      '<button class="complete-btn' + (done ? ' is-done' : '') + '" type="button" data-complete="' + id + '" aria-pressed="' + (done ? 'true' : 'false') + '">' +
      (done ? '✓ 已学完（点击取消）' : '标记为已学完') + '</button>' +
      '</header>';

    if (!lesson || lesson.placeholder || !lesson.tagline) {
      return '<div class="chapter-panel">' + head +
        '<section class="lesson-block"><div class="scene-box">本章详细内容正在整理中：将包含「一句话白话、现场用处、小白版讲解（配图占位）、专业版折叠、术语卡、常见误区、3 题自测」七个部分。</div></section>' +
        '</div>';
    }

    var b1 = '<section class="lesson-block" data-block="1" aria-label="一句话白话">' +
      '<div class="block-head"><span class="block-index">01</span><h3>一句话白话</h3><span class="block-hint">先记住这一句</span></div>' +
      '<div class="tagline-box"><span class="tagline-mark" aria-hidden="true">“</span>' + esc(lesson.tagline) + '<span class="tagline-mark" aria-hidden="true">”</span></div>' +
      '</section>';

    var b2 = '<section class="lesson-block" data-block="2" aria-label="为什么学">' +
      '<div class="block-head"><span class="block-index">02</span><h3>为什么学 · 工地上哪里用得上</h3><span class="block-hint">现场情景</span></div>' +
      '<div class="scene-box"><span class="scene-label">现场</span>' + esc(lesson.scene) + '</div>' +
      '</section>';

    var beginnerParas = (lesson.beginner || []).map(function (p) { return '<p>' + esc(p) + '</p>'; }).join('');
    var figs = (lesson.figures || []).map(buildFigure).join('');
    var b3 = '<section class="lesson-block" data-block="3" aria-label="小白版讲解">' +
      '<div class="block-head"><span class="block-index">03</span><h3>小白版讲解</h3><span class="block-hint">直接展开 · 先看图景再记步骤</span></div>' +
      '<div class="beginner-box">' + beginnerParas + figs + '</div>' +
      '</section>';

    var b4 = buildPro(lesson, ch);

    var b5 = '<section class="lesson-block" data-block="5" aria-label="术语卡">' +
      '<div class="block-head"><span class="block-index">05</span><h3>术语卡</h3><span class="block-hint">点击卡片弹出解释</span></div>' +
      buildTerms(lesson, ch) + '</section>';

    var b6 = '<section class="lesson-block" data-block="6" aria-label="常见误区">' +
      '<div class="block-head"><span class="block-index">06</span><h3>常见误区</h3><span class="block-hint">这些坑别踩</span></div>' +
      buildMyths(lesson) + '</section>';

    var b7 = '<section class="lesson-block" data-block="7" aria-label="自测">' +
      '<div class="block-head"><span class="block-index">07</span><h3>自测 3 题</h3><span class="block-hint">点选选项，当场判对错并看解析</span></div>' +
      buildQuiz(lesson) + '</section>';

    return '<div class="chapter-panel">' + head + b1 + b2 + b3 + b4 + b5 + b6 + b7 + '</div>';
  }

  function buildPager(id, total) {
    var prev = id > 1 ? getChapter(id - 1) : null;
    var next = id < total ? getChapter(id + 1) : null;
    var html = '<nav class="chapter-pager" aria-label="上一章与下一章">';
    if (prev) {
      html += '<button class="pager-btn prev" type="button" data-goto="' + prev.id + '">← <span><span class="p-label">上一章</span><br>' + esc(prev.name) + '</span></button>';
    } else {
      html += '<button class="pager-btn prev" type="button" disabled>← <span><span class="p-label">上一章</span><br>已是第一章</span></button>';
    }
    if (next) {
      html += '<button class="pager-btn next" type="button" data-goto="' + next.id + '"><span><span class="p-label">下一章</span><br>' + esc(next.name) + '</span> →</button>';
    } else {
      html += '<button class="pager-btn next" type="button" disabled><span><span class="p-label">下一章</span><br>已是最后一章</span> →</button>';
    }
    html += '</nav>';
    return html;
  }

  function renderChapterList() {
    var list = $('#chapterList');
    if (!list) return;
    var d = getData();
    list.innerHTML = d.chapters.map(function (ch) {
      return '<li><a class="chap-link" href="#ch' + ch.id + '" data-chapter-link="' + ch.id + '">' +
        '<span class="num">' + esc(ch.num) + '</span>' +
        '<span class="name">' + esc(ch.name) + '</span>' +
        '<span class="done-dot" aria-label="已完成">✓</span></a></li>';
    }).join('');
  }

  function updateLearnChrome() {
    var d = getData();
    var id = currentLearnId;
    $$('.chap-link').forEach(function (a) {
      var cid = a.getAttribute('data-chapter-link');
      var active = String(cid) === String(id);
      a.classList.toggle('active', active);
      if (active) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
      a.classList.toggle('is-done', getProgress(cid) >= 100);
    });
    // 总体进度
    var total = d.chapters.length || 1;
    var sum = 0, doneCount = 0;
    d.chapters.forEach(function (ch) {
      var p = getProgress(ch.id);
      sum += p;
      if (p >= 100) doneCount++;
    });
    var avg = Math.round(sum / total);
    var textEl = $('#overallText');
    var barEl = $('#overallBar');
    if (textEl) textEl.innerHTML = '已完成 <strong>' + doneCount + ' / ' + total + '</strong> 章 · 平均进度 <strong>' + avg + '%</strong>';
    if (barEl) barEl.style.width = avg + '%';
  }

  function applyQuizState(item, qi, chosen, persist) {
    if (!item) return;
    var answer = parseInt(item.getAttribute('data-answer'), 10);
    var opts = $$('.quiz-opt', item);
    var isRight = chosen === answer;
    item.classList.add('answered');
    opts.forEach(function (btn, oi) {
      btn.disabled = true;
      btn.classList.remove('is-correct', 'is-wrong', 'is-dim');
      if (oi === answer) btn.classList.add('is-correct');
      else if (oi === chosen) btn.classList.add('is-wrong');
      else btn.classList.add('is-dim');
      btn.setAttribute('aria-pressed', oi === chosen ? 'true' : 'false');
    });
    var res = $('.quiz-result', item);
    if (res) {
      res.hidden = false;
      res.className = 'quiz-result ' + (isRight ? 'ok' : 'bad');
      res.textContent = isRight ? '✓ 回答正确' : '✗ 回答错误，正确答案是 ' + ['A', 'B', 'C', 'D', 'E', 'F'][answer];
    }
    var redo = $('.quiz-redo', item);
    if (redo) redo.hidden = false;
    if (persist) saveQuizAnswer(currentLearnId, qi, chosen);
  }

  function resetQuizItem(item, qi, clearStorage) {
    if (!item) return;
    item.classList.remove('answered');
    $$('.quiz-opt', item).forEach(function (btn) {
      btn.disabled = false;
      btn.classList.remove('is-correct', 'is-wrong', 'is-dim');
      btn.removeAttribute('aria-pressed');
    });
    var res = $('.quiz-result', item);
    if (res) { res.hidden = true; res.textContent = ''; res.className = 'quiz-result'; }
    var redo = $('.quiz-redo', item);
    if (redo) redo.hidden = true;
    if (clearStorage) clearQuizAnswer(currentLearnId, qi);
  }

  function restoreQuizAnswers() {
    $$('#chapterDetail .quiz-item').forEach(function (item) {
      var qi = parseInt(item.getAttribute('data-q'), 10);
      var saved = getQuizAnswer(currentLearnId, qi);
      if (typeof saved === 'number' && !isNaN(saved)) {
        var optCount = $$('.quiz-opt', item).length;
        if (saved >= 0 && saved < optCount) applyQuizState(item, qi, saved, false);
      }
    });
  }

  function layoutTop(el) {
    var y = 0;
    while (el) { y += el.offsetTop || 0; el = el.offsetParent; }
    return y;
  }

  function scrollToChapterDetail(instant) {
    var detail = $('#chapterDetail');
    if (!detail) return;
    if (instant) {
      // 首屏直接打开深链时，用布局位置计算滚动量（不受入场动画 transform 影响）
      var nav = $('.navbar');
      var offset = (nav ? nav.offsetHeight : 60) + 16;
      var y = Math.max(0, layoutTop(detail) - offset);
      try { window.scrollTo({ top: y, left: 0, behavior: 'instant' }); }
      catch (e) { window.scrollTo(0, y); }
      return;
    }
    var behavior = scrollBehavior(true);
    try {
      detail.scrollIntoView({ behavior: behavior, block: 'start' });
    } catch (e) {
      detail.scrollIntoView(true);
    }
  }

  function renderLearnChapter(id, opts) {
    opts = opts || {};
    var detail = $('#chapterDetail');
    if (!detail) return;
    var ch = getChapter(id);
    if (!ch) return;
    var total = getData().chapters.length;
    var lesson = getLesson(id) || {};
    currentLearnId = ch.id;
    var inner = buildChapterHtml(ch, lesson)
      .replace(/^<div class="chapter-panel">/, '')
      .replace(/<\/div>$/, '');
    // 结构：article.chapter-panel（整章内容）+ nav.chapter-pager（上一章/下一章）
    detail.innerHTML = '<article class="chapter-panel chapter-enter" data-chapter-panel="' + ch.id + '">' +
      inner + '</article>' + buildPager(ch.id, total);
    restoreQuizAnswers();
    updateLearnChrome();
    document.title = '第' + ch.id + '章 ' + ch.name + ' · 接触网施工安装课程学习站';
    if (opts.scroll) scrollToChapterDetail(!!opts.instant);
  }

  function parseChapterHash() {
    var m = /^#ch(\d+)$/.exec(location.hash || '');
    if (!m) return null;
    var id = parseInt(m[1], 10);
    var total = getData().chapters.length;
    if (id >= 1 && id <= total) return id;
    return null;
  }

  function modalEls() {
    return {
      modal: $('#termModal'),
      dialog: $('#termModal .modal-dialog'),
      title: $('#termModalTitle'),
      body: $('#termModalBody'),
      foot: $('#termModalFoot'),
      close: $('#termModal .modal-close')
    };
  }

  function openTermModal(term, ch, trigger) {
    var m = modalEls();
    if (!m.modal || !term) return;
    chapterModalCtx.term = term;
    chapterModalCtx.trigger = trigger || document.activeElement;
    if (m.title) m.title.textContent = term.term;
    if (m.body) m.body.textContent = term.def;
    if (m.foot) m.foot.textContent = '第 ' + ch.id + ' 章 ' + ch.name + ' · 术语卡';
    m.modal.classList.add('is-open');
    m.modal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
    // 等一帧再聚焦，确保 visibility 已切换为 visible
    window.requestAnimationFrame(function () {
      if (m.close && m.modal.classList.contains('is-open')) m.close.focus();
    });
  }

  function closeTermModal() {
    var m = modalEls();
    if (!m.modal || !m.modal.classList.contains('is-open')) return;
    m.modal.classList.remove('is-open');
    m.modal.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('modal-open');
    if (chapterModalCtx.trigger && typeof chapterModalCtx.trigger.focus === 'function') {
      chapterModalCtx.trigger.focus();
    }
    chapterModalCtx.trigger = null;
  }

  function goToChapter(id) {
    var total = getData().chapters.length;
    id = Math.max(1, Math.min(total, parseInt(id, 10)));
    if (isNaN(id)) return;
    var target = '#ch' + id;
    if (location.hash === target) {
      renderLearnChapter(id, { scroll: true });
    } else {
      location.hash = target;
    }
  }

  function initLearn() {
    var detail = $('#chapterDetail');
    if (!detail) return;
    var d = getData();
    renderChapterList();

    // 章节目录点击：同 hash 时手动重滚，不同 hash 交给 hashchange
    var list = $('#chapterList');
    if (list) {
      list.addEventListener('click', function (e) {
        var a = e.target.closest ? e.target.closest('.chap-link') : null;
        if (!a) return;
        var id = parseInt(a.getAttribute('data-chapter-link'), 10);
        if (location.hash === '#ch' + id) {
          e.preventDefault();
          scrollToChapterDetail(false);
        }
      });
    }

    // 章节详情内事件委托
    detail.addEventListener('click', function (e) {
      var t = e.target;
      var proBtn = t.closest ? t.closest('.pro-toggle') : null;
      if (proBtn) {
        var panel = proBtn.closest('.pro-panel');
        var collapse = $('.pro-collapse', panel);
        var open = !panel.classList.contains('open');
        panel.classList.toggle('open', open);
        proBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (collapse) {
          if (open) collapse.removeAttribute('inert'); else collapse.setAttribute('inert', '');
        }
        return;
      }

      var completeBtn = t.closest ? t.closest('[data-complete]') : null;
      if (completeBtn) {
        var cid = completeBtn.getAttribute('data-complete');
        var nowDone = getProgress(cid) >= 100;
        setProgress(cid, nowDone ? 0 : 100);
        var done = !nowDone;
        completeBtn.classList.toggle('is-done', done);
        completeBtn.setAttribute('aria-pressed', done ? 'true' : 'false');
        completeBtn.textContent = done ? '✓ 已学完（点击取消）' : '标记为已学完';
        updateLearnChrome();
        return;
      }

      var termBtn = t.closest ? t.closest('.term-card') : null;
      if (termBtn) {
        var lesson = getLesson(currentLearnId) || {};
        var idx = parseInt(termBtn.getAttribute('data-term-index'), 10);
        var term = lesson.terms && lesson.terms[idx];
        var ch = getChapter(currentLearnId);
        if (term && ch) openTermModal(term, ch, termBtn);
        return;
      }

      var optBtn = t.closest ? t.closest('.quiz-opt') : null;
      if (optBtn) {
        var item = optBtn.closest('.quiz-item');
        if (!item || item.classList.contains('answered')) return;
        var qi = parseInt(item.getAttribute('data-q'), 10);
        var chosen = parseInt(optBtn.getAttribute('data-opt'), 10);
        applyQuizState(item, qi, chosen, true);
        return;
      }

      var redoBtn = t.closest ? t.closest('.quiz-redo') : null;
      if (redoBtn) {
        var qItem = redoBtn.closest('.quiz-item');
        if (qItem) {
          var qIdx = parseInt(qItem.getAttribute('data-q'), 10);
          resetQuizItem(qItem, qIdx, true);
          var firstOpt = $('.quiz-opt', qItem);
          if (firstOpt) firstOpt.focus();
        }
        return;
      }

      var pager = t.closest ? t.closest('[data-goto]') : null;
      if (pager) {
        if (pager.disabled) return;
        goToChapter(pager.getAttribute('data-goto'));
        return;
      }
    });

    // 术语弹窗关闭
    var modal = $('#termModal');
    if (modal) {
      modal.addEventListener('click', function (e) {
        if (e.target.closest && (e.target.closest('.modal-close') || e.target.closest('.modal-backdrop'))) {
          closeTermModal();
        }
      });
      modal.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') { closeTermModal(); return; }
        if (e.key === 'Tab') {
          var focusables = $$('button, [href], input, [tabindex]:not([tabindex="-1"])', modal).filter(function (el) {
            return !el.disabled && el.offsetParent !== null;
          });
          if (!focusables.length) return;
          var first = focusables[0], last = focusables[focusables.length - 1];
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
          else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
      });
    }

    // 初始路由
    var initial = parseChapterHash();
    var startId = initial || 1;
    if (!location.hash || initial === null) {
      // 无 hash 或非法 hash：默认显示第 1 章，不产生历史记录
      var targetHash = '#ch' + startId;
      if (location.hash !== targetHash) {
        try { history.replaceState(null, '', targetHash); } catch (e) { /* 忽略 */ }
      }
    }
    renderLearnChapter(startId, { scroll: !!initial, instant: true });

    window.addEventListener('hashchange', function () {
      var id = parseChapterHash();
      if (!id) return;
      renderLearnChapter(id, { scroll: true, instant: false });
    });

    window.addEventListener('storage', function (e) {
      if (e.key === PROGRESS_KEY) updateLearnChrome();
    });
    window.addEventListener('pageshow', function () { updateLearnChrome(); });
  }

  /* ============================================================
     知识图谱页（graph.html）：沿用原站 selectChapter / toggleSec
     ============================================================ */
  var currentChapterId = null;

  function selectChapter(id) {
    id = parseInt(id, 10);
    if (isNaN(id)) return;
    var nodes = $$('.graph-svg .node');
    nodes.forEach(function (n) {
      n.classList.remove('active');
      n.setAttribute('aria-pressed', 'false');
    });
    var node = $('.graph-svg .node[data-id="' + id + '"]');
    if (!node) return;
    node.classList.add('active');
    node.setAttribute('aria-pressed', 'true');
    currentChapterId = id;
    var ch = getChapter(id);
    renderGraphDetail(ch);
  }

  function renderGraphDetail(ch) {
    var box = $('#graphDetail');
    if (!box) return;
    if (!ch) {
      box.innerHTML = '<div class="gd-empty">未找到该章数据</div>';
      return;
    }
    var html = '<div class="gd-head">' +
      '<span class="gd-num">' + esc(ch.num) + '</span>' +
      '<span class="gd-name">' + esc(ch.name) + '</span>' +
      '<span class="gd-en">' + esc(ch.en) + '</span>' +
      '</div><div class="gd-sections">';
    ch.sections.forEach(function (s, i) {
      html += '<div class="gd-sec">' +
        '<div class="gd-sec-title" tabindex="0" role="button" aria-expanded="false" ' +
        'onclick="toggleSec(this)" ' +
        'onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();toggleSec(this);}">' +
        '<span class="sn">' + (i + 1) + '</span>' + esc(s.name) +
        '<span class="gd-arrow" aria-hidden="true">▸</span></div>' +
        '<ul class="gd-points">' + s.points.map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + '</ul>' +
        '</div>';
    });
    html += '</div>';
    var total = getData().chapters.length;
    html += '<div class="gd-nav">' +
      '<button class="gd-nav-btn" type="button" ' + (ch.id === 1 ? 'disabled' : '') + ' onclick="prevChapter()">← 上一章</button>' +
      '<button class="gd-nav-btn" type="button" ' + (ch.id === total ? 'disabled' : '') + ' onclick="nextChapter()">下一章 →</button>' +
      '</div>';
    html += '<div class="gd-more"><a href="learn.html#ch' + ch.id + '">进入学习页细学第 ' + ch.id + ' 章 →</a></div>';
    box.innerHTML = html;
  }

  function toggleSec(el) {
    var sec = el.parentNode;
    if (!sec) return;
    var siblings = sec.parentNode.querySelectorAll('.gd-sec');
    Array.prototype.forEach.call(siblings, function (s) {
      if (s !== sec) {
        s.classList.remove('open');
        var t = s.querySelector('.gd-sec-title');
        if (t) t.setAttribute('aria-expanded', 'false');
      }
    });
    var isOpen = sec.classList.toggle('open');
    el.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
  }

  function setGraphHash(id) {
    var newHash = '#ch' + id;
    if (location.hash === newHash) return;
    try { history.replaceState(null, '', newHash); } catch (e) { /* 忽略 */ }
  }

  // 节点点击后，若详情面板在视口下方不可见，则平滑滚动到可见位置
  function revealGraphDetail(smooth) {
    var detail = $('#graphDetail');
    if (!detail) return;
    setTimeout(function () {
      var rect = detail.getBoundingClientRect();
      var vh = window.innerHeight || document.documentElement.clientHeight;
      if (rect.top > vh - 140 || rect.bottom > vh + 4) {
        try {
          detail.scrollIntoView({ behavior: scrollBehavior(smooth), block: 'nearest' });
        } catch (e) { /* 忽略 */ }
      }
    }, 40);
  }

  function openChapter(id, secIndex) {
    id = parseInt(id, 10);
    if (isNaN(id) || id < 1 || id > getData().chapters.length) return;
    var graph = $('#graph');
    if (graph) {
      try { graph.scrollIntoView({ behavior: scrollBehavior(true), block: 'start' }); } catch (e) { graph.scrollIntoView(true); }
    }
    selectChapter(id);
    setGraphHash(id);
    if (typeof secIndex === 'number' && !isNaN(secIndex)) {
      setTimeout(function () {
        var secs = document.querySelectorAll('#graphDetail .gd-sec');
        if (secs[secIndex]) toggleSec(secs[secIndex].querySelector('.gd-sec-title'));
      }, 120);
    }
  }

  function prevChapter() {
    if (currentChapterId && currentChapterId > 1) openChapter(currentChapterId - 1);
  }
  function nextChapter() {
    if (currentChapterId && currentChapterId < getData().chapters.length) openChapter(currentChapterId + 1);
  }

  function initGraph() {
    var svg = $('.graph-svg');
    if (!svg) return;
    var nodes = $$('.node', svg);
    nodes.forEach(function (n) {
      n.setAttribute('role', 'button');
      n.setAttribute('tabindex', '0');
      n.setAttribute('aria-pressed', 'false');
      var id = n.getAttribute('data-id');
      var ch = getChapter(id);
      if (ch) n.setAttribute('aria-label', '第' + id + '章 ' + ch.name + '，点击查看小节与知识点');
      n.addEventListener('click', function () {
        selectChapter(id);
        setGraphHash(id);
        revealGraphDetail(true);
      });
      n.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          selectChapter(id);
          setGraphHash(id);
          revealGraphDetail(true);
        }
      });
    });

    function handleHash() {
      var m = /^#ch(\d+)$/.exec(location.hash || '');
      if (!m) return;
      var id = parseInt(m[1], 10);
      if (id >= 1 && id <= getData().chapters.length) {
        selectChapter(id);
        revealGraphDetail(false);
      }
    }
    window.addEventListener('hashchange', handleHash);
    handleHash();

    // 兼容原站可能存在的跨页/页内 [data-jump] 元素
    $$('a[data-jump]').forEach(function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        openChapter(a.getAttribute('data-jump'));
      });
    });
  }

  /* ---------- 供内联事件与调试使用的全局函数 ---------- */
  window.toggleSec = toggleSec;
  window.prevChapter = prevChapter;
  window.nextChapter = nextChapter;
  window.openChapter = openChapter;
  window.selectChapter = selectChapter;
  window.renderChapterDetail = renderGraphDetail;
  window.Site = {
    PROGRESS_KEY: PROGRESS_KEY,
    getProgress: getProgress,
    setProgress: setProgress
  };

  /* ---------- 启动 ---------- */
  function boot() {
    initNav();
    initHome();
    initLearn();
    initGraph();
    animateStats();
    initReveal();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
