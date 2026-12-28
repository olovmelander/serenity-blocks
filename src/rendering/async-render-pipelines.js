// @ts-check
/**
 * Loading-surface async render pipelines (three 0.187.0).
 *
 * WHY: a synchronous `device.createRenderPipeline` compiles on the GPU-process main thread, which
 * also draws the display compositor, so every animation on screen — CSS loading screens included
 * — freezes for the whole compile (a heavy pipeline measured 2.9 s on this machine; the same
 * shader through createRenderPipelineAsync kept the worst frame at 61-91 ms).
 *
 * WHAT: while a session is active, a renderer the session OWNS creates the render pipelines its
 * own live renders request with createRenderPipelineAsync. The descriptor is still built
 * synchronously from the LIVE render state (WebGPUPipelineUtils.js:71-260), so render target,
 * MRT, sample count, call depth and two-pass side are correct by construction — no compileAsync,
 * no target bound across a yield, no MRT-null WGSL. A pipeline still in flight only skips that
 * object's draw (Pipelines.isReady, Renderer.js:3895); the surface is hidden or masked meanwhile.
 * Stays synchronous: PMREM / cube bakes and targets marked `isOneShotBake` (a skipped draw there
 * would bake black, or bake a hole that is kept — exempt below; the build budget leaves them alone too),
 * the final composite quad drawn to the canvas (isFinalComposite: every post effect that is not
 * its own pass is inlined into it, so a heavy grade/vignette chain is one short sync compile),
 * device-level mipmap/transfer passes, compute pipelines (a theme's live renderer.compute();
 * boot surfaces use webgpu-compute-pipeline-async.js) and shader modules.
 *
 * r187 anchors, pinned by tests/unit/async-render-pipelines-contract.test.js:
 *   Pipelines.js:166, :341-343   the live path passes promises = null
 *   Pipelines.js:393-413         pipeline cached + renderObject.pipeline set, THEN
 *                                backend.createRenderPipeline (its sole caller)
 *   WebGPUPipelineUtils.js:260   null → sync create; :291/:342 async create + push into promises
 *   WebGPUPipelineUtils.js:303   the validation scope is popped before the compile is awaited
 *                                (r186 held it open across the compile: the repair in track())
 *   Pipelines.js:265-276 + Renderer.js:4098  pending pipeline → draw skipped
 *   WebGPUBackend.js:2249        pipelineData.error → never drawn (see the repair in track())
 *   PMREMGenerator.js:562        PMREM targets are CubeRenderTargets (the CubeUV atlas is gone)
 *
 * Rollback: ?themeWarmAsync=0 (or localStorage serenity.themeWarmAsync=0).
 *
 * COVERED COMPOSITE (optional, `asyncCompositeWhileCovered`): the final composite stays synchronous
 * so that a frame somebody sees always composites. Behind a cover that waits for the session to
 * settle before it lifts (Odyssey's entry gate) nobody sees the theme's frames, and the composite
 * was the one pipeline every entry still compiled on the GPU process's main thread: 54-104 ms in
 * which the gate in front stood still (audit 2026-12-09). Such a session creates it async too.
 * The cover's owner calls uncoverComposite() as the cover starts to lift: composites are synchronous
 * again from then on, and one still compiling is created at once, synchronously, as it always was
 * (WebGPUPipelineUtils fills the pipeline's slot before a call with promises = null returns; the
 * async twin replaces it when it lands), so the cover never lifts onto a frame with nothing on it.
 *
 * BUILD BUDGET (optional, `buildBudgetMs`): the pipelines compile async, but the node build that
 * precedes them (TSL graph → WGSL, NodeBuilder) runs on the main thread in the render call that
 * first meets each object. A theme's first frame (or its own warm render inside createScene) builds
 * every material at once: 0.3-2.4 s of main thread in the forest family (switch profiles,
 * 2026-10-14). With a budget, an owned renderer builds new render objects only until the frame's
 * budget is spent; the rest are skipped and built on later frames, as a pending pipeline is. Only a
 * HIDDEN build may use it (the in-play switch builds the incoming theme behind the playing one).
 * Anchors, pinned by the same contract test:
 *   Renderer.js:2077   _renderScene sets _handleObjectFunction = this._renderObjectDirect per render
 *   Renderer.js:4056   _renderObjectDirect starts with this._objects.get(object, material, scene,
 *                      camera, lightsNode, this._currentRenderContext, clippingContext, passId)
 *   RenderObjects.js:102-116  chain keys [object, material, renderContext, lightsNode] per passId,
 *                      and the source material fifth while an override pass draws
 *                      (Renderer._currentSourceMaterial): see chainKeysOf()
 * A build can draw other objects inside it: a post chain's quad runs its pass nodes' updateBefore
 * (Renderer.js:3858, Nodes.updateBefore), which render the scene through the same handler. Those
 * inner builds see the time the open outer build has spent, so a theme's first frame cannot build
 * its whole scene inside the quad's one charge (verdant-hills: 470 ms in one task, 2026-10-15).
 * The budget is spent per TASK (a frame's callback, a createScene run): it opens at the task's first
 * new build and closes at the next macrotask. It was a 14 ms wall-clock window, which a long frame
 * refilled from its own length: each build over 14 ms reopened it for the next, so a frame of heavy
 * materials never deferred one (koi-pond: 375 ms, rainbow-terraces: 213 ms in one frame, 2026-10-16).
 */
