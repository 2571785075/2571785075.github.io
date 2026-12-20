/* 拾光圣诞 · 照片本地保存 + 删除
 * 把导入的照片存进浏览器 IndexedDB，关掉页面 / 刷新都还在，并给每张照片加删除按钮。
 * 依赖 app.bundle.js 暴露的 window.__sg（场景内部接口）。
 */
(function () {
  'use strict';

  var DB_NAME = 'shiguang-photos';
  var STORE = 'photos';
  var MAX_PHOTOS = 21;
  var TEX_SIZE = 512;

  var S = null;
  var items = [];
  var applying = null;

  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function newId() {
    return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function openDB() {
    return new Promise(function (resolve, reject) {
      var req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }

  function readAll() {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE, 'readonly');
        var st = tx.objectStore(STORE);
        var out = [];
        var req = st.openCursor();
        req.onsuccess = function () {
          var cur = req.result;
          if (cur) { out.push(cur.value); cur.continue(); } else { resolve(out); }
        };
        req.onerror = function () { reject(req.error); };
      });
    }).catch(function (e) {
      console.warn('[照片存储] 读取失败', e);
      return [];
    });
  }

  function writeAll(list) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE, 'readwrite');
        var st = tx.objectStore(STORE);
        st.clear();
        list.forEach(function (it) {
          st.put({ id: it.id, name: it.name || '照片', dataUrl: it.dataUrl, addedAt: it.addedAt || Date.now() });
        });
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { reject(tx.error); };
        tx.onabort = function () { reject(tx.error); };
      });
    }).catch(function (e) {
      console.warn('[照片存储] 保存失败', e);
      flash('保存失败：浏览器存储空间不足，试试少放几张。');
      return false;
    });
  }

  function decode(src) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('图片解码失败')); };
      img.src = src;
    });
  }

  // 把导入的原始 dataURL 压成适合长期保存的 JPEG（长边最多 1024）
  function compress(dataUrl) {
    return decode(dataUrl).then(function (img) {
      var scale = Math.min(1, 1024 / Math.max(img.width, img.height));
      var c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * scale));
      c.height = Math.max(1, Math.round(img.height * scale));
      var ctx = c.getContext('2d');
      ctx.fillStyle = '#0b1a14';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.86);
    });
  }

  function textureOf(item) {
    if (item._tex) return Promise.resolve(item._tex);
    return decode(item.dataUrl).then(function (img) {
      var c = document.createElement('canvas');
      c.width = c.height = TEX_SIZE;
      var ctx = c.getContext('2d');
      var side = Math.max(img.width, img.height);
      ctx.fillStyle = '#0b1a14';
      ctx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
      ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side);
      var tex = new S.three.CanvasTexture(c);
      tex.colorSpace = S.three.SRGBColorSpace;
      tex.anisotropy = 4;
      item._tex = tex;
      return tex;
    });
  }

  function setStatus() {
    if (!S) return;
    var el = S.R('photo-status');
    if (!el) return;
    if (!items.length) {
      el.textContent = '点上面的「＋ 放入照片」，照片存在这台设备上，关掉页面也不会丢。';
      return;
    }
    var mine = items.length;
    var samples = Math.max(0, (S.w.photos ? S.w.photos.length : 0) - mine);
    el.textContent = '已保存 ' + mine + ' 张照片' + (samples ? '，树上另有 ' + samples + ' 张示例卡片' : '') + ' · 关掉页面也还在。';
  }

  function applyToScene() {
    if (applying) return applying;
    if (!S || !S.w) return Promise.resolve();
    var snapshot = items.slice();
    applying = (function () {
      var texes = [];
      var chain = Promise.resolve();
      snapshot.forEach(function (it) {
        chain = chain.then(function () { return textureOf(it); }).then(function (t) { texes.push(t); });
      });
      return chain.then(function () {
        var w = S.w;
        w.clearPhotos();
        S.Ct.length = 0;
        S.Et = -1;
        S.bt = 0;
        snapshot.forEach(function (it, i) {
          var idx = w.addPhoto({ url: it.dataUrl, title: it.name, texture: texes[i] });
          if (w.photos[idx]) { w.photos[idx].userPhoto = true; w.photos[idx].sgId = it.id; }
        });
        S.mt = snapshot.length;
        S.te = 0;
        var want = Math.min(MAX_PHOTOS, Math.max(w.lighting.photoCount, w.photos.length));
        w.lighting = Object.assign({}, w.lighting, { photoCount: want });
        var slider = S.R('fx-photo-count');
        if (slider) {
          slider.value = String(want);
          var out = slider.parentNode && slider.parentNode.querySelector('output');
          if (out) out.textContent = want + ' 颗';
        }
        S.Le();
        setStatus();
        renderStrip();
      });
    })();
    return applying.then(function () { applying = null; }, function (e) {
      applying = null;
      console.warn('[照片] 应用失败', e);
    });
  }

  function flash(text) {
    if (!S) return;
    var el = S.R('photo-status');
    if (!el) return;
    el.textContent = text;
    setTimeout(setStatus, 4000);
  }

  function deleteAt(index) {
    if (index < 0 || index >= items.length) return;
    if (!window.confirm('删除这张照片？')) return;
    items.splice(index, 1);
    writeAll(items);
    applyToScene();
    if (!items.length) stopPlay();
  }

  function clearAll() {
    if (!items.length) return;
    if (!window.confirm('清空全部 ' + items.length + ' 张照片？')) return;
    items = [];
    writeAll(items);
    applyToScene();
  }

  function injectCss() {
    if (document.getElementById('sg-photo-style')) return;
    var style = document.createElement('style');
    style.id = 'sg-photo-style';
    style.textContent = [
      '.sg-strip{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:10px 0 2px}',
      '.sg-strip[hidden]{display:none}',
      '.sg-thumbs{display:flex;flex-wrap:wrap;gap:6px}',
      '.sg-thumb{position:relative;width:46px;height:46px;padding:0;border:1px solid rgba(233,195,139,.4);border-radius:8px;overflow:hidden;background:#0b1a14;cursor:pointer;transition:border-color .2s,transform .2s}',
      '.sg-thumb:hover{border-color:#e9c38b;transform:translateY(-1px)}',
      '.sg-thumb img{width:100%;height:100%;object-fit:cover;display:block;opacity:.92}',
      '.sg-thumb:hover img{opacity:1}',
      '.sg-thumb .sg-x{position:absolute;right:0;top:0;width:16px;height:16px;line-height:14px;text-align:center;font-size:11px;font-weight:700;color:#1b1206;background:#e9c38b;border-bottom-left-radius:7px}',
      '.sg-clear{background:none;border:1px solid rgba(233,195,139,.38);color:#e9c38b;border-radius:999px;padding:5px 12px;font-size:11px;letter-spacing:.5px;cursor:pointer;font-family:inherit}',
      '.sg-clear:hover{background:rgba(233,195,139,.12);border-color:#e9c38b}',
      '.sg-tip{width:100%;font-size:11px;line-height:1.55;opacity:.62;margin:2px 0 0}',
      '.sg-nav{display:flex;align-items:center;gap:6px;margin:0 0 2px}',
      '.sg-nav button{background:none;border:1px solid rgba(233,195,139,.38);color:#e9c38b;border-radius:999px;padding:4px 10px;font-size:11px;cursor:pointer;font-family:inherit}',
      '.sg-nav button:hover{background:rgba(233,195,139,.12);border-color:#e9c38b}',
      '.sg-nav .sg-pos{font-size:11px;opacity:.6;min-width:40px;text-align:center}',
      '.sg-auto-hint{position:fixed;left:50%;bottom:152px;transform:translateX(-50%);z-index:30;padding:8px 18px;border-radius:999px;background:rgba(9,24,18,.86);border:1px solid rgba(233,195,139,.45);color:#f2d9a4;font-size:13px;letter-spacing:.5px;pointer-events:none;backdrop-filter:blur(8px);box-shadow:0 10px 30px rgba(0,0,0,.35)}',
      '.sg-auto-hint[hidden]{display:none}',
      'html:fullscreen .sg-auto-hint{bottom:64px}',
      '.sg-play-badge{position:absolute;top:10px;left:14px;z-index:6;padding:4px 10px;border-radius:999px;background:rgba(9,24,18,.82);border:1px solid rgba(233,195,139,.55);box-shadow:0 3px 12px rgba(0,0,0,.45);color:#f7e2b4;font-size:11px;letter-spacing:.5px;pointer-events:none}',
      '.sg-play-badge[hidden]{display:none}'
    ].join('\n');
    document.head.appendChild(style);
  }

  function ensureUI() {
    if (document.getElementById('sg-strip')) return;
    var status = document.getElementById('photo-status');
    var host = status ? status.parentNode : document.querySelector('.photo-panel');
    if (!host) host = document.querySelector('.intro');
    if (!host) return;
    var wrap = document.createElement('div');
    wrap.id = 'sg-strip';
    wrap.className = 'sg-strip';
    wrap.hidden = true;
    wrap.innerHTML = '<div class="sg-thumbs" aria-label="已保存的照片"></div>' +
      '<div class="sg-nav">' +
      '<button type="button" id="sg-prev" title="上一张（键盘 ←）">‹ 上一张</button>' +
      '<span class="sg-pos" id="sg-pos"></span>' +
      '<button type="button" id="sg-next" title="下一张（键盘 →）">下一张 ›</button>' +
      '</div>' +
      '<button type="button" id="sg-clear" class="sg-clear">清空全部照片</button>';
    if (status && status.parentNode === host) status.insertAdjacentElement('afterend', wrap);
    else host.appendChild(wrap);
    var note = document.createElement('p');
    note.className = 'sg-tip';
    note.id = 'sg-note';
    wrap.insertAdjacentElement('afterend', note);
    wrap.querySelector('#sg-clear').addEventListener('click', clearAll);
    wrap.querySelector('#sg-prev').addEventListener('click', prevPhoto);
    wrap.querySelector('#sg-next').addEventListener('click', advancePhoto);
    injectCss();
  }

  function renderStrip() {
    var wrap = document.getElementById('sg-strip');
    var note = document.getElementById('sg-note');
    if (!wrap) return;
    var box = wrap.querySelector('.sg-thumbs');
    box.textContent = '';
    if (note) {
      note.textContent = items.length
        ? '已保存 ' + items.length + ' 张 · 点缩略图查看 · × 删除单张 · 只存在这台设备里'
        : '还没有照片。点上面的「＋ 放入照片」，照片只存在这台设备上，关掉页面也还在。';
    }
    if (!items.length) { wrap.hidden = true; return; }
    wrap.hidden = false;
    items.forEach(function (it, i) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sg-thumb';
      btn.title = '查看 ' + (it.name || '这张照片') + '（右上角 × 删除）';
      var img = document.createElement('img');
      img.src = it.dataUrl;
      img.alt = it.name || '照片';
      btn.appendChild(img);
      var x = document.createElement('span');
      x.className = 'sg-x';
      x.textContent = '×';
      x.title = '删除这张照片';
      btn.appendChild(x);
      btn.addEventListener('click', function () { openPhotoAt(i); });
      x.addEventListener('click', function (e) {
        e.stopPropagation();
        deleteAt(i);
      });
      box.appendChild(btn);
    });
    navPos();
  }

  /* 看照片只走点击 / 键盘，手势不再触发播放（按住展示照片的功能已取消） */

  function dialogEl() { return document.getElementById('photo-dialog'); }
  function isOpen() { var d = dialogEl(); return !!(d && d.open); }

  function navPos() {
    var el = document.getElementById('sg-pos');
    if (!el) return;
    if (!isOpen() || !S || S.ht < 0) { el.textContent = ''; return; }
    var n = (S.w && S.w.visiblePhotoCount) || 0;
    el.textContent = n ? (S.ht + 1) + ' / ' + n : '';
  }

  // 场景正在做上一张的动画时不硬闯，等它闲下来再执行
  function whenIdle(fn, tries) {
    tries = tries || 0;
    if (!S) return;
    if (S.busy) {
      if (tries < 10) setTimeout(function () { whenIdle(fn, tries + 1); }, 300);
      return;
    }
    fn();
    setTimeout(navPos, 300); setTimeout(navPos, 1000); setTimeout(navPos, 1900);
  }

  function advancePhoto() {
    if (!S || !S.Ae || !S.w || !S.w.visiblePhotoCount) return;
    whenIdle(function () { S.Ae(); });
  }

  function prevPhoto() {
    if (!S || !S.yt || !S.w || !S.w.visiblePhotoCount) return;
    whenIdle(function () {
      var n = S.w.visiblePhotoCount;
      var cur = S.ht >= 0 ? S.ht : 0;
      S.yt((cur - 1 + n) % n, true);
    });
  }

  // 手势不再驱动照片：只把 app 原来的"捏合控制照片"入口掐掉，其余手势照旧
  function onHandFrame(detail) {
    if (detail && detail.photoEdge) detail.photoEdge = null;
  }

  /* ——— 食指保持 1.5 秒 → 按"照片顺序"自动播放，每张 3.5 秒，播完回圣诞树 ———
   * 食指帧由 hand-filter.js 打点：window.__sgPointSeen = 最近一次"只伸食指"的时间戳。
   * 只要"起播"需要食指保持，开播之后就不再要求举着手，自己一路播到底。
   */
  var HOLD_MS = 1500;
  var SHOW_MS = 3500;
  var holdStart = 0;
  var playing = false;
  var playList = [];
  var playIdx = 0;
  var playAt = 0;
  var openedAt = 0;
  var tickTimer = 0;
  var hintText = '';
  var needRelease = false; // 播完一轮后要先把食指放下，才允许再次起播

  function nowMs() { return (window.performance && performance.now) ? performance.now() : Date.now(); }

  function pointActive() {
    var t = window.__sgPointSeen || 0;
    return t > 0 && (nowMs() - t) < 700;
  }

  function setHint(text) {
    if (text === hintText) return;
    hintText = text;
    var el = document.getElementById('sg-auto-hint');
    if (!el) return;
    if (text) { el.textContent = text; el.hidden = false; }
    else { el.textContent = ''; el.hidden = true; }
  }

  function setBadge(text) {
    var el = document.getElementById('sg-play-badge');
    if (!el || el.textContent === text) return;
    el.textContent = text;
    el.hidden = !text;
  }

  function ensureBadge() {
    var d = document.getElementById('photo-dialog');
    if (!d || document.getElementById('sg-play-badge')) return;
    var el = document.createElement('div');
    el.id = 'sg-play-badge';
    el.className = 'sg-play-badge';
    el.hidden = true;
    d.appendChild(el);
  }

  function ensureHint() {
    if (document.getElementById('sg-auto-hint')) return;
    var el = document.createElement('div');
    el.id = 'sg-auto-hint';
    el.className = 'sg-auto-hint';
    el.hidden = true;
    el.setAttribute('role', 'status');
    (document.body || document.documentElement).appendChild(el);
  }

  // 用户照片在"照片顺序"里的位置，按序号从小到大
  function buildPlayList() {
    if (!S || !S.w) return [];
    var n = S.w.visiblePhotoCount || 0;
    if (!n) return [];
    var arr = [];
    items.forEach(function (it, i) {
      var pos = orderIndexOfItem(i);
      if (pos < 0 || pos >= n) pos = i < n ? i : -1;
      if (pos >= 0) arr.push(pos);
    });
    arr.sort(function (a, b) { return a - b; });
    return arr.filter(function (v, i, a) { return i === 0 || v !== a[i - 1]; });
  }

  function showPos(pos) {
    if (!S || !S.yt) return;
    whenIdle(function () { S.yt(pos, true); });
  }

  function playSecs() {
    var v = SHOW_MS / 1000;
    return (Math.round(v * 10) / 10).toString().replace(/\.0$/, '');
  }

  // 倒计时读数：1.5 / 1.2 / 0.8 这种一位小数，别四舍五入成整数
  function leftSecs(ms) {
    var v = Math.ceil(ms / 100) / 10;
    if (v < 0.1) v = 0.1;
    return v.toString().replace(/\.0$/, '');
  }

  function startPlay() {
    playList = buildPlayList();
    if (!playList.length) {
      setHint('还没有照片，先在设置里「放入照片」');
      holdStart = 0;
      return;
    }
    playing = true;
    playIdx = 0;
    openedAt = nowMs();
    showPos(playList[0]);
    playAt = nowMs() + SHOW_MS;
    setHint('');
    ensureBadge();
    setBadge('自动播放 1 / ' + playList.length + ' · 每张 ' + playSecs() + ' 秒');
  }

  function stopPlay(closeIt) {
    if (!playing) return;
    playing = false;
    playList = [];
    setHint('');
    setBadge('');
    if (closeIt !== false) closeDialog();
  }

  // 一轮播完：安静收起照片，星尘回圣诞树，随后升起生日 · 圣诞祝福
  function finishPlay() {
    playing = false;
    playList = [];
    holdStart = 0;
    needRelease = true;
    setHint('');
    setBadge('');
    closeDialog();
    var F = window.__sgFinale;
    if (!F) return;
    // 这 1.4 秒里用户又伸手指起播，就不弹祝福层
    setTimeout(function () {
      if (!playing && !holdStart && !F.isOpen()) F.show();
    }, 1400);
  }

  function autoTick() {
    var now = nowMs();
    var active = pointActive();

    if (!playing) {
      if (needRelease) {
        if (!active) needRelease = false;
        return;
      }
      if (active && items.length) {
        if (!holdStart) holdStart = now;
        var left = HOLD_MS - (now - holdStart);
        if (left <= 0) {
          startPlay();
        } else {
          setHint('保持食指 ' + leftSecs(left) + ' 秒，开始播放照片');
        }
      } else if (holdStart) {
        holdStart = 0;
        setHint('');
      }
      return;
    }

    // 已经在播：不再需要举着食指，自己往下走
    if (openedAt && !isOpen() && now - openedAt > 1200) { stopPlay(false); return; }
    if (now < playAt || (S && S.busy)) return;
    if (playIdx + 1 >= playList.length) { finishPlay(); return; }
    playIdx += 1;
    showPos(playList[playIdx]);
    playAt = now + SHOW_MS;
    ensureBadge();
    setBadge('自动播放 ' + (playIdx + 1) + ' / ' + playList.length + ' · 每张 ' + playSecs() + ' 秒');
  }

  // 排障用：控制台执行 __sgDebug() 看当前弹层状态
  window.__sgDebug = function () {
    return {
      busy: !!(S && S.busy), ht: S ? S.ht : null, open: isOpen(), photos: items.length,
      playing: playing, playIdx: playIdx, playList: playList.slice(), hint: hintText
    };
  };

  // 列表里的第 i 张（按保存顺序）换算成场景里的播放顺序位置
  function orderIndexOfItem(i) {
    var it = items[i];
    if (!it || !S || !S.w) return -1;
    var photos = S.w.photos || [];
    var ord = S.Ct || [];
    for (var k = 0; k < photos.length; k++) {
      var p = photos[k];
      if (!p) continue;
      var same = (p.sgId && p.sgId === it.id) ||
        (!p.sgId && p.userPhoto && p.title === it.name && p.url === it.dataUrl);
      if (same) {
        var idx = (typeof p.index === 'number') ? p.index : k;
        var pos = ord.indexOf(idx);
        return pos >= 0 ? pos : 0;
      }
    }
    return -1;
  }

  function openPhotoAt(i) {
    if (!S || !S.yt || !S.w) return;
    var n = S.w.visiblePhotoCount || 0;
    if (!n) return;
    var pos = orderIndexOfItem(i);
    if (pos < 0) pos = i;
    whenIdle(function () { S.yt(((pos % n) + n) % n, true); });
  }

  function closeDialog() {
    if (!S || !S.Pt) return;
    if (!isOpen()) return;
    whenIdle(function () { if (isOpen()) S.Pt(); });
  }

  function installHooks() {
    if (window.__sgHooksInstalled) return;
    window.__sgHooksInstalled = true;
    var rawDispatch = window.dispatchEvent ? window.dispatchEvent.bind(window) : null;
    if (rawDispatch) {
      window.dispatchEvent = function (ev) {
        try { if (ev && ev.type === 'hand-frame') onHandFrame(ev.detail); } catch (e) {}
        return rawDispatch(ev);
      };
    }
    document.addEventListener('keydown', function (e) {
      var t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') { advancePhoto(); e.preventDefault(); }
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { prevPhoto(); e.preventDefault(); }
      else if (e.key === 'Escape') { if (isOpen()) closeDialog(); }
    });
    var d = dialogEl();
    if (d) d.addEventListener('close', navPos);
    var big = document.getElementById('large-photo');
    if (big) {
      big.style.cursor = 'pointer';
      big.title = '点一下看下一张';
      big.addEventListener('click', function () { advancePhoto(); });
    }
    // 全屏欣赏时给 html 打个标记，照片页的祝福语会放大（兼容给 body 等元素请求全屏的情况）
    var syncFs = function () {
      try {
        var fs = document.fullscreenElement || document.webkitFullscreenElement || null;
        document.documentElement.classList.toggle('sg-fs', !!fs);
        tuneQuality(!!fs);
      } catch (e) {}
    };
    document.addEventListener('fullscreenchange', syncFs);
    document.addEventListener('webkitfullscreenchange', syncFs);
    syncFs();
  }

  // 手势识别是跟着渲染循环跑的：全屏后画布铺满整屏，帧率掉下来，手势就"慢半拍"。
  // 进全屏后先量一下真实帧率，偏低就自动切到内置的"流畅画质"，退出时还原。
  var fsPrevLow = null;
  function measureFps(ms, cb) {
    var n = 0, t0 = 0, done = false;
    function step(t) {
      if (!t0) t0 = t;
      n++;
      if (t - t0 >= ms) {
        if (!done) { done = true; cb(n * 1000 / (t - t0)); }
        return;
      }
      requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }
  function tuneQuality(inFs) {
    var w = S && S.w;
    if (!w || typeof w.setQuality !== 'function') return;
    var sel = document.getElementById('quality');
    if (inFs) {
      fsPrevLow = !!w.low;
      measureFps(1400, function (fps) {
        if (!w.low && fps < 45) {
          try { w.setQuality(true); if (sel) sel.value = 'low'; } catch (e) {}
        }
      });
    } else if (fsPrevLow === false) {
      try { w.setQuality(false); if (sel) sel.value = 'high'; } catch (e) {}
      fsPrevLow = null;
    } else {
      fsPrevLow = null;
    }
  }

  // 导入完成后由 app.bundle.js 调用
  window.__sgAfterImport = function () {
    if (!S || !S.w) return;
    var users = (S.w.photos || []).filter(function (p) { return p && p.userPhoto; });
    if (users.length <= items.length) { setStatus(); renderStrip(); return; }
    var fresh = users.slice(items.length);
    var chain = Promise.resolve();
    fresh.forEach(function (p) {
      chain = chain.then(function () {
        return compress(p.url).catch(function () { return p.url; }).then(function (dataUrl) {
          items.push({ id: newId(), name: p.title || '照片', dataUrl: dataUrl, addedAt: Date.now() });
        });
      });
    });
    chain.then(function () { return writeAll(items); }).then(function () { return applyToScene(); });
  };

  // 状态文字被 app 覆盖时补回来
  function watchStatus() {
    var el = document.getElementById('photo-status');
    if (!el || !window.MutationObserver) return;
    var mo = new MutationObserver(function () {
      var t = el.textContent || '';
      if (t.indexOf('刷新后需重新选择照片') >= 0 || t.indexOf('已导入') >= 0) setStatus();
    });
    mo.observe(el, { childList: true, characterData: true, subtree: true });
  }

  function boot() {
    return readAll().then(function (list) {
      var stored = (list || []).slice().sort(function (a, b) { return (a.addedAt || 0) - (b.addedAt || 0); });
      var seen = {};
      var merged = [];
      stored.concat(items).forEach(function (it) {
        if (it && it.id && !seen[it.id]) { seen[it.id] = 1; merged.push(it); }
      });
      items = merged;
      ensureUI();
      renderStrip();
      if (!items.length) { setStatus(); return; }
      // 回填前先确认场景里没有用户刚导入、还没来得及保存的照片
      var stray = (S.w.photos || []).filter(function (p) { return p && p.userPhoto; }).length;
      if (stray > items.length) return;
      return applyToScene();
    });
  }

  // app 原生状态文字里还写着"左手捏住看照片"，照片手势已经取消，这里把左手那一句去掉
  function tidyStatusText() {
    var el = document.getElementById('status');
    if (!el || !window.MutationObserver) return;
    var fix = function () {
      var t = el.textContent || '';
      var n = t.replace(/左手[^。]*。?/g, '');
      if (n !== t) el.textContent = n;
    };
    fix();
    new MutationObserver(fix).observe(el, { childList: true, characterData: true, subtree: true });
  }

  function start() {
    installHooks();
    tidyStatusText();
    var tries = 0;
    var timer = setInterval(function () {
      tries++;
      if (window.__sg && window.__sg.w) {
        clearInterval(timer);
        S = window.__sg;
        ensureUI();
        ensureHint();
        ensureBadge();
        watchStatus();
        if (!tickTimer) tickTimer = setInterval(autoTick, 120);
        // 等场景完成首帧初始化再回填照片
        wait(500).then(boot).catch(function (e) { console.warn('[照片] 初始化失败', e); });
      } else if (tries > 100) {
        clearInterval(timer);
      }
    }, 100);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
