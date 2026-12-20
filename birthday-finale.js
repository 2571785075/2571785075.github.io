/* 拾光圣诞 · 结尾祝福（圣诞主题）
 * 照片自动播完后升起：星芒、落雪、逐行浮现的祝福，点一下星星许愿，最后一句才亮起来。
 * 独立文件，不改 app.bundle.js；photos-store.js 播完一轮后调用 window.__sgFinale.show()。
 * 也可在控制台执行 __sgFinale.show() 预览，或点设置里的「预演结尾祝福」。
 */
(function () {
  'use strict';

  var HOST_ID = 'sg-birthday';
  var STYLE_ID = 'sg-birthday-style';

  var COPY = [
    '很久以前，十二月悄悄做了一个决定：要把一年里最好的两样东西，放进同一个礼拜里，一场雪，和一个你。',
    '所以每到这一周，我都有一点私心：希望雪落得慢一点，好让我多想你一遍；希望灯亮得久一点，好让这一周别结束得太快。',
    '愿你新的一岁，有被人惦记的运气，也有惦记别人的勇气；有想去的远方，也有说走就走的底气；难过的时候我会接住你，高兴的时候有人陪你把这份高兴说完。'
  ];

  var host = null, stage = null, starBtn = null, finalEl = null, hintEl = null;
  var canvas = null, ctx = null, sprite = null;
  var shown = false, wished = false, raf = 0;
  var parts = [], sparks = [];
  var dpr = 1, W = 0, H = 0, lastT = 0;
  var pointer = { x: 0, y: 0, tx: 0, ty: 0 };

  var CSS = [
    '#sg-birthday{position:fixed;inset:0;z-index:70;display:none;opacity:0;overflow:hidden;transition:opacity 1s ease;',
    'background:radial-gradient(125% 85% at 50% 12%,#12321f 0%,#0a1d14 36%,#050f0a 70%,#030907 100%);}',
    '#sg-birthday.on{display:block}',
    '#sg-birthday.show{opacity:1}',
    '#sg-birthday .sgb-snow{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}',
    '#sg-birthday .sgb-veil{position:absolute;inset:0;pointer-events:none;',
    'background:radial-gradient(58% 46% at 50% 40%,rgba(233,195,139,.10),rgba(233,195,139,0) 62%),',
    'radial-gradient(120% 100% at 50% 118%,rgba(0,0,0,.78),rgba(0,0,0,0) 52%);}',
    '#sg-birthday .sgb-stage{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;',
    'padding:min(6vh,44px) 24px min(10vh,84px);text-align:center;',
    'transform:translate3d(calc(var(--px,0)*12px),calc(var(--py,0)*9px),0);transition:transform .6s ease-out;}',
    '#sg-birthday .sgb-kicker{font-size:10px;letter-spacing:.5em;text-indent:.5em;color:#b3a374;opacity:0;',
    'animation:sgbUp 1.2s .2s cubic-bezier(.2,.7,.2,1) forwards}',
    '#sg-birthday .sgb-rule{flex:none;width:118px;height:1px;margin:18px 0 0;opacity:0;animation:sgbRule 1.6s .5s ease forwards;',
    'background:linear-gradient(90deg,rgba(233,195,139,0),rgba(246,222,178,.95),rgba(233,195,139,0))}',
    '#sg-birthday .sgb-star{position:relative;display:block;width:clamp(54px,5vw,72px);height:clamp(54px,5vw,72px);',
    'margin:18px 0 2px;padding:0;border:0;background:none;cursor:pointer;opacity:0;',
    'filter:drop-shadow(0 0 26px rgba(240,212,154,.45));',
    'animation:sgbStarIn 1.6s .1s cubic-bezier(.2,.7,.2,1) forwards,sgbBreathe 5.4s 1.6s ease-in-out infinite;}',
    '#sg-birthday .sgb-star svg{display:block;width:100%;height:100%;overflow:visible;transition:transform .5s cubic-bezier(.2,.7,.2,1)}',
    '#sg-birthday .sgb-star:hover svg,#sg-birthday .sgb-star:focus-visible svg{transform:scale(1.07) rotate(4deg)}',
    '#sg-birthday .sgb-star::after{content:"";position:absolute;inset:-18%;border-radius:50%;pointer-events:none;',
    'background:radial-gradient(circle,rgba(246,224,178,.20),rgba(246,224,178,0) 66%)}',
    '#sg-birthday .sgb-name{margin:10px 0 0;font-family:Georgia,"Songti SC",SimSun,serif;font-weight:400;',
    'font-size:clamp(24px,3.3vw,46px);line-height:1.3;text-indent:.14em;letter-spacing:.14em;',
    'background:linear-gradient(178deg,#fff8e4 4%,#f3d79b 44%,#c9a463 98%);-webkit-background-clip:text;background-clip:text;',
    'color:transparent;-webkit-text-fill-color:transparent;',
    'filter:drop-shadow(0 0 30px rgba(233,195,139,.30));opacity:0;',
    'animation:sgbTrack 1.7s .55s cubic-bezier(.16,.8,.2,1) forwards}',
    '#sg-birthday .sgb-sub{margin:12px 0 0;font-family:Georgia,"Songti SC",SimSun,serif;font-size:12px;',
    'letter-spacing:.42em;text-indent:.42em;color:#cfae74;opacity:0;animation:sgbUp 1.4s 1s ease forwards}',
    '#sg-birthday .sgb-copy{margin:20px 0 0;max-width:620px;display:grid;gap:7px}',
    '#sg-birthday .sgb-copy p{margin:0;font-family:Georgia,"Songti SC",SimSun,serif;font-size:clamp(13px,1.08vw,15px);',
    'line-height:2.02;color:#c2cbb8;opacity:0;text-wrap:balance;animation:sgbUp 1.5s ease forwards}',
    '#sg-birthday .sgb-copy p:first-child{color:#ddd0a9;font-size:1.05em;letter-spacing:.02em}',
    '#sg-birthday .sgb-hint{margin:20px 0 0;font-size:10.5px;letter-spacing:.34em;text-indent:.34em;color:#8f9d86;',
    'opacity:0;animation:sgbUp 1.4s 3s ease forwards;transition:opacity .5s}',
    '#sg-birthday.wished .sgb-hint{opacity:0!important;animation:none}',
    '#sg-birthday .sgb-final{margin:22px 0 0;max-width:640px;font-family:Georgia,"Songti SC",SimSun,serif;',
    'font-size:clamp(13.5px,1.18vw,16.5px);line-height:2.05;letter-spacing:.05em;color:#f0dcb2;text-wrap:balance;',
    'text-shadow:0 0 24px rgba(240,212,154,.32);opacity:0;transform:translateY(16px);',
    'transition:opacity 1.2s ease .2s,transform 1.2s cubic-bezier(.2,.7,.2,1) .2s}',
    '#sg-birthday .sgb-final-tail{display:block;margin-top:.55em;letter-spacing:.16em;text-indent:.16em;',
    'font-size:1.08em;color:#fff1cd}',
    '#sg-birthday.wished .sgb-final{opacity:1;transform:none}',
    '#sg-birthday .sgb-close{margin:26px 0 0;padding:10px 26px;font-family:inherit;font-size:11.5px;',
    'letter-spacing:.26em;text-indent:.26em;color:#e5c68c;background:rgba(233,195,139,.04);',
    'border:1px solid rgba(233,195,139,.38);border-radius:999px;cursor:pointer;opacity:0;',
    'animation:sgbUp 1.4s 3.3s ease forwards;transition:background .3s,border-color .3s,color .3s}',
    '#sg-birthday .sgb-close:hover{background:rgba(233,195,139,.12);border-color:#e9c38b;color:#fff3d8}',
    '#sg-birthday .sgb-foot{position:absolute;left:0;right:0;bottom:22px;margin:0;text-align:center;',
    'font-size:9px;letter-spacing:.34em;text-indent:.34em;color:#7f8d78;opacity:0;animation:sgbSoft 1.6s 3.6s ease forwards}',
    '#sg-birthday .sgb-ring{position:absolute;width:16px;height:16px;margin:-8px 0 0 -8px;border-radius:50%;',
    'border:1px solid rgba(255,236,196,.95);opacity:0;pointer-events:none}',
    '#sg-birthday .sgb-ring.go{animation:sgbRing 1.6s cubic-bezier(.1,.6,.2,1) forwards}',
    '#sg-birthday.wished .sgb-star{animation:sgbStarIn 1.6s .1s cubic-bezier(.2,.7,.2,1) forwards,sgbBreathe 7s 1.6s ease-in-out infinite}',
    '@keyframes sgbUp{from{opacity:0;transform:translateY(20px);filter:blur(7px)}to{opacity:1;transform:none;filter:blur(0)}}',
    '@keyframes sgbSoft{from{opacity:0}to{opacity:1}}',
    '@keyframes sgbRule{from{opacity:0;width:10px}to{opacity:1;width:118px}}',
    '@keyframes sgbTrack{from{opacity:0;letter-spacing:.42em;filter:blur(10px)}to{opacity:1;letter-spacing:.14em;filter:blur(0) drop-shadow(0 0 30px rgba(233,195,139,.3))}}',
    '@keyframes sgbStarIn{from{opacity:0;transform:scale(.5) rotate(-30deg)}to{opacity:1;transform:none}}',
    '@keyframes sgbBreathe{0%,100%{transform:scale(1)}50%{transform:scale(1.055)}}',
    '@keyframes sgbRing{0%{opacity:.9;transform:scale(.35)}70%{opacity:.35}100%{opacity:0;transform:scale(30)}}',
    '@media (max-height:640px){#sg-birthday .sgb-foot{display:none}}',
    '@media (max-height:720px){#sg-birthday .sgb-star{width:64px;height:64px;margin-top:12px}',
    '#sg-birthday .sgb-name{font-size:clamp(26px,3.6vw,42px)}#sg-birthday .sgb-copy{margin-top:16px}',
    '#sg-birthday .sgb-copy p{line-height:2.05}#sg-birthday .sgb-close{margin-top:18px}}',
    '@media (max-width:640px){#sg-birthday .sgb-copy{margin-top:24px}#sg-birthday .sgb-name{letter-spacing:.1em;text-indent:.1em}',
    '#sg-birthday .sgb-star{margin-top:18px}}',
    '.finale-row{margin:10px 0 2px}',
    '.finale-row button{font-size:12px;padding:7px 14px;letter-spacing:.6px}',
    '@media (prefers-reduced-motion:reduce){#sg-birthday *{animation:none!important;filter:none!important}',
    '#sg-birthday .sgb-kicker,#sg-birthday .sgb-name,#sg-birthday .sgb-sub,#sg-birthday .sgb-copy p,#sg-birthday .sgb-star,',
    '#sg-birthday .sgb-rule,#sg-birthday .sgb-close,#sg-birthday .sgb-foot,#sg-birthday .sgb-final{opacity:1!important;transform:none!important}',
    '#sg-birthday .sgb-hint{display:none!important}',
    '#sg-birthday .sgb-name{color:#f3d79b;-webkit-text-fill-color:#f3d79b}}'
  ].join('');

  function injectCss() {
    if (document.getElementById(STYLE_ID)) return;
    var s = document.createElement('style');
    s.id = STYLE_ID;
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  function svgMarkup() {
    return '<svg viewBox="0 0 100 100" aria-hidden="true">' +
      '<defs><radialGradient id="sgbGold" cx="50%" cy="34%" r="72%">' +
      '<stop offset="0%" stop-color="#fffdf3"/><stop offset="42%" stop-color="#f6dfae"/>' +
      '<stop offset="100%" stop-color="#c9a05a"/></radialGradient></defs>' +
      '<path d="M50 3C52 30 70 47 97 50 70 53 52 70 50 97 48 70 30 53 3 50 30 47 48 30 50 3Z" ' +
      'fill="url(#sgbGold)" opacity=".55" transform="rotate(45 50 50)"/>' +
      '<path d="M50 6C52 31 69 48 94 50 69 52 52 69 50 94 48 69 31 52 6 50 31 48 48 31 50 6Z" ' +
      'fill="url(#sgbGold)"/></svg>';
  }

  function build() {
    if (host) return;
    injectCss();
    host = document.createElement('div');
    host.id = HOST_ID;
    host.setAttribute('role', 'dialog');
    host.setAttribute('aria-modal', 'true');
    host.setAttribute('aria-label', '圣诞祝福');

    var copyHtml = COPY.map(function (line, i) {
      return '<p style="animation-delay:' + (1.35 + i * 0.34).toFixed(2) + 's">' + line + '</p>';
    }).join('');

    host.innerHTML =
      '<canvas class="sgb-snow" aria-hidden="true"></canvas>' +
      '<div class="sgb-veil" aria-hidden="true"></div>' +
      '<div class="sgb-stage">' +
        '<div class="sgb-kicker">A LITTLE CHRISTMAS MAGIC</div>' +
        '<button class="sgb-star" type="button" aria-label="点亮星星许愿">' + svgMarkup() + '</button>' +
        '<div class="sgb-rule" aria-hidden="true"></div>' +
        '<h1 class="sgb-name">圣诞快乐，阳阳</h1>' +
        '<p class="sgb-sub">MERRY CHRISTMAS · 2026</p>' +
        '<div class="sgb-copy">' + copyHtml + '</div>' +
        '<p class="sgb-hint">轻点那颗星，许一个愿</p>' +
        '<p class="sgb-final">我不敢许太大的愿望，只希望以后每一个十二月，雪都落在我们身上，灯都亮在我们窗前，而我都站在离你最近的地方：先祝你生日快乐，再祝你圣诞快乐。' +
          '<span class="sgb-final-tail">岁岁无虞，昭昭如愿。</span></p>' +
        '<button class="sgb-close" type="button">回到圣诞树</button>' +
        '<p class="sgb-foot">拾光圣诞 · MADE OF LIGHT &amp; LITTLE MEMORIES</p>' +
      '</div>';

    document.body.appendChild(host);

    stage = host.querySelector('.sgb-stage');
    starBtn = host.querySelector('.sgb-star');
    finalEl = host.querySelector('.sgb-final');
    hintEl = host.querySelector('.sgb-hint');
    canvas = host.querySelector('.sgb-snow');
    ctx = canvas.getContext('2d');
    sprite = makeSprite();

    starBtn.addEventListener('click', wish);
    host.querySelector('.sgb-close').addEventListener('click', hide);
    host.addEventListener('mousemove', onMove);
    host.addEventListener('mouseleave', function () { pointer.tx = 0; pointer.ty = 0; });
    window.addEventListener('resize', function () { if (shown) resize(); });
    window.addEventListener('keydown', onKey);
  }

  function onKey(e) {
    if (!shown) return;
    if (e.key === 'Escape') { hide(); e.preventDefault(); return; }
    if ((e.key === ' ' || e.key === 'Enter') && document.activeElement === starBtn) {
      wish(); e.preventDefault();
    }
  }

  function onMove(e) {
    var r = host.getBoundingClientRect();
    pointer.tx = ((e.clientX - r.left) / r.width - 0.5) * 2;
    pointer.ty = ((e.clientY - r.top) / r.height - 0.5) * 2;
  }

  function makeSprite() {
    var s = document.createElement('canvas');
    s.width = s.height = 64;
    var c = s.getContext('2d');
    var g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,250,236,.95)');
    g.addColorStop(.34, 'rgba(248,230,190,.52)');
    g.addColorStop(1, 'rgba(248,230,190,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
    return s;
  }

  function resize() {
    if (!canvas) return;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = host.clientWidth || window.innerWidth;
    H = host.clientHeight || window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    seed();
  }

  function seed() {
    var n = Math.round(W * H / 21000);
    n = Math.max(38, Math.min(105, n));
    parts = [];
    for (var i = 0; i < n; i++) {
      parts.push({
        x: Math.random() * W,
        y: Math.random() * H,
        r: 0.9 + Math.random() * 2.1,
        vy: 7 + Math.random() * 20,
        vx: -4 - Math.random() * 12,
        sway: 6 + Math.random() * 16,
        ph: Math.random() * Math.PI * 2,
        tw: 0.6 + Math.random() * 1.6,
        a: 0.28 + Math.random() * 0.62
      });
    }
  }

  function burst() {
    if (!starBtn) return;
    var hr = host.getBoundingClientRect();
    var sr = starBtn.getBoundingClientRect();
    var cx = sr.left - hr.left + sr.width / 2;
    var cy = sr.top - hr.top + sr.height / 2;

    var ring = document.createElement('div');
    ring.className = 'sgb-ring';
    ring.style.left = cx + 'px';
    ring.style.top = cy + 'px';
    host.appendChild(ring);
    requestAnimationFrame(function () { ring.classList.add('go'); });
    setTimeout(function () { if (ring.parentNode) ring.parentNode.removeChild(ring); }, 1800);

    for (var i = 0; i < 64; i++) {
      var ang = Math.random() * Math.PI * 2;
      var sp = 40 + Math.random() * 190;
      sparks.push({
        x: cx, y: cy,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp * 0.85 - 30,
        life: 0,
        max: 1.1 + Math.random() * 1.2,
        r: 0.8 + Math.random() * 1.8
      });
    }
  }

  function wish() {
    if (!shown || wished) return;
    wished = true;
    host.classList.add('wished');
    finalEl.setAttribute('aria-live', 'polite');
    burst();
    pointer.tx = 0; pointer.ty = 0;
  }

  function loop(t) {
    raf = 0;
    if (!shown) return;
    if (!lastT) lastT = t;
    var dt = Math.min(0.05, (t - lastT) / 1000);
    lastT = t;

    pointer.x += (pointer.tx - pointer.x) * 0.06;
    pointer.y += (pointer.ty - pointer.y) * 0.06;
    if (stage) {
      stage.style.setProperty('--px', pointer.x.toFixed(3));
      stage.style.setProperty('--py', pointer.y.toFixed(3));
    }

    ctx.clearRect(0, 0, W, H);

    var i, p;
    for (i = 0; i < parts.length; i++) {
      p = parts[i];
      p.ph += p.tw * dt;
      p.x += (p.vx + Math.sin(p.ph) * p.sway) * dt + pointer.x * -6 * dt;
      p.y += p.vy * dt;
      if (p.y > H + 12) { p.y = -12; p.x = Math.random() * (W + 60); }
      if (p.x < -20) p.x = W + 10;
      if (p.x > W + 20) p.x = -10;
      var alpha = p.a * (0.55 + 0.45 * Math.sin(p.ph * 1.7));
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      var d = p.r * 5;
      ctx.drawImage(sprite, p.x - d / 2, p.y - d / 2, d, d);
    }

    for (i = sparks.length - 1; i >= 0; i--) {
      var s = sparks[i];
      s.life += dt;
      if (s.life >= s.max) { sparks.splice(i, 1); continue; }
      s.vy += 78 * dt;
      s.vx *= 0.985;
      s.vy *= 0.985;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      var k = 1 - s.life / s.max;
      ctx.globalAlpha = Math.max(0, k * 0.9);
      var sd = s.r * 4.4 * (0.4 + k * 0.8);
      ctx.drawImage(sprite, s.x - sd / 2, s.y - sd / 2, sd, sd);
    }

    ctx.globalAlpha = 1;
    raf = requestAnimationFrame(loop);
  }

  function show() {
    build();
    if (shown) return;
    shown = true;
    wished = false;
    host.classList.remove('wished');
    host.classList.add('on');
    // 重置动画：重新插入一次 name/copy 的入场
    [].forEach.call(host.querySelectorAll('.sgb-copy p, .sgb-hint, .sgb-close, .sgb-kicker, .sgb-sub, .sgb-name, .sgb-star, .sgb-rule'), function (n) {
      var a = n.style.animation;
      n.style.animation = 'none';
      void n.offsetWidth;
      n.style.animation = a || '';
    });
    requestAnimationFrame(function () { host.classList.add('show'); });
    resize();
    lastT = 0;
    if (!raf) raf = requestAnimationFrame(loop);
    document.documentElement.classList.add('sg-finale-open');
  }

  function hide() {
    if (!shown) return;
    shown = false;
    host.classList.remove('show', 'wished', 'on');
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    parts = []; sparks = [];
    if (ctx) ctx.clearRect(0, 0, W, H);
    document.documentElement.classList.remove('sg-finale-open');
    try { if (document.activeElement && host.contains(document.activeElement)) document.activeElement.blur(); } catch (e) {}
  }

  window.__sgFinale = {
    show: show,
    hide: hide,
    isOpen: function () { return shown; }
  };

  function wirePreview() {
    var b = document.getElementById('finale-preview');
    if (!b || b.__sgWired) return;
    b.__sgWired = true;
    b.addEventListener('click', function () { show(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wirePreview);
  else wirePreview();
})();