const sessions = new Set();
const inFlightByTheme = new WeakMap();
let patched = null; // { proto, original, wrapped }
let protoPromise = null;
let protoResolved = null;
let preloadGeneration = 0; // bumped by the test reset: a preload still in flight must not land after it
let rendererProtoResolved = null; // Renderer.prototype, for the build budget
let budgetPatched = null; // { proto, original, wrapped }
/** The outermost budgeted build in progress: how deep the builds nest, and when it began. */
let chargeDepth = 0;
let chargeStart = 0;
const budgetSessions = new Set();
/** Run `fn` at the next macrotask: the end of the task now running (a budget window's close). */
const afterThisTask = (fn) => { setTimeout(fn, 0); };
const diagnostics = { unownedSyncDuringSession: 0 };
// Set while one of our wrappers runs: a copy of ours left inside a foreign wrapper chain (see
// uninstallIfIdle) is then a pure pass-through instead of counting every create twice.
let inWrapper = false;

/**
 * Resolve the WebGPUBackend prototype once (the app has usually loaded 'three/webgpu' already).
 * @param {() => Promise<any>} [loader]
 * @returns {Promise<any>}
 */
export function preloadAsyncRenderPipelines(loader = () => import('three/webgpu')) {
    if (!protoPromise) {
        const generation = preloadGeneration;
        protoPromise = Promise.resolve()
            .then(loader)
            .then((m) => {
                const proto = m?.WebGPUBackend?.prototype ?? null;
                if (generation === preloadGeneration) {
                    protoResolved = proto;
                    rendererProtoResolved = rendererPrototypeOf(m);
                }
                return proto;
            })
            .catch(() => {
                if (generation === preloadGeneration) protoResolved = null;
                return null;
            });
    }
    return protoPromise;
}

/**
 * True once the backend prototype has resolved, i.e. a session can start (synchronously).
 * @returns {boolean}
 */
export function isAsyncRenderPipelinesReady() {
    return protoResolved !== null;
}

/**
 * One-shot bake targets must keep synchronous creation: a skipped draw would cache black. Three's
 * own (cube targets, PMREM) are recognised; a theme's own bake that is drawn once and kept (Spring's
 * impostor atlas of its woods) opts in with `renderTarget.isOneShotBake = true`.
 * @param {any} rt
 * @returns {boolean}
 */
export function isOneShotRenderTarget(rt) {
    if (!rt) return false;
    if (rt.isCubeRenderTarget === true || rt.isOneShotBake === true) return true;
    const tex = rt.texture;
    if (!tex) return false;
    if (tex.isPMREMTexture === true) return true;
    return typeof tex.name === 'string' && tex.name.startsWith('PMREM');
}

/**
 * The full-screen quad a post chain draws to the CANVAS (RenderPipeline's output quad). While it
 * is pending the whole frame is black, and it is requested after every scene object of that
 * frame, so on the async queue it lands last (a heavy theme's composite resolved ~13 s after
 * entry, black until then). It is a tiny shader: create it synchronously so the frame always
 * composites and the scene streams in behind it.
 * @param {any} renderObject
 * @returns {boolean}
 */
export function isFinalComposite(renderObject) {
    return renderObject?.object?.isQuadMesh === true && !renderObject?.context?.renderTarget;
}

/**
 * @param {any} backend
 * @returns {boolean}
 */
export function isAsyncPipelineBackend(backend) {
    return patched !== null && backend != null && Object.prototype.isPrototypeOf.call(patched.proto, backend);
}

function sessionFor(backend) {
    const renderer = backend?.renderer; // Backend.js:91
    if (!renderer) return null;
    // Newest first: a loading surface armed on a theme whose retained prewarm session has not
    // ended yet must see that theme's creates, or it reads "quiet" while they are in flight.
    const list = [...sessions];
    for (let i = list.length - 1; i >= 0; i -= 1) {
        if (list[i].active && list[i].owns(renderer)) return list[i];
    }
    return null;
}

function install(proto) {
    if (patched) return patched.proto === proto;
    const original = proto?.createRenderPipeline;
    if (typeof original !== 'function') return false;
    const wrapped = function serenityAsyncCreateRenderPipeline(renderObject, promises) {
        if (inWrapper || sessions.size === 0) return original.call(this, renderObject, promises ?? null);
        inWrapper = true;
        try {
            return createForSession(this, original, renderObject, promises);
        } finally {
            inWrapper = false;
        }
    };
    proto.createRenderPipeline = wrapped;
    patched = { proto, original, wrapped };
    return true;
}

