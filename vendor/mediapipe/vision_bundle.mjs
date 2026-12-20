// 拾光圣诞 · MediaPipe 包装层
// 作用：
//   1) 把手机端实际使用的 delegate、检测次数、识别到的手数回报给本地服务（/tel），方便定位问题；
//   2) 允许通过 /hand-tuning.json 强制指定 delegate（手机 GPU 推理不稳时可以切 CPU）。
// 真正的实现仍在 vision_bundle.core.mjs，这里只做转发和埋点。

export {
  DrawingUtils, FaceDetector, FaceLandmarker, FilesetResolver, GestureRecognizer,
  HolisticLandmarker, ImageClassifier, ImageEmbedder, ImageSegmenter, ImageSegmenterResult,
  InteractiveSegmenter, InteractiveSegmenterLegacy, InteractiveSegmenterLegacyResult,
  MPImage, MPMask, ObjectDetector, PoseLandmarker, TaskRunner, VisionTaskRunner
} from './vision_bundle.core.mjs';

import { HandLandmarker as CoreHandLandmarker } from './vision_bundle.core.mjs';

const coreDetectForVideo = CoreHandLandmarker.prototype.detectForVideo;
const coreDetect = CoreHandLandmarker.prototype.detect;

let sentCreates = 0;
let calls = 0;
let hands = 0;
let costSum = 0;
let lastReport = Date.now();

function now() {
  return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
}

function beacon(ev, data) {
  try {
    const q = new URLSearchParams(Object.assign({ ev: ev }, data || {})).toString();
    const url = '/tel?' + q;
    if (typeof navigator !== 'undefined' && navigator.sendBeacon) {
      navigator.sendBeacon(url, '');
    } else if (typeof fetch === 'function') {
      fetch(url, { method: 'GET', keepalive: true }).catch(function () {});
    }
  } catch (e) {}
}

function measure(run, input) {
  const t0 = now();
  const res = run();
  const cost = now() - t0;
  calls++;
  costSum += cost;
  hands += (res && res.landmarks) ? res.landmarks.length : 0;
  const stamp = Date.now();
  if (stamp - lastReport > 3000) {
    let w = 0;
    let h = 0;
    try {
      w = input.width || input.videoWidth || 0;
      h = input.height || input.videoHeight || 0;
    } catch (e) {}
    beacon('det', {
      calls: calls,
      hands: hands,
      ms: Math.round(costSum / Math.max(1, calls)),
      w: w,
      h: h
    });
    calls = 0;
    hands = 0;
    costSum = 0;
    lastReport = stamp;
  }
  return res;
}

export class HandLandmarker extends CoreHandLandmarker {
  static async createFromOptions(fileset, options) {
    options = options || {};
    const base = Object.assign({}, options.baseOptions || {});
    const wanted = base.delegate || 'CPU';
    // 默认就用 CPU：不少安卓机的 GPU 后端会"初始化成功但推理不出结果"，
    // 表现就是模型都加载了、却始终识别不到手。只有显式配置才允许改回 GPU。
    let forced = 'CPU';
    try {
      const cfg = await fetch('/hand-tuning.json?t=' + Date.now(), { cache: 'no-store' })
        .then(function (r) { return r.json(); });
      if (cfg && cfg.delegate) forced = cfg.delegate;
    } catch (e) {}
    if (forced) base.delegate = forced;
    const inst = await CoreHandLandmarker.createFromOptions(
      fileset,
      Object.assign({}, options, { baseOptions: base })
    );
    if (sentCreates < 3) {
      sentCreates++;
      beacon('create', {
        want: wanted,
        used: base.delegate,
        model: String(base.modelAssetPath || '').split('/').pop()
      });
    }
    return inst;
  }

  detectForVideo(input, timestamp) {
    const self = this;
    return measure(function () { return coreDetectForVideo.call(self, input, timestamp); }, input);
  }

  detect(image) {
    const self = this;
    return measure(function () { return coreDetect.call(self, image); }, image);
  }
}
