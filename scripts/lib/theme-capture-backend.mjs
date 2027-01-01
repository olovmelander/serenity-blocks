/** A strict lifecycle capture checks the actual renderer on both visits. */
export function parseCaptureBackend(value, perf) {
    if (value === undefined) return null;
    if (value !== 'webgpu' && value !== 'webgl2') {
        throw new Error('--backend must be webgpu or webgl2.');
    }
    if (perf) throw new Error('--backend requires lifecycle validation and cannot be combined with --perf.');
    return value;
}

export function createTargetUrl(config) {
    const url = new URL('/', config.baseUrl);
    if (config.backend === 'webgl2') url.searchParams.set('forceWebGL', '1');
    url.searchParams.set('skipIntro', '1');
    url.searchParams.set('noThemeWarm', '1');
    url.searchParams.set('themeValidation', '1');
    // A fresh profile owns only the starter theme; without this neither the anchor nor the
    // theme under test can be switched to (the collection refuses a locked theme silently).
    url.searchParams.set('unlockAll', '1');
    url.searchParams.set('captureBust', config.runId);
    return url.toString();
}

export function rendererChecks(lifecycle, backend, revision) {
    return ['first', 'second'].map((visit) => {
        const renderer = lifecycle[`${visit}RenderProbe`]?.renderer;
        const passed = renderer?.nodeRenderer === true
            && renderer.engine === `three.js r${revision} webgpu`
            && renderer.webgpu === (backend === 'webgpu')
            && renderer.webgl2 === (backend === 'webgl2')
            && renderer.lost === false
            && renderer.drew === true;
        return {
            id: `${visit}-target-renderer`,
            passed,
            details: { backend, revision, renderer: renderer ?? null },
        };
    });
}