function createForSession(backend, original, renderObject, promises) {
    const pipelineData = () => (renderObject.pipeline ? backend.get(renderObject.pipeline) : null);
    if (promises != null) {
        // A compileAsync drain is already async: leave it untouched, but COUNT its pipelines
        // for an owned renderer so "quiet" means the theme's own compileAsync work (e.g. a
        // prewarmScene of its whole scene) has landed too, not just the live-path requests.
        const owner = sessionFor(backend);
        const before = promises.length;
        const result = original.call(backend, renderObject, promises);
        if (owner) owner.track(promises.slice(before), pipelineData());
        return result;
    }
    const s = sessionFor(backend);
    if (s === null) {
        diagnostics.unownedSyncDuringSession += 1;
        return original.call(backend, renderObject, null);
    }
    // The final composite is created synchronously so a visible frame always composites; a theme
    // still built hidden (an in-play switch's incoming theme) has no frame anyone sees, and its
    // composite inlines its whole post chain: Neon District's took 356 ms on the GPU process's main
    // thread, which draws the display too (a 380 ms freeze of the outgoing theme and the board).
    // Nor has a theme behind a cover that waits for it (see COVERED COMPOSITE above).
    const covered = s.compositeCovered === true;
    const compositeAsync = covered || (s.asyncCompositeWhileHidden && s.theme?._prewarmHidden === true);
    const oneShot = isOneShotRenderTarget(renderObject?.context?.renderTarget);
    const composite = !oneShot && isFinalComposite(renderObject);
    // A session for a post chain's quads alone: a scene object's first draw stays whole (its
    // pipeline and its uploads in the frame that meets it), which is what a warm frame is for.
    const leftSync = s.quadsOnly === true && renderObject?.object?.isQuadMesh !== true;
    if (oneShot || leftSync || (composite && !compositeAsync)) {
        s.stats.syncExempt += 1;
        return original.call(backend, renderObject, null);
    }
    const sink = [];
    original.call(backend, renderObject, sink); // → createRenderPipelineAsync, descriptor from live state
    s.track(sink, pipelineData());
    if (composite && covered) s.holdComposite(backend, original, renderObject, sink);
    return undefined;
}

/** The Renderer prototype a module exports, or null (a module mock may throw on a missing export). */
function rendererPrototypeOf(m) {
    try {
        return m?.Renderer?.prototype ?? null;
    } catch {
        return null;
    }
}

function budgetSessionFor(renderer) {
    // The newest matching session. Called for EVERY draw of every renderer while a session is
    // open (the map's lasts the whole visit, level play included): no array copy per call.
    let found = null;
    budgetSessions.forEach((session) => {
        if (session.active && session.owns(renderer)) found = session;
    });
    return found;
}

/**
 * Opt-in build trace for the theme bench (`window.__serenityBuildTrace = []` before the game loads):
 * one entry per first-time render-object build while a budget session is open, with how the budget
 * treated it (charged, deferred, or exempt: a canvas draw, a one-shot target, a warm render with
 * the budget suspended), its own duration, how deep it sat inside another build, and what it was.
 * Off (no array) it costs one global read per budgeted call.
 */
function traceBuild(renderer, args, kind, ms, depth) {
    const trace = globalThis.__serenityBuildTrace;
    if (!Array.isArray(trace) || trace.length >= 20000) return;
    const [object, material] = args;
    const rt = renderer._renderTarget;
    trace.push({
        t: Math.round(performance.now()),
        kind,
        ms: Math.round(ms * 10) / 10,
        depth,
        object: object?.name || object?.type || '?',
        material: material?.name || material?.type || '?',
        target: rt ? (rt.texture?.name || `rt ${rt.width}x${rt.height}${rt.samples ? ` s${rt.samples}` : ''}`) : 'canvas',
    });
}

/**
 * The key RenderObjects files this draw's render object under: [object, material, renderContext,
 * lightsNode], and from r187 the source material too while an override pass draws (a shadow map,
 * `scene.overrideMaterial`: Renderer.renderObject sets `_currentSourceMaterial`). ChainMap keeps
 * keys of each length in a map of their own, so a four-key lookup never finds a five-key entry:
 * every shadow draw would read as a new build on every frame.
 */
function chainKeysOf(renderer, object, material, lightsNode) {
    const keys = [object, material, renderer._currentRenderContext, lightsNode];
    const source = renderer._currentSourceMaterial;
    if (source !== undefined && source !== null) keys.push(source);
    return keys;
}

/** Whether this draw would build a render object the renderer has not built yet. */
function isNewRenderObject(renderer, args) {
    const [object, material, , , lightsNode, , , passId] = args;
    const chainMap = renderer._objects?.getChainMap?.(passId);
    return Boolean(chainMap) && chainMap.get(chainKeysOf(renderer, object, material, lightsNode)) === undefined;
}

/** A first-time build the budget does not charge, timed for the trace. */

function tracedExempt(renderer, original, args, kind) {
    if (!isNewRenderObject(renderer, args)) return original.apply(renderer, args);
    const t0 = performance.now();
    try {
        return original.apply(renderer, args);
    } finally {
        traceBuild(renderer, args, kind, performance.now() - t0, chargeDepth);
    }
}

// ── Sliced builds (three r187) ─────────────────────────────────────────────────────────────────
//
// The budget defers builds beyond a frame's share, but a task's FIRST build always runs, whole, in
// the frame that meets it: one large material is a freeze no budget splits (Neon Quarter, Murmuration,
// Verdant Hills, Thermal Bloom kept 75-110 ms switch freezes on r187, 2026-10-31). three r187 builds a
// render object's nodes asynchronously, yielding after each shader stage of each build stage
// (NodeManager.getForRender(renderObject, yieldFn) -> NodeBuilder.buildAsync). With `sliceBuilds` a
// hidden build never builds a new render object inside a frame: the draw creates the render object
// (cache keys only), queues it and is skipped, as a deferred build is; the queue builds it between
// frames, a shader stage at a time, with the render state it was met under applied for each slice and
// the live state put back before each yield. A later frame finds it built and draws it. r186 has no
// async render build: nothing is sliced there.

