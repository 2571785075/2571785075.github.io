/* 拾光圣诞 · 张开手进全屏 / 沉浸
 * 第一次把张开的手伸进画面时：尝试真全屏；浏览器拒绝（手势不算用户交互）就退成
 * 沉浸模式——把顶栏、标题、设置面板、底部形态条全部藏起来，只留画面，并给一个
 * 「进入全屏」的可点提示（点一下就有真实用户交互，能进真全屏）。
 * 按 Esc 退出沉浸；真全屏时由浏览器自己退出。
 * 开关：__sgFullscreen.off() 关掉自动触发，__sgFullscreen.enter() 手动进。
 */
(function () {
  'use strict';

  var HINT_ID = 'sg-fs-hint';
  var STYLE_ID = 'sg-fs-style';
  var fired = false;
  var immersive = false;
  var auto = true;
  var hintTimer = 0;

  var CSS = [
    'html.sg-immersive :is(.topbar,.intro,.control-panel,.scene-caption,.shape-dock,footer,#hand-cursor){display:none!important}',
    'html.sg-immersive #camera-inset{display:block!important;position:fixed!important;left:-20000px!important;top:0!important;',
    'width:200px!important;height:113px!important;opacity:0!important;pointer-events:none!important;z-index:-1!important}',
    '#' + HINT_ID + '{position:fixed;left:50%;bottom:26px;transform:translateX(-50%) translateY(10px);z-index:75;',
    'display:flex;align-items:center;gap:12px;padding:9px 14px 9px 18px;border-radius:999px;',
    'background:rgba(9,24,18,.88);border:1px solid rgba(233,195,139,.42);backdrop-filter:blur(10px);',
    'box-shadow:0 12px 36px rgba(0,0,0,.45);color:#e7d3a4;font-size:12px;letter-spacing:.06em;',
    'opacity:0;pointer-events:none;transition:opacity .5s ease,transform .5s ease}',
    '#' + HINT_ID + '.on{opacity:1;pointer-events:auto;transform:translateX(-50%) translateY(0)}',
    '#' + HINT_ID + ' b{font-weight:400;opacity:.7;letter-spacing:.04em}',
    '#' + HINT_ID + ' button{font-family:inherit;font-size:11.5px;letter-spacing:.16em;color:#14251c;',
    'background:#e2c58e;border:0;border-radius:999px;padding:6px 14px;cursor:pointer}',
    '#' + HINT_ID + ' button:hover{background:#f0d6a4}'
  ].join('');

  function injectCss() {
    if (document.getElementById(STYLE_ID)) return;
    var s = document.createElement('style');
    s.id = STYLE_ID;
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  function ensureHint() {
    var el = document.getElementById(HINT_ID);
    if (el) return el;
    injectCss();
    el = document.createElement('div');
    el.id = HINT_ID;
    el.setAttribute('role', 'status');
    el.innerHTML = '<b>轻点一下，就能进真全屏 · Esc 退出</b><button type="button">进入全屏</button>';
    el.addEventListener('click', function () {
      requestFs().then(function () { setImmersive(false); }).catch(function () {});
    });
    el.querySelector('button').addEventListener('click', function (e) {
      e.stopPropagation();
      requestFs().then(function () { setImmersive(false); }).catch(function () {});
    });
    document.body.appendChild(el);
    return el;
  }

  function showHint(on, keep) {
    var el = ensureHint();
    if (hintTimer) { clearTimeout(hintTimer); hintTimer = 0; }
    if (!on) { el.classList.remove('on'); return; }
    el.classList.add('on');
    if (!keep) hintTimer = setTimeout(function () { el.classList.remove('on'); }, 9000);
  }

  function setImmersive(on) {
    immersive = !!on;
    document.documentElement.classList.toggle('sg-immersive', immersive);
    showHint(immersive);
  }

  function requestFs() {
    var el = document.documentElement;
    var fn = el.requestFullscreen || el.webkitRequestFullscreen || el.webkitRequestFullScreen;
    if (!fn) return Promise.reject(new Error('unsupported'));
    try {
      var r = fn.call(el);
      return (r && typeof r.then === 'function') ? r : Promise.resolve();
    } catch (e) {
      return Promise.reject(e);
    }
  }

  function inFullscreen() {
    return !!(document.fullscreenElement || document.webkitFullscreenElement);
  }

  // 张开手：detail 里 rightOpen / leftOpen 为真，说明五指是张开的
  function isOpenPalm(d) {
    if (!d) return false;
    var open = d.rightOpen === true || d.leftOpen === true || d.rightOpen === 1 || d.leftOpen === 1;
    if (!open) {
      var g = String(d.gesture || '');
      if (g === 'open' || g === 'palm') open = true;
    }
    var size = Number(d.palmSize);
    if (size && size < 0.02) return false;
    return !!open;
  }

  function trigger() {
    if (fired) return;
    fired = true;
    if (window.__sgFinale && window.__sgFinale.isOpen && window.__sgFinale.isOpen()) { fired = false; return; }
    if (inFullscreen()) return;
    requestFs()
      .then(function () { setImmersive(false); })
      .catch(function () { setImmersive(true); });
  }

  function onFrame(ev) {
    if (!auto || fired) return;
    var d = ev && ev.detail;
    if (isOpenPalm(d)) trigger();
  }

  window.addEventListener('hand-frame', onFrame, true);

  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && immersive && !inFullscreen()) {
      setImmersive(false);
      e.preventDefault();
    }
  });

  document.addEventListener('fullscreenchange', function () {
    if (inFullscreen()) setImmersive(false);
  });

  window.__sgFullscreen = {
    enter: function () { fired = true; setImmersive(false); return requestFs().catch(function () { setImmersive(true); }); },
    exit: function () { setImmersive(false); },
    off: function () { auto = false; },
    on: function () { auto = true; },
    reset: function () { fired = false; },
    isImmersive: function () { return immersive; }
  };
})();
