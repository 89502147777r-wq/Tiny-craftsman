// «Записать видео» (the owner 2026-12-16: «с такой же кнопкой, как было раньше»): the film drawn frame by frame into an mp4 with the
// phone's own encoder (WebCodecs) — each frame exactly 1/60 s however long the phone takes to draw it, 1080×1920, the captions and the
// sun / moon painted in, the sound rendered on the film's clock (AAC). As src/film/recorder.js does for the game's films.
import { Muxer, ArrayBufferTarget } from '../../vendor/mp4-muxer/mp4-muxer.mjs';
import { renderSound, WINDOWS_SOUND } from './sound.js';

export const canRecord = () => typeof VideoEncoder === 'function' && typeof VideoFrame === 'function';

async function videoConfig(w, h, fps) {
  for (const codec of ['avc1.64002A', 'avc1.4D402A', 'avc1.42E02A', 'avc1.640028', 'avc1.4D4028', 'avc1.42001F', 'vp09.00.40.08']) {
    const vp9 = codec.startsWith('vp09'), c = { codec, width: w, height: h, bitrate: 14e6, framerate: fps, latencyMode: 'quality', ...(vp9 ? {} : { avc: { format: 'avc' } }) };
    // (VP9 last: a browser without H.264 still gets a video — e.g. a desktop Chromium; the phones have H.264)
    try { if ((await VideoEncoder.isConfigSupported(c)).supported) return { c, mux: vp9 ? 'vp9' : 'avc' }; } catch { /* next */ }
  }
  return null;
}

// frame(t, ctx2d, W, H): draws the film at t into the 2D context (the 3D picture and what is over it)
export async function record({ frame, onProgress, fps = 60, W = 1080, H = 1920, sound = WINDOWS_SOUND }) {
  const DUR = sound.DUR;
  const vcm = await videoConfig(W, H, fps); if (!vcm) throw new Error('no video encoder'); const vc = vcm.c;
  const out = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(W, H) : Object.assign(document.createElement('canvas'), { width: W, height: H });
  const ctx = out.getContext('2d', { alpha: false });
  const target = new ArrayBufferTarget();
  const RATE = 48000, okA = async (codec) => typeof AudioEncoder === 'function' && !!(await AudioEncoder.isConfigSupported({ codec, sampleRate: RATE, numberOfChannels: 2, bitrate: 192000 }).catch(() => ({}))).supported;
  const ac = (await okA('mp4a.40.2')) ? 'aac' : (await okA('opus')) ? 'opus' : null;
  const mux = new Muxer({ target, fastStart: 'in-memory', firstTimestampBehavior: 'offset', video: { codec: vcm.mux, width: W, height: H, frameRate: fps }, ...(ac ? { audio: { codec: ac, numberOfChannels: 2, sampleRate: RATE } } : {}) });
  let err = null;
  const enc = new VideoEncoder({ output: (c, m) => mux.addVideoChunk(c, m), error: (e) => { err = e; } });
  enc.configure(vc);
  let wake = null; try { wake = await navigator.wakeLock?.request('screen'); } catch { /* not given */ }
  const n = Math.round(DUR * fps), t0 = performance.now();
  try {
    for (let i = 0; i < n; i++) {
      if (err) throw err;
      frame(i / fps, ctx, W, H);
      const vf = new VideoFrame(out, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) });
      enc.encode(vf, { keyFrame: i % (fps * 2) === 0 }); vf.close();
      while (enc.encodeQueueSize > 3) await new Promise((r) => setTimeout(r, 0));
      if (i % 3 === 0) { onProgress?.(i / n, (performance.now() - t0) / 1000); await new Promise((r) => requestAnimationFrame(r)); }
    }
    await enc.flush();
  } finally { enc.close?.(); wake?.release?.().catch(() => {}); }
  if (err) throw err;
  onProgress?.(1, (performance.now() - t0) / 1000, 'sound');
  // the sound: rendered, encoded as AAC (the decoder's config written by us — Safari's AAC encoder gives a wrong one, WebKit bug 302253:
  // the video plays silent — as src/film/recorder.js)
  if (ac) {
    const buf = await renderSound(RATE, sound), L = buf.getChannelData(0), Rc = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L;
    const fi = [96000, 88200, 64000, 48000, 44100].indexOf(RATE), asc = new Uint8Array([(2 << 3) | (fi >> 1), ((fi & 1) << 7) | (2 << 3)]);
    const meta = { decoderConfig: { codec: 'mp4a.40.2', sampleRate: RATE, numberOfChannels: 2, description: asc } }; let first = true, aerr = null;
    const aenc = new AudioEncoder({ output: (c, m) => { if (ac === 'opus') { mux.addAudioChunk(c, m); return; }
      const d = new Uint8Array(c.byteLength); c.copyTo(d); const raw = d.length > 7 && d[0] === 0xff && (d[1] & 0xf6) === 0xf0 ? d.subarray((d[1] & 1) ? 7 : 9) : d;
      mux.addAudioChunkRaw(raw, 'key', c.timestamp, c.duration, first ? meta : undefined); first = false; }, error: (e) => { aerr = e; } });
    aenc.configure({ codec: ac === 'aac' ? 'mp4a.40.2' : 'opus', sampleRate: RATE, numberOfChannels: 2, bitrate: 192000 });
    for (let a = 0; a < L.length; a += RATE) { const len = Math.min(RATE, L.length - a), data = new Float32Array(len * 2); data.set(L.subarray(a, a + len), 0); data.set(Rc.subarray(a, a + len), len);
      const ad = new AudioData({ format: 'f32-planar', sampleRate: RATE, numberOfFrames: len, numberOfChannels: 2, timestamp: Math.round(a * 1e6 / RATE), data }); aenc.encode(ad); ad.close(); }
    await aenc.flush(); aenc.close?.(); if (aerr) console.warn('sound not encoded', aerr);
  }
  mux.finalize();
  return { blob: new Blob([target.buffer], { type: 'video/mp4' }), seconds: DUR, fps, w: W, h: H, sound: !!ac, took: (performance.now() - t0) / 1000 };
}