/** Slices share a task until this much of it is spent; the next waits for a frame. */
const SLICE_TASK_MS = 6;
/**
 * First draws of sliced objects let through per task. A first draw uploads the object's textures
 * and generates their mips (on the GPU process: three's mipmap pipelines are created synchronously).
 * Slices finish many objects at once; all drawn in one frame, Forest's uploads stalled the GPU
 * process for 150 ms (2026-10-31). A few a frame spreads them as the budget spread its builds (two
 * held Forest at 59 ms but a return switch took 0.1 s longer; four, with the mipmap pipelines warmed
 * by mipmap-pipeline-warm.js, is the shipped value: see the upgrade record).
 */
export const SLICED_FIRST_DRAWS_PER_TASK = 4;
/** Render objects whose sliced build is queued or running (drawn only once built). */
const slicing = new WeakSet();
/** Sliced objects already built, waiting for their first draw (see SLICED_FIRST_DRAWS_PER_TASK). */
const slicedReady = new WeakSet();
/** renderer -> { queue, running } */
const sliceQueues = new WeakMap();

/** @param {any} renderer */
export function canSliceBuilds(renderer) {
    return typeof renderer?._beginPreCompile === 'function' && typeof renderer?._nodes?.getForRender === 'function';
}

/** What a node build reads off the renderer. @param {any} renderer */
function renderStateOf(renderer) {
    return {
        renderTarget: renderer._renderTarget,
        activeCubeFace: renderer._activeCubeFace,
        activeMipmapLevel: renderer._activeMipmapLevel,
        mrt: renderer._mrt,
        contextNode: renderer.contextNode,
        renderContext: renderer._currentRenderContext,
        toneMapping: renderer.toneMapping,
        outputColorSpace: renderer.outputColorSpace,
    };
}

/** @param {any} renderer @param {ReturnType<typeof renderStateOf>} state */
function applyRenderState(renderer, state) {
    renderer.setRenderTarget(state.renderTarget, state.activeCubeFace, state.activeMipmapLevel);
    renderer.setMRT(state.mrt);
    renderer.contextNode = state.contextNode;
    renderer._currentRenderContext = state.renderContext;
    renderer.toneMapping = state.toneMapping;
    renderer.outputColorSpace = state.outputColorSpace;
}

/** Resolves in this task while it is short, else after the next frame. @param {{t: number}} clock */
function nextSlice(clock) {
    if (performance.now() - clock.t < SLICE_TASK_MS) return Promise.resolve();
    return new Promise((resolve) => {
        const go = () => setTimeout(() => {
            clock.t = performance.now(); // eslint-disable-line no-param-reassign
            resolve();
        }, 0);
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(go);
        else go();
    });
}

/**
 * Build one queued render object a slice at a time. Resolves when it is built, or as soon as its
 * session ends (its frames then build what is left as they always did).
 */
async function buildSliced(renderer, job, clock) {
    let live = null;
    const enter = () => {
        live = renderStateOf(renderer);
        applyRenderState(renderer, job.state);
    };
    const leave = () => {
        if (live === null) return;
        applyRenderState(renderer, live);
        live = null;
    };
    const yieldFn = async () => {
        leave();
        await nextSlice(clock);
        if (!job.session.active) await new Promise(() => {}); // abandoned: never resumes
        enter();
    };
    await nextSlice(clock); // never in the frame that met it
    if (!job.session.active) return;
    enter();
    let built;
    try {
        built = renderer._nodes.getForRender(job.renderObject, yieldFn);
    } catch {
        job.session.sliceFailed += 1; // eslint-disable-line no-param-reassign
    } finally {
        leave(); // a build that finished at once, or one now waiting in yieldFn (already left)
    }
    if (!built || typeof built.then !== 'function') return;
    try {
        await Promise.race([built, job.session.ended]);
    } catch {
        job.session.sliceFailed += 1; // eslint-disable-line no-param-reassign
    } finally {
        leave(); // the last slice applied the state again before the build returned
    }
}

async function runSliceQueue(renderer) {
    const q = sliceQueues.get(renderer);
    if (!q || q.running) return;
    q.running = true;
    // Started from inside the frame that met the first object: the first slice waits for a frame.
    const clock = { t: -Infinity };
    try {
        while (q.queue.length > 0) {
            const job = q.queue.shift();
            if (job.session.active) {
                await buildSliced(renderer, job, clock); // eslint-disable-line no-await-in-loop
            }
            if (job.session.active) {
                job.session.slicedBuilt += 1; // eslint-disable-line no-param-reassign
                slicedReady.add(job.renderObject); // drawn when a frame has room for it
            } else {
                slicing.delete(job.renderObject);
            }
        }
    } finally {
        q.running = false;
    }
}

function queueSlice(renderer, job) {
    let q = sliceQueues.get(renderer);
    if (!q) {
        q = { queue: [], running: false };
        sliceQueues.set(renderer, q);
    }
    q.queue.push(job);
    if (!q.running) runSliceQueue(renderer);
}

