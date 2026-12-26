// Client-side MP4 export using WebCodecs (VideoEncoder) + lazily loaded vendored mp4-muxer.
// Graceful fallback to MediaRecorder (WebM) for browsers without WebCodecs AVC.
import { REEL_W, REEL_H } from './reelRenderer.js';

export function hasWebCodecs() {
  return typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined';
}

async function pickSupportedAvcConfig(width, height, fps, bitrate) {
  const candidates = [
    'avc1.64002a', // High Profile L4.2 (supports 1080x1920 @ 60fps)
    'avc1.4d002a', // Main Profile L4.2
    'avc1.640028', // High Profile L4.0
    'avc1.4d0028', // Main Profile L4.0
    'avc1.42002a', // Baseline L4.2
    'avc1.42001f', // Baseline L3.1
  ];
  for (const codec of candidates) {
    try {
      const cfg = {
        codec,
        width,
        height,
        bitrate,
        framerate: fps,
        hardwareAcceleration: 'prefer-hardware',
        latencyMode: 'quality',
      };
      const support = await VideoEncoder.isConfigSupported(cfg);
      if (support.supported) return cfg;
      // Retry without hardware preference
      const cfgSoft = { ...cfg, hardwareAcceleration: 'no-preference' };
      const supportSoft = await VideoEncoder.isConfigSupported(cfgSoft);
      if (supportSoft.supported) return cfgSoft;
    } catch (_) {}
  }
  return null;
}

export async function exportReelVideo({ renderer, canvas, fps = 30, onProgress, signal }) {
  const ctx = canvas.getContext('2d', { willReadFrequently: false });
  canvas.width = REEL_W;
  canvas.height = REEL_H;

  if (hasWebCodecs()) {
    // 14 Mbps for 30fps or 18 Mbps for 60fps looks ultra-crisp on satellite imagery
    const bitrate = fps >= 60 ? 18_000_000 : 12_000_000;
    const cfg = await pickSupportedAvcConfig(REEL_W, REEL_H, fps, bitrate);
    if (cfg) {
      return await encodeWithWebCodecs({ renderer, canvas, ctx, cfg, fps, onProgress, signal });
    }
  }

  // Fallback for Firefox / browsers without AVC WebCodecs support
  return await encodeWithMediaRecorder({ renderer, canvas, ctx, fps, onProgress, signal });
}

async function encodeWithWebCodecs({ renderer, canvas, ctx, cfg, fps, onProgress, signal }) {
  const { Muxer, ArrayBufferTarget } = await import('../vendor/mp4-muxer.mjs');
  if (signal?.aborted) {
    throw new DOMException('Cancelled', 'AbortError');
  }
  const totalFrames = Math.ceil(renderer.totalDuration * fps);
  const frameDurationUs = Math.round(1_000_000 / fps);

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: 'avc',
      width: REEL_W,
      height: REEL_H,
    },
    fastStart: 'in-memory',
  });

  let encoderErr = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      encoderErr = err;
    },
  });
  encoder.configure(cfg);

  const tStart = performance.now();
  try {
    for (let i = 0; i < totalFrames; i++) {
      if (signal?.aborted) {
        throw new DOMException('Cancelled', 'AbortError');
      }
      if (encoderErr) throw encoderErr;

      const tSec = i / fps;
      renderer.renderFrame(ctx, tSec);

      const frame = new VideoFrame(canvas, {
        timestamp: i * frameDurationUs,
        duration: frameDurationUs,
      });
      const isKey = i % (fps * 2) === 0;
      encoder.encode(frame, { keyFrame: isKey });
      frame.close();

      // Prevent encoder queue from growing unboundedly (keeps memory super low!)
      while (encoder.encodeQueueSize > 8) {
        if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
        if (encoderErr) throw encoderErr;
        await new Promise((r) => setTimeout(r, 8));
      }

      if (i % 10 === 0 || i === totalFrames - 1) {
        const elapsed = (performance.now() - tStart) / 1000;
        const rate = (i + 1) / Math.max(0.05, elapsed);
        const eta = (totalFrames - i - 1) / Math.max(0.05, rate);
        onProgress?.((i + 1) / totalFrames, i + 1, totalFrames, eta);
        // Yield to browser UI thread so preview stays smooth & Cancel works instantly
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    await encoder.flush();
  } finally {
    if (encoder.state !== 'closed') {
      try { encoder.close(); } catch (_) {}
    }
  }
  muxer.finalize();

  const blob = new Blob([target.buffer], { type: 'video/mp4' });
  return { blob, ext: 'mp4', mime: 'video/mp4', engine: 'WebCodecs H.264' };
}

async function encodeWithMediaRecorder({ renderer, canvas, ctx, fps, onProgress, signal }) {
  const candidates = [
    { mime: 'video/mp4;codecs=avc1', ext: 'mp4' },
    { mime: 'video/mp4', ext: 'mp4' },
    { mime: 'video/webm;codecs=vp9', ext: 'webm' },
    { mime: 'video/webm;codecs=vp8', ext: 'webm' },
    { mime: 'video/webm', ext: 'webm' },
  ];
  const picked =
    candidates.find((c) => {
      try {
        return MediaRecorder.isTypeSupported(c.mime);
      } catch (_) {
        return false;
      }
    }) || { mime: 'video/webm', ext: 'webm' };

  const stream = canvas.captureStream(fps);
  const recorder = new MediaRecorder(stream, {
    mimeType: picked.mime,
    videoBitsPerSecond: 12_000_000,
  });
  const chunks = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const done = new Promise((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: picked.mime }));
    recorder.onerror = (e) => reject(e.error || new Error('MediaRecorder error'));
  });

  recorder.start();
  const totalFrames = Math.ceil(renderer.totalDuration * fps);
  const frameMs = 1000 / fps;
  const tStart = performance.now();

  for (let i = 0; i < totalFrames; i++) {
    if (signal?.aborted) {
      recorder.stop();
      throw new DOMException('Cancelled', 'AbortError');
    }
    const targetTime = tStart + i * frameMs;
    renderer.renderFrame(ctx, i / fps);
    const wait = targetTime + frameMs - performance.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    if (i % 15 === 0 || i === totalFrames - 1) {
      const eta = ((totalFrames - i - 1) * frameMs) / 1000;
      onProgress?.((i + 1) / totalFrames, i + 1, totalFrames, eta);
    }
  }

  recorder.stop();
  const blob = await done;
  return {
    blob,
    ext: picked.ext,
    mime: picked.mime,
    engine: picked.ext === 'mp4' ? 'MediaRecorder MP4' : 'MediaRecorder WebM',
  };
}
