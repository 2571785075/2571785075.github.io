// 拾光圣诞 · 左右手识别开关
// ------------------------------------------------------------------
// 手势识别跑在 hand-worker.bundle.js 这个 Worker 里：worker 把每帧的
// { result: { landmarks, worldLandmarks, handedness } } 发回主线程，主线程再算手势。
// 这个文件在主线程入口处按 MODE 决定要不要"只用某一只手"：
//
//   MODE = 'both'  → 不干预，左右手都识别（当前默认）
//   MODE = 'left'  → 丢掉右手，并把左手标成页面认的"右手"，由左手接管单手动作
//   MODE = 'right' → 丢掉左手，只有右手能触发动作
//
// 改这一个字符串就能切换，页面其它地方不用动。改完记得把 index.html 里的
// ?v= 版本号 +1（或直接 Ctrl+F5），否则浏览器可能还用旧脚本。
// 设置里勾了「交换左右手标签」时左右判据自动反向。
// 本文件必须在 app.bundle.js 之前以普通脚本加载（模块脚本是延迟执行的）。
(function () {
  if (window.__sgHandFilterInstalled) return;
  window.__sgHandFilterInstalled = true;

  var MODE = 'both';

  var RealWorker = window.Worker;
  if (!RealWorker) return;

  function swapped() {
    try {
      var box = document.getElementById('swap-hands');
      return !!(box && box.checked);
    } catch (e) { return false; }
  }

  // 用户左手在 worker 结果里的标签 / 页面认为"右手"的标签
  function myHandLabel() { return swapped() ? 'Right' : 'Left'; }
  function appRightLabel() { return swapped() ? 'Left' : 'Right'; }

  function labelOf(res, i) {
    var hd = res.handedness || res.handednesses;
    var c = hd && hd[i] && hd[i][0];
    return c ? String(c.categoryName || c.displayName || '') : '';
  }

  function clearResult(result) {
    result.landmarks = [];
    result.worldLandmarks = [];
    result.handedness = [];
    result.handednesses = [];
    return result;
  }

  function pickIndices(result, keep) {
    var pick = function (arr) { return arr ? keep.map(function (i) { return arr[i]; }) : arr; };
    result.landmarks = pick(result.landmarks);
    if (result.worldLandmarks) result.worldLandmarks = pick(result.worldLandmarks);
    if (result.handedness) result.handedness = pick(result.handedness);
    if (result.handednesses) result.handednesses = pick(result.handednesses);
    return result;
  }

  function relabel(result, want) {
    var apply = function (hdArr) {
      if (!hdArr) return;
      for (var k = 0; k < hdArr.length; k++) {
        var c = hdArr[k] && hdArr[k][0];
        if (c && c.categoryName !== want) {
          c.categoryName = want;
          if ('displayName' in c) c.displayName = want;
        }
      }
    };
    apply(result.handedness);
    apply(result.handednesses);
  }

  // 'left' 模式：只留左手，并把它标成页面认的右手
  function onlyLeft(result) {
    if (!result || !result.landmarks || !result.landmarks.length) return result;
    if (!(result.handedness || result.handednesses)) return result;
    var want = myHandLabel();
    var keep = [];
    for (var i = 0; i < result.landmarks.length; i++) {
      if (labelOf(result, i) === want) keep.push(i);
    }
    if (!keep.length) return clearResult(result);
    pickIndices(result, keep);
    relabel(result, appRightLabel());
    return result;
  }

  // 'right' 模式：没有右手时当作没看到手
  function onlyRight(result) {
    if (!result || !result.landmarks || !result.landmarks.length) return result;
    if (!(result.handedness || result.handednesses)) return result;
    var rightLabel = appRightLabel();
    var keep = [];
    for (var i = 0; i < result.landmarks.length; i++) {
      if (labelOf(result, i) === rightLabel) keep.push(i);
    }
    if (!keep.length) return clearResult(result);
    return pickIndices(result, keep);
  }

  var stats = { msgs: 0, hands: 0, dropped: 0 };

  function patchEvent(ev) {
    var d = ev && ev.data;
    if (!d || typeof d !== 'object' || !d.result) return ev;
    stats.msgs++;
    try {
      var r = d.result;
      if (MODE === 'left') onlyLeft(r);
      else if (MODE === 'right') onlyRight(r);
      // 'both' 什么都不做，原样交给页面
      var n = r && r.landmarks ? r.landmarks.length : 0;
      stats.hands += n;
      if (!n) stats.dropped++;
    } catch (e) {}
    return ev;
  }

  var proto = RealWorker.prototype;
  var onMsg = Object.getOwnPropertyDescriptor(proto, 'onmessage');

  class SGFilteredWorker extends RealWorker {
    constructor(url, options) {
      super(url, options);
      var cb = null;
      var self = this;
      Object.defineProperty(this, 'onmessage', {
        configurable: true,
        get: function () { return cb; },
        set: function (fn) {
          cb = fn;
          var wrapped = (typeof fn === 'function')
            ? function (ev) { return fn.call(self, patchEvent(ev)); }
            : fn;
          if (onMsg && onMsg.set) onMsg.set.call(self, wrapped);
          else self.addEventListener('message', wrapped);
        }
      });
      var add = this.addEventListener.bind(this);
      this.addEventListener = function (type, fn, opt) {
        if (type === 'message' && typeof fn === 'function' && !fn.__sgPatched) {
          var f = function (ev) { return fn.call(self, patchEvent(ev)); };
          f.__sgPatched = true;
          return add(type, f, opt);
        }
        return add(type, fn, opt);
      };
    }
  }

  window.Worker = SGFilteredWorker;
  window.__sgFilterStats = stats;
  window.__sgHandMode = function () { return MODE; };

  // 排障：控制台 __sgHandProbe(result) 看某一帧会被改成什么样
  window.__sgHandProbe = function (result) {
    var copy = JSON.parse(JSON.stringify(result));
    var out = copy;
    if (MODE === 'left') out = onlyLeft(copy);
    else if (MODE === 'right') out = onlyRight(copy);
    var hd = (out && (out.handedness || out.handednesses)) || [];
    return {
      mode: MODE,
      kept: out && out.landmarks ? out.landmarks.length : 0,
      labels: hd.map(function (h) { return h && h[0] ? h[0].categoryName : ''; })
    };
  };

  // —— 捏合灵敏度记忆 ——
  // 默认值写在 index.html 的 #threshold 上（0.36）。这里把用户拖动过的值存到
  // localStorage，下次打开 / Ctrl+F5 后沿用，不用每次重新拖。
  // 控制台 __sgPinchThreshold() 读当前值，__sgPinchThreshold(0.45) 直接设定。
  var THR_KEY = 'sg-pinch-threshold';

  function applySavedThreshold() {
    var t = document.getElementById('threshold');
    if (!t || t.__sgThrBound) return;
    t.__sgThrBound = true;
    try {
      var saved = parseFloat(localStorage.getItem(THR_KEY));
      if (!isNaN(saved)) {
        var min = parseFloat(t.min || '0');
        var max = parseFloat(t.max || '1');
        if (saved >= min && saved <= max) {
          t.value = String(saved);
          t.dispatchEvent(new Event('input', { bubbles: true }));
        }
      }
    } catch (e) {}
    t.addEventListener('input', function () {
      try { localStorage.setItem(THR_KEY, t.value); } catch (e) {}
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', applySavedThreshold);
  } else {
    applySavedThreshold();
  }

  window.__sgPinchThreshold = function (v) {
    var t = document.getElementById('threshold');
    if (!t) return null;
    if (typeof v === 'number') {
      t.value = String(v);
      t.dispatchEvent(new Event('input', { bubbles: true }));
    }
    return parseFloat(t.value);
  };
})();

// ------------------------------------------------------------------
// 伸食指 → 展开星云（改掉原生的"伸一指切圣诞树"）
// ------------------------------------------------------------------
// 页面的手势链路是：Worker 算出手 → 主线程得出 action 名 → window 上派发
// 'hand-frame' 事件 → 监听器按 action 改场景。
//   action 'point'（只伸食指） 原生 → 切到圣诞树形态
//   action 'spread'（双掌拉开） → 星云展开（spreadAmount 由双掌间距驱动）
// 这里在 dispatchEvent 这一层把 'point' 帧换成 'spread' 帧，并合成一对掌心的
// 间距（0.18 → 0.75 的缓变），页面就会走它自己的展开逻辑，效果和双手拉开一致。
// 想恢复原生行为，把下面 POINT_AS_SPREAD 改成 false。
(function () {
  var POINT_AS_SPREAD = true;
  if (!POINT_AS_SPREAD) return;
  if (window.__sgPointSpreadInstalled) return;
  window.__sgPointSpreadInstalled = true;

  var FROM = 0.18;   // 起手时两掌间距（约等于双手并拢）
  var TO = 0.75;     // 拉开到位的间距
  var RAMP = 1100;   // 从起手到拉开用的毫秒数
  var startAt = 0;
  var lastPointAt = 0;

  function nowMs() {
    return (window.performance && performance.now) ? performance.now() : Date.now();
  }

  var origDispatch = window.dispatchEvent;
  if (typeof origDispatch !== 'function') return;

  window.dispatchEvent = function (ev) {
    try {
      var d = ev && ev.type === 'hand-frame' ? ev.detail : null;
      if (d) {
        var t = nowMs();
        if (d.action === 'point') window.__sgPointSeen = t; // 给照片自动播放用：食指还在画面里
        if (d.action === 'point') {
          if (!startAt || t - lastPointAt > 400) startAt = t;
          lastPointAt = t;
          var k = Math.min(1, (t - startAt) / RAMP);
          var eased = k * k * (3 - 2 * k);
          return origDispatch.call(window, new CustomEvent('hand-frame', {
            detail: {
              gesture: 'spread',
              gap: FROM + (TO - FROM) * eased,
              startGap: FROM,
              palmSize: Number(d.palmSize) || 0.1,
              action: 'spread',
              photoEdge: null,
              rightOpen: d.rightOpen,
              palm: d.palm,
              fromPoint: true
            }
          }));
        }
        if (d.action !== 'spread' && t - lastPointAt > 400) startAt = 0;
      }
    } catch (e) {}
    return origDispatch.apply(window, arguments);
  };
})();