function installBuildBudget(proto) {
    if (budgetPatched) return budgetPatched.proto === proto;
    const original = proto?._renderObjectDirect;
    if (typeof original !== 'function') return false;
    // (object, material, scene, camera, lightsNode, group, clippingContext, passId)
    const wrapped = function serenityBudgetedRenderObjectDirect(...args) {
        const s = budgetSessions.size === 0 ? null : budgetSessionFor(this);
        if (s === null || isOneShotRenderTarget(this._renderTarget) || s.budgetSuspended > 0
            || (s.exemptCanvasDraws && !this._renderTarget) || s.exemptObjects?.has(args[0]) === true) {
            // A warm frame's parked drawables: count the ones built (withBuildBudgetExemptFor).
            if (s !== null && s.exemptObjects?.has(args[0]) === true && isNewRenderObject(this, args)) s.exemptBuilds += 1;
            if (s === null || !Array.isArray(globalThis.__serenityBuildTrace)) return original.apply(this, args);
            let kind = 'exempt:canvas';
            if (s.budgetSuspended > 0 || s.exemptObjects?.has(args[0]) === true) kind = 'exempt:warm';
            else if (isOneShotRenderTarget(this._renderTarget)) kind = 'exempt:one-shot';
            return tracedExempt(this, original, args, kind);
        }
        // A render object this renderer already built costs a cache lookup: never budgeted.
        const [object, material, scene, camera, lightsNode, group, clippingContext, passId] = args;
        const chainMap = this._objects?.getChainMap?.(passId);
        const existing = chainMap ? chainMap.get(chainKeysOf(this, object, material, lightsNode)) : null;
        if (existing !== undefined && existing !== null && slicing.has(existing)) {
            if (slicedReady.has(existing) && s.takeFirstDraw()) {
                // Built between frames: its first draw (bindings, texture uploads) now.
                slicing.delete(existing);
                slicedReady.delete(existing);
                return original.apply(this, args);
            }
            // Its sliced build is still running, or this frame's first draws are spent: not drawn
            // yet, like a deferred build.
            s.deferBuild();
            return undefined;
        }
        if (!chainMap || existing !== undefined) {
            return original.apply(this, args);
        }
        if (s.sliceBuilds && canSliceBuilds(this) && (this._currentSourceMaterial ?? null) === null) {
            // (Override passes, the shadow maps, keep the budget: their draw sets the override.)
            const context = this._currentRenderContext;
            const renderObject = this._objects.get(object, material, scene, camera, lightsNode, context, clippingContext, passId);
            renderObject.drawRange = object.geometry?.drawRange;
            renderObject.group = group;
            slicing.add(renderObject);
            queueSlice(this, { renderObject, state: renderStateOf(this), session: s });
            s.slicedBuilds += 1;
            s.deferBuild();
            traceBuild(this, args, 'sliced', 0, chargeDepth);
            return undefined;
        }
        const t0 = performance.now();
        if (!s.chargeable(chargeDepth > 0 ? t0 - chargeStart : 0)) {
            s.deferBuild();
            traceBuild(this, args, 'deferred', 0, chargeDepth);
            return undefined;
        }
        if (chargeDepth === 0) chargeStart = t0;
        chargeDepth += 1;
        try {
            return original.apply(this, args);
        } finally {
            // Only the outermost build is charged: its time holds the builds nested in it.
            chargeDepth -= 1;
            traceBuild(this, args, 'charged', performance.now() - t0, chargeDepth);
            if (chargeDepth === 0) s.chargeBuild(performance.now() - chargeStart);
        }
    };
    proto._renderObjectDirect = wrapped;
    budgetPatched = { proto, original, wrapped };
    return true;
}

function uninstallBudgetIfIdle() {
    if (!budgetPatched || budgetSessions.size > 0) return;
    if (budgetPatched.proto._renderObjectDirect === budgetPatched.wrapped) {
        budgetPatched.proto._renderObjectDirect = budgetPatched.original;
    }
    budgetPatched = null;
}

function uninstallIfIdle() {
    if (!patched || sessions.size > 0) return;
    // If someone wrapped over us, leave ours in place: with no session it is a pass-through.
    if (patched.proto.createRenderPipeline === patched.wrapped) {
        patched.proto.createRenderPipeline = patched.original;
    }
    patched = null;
}

/**
 * Start a session for `theme` (anything with `name` and `renderer`). Synchronous: returns null
 * unless preloadAsyncRenderPipelines() has resolved, so callers keep their await structure.
 * @param {any} theme
 * @param {{label?: string, backendProto?: any, buildBudgetMs?: number, rendererProto?: any,
 *   exemptCanvasDraws?: boolean, asyncCompositeWhileHidden?: boolean, asyncCompositeWhileCovered?: boolean,
 *   sliceBuilds?: boolean, quadsOnly?: boolean}} [options]
 *   buildBudgetMs: per-frame budget for first-time render-object builds (see BUILD BUDGET above);
 *   0 (the default) builds everything as it is met
 *   exemptCanvasDraws: never defer a draw into the canvas itself (the final composite of a VISIBLE
 *   renderer: a deferred one is a frame with nothing on it). Budgeting stays on everything drawn
 *   into a render target — a post chain's scene pass. For a live surface (Odyssey's map).
 *   asyncCompositeWhileHidden: create the final composite's pipeline async too while the theme is
 *   still hidden (`theme._prewarmHidden`): for a build revealed only once it is quiet (the in-play
 *   switch). Once revealed, the composite is synchronous again.
 *   asyncCompositeWhileCovered: create the final composite's pipeline async too until the owner
 *   calls uncoverComposite(): for a theme behind a cover that waits for the session to settle
 *   before it lifts (see COVERED COMPOSITE above).
 *   sliceBuilds: with the build budget, build every new render object between frames, a shader
 *   stage at a time (three r187; see "Sliced builds"): for a build nobody sees until it is quiet.
 *   quadsOnly: create only a post chain's full-screen quads async (its passes and, with
 *   asyncCompositeWhileCovered, its composite); every other pipeline is created synchronously as
 *   without a session. For warm frames behind a cover (Odyssey's map as it loads).
 */
