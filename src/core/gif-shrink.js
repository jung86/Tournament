/* v412: 짤 GIF가 올릴 수 있는 크기를 넘으면, 화질을 최대한 지키며 줄인다.
   1) 방송에서 보이는 크기(긴 변 720px)보다 크면 먼저 그 크기로 맞춘다(방송 화면에서는 차이가 거의 없다).
   2) 그래도 크면 크기를 조금씩(85%, 72%, 60% …) 줄인다.
   3) 그래도 크면 프레임을 건너뛰고(움직임 속도는 그대로) 크기를 더 줄인다.
   프레임마다 256색 팔레트를 따로 만든다. 브라우저의 ImageDecoder(크롬·안드로이드)로 프레임을 풀고 gifenc(src/vendor)로 다시 만든다.
   window.mtmShrinkGifV412(file, maxBytes, onProgress) → Promise<Blob>. 줄일 수 없으면 Error(message)를 던진다.
   window.mtmSlimGifV451(file, goalBytes, maxBytes, onProgress) → 새로 올릴 때 쓴다. goalBytes까지 줄여 보고, 거기까지 안 되면
   가장 작게 줄인 것 또는 (이 브라우저가 못 줄이면) maxBytes 이하인 원본을 그대로 쓴다. */
(function () {
  "use strict";
  const BASE_SIDE = 720;
  const SAME_COLOR = 12;   // r+g+b difference under which a pixel counts as unchanged
  const STEPS = [
    { scale: 1, skip: 1 },
    { scale: 0.92, skip: 1 },
    { scale: 0.85, skip: 1 },
    { scale: 0.78, skip: 1 },
    { scale: 0.72, skip: 1 },
    { scale: 0.66, skip: 1 },
    { scale: 0.6, skip: 1 },
    { scale: 0.72, skip: 2 },
    { scale: 0.6, skip: 2 },
    { scale: 0.5, skip: 2 },
    { scale: 0.42, skip: 3 }
  ];
  // v451: 방송에서 뭉개지지 않게 긴 변이 이 크기보다 작아지지 않게 하고, 대신 프레임을 더 건너뛴다.
  const SLIM_MIN_SIDE = 320;
  const SLIM_STEPS = [
    { scale: 1, skip: 1 },
    { scale: 0.85, skip: 1 },
    { scale: 0.72, skip: 1 },
    { scale: 1, skip: 2 },
    { scale: 0.85, skip: 2 },
    { scale: 0.72, skip: 2 },
    { scale: 0.6, skip: 2 },
    { scale: 0.5, skip: 2 },
    { scale: 1, skip: 3 },
    { scale: 0.6, skip: 3 },
    { scale: 0.45, skip: 3 }
  ];

  function vendorUrl() {
    const self = document.querySelector('script[src*="gif-shrink.js"]');
    const base = self ? self.src.replace(/core\/gif-shrink\.js.*$/, "") : "src/";
    return `${base}vendor/gifenc.js?v=1`;
  }
  let encoderLoading = null;
  function loadEncoder() {
    if (window.gifencV412) return Promise.resolve(window.gifencV412);
    if (!encoderLoading) {
      encoderLoading = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = vendorUrl();
        script.onload = () => (window.gifencV412 ? resolve(window.gifencV412) : reject(new Error("GIF 도구를 못 불러왔어요.")));
        script.onerror = () => { encoderLoading = null; reject(new Error("GIF 도구를 못 불러왔어요. 인터넷 연결을 확인해 주세요.")); };
        document.head.appendChild(script);
      });
    }
    return encoderLoading;
  }

  async function encodeOnce(bytes, frameCount, width, height, skip, enc, onFrame) {
    const decoder = new ImageDecoder({ data: bytes, type: "image/gif" });
    await decoder.tracks.ready;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const gif = enc.GIFEncoder();
    let shown = null;
    try {
      for (let index = 0; index < frameCount; index += 1) {
        const { image } = await decoder.decode({ frameIndex: index });
        if (index % skip !== 0) { image.close(); continue; }
        // A kept frame stays up for the frames skipped after it, so the motion keeps its speed.
        const ms = Math.max(20, Math.round((image.duration || 100000) / 1000));
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(image, 0, 0, width, height);
        image.close();
        const { data } = ctx.getImageData(0, 0, width, height);
        const delay = ms * Math.min(skip, frameCount - index);
        if (!shown) {
          shown = new Uint8ClampedArray(width * height * 3);
          const palette = enc.quantize(data, 256);
          const indexed = enc.applyPalette(data, palette);
          for (let p = 0; p < indexed.length; p += 1) { const c = palette[indexed[p]]; shown[p * 3] = c[0]; shown[p * 3 + 1] = c[1]; shown[p * 3 + 2] = c[2]; }
          gif.writeFrame(indexed, width, height, { palette, delay });
        } else {
          // Only pixels that changed are drawn again; the rest is transparent and the last frame shows through.
          // Old GIFs are stored this way too, which keeps the file small without losing detail.
          const total = width * height;
          const changed = new Uint8Array(total);
          let count = 0;
          for (let p = 0; p < total; p += 1) {
            const d = Math.abs(data[p * 4] - shown[p * 3]) + Math.abs(data[p * 4 + 1] - shown[p * 3 + 1]) + Math.abs(data[p * 4 + 2] - shown[p * 3 + 2]);
            if (d > SAME_COLOR) { changed[p] = 1; count += 1; }
          }
          const pick = new Uint8ClampedArray(Math.max(1, count) * 4);
          for (let p = 0, k = 0; p < total; p += 1) if (changed[p]) { pick.set(data.subarray(p * 4, p * 4 + 4), k * 4); k += 1; }
          const palette = enc.quantize(pick, 255);
          const indexed = enc.applyPalette(data, palette);
          const clear = palette.length;
          palette.push([0, 0, 0]);
          for (let p = 0; p < total; p += 1) {
            if (!changed[p]) { indexed[p] = clear; continue; }
            const c = palette[indexed[p]];
            shown[p * 3] = c[0]; shown[p * 3 + 1] = c[1]; shown[p * 3 + 2] = c[2];
          }
          gif.writeFrame(indexed, width, height, { palette, delay, transparent: true, transparentIndex: clear, dispose: 1 });
        }
        if (onFrame && index % 5 === 0) onFrame(index, frameCount);
        if (index % 10 === 9) await new Promise(resolve => setTimeout(resolve, 0));
      }
      gif.finish();
      return gif.bytes();
    } finally {
      decoder.close();
    }
  }

  async function shrinkGif(file, maxBytes, onProgress, slim = false) {
    if (!file || file.size <= maxBytes) return file;
    if (typeof ImageDecoder === "undefined" || !(await ImageDecoder.isTypeSupported("image/gif").catch(() => false))) {
      throw new Error(`GIF가 너무 커요(${(file.size / 1048576).toFixed(1)}MB). 이 브라우저는 자동으로 줄일 수 없어요. 크롬에서 다시 올리거나 ${(maxBytes / 1048576).toFixed(0)}MB보다 작은 GIF를 골라 주세요.`);
    }
    const enc = await loadEncoder();
    const bytes = await file.arrayBuffer();
    const probe = new ImageDecoder({ data: bytes, type: "image/gif" });
    await probe.tracks.ready;
    const frameCount = Math.max(1, probe.tracks.selectedTrack?.frameCount || 1);
    const first = await probe.decode({ frameIndex: 0 });
    const origW = first.image.displayWidth || first.image.codedWidth;
    const origH = first.image.displayHeight || first.image.codedHeight;
    first.image.close();
    probe.close();
    const base = Math.min(1, BASE_SIDE / Math.max(origW, origH));
    const target = maxBytes * 0.97;
    const longSide = Math.max(origW, origH) * base;
    const steps = slim ? SLIM_STEPS.filter(step => step.scale === 1 || longSide * step.scale >= SLIM_MIN_SIDE) : STEPS;
    let last = null;
    let best = null;
    for (let i = 0; i < steps.length; i += 1) {
      const step = steps[i];
      const scale = base * step.scale;
      // Skip a step that the last try says cannot fit, to save time on the phone.
      if (last && i < steps.length - 1) {
        const guess = last.size * Math.pow(scale / last.scale, 2) * (last.skip / step.skip);
        if (guess > target * 1.08) continue;
      }
      const width = Math.max(1, Math.round(origW * scale));
      const height = Math.max(1, Math.round(origH * scale));
      if (onProgress) onProgress(`GIF 줄이는 중… ${width}×${height}`);
      const out = await encodeOnce(bytes, frameCount, width, height, step.skip, enc, onProgress ? (index, total) => onProgress(`GIF 줄이는 중… ${width}×${height} · ${Math.round((index / total) * 100)}%`) : null);
      if (out.length <= target) return new Blob([out], { type: "image/gif" });
      last = { size: out.length, scale, skip: step.skip };
      if (!best || out.length < best.length) best = out;
    }
    throw Object.assign(new Error(`GIF가 너무 길거나 커서 ${(maxBytes / 1048576).toFixed(0)}MB 안으로 못 줄였어요. 더 짧은 GIF를 골라 주세요.`), { best: best ? new Blob([best], { type: "image/gif" }) : null });
  }

  async function slimGif(file, goalBytes, maxBytes, onProgress) {
    if (!file || file.size <= goalBytes) return file;
    try {
      const small = await shrinkGif(file, goalBytes, onProgress, true);
      return small.size < file.size ? small : file;
    } catch (error) {
      const best = error?.best;
      if (best && best.size <= maxBytes && best.size < file.size) return best;
      if (file.size <= maxBytes) return file;
      return shrinkGif(file, maxBytes, onProgress);
    }
  }

  window.mtmShrinkGifV412 = shrinkGif;
  window.mtmSlimGifV451 = slimGif;
})();
