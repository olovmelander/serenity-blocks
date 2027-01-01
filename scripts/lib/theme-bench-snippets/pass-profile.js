// Pass profiler, run by the bench's evalAfterLoad: GPU ms per render pass per frame, with the
// theme capped at 60 fps. Consume the same r188 timer batches as the fleet instrument.
(async () => {
  const B = window.__BENCH__;
  const app = window.serenityBlocks;
  const th = app.themeManager.activeTheme;
  const r = th.renderer;
  const be = r && r.backend;
  if (!be || !be.isWebGPUBackend) return { error: 'not a webgpu theme renderer' };
  if (!be.device.features.has('timestamp-query')) return { error: 'no timestamp-query' };
  const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
  const labels = new Map();
  const origBegin = be.beginRender.bind(be);
  be.beginRender = (rc) => {
    const key = r.info.render.frameCalls + ':' + rc.id;
    if (!labels.has(key)) {
      const rt = rc.renderTarget;
      const tex = rt && (rt.textures ? rt.textures[0] : rt.texture);
      labels.set(key, {
        cam: rc.camera ? rc.camera.type : null,
        target: rt ? (tex && tex.name) || rt.name || 'rt' : 'canvas',
        size: `${rc.width}x${rc.height}`,
        samples: rc.sampleCount || 1,
        mrt: rt && rt.textures ? rt.textures.length : 1,
        depth: !!rc.depth,
      });
    }
    return origBegin(rc);
  };
  const prevFps = app.settingsManager.get().targetFrameRate;
  app.settingsManager.update({ targetFrameRate: 60 });
  B.allowTimestamps = true;
  const S = window.__THEME_PERF__;
  S.trackTimestampArmed = true;
  S.startLane();
  await sleep(800);
  const sums = new Map();
  const frames = new Set();
  S.onGpuPasses = (passes) => {
    for (const [uid, d] of passes) {
      const m = /^r:(\d+):([^:]+):f(\d+)$/.exec(uid);
      if (!m) continue;
      const lab = labels.get(m[1] + ':' + m[2]);
      const key = lab ? `${lab.target}|${lab.size}|s${lab.samples}|${lab.cam === 'PerspectiveCamera' ? 'scene' : 'quad'}` : 'ctx ' + m[2];
      const f = Number(m[3]);
      frames.add(f);
      const cur = sums.get(key) || { ms: 0, n: 0, frames: new Set() };
      cur.ms += d; cur.n += 1; cur.frames.add(f);
      sums.set(key, cur);
    }
  };
  try {
    await sleep(6000);
  } finally {
    S.onGpuPasses = null;
    S.stopLane();
    S.trackTimestampArmed = false;
    B.allowTimestamps = false;
    be.beginRender = origBegin;
    app.settingsManager.update({ targetFrameRate: prevFps });
  }
  const nFrames = frames.size || 1;
  const rows = [...sums].map(([id, v]) => ({
    pass: id,
    msPerFrame: +(v.ms / nFrames).toFixed(3),
    passesPerFrame: +(v.n / nFrames).toFixed(2),
  })).sort((a, b) => b.msPerFrame - a.msPerFrame);
  const total = rows.reduce((s, x) => s + x.msPerFrame, 0);
  return { theme: th.name, frames: nFrames, totalGpuMs: +total.toFixed(3), rows: rows.slice(0, 30) };
})()