export function beginAsyncRenderPipelines(theme, {
    label = theme?.name ?? 'theme',
    backendProto = protoResolved,
    buildBudgetMs = 0,
    rendererProto = rendererProtoResolved,
    exemptCanvasDraws = false,
    asyncCompositeWhileHidden = false,
    asyncCompositeWhileCovered = false,
    sliceBuilds = false,
    quadsOnly = false,
} = {}) {
    if (!theme || !backendProto || !install(backendProto)) return null;
    const stats = {
        async: 0, syncExempt: 0, failed: 0, errorScopeRepaired: 0, maxInFlight: 0,
    };
    // The budget window: open from a task's first new build until the next macrotask.
    let budgetWindowOpen = false;
    let budgetSpent = 0;
    const adopted = new WeakSet();
    /** Composites created async behind a cover, until each lands (see uncoverComposite). */
    const heldComposites = [];
    const engagedListeners = [];
    // Both an outgoing cover and a new entry can be waiting on this session.
    const settlingFrames = new Set();
    let lastFrameStamp = null;
    const bump = (d) => {
        const n = Math.max(0, (inFlightByTheme.get(theme) ?? 0) + d);
        inFlightByTheme.set(theme, n);
        theme.asyncPipelinesInFlight = n;
        return n;
    };
    /** @type {(value?: unknown) => void} */
    let resolveEnded = () => {};
    let firstDrawWindowOpen = false;
    let firstDrawsInWindow = 0;
    const ended = new Promise((resolve) => { resolveEnded = resolve; });
    const session = {
        label,
        theme,
        stats,
        active: true,
        frame: 0,
        lastCreateFrame: -1,
        lastDeferFrame: -1,
        /** performance.now() of the session's start, its last pipeline created and its last build deferred. */
        startedAt: performance.now(),
        lastCreateAt: -Infinity,
        lastDeferAt: -Infinity,
        buildBudgetMs: 0,
        exemptCanvasDraws: exemptCanvasDraws === true,
        asyncCompositeWhileHidden: asyncCompositeWhileHidden === true,
        /** While true the final composite is created async: a cover that waits for it is up. */
        compositeCovered: asyncCompositeWhileCovered === true,
        /** Only full-screen quads are created async; everything else as without a session. */
        quadsOnly: quadsOnly === true,
        /** Composites created async behind the cover, and how many the lifting cover made sync. */
        compositesAsync: 0,
        compositesForcedSync: 0,
        holdComposite(backend, original, renderObject, sink) {
            const held = {
                backend, original, renderObject, landed: false,
            };
            heldComposites.push(held);
            session.compositesAsync += 1;
            Promise.allSettled(sink).then(() => {
                held.landed = true;
                const at = heldComposites.indexOf(held);
                if (at >= 0) heldComposites.splice(at, 1);
            });
        },
        /**
         * The cover is about to lift: composites are synchronous again, and one still compiling is
         * created now, synchronously, so the first frame anyone sees composites.
         * @returns {number} how many were created synchronously
         */
        uncoverComposite() {
            session.compositeCovered = false;
            let forced = 0;
            for (const held of heldComposites.splice(0)) {
                if (held.landed || !session.active) continue;
                try {
                    const pipeline = held.renderObject?.pipeline;
                    const data = pipeline ? held.backend.get(pipeline) : null;
                    if (!data || data.pipeline) continue; // disposed, or landed this turn
                    held.original.call(held.backend, held.renderObject, null);
                    forced += 1;
                } catch {
                    // the async create is still in flight: the composite draws when it lands
                }
            }
            session.compositesForcedSync += forced;
            return forced;
        },
        /** Build new render objects between frames (with the budget; see "Sliced builds"). */
        sliceBuilds: false,
        /** Render objects queued for a sliced build, and how many of them finished. */
        slicedBuilds: 0,
        slicedBuilt: 0,
        sliceFailed: 0,
        /** Resolves when the session ends: a sliced build still running is let go then. */
        ended,
        /** Objects built whatever the budget says (see withBuildBudgetExemptFor), or null. */
        exemptObjects: null,
        /** How many of them were built (a warm frame reads it to know it reached them). */
        exemptBuilds: 0,
        /** While above 0, this session's renderer builds everything it meets (see withoutBudget). */
        budgetSuspended: 0,
        /**
         * Run `fn` with the build budget off: a render whose purpose is to build (an offscreen warm)
         * must not leave its objects for later.
         * @template T @param {() => T} fn @returns {T}
         */
        withoutBudget(fn) {
            session.budgetSuspended += 1;
            try { return fn(); } finally { session.budgetSuspended -= 1; }
        },
        /** Render-object builds the budget deferred to a later frame, and ms spent building. */
        deferredBuilds: 0,
        buildMs: 0,
        /**
         * Whether a new render object may be built now (this task's budget has room). `open` is the
         * time an outer build still in progress has spent (not charged until it returns). A task's
         * first build always may: the budget defers the ones after it.
         */
        chargeable(open = 0) {
            if (!budgetWindowOpen) {
                budgetWindowOpen = true;
                budgetSpent = 0;
                afterThisTask(() => { budgetWindowOpen = false; });
            }
            return budgetSpent + open < session.buildBudgetMs;
        },
        chargeBuild(ms) {
            budgetSpent += ms;
            session.buildMs += ms;
        },
        /** Whether this task may give one more sliced object its first draw. */
        takeFirstDraw() {
            if (!firstDrawWindowOpen) {
                firstDrawWindowOpen = true;
                firstDrawsInWindow = 0;
                afterThisTask(() => { firstDrawWindowOpen = false; });
            }
            if (firstDrawsInWindow >= SLICED_FIRST_DRAWS_PER_TASK) return false;
            firstDrawsInWindow += 1;
            return true;
        },
        deferBuild() {
            session.deferredBuilds += 1;
            session.lastDeferFrame = session.frame;
            session.lastDeferAt = performance.now();
        },
        get engaged() { return stats.async > 0; },
        /** Run `fn` once, when this session first creates a pipeline async (now if it has). */
        onEngaged(fn) {
            if (stats.async > 0) queueMicrotask(fn);
            else engagedListeners.push(fn);
        },
        // Shared per theme: a prewarm tail still counts for a later loading session.
        get inFlight() { return inFlightByTheme.get(theme) ?? 0; },
        adopt(r) { if (r) adopted.add(r); },
        owns(r) {
            if (!r) return false;
            if (r === theme.renderer || adopted.has(r)) return true;
            const canvas = r.domElement;
            if (!canvas || typeof document === 'undefined' || !theme.name) return false;
            const container = document.getElementById(`${theme.name}-theme`);
            return Boolean(container && container.contains(canvas));
        },
        track(sink, pipelineData) {
            for (const p of sink) {
                stats.async += 1;
                stats.maxInFlight = Math.max(stats.maxInFlight, bump(1));
                session.lastCreateFrame = session.frame;
                session.lastCreateAt = performance.now();
                // three's own promise always resolves (finally → resolve), but a compileAsync
                // array can carry other code's promises: a rejection must still land, or the
                // theme reads busy forever.
                Promise.resolve(p).then(() => {
                    bump(-1);
                    if (pipelineData?.error !== true) return;
                    if (pipelineData.pipeline) {
                        // Resolved ⇒ valid: async creation rejects on its OWN validation failure.
                        // The scope held open across the compile caught OTHER GPU work's error;
                        // undo the misattribution, or draw() would hide this object forever.
                        pipelineData.error = false;
                        stats.errorScopeRepaired += 1;
                        // eslint-disable-next-line no-console
                        console.warn(`[async-render-pipelines] ${label}: a validation error from other GPU work `
                            + 'landed in an async pipeline\'s scope; pipeline kept drawable (see the error above).');
                    } else {
                        stats.failed += 1;
                    }
                }, () => {
                    bump(-1);
                    stats.failed += 1;
                });
            }
            if (stats.async > 0 && engagedListeners.length > 0) {
                engagedListeners.splice(0).forEach((fn) => queueMicrotask(fn));
            }
        },
        /**
         * Advance the session's frame clock. Pass the rAF timestamp so concurrent settle()
         * callers (a deferred release overlapping a re-entry) count one frame per frame.
         * @param {number} [stamp]
         */
        noteFrame(stamp) {
            if (stamp !== undefined && stamp === lastFrameStamp) return;
            lastFrameStamp = stamp ?? null;
            session.frame += 1;
        },
        /**
         * Quiet by the clock: nothing in flight, and no pipeline created or build deferred for
         * `quietMs` and at least `minFrames` frames. A count of frames alone waited four times as
         * long on a 60 Hz display as on a 240 Hz one (theme-manager's reveal, 2026-10-31).
         * @param {number} quietMs @param {number} [minFrames]
         */
        isQuietFor(quietMs, minFrames = 3) {
            if (session.inFlight > 0) return false;
            const now = performance.now();
            if (session.lastDeferFrame >= 0
                && (session.frame - session.lastDeferFrame < minFrames || now - session.lastDeferAt < quietMs)) return false;
            if (session.lastCreateFrame < 0) return session.frame >= minFrames && now - session.startedAt >= quietMs;
            return session.frame - session.lastCreateFrame >= minFrames && now - session.lastCreateAt >= quietMs;
        },
        isQuiet(quietFrames = 12) {
            if (session.inFlight > 0) return false;
            // A build deferred by the budget is work still to come.
            if (session.lastDeferFrame >= 0 && session.frame - session.lastDeferFrame < quietFrames) return false;
            const since = session.lastCreateFrame < 0 ? session.frame : session.frame - session.lastCreateFrame;
            return since >= quietFrames;
        },
        async settle({ maxMs: requestedMaxMs = 5000, quietFrames = 6, quietMs = Infinity } = {}) {
            const maxMs = Number.isFinite(requestedMaxMs) ? Math.max(0, requestedMaxMs) : 5000;
            const t0 = performance.now();
            while (session.active && performance.now() - t0 < maxMs) {
                const budget = Math.max(0, maxMs - (performance.now() - t0));
                const hasRaf = typeof requestAnimationFrame === 'function';
                // eslint-disable-next-line no-await-in-loop
                const stamp = await new Promise((resolve) => {
                    // rAF stops in a hidden/minimised window: the timer keeps the bound real.
                    let timer;
                    let frameId;
                    const finish = (timestamp) => {
                        if (!settlingFrames.delete(finish)) return;
                        clearTimeout(timer);
                        if (timestamp === undefined && frameId != null && typeof cancelAnimationFrame === 'function') {
                            cancelAnimationFrame(frameId);
                        }
                        resolve(timestamp);
                    };
                    settlingFrames.add(finish);
                    timer = setTimeout(() => finish(undefined), hasRaf ? Math.ceil(budget) : 16);
                    if (hasRaf) frameId = requestAnimationFrame(finish);
                });
                if (!session.active) return true;
                // The timer only bounds the wait: it is not a presented frame (with rAF around).
                if (!hasRaf || stamp !== undefined) session.noteFrame(stamp);
                if (session.isQuiet(quietFrames)) return true;
                // Slow lobby entry can exhaust the whole wait on a fully compiled scene.
                // Keep the frame floor, including after any new build or deferral.
                if (Number.isFinite(quietMs) && stamp !== undefined && session.isQuietFor(quietMs)) return true;
            }
            return !session.active || session.isQuiet(quietFrames);
        },
        end() {
            if (session.active) {
                session.active = false;
                settlingFrames.forEach((finish) => finish(undefined));
                heldComposites.length = 0;
                resolveEnded();
                sessions.delete(session);
                budgetSessions.delete(session);
                uninstallIfIdle();
                uninstallBudgetIfIdle();
            }
            return { ...stats, inFlight: session.inFlight };
        },
    };
    sessions.add(session);
    if (buildBudgetMs > 0 && rendererProto && installBuildBudget(rendererProto)) {
        session.buildBudgetMs = buildBudgetMs;
        session.sliceBuilds = sliceBuilds === true;
        budgetSessions.add(session);
    }
    return session;
}

/**
 * Let an active session for `theme` claim a renderer created before `theme.renderer` is set.
 * @param {any} theme
 * @param {any} renderer
 */
/**
 * Run `fn` with the build budget off for `renderer`'s open session, if it has one: a warm frame
 * whose purpose is to build (warm-hidden-drawables.js) must not leave its objects for later. Without
 * a session (a start that is not an in-play switch) it just runs `fn`.
 * @template T
 * @param {any} renderer
 * @param {() => T} fn
 * @returns {T}
 */
export function withoutBuildBudget(renderer, fn) {
    const session = renderer && budgetSessions.size > 0 ? budgetSessionFor(renderer) : null;
    return session ? session.withoutBudget(fn) : fn();
}

/**
 * Run `fn` with `objects` let past the build budget of `renderer`'s open session: a warm frame for
 * parked drawables builds them at once, while everything else it meets (a post chain's passes not
 * built yet) keeps to the budget and spreads over frames as before. Without a session it just runs.
 * @template T
 * @param {any} renderer
 * @param {Set<any>} objects
 * @param {() => T} fn
 * @returns {T}
 */
export function withBuildBudgetExemptFor(renderer, objects, fn) {
    const session = renderer && budgetSessions.size > 0 ? budgetSessionFor(renderer) : null;
    if (!session) return fn();
    const before = session.exemptObjects;
    session.exemptObjects = objects;
    try {
        return fn();
    } finally {
        session.exemptObjects = before;
    }
}

/**
 * Builds of objects let past the budget so far (withBuildBudgetExemptFor) in `renderer`'s open
 * session, or null without one (nothing is budgeted: a warm frame builds what it draws).
 * @param {any} renderer
 * @returns {?number}
 */
export function exemptBuildCount(renderer) {
    const session = renderer && budgetSessions.size > 0 ? budgetSessionFor(renderer) : null;
    return session ? session.exemptBuilds : null;
}

export function adoptRendererForTheme(theme, renderer) {
    for (const s of sessions) if (s.active && s.theme === theme) s.adopt(renderer);
}

export function getAsyncRenderPipelineDiagnostics() {
    return { installed: patched !== null, sessions: sessions.size, ...diagnostics };
}

export function resetAsyncRenderPipelinesForTests() {
    for (const s of [...sessions]) s.end();
    if (patched && patched.proto.createRenderPipeline === patched.wrapped) {
        patched.proto.createRenderPipeline = patched.original;
    }
    patched = null;
    if (budgetPatched && budgetPatched.proto._renderObjectDirect === budgetPatched.wrapped) {
        budgetPatched.proto._renderObjectDirect = budgetPatched.original;
    }
    budgetPatched = null;
    budgetSessions.clear();
    chargeDepth = 0;
    rendererProtoResolved = null;
    protoPromise = null;
    protoResolved = null;
    preloadGeneration += 1;
    diagnostics.unownedSyncDuringSession = 0;
}
