// @ts-check

/**
 * Measure only the synchronous draw(s) between this call and finish(). The backend
 * methods are the public pair used by r188 GPUTimer. One timer around a whole frame
 * would include the gaps between passes and mix compute into the render total.
 * Keep the original pass UID for Odyssey and benchmark attribution.
 *
 * The renderer drives readback. Drop incomplete samples, never substitute a stale
 * duration or time on the CPU. Self-contained for the injected Electron benchmark.
 * @param {{backend?: {
 *     hasTimestamp: boolean, isWebGPUBackend?: boolean,
 *     getTimestampUID: (context: object) => string,
 *     beginTimer: () => object | null,
 *     endTimer: (timer: object) => Promise<{delta: number} | null>
 * }}} renderer
 * @param {boolean} [includeCompute]
 */
export function beginGpuSample(renderer, includeCompute = false) {
    const backend = renderer?.backend;
    if (backend?.hasTimestamp !== true || !Object.isExtensible(backend)) return null;
    // WebGPU retains active timers at query allocation inside beginRender/beginCompute.
    // Close the timer there, before a nested pass can be charged to both timers.
    // WebGL times the commands themselves, so its timer spans the outermost pass.
    const gpu = backend.isWebGPUBackend === true;
    const pending = [];
    const restore = [];
    let invalid = false;

    function attach(kind) {
        const begin = `begin${kind}`;
        const finish = `finish${kind}`;
        // A profiler can expose a read-only method or an accessor on the instance
        // or its prototype. Don't invoke an inspector getter or overwrite its hook.
        function method(key) {
            let target = backend;
            while (target) {
                const descriptor = Object.getOwnPropertyDescriptor(target, key);
                if (descriptor) return descriptor.writable ? descriptor.value : null;
                target = Object.getPrototypeOf(target);
            }
            return null;
        }
        const startPass = method(begin);
        const endPass = gpu ? null : method(finish);
        if (typeof startPass !== 'function' || (!gpu && typeof endPass !== 'function')) return false;
        const stack = [];
        const close = () => {
            const entry = stack.pop();
            if (!entry) return;
            try {
                pending.push(backend.endTimer(entry.timer).then(
                    (value) => ({ kind, uid: entry.uid, ms: value?.delta }),
                    () => null,
                ));
            } catch {
                invalid = true;
            }
        };
        const before = Object.getOwnPropertyDescriptor(backend, begin);
        const after = Object.getOwnPropertyDescriptor(backend, finish);
        restore.push(() => {
            if (before) Object.defineProperty(backend, begin, before);
            else delete backend[begin];
            if (!gpu) {
                if (after) Object.defineProperty(backend, finish, after);
                else delete backend[finish];
            }
            if (stack.length) invalid = true;
            while (stack.length) close();
        });
        backend[begin] = function timedBegin(context, ...args) {
            if (!gpu && stack.length > 0) {
                stack.push(null);
                return startPass.call(this, context, ...args);
            }
            let entry = null;
            try {
                const uid = backend.getTimestampUID(context);
                const timer = backend.beginTimer();
                if (timer !== null) entry = { uid, timer };
                else invalid = true;
            } catch {
                invalid = true;
            }
            stack.push(entry);
            try {
                return startPass.call(this, context, ...args);
            } finally {
                if (gpu) close();
            }
        };
        if (gpu) return true;
        backend[finish] = function timedFinish(...args) {
            try {
                return endPass.apply(this, args);
            } finally {
                close();
            }
        };
        return true;
    }

    if (!attach('Render')) return null;
    if (includeCompute && !attach('Compute')) {
        restore.forEach((undo) => undo());
        return null;
    }
    return async function finish() {
        restore.forEach((undo) => undo());
        const results = await Promise.all(pending);
        if (invalid || !results.length) return null;
        const passes = new Map();
        let renderMs = 0;
        let computeMs = 0;
        for (const result of results) {
            if (!Number.isFinite(result?.ms) || result.ms < 0) return null;
            if (result.kind === 'Compute') computeMs += result.ms;
            else {
                renderMs += result.ms;
                passes.set(result.uid, result.ms);
            }
        }
        return { renderMs, computeMs, passes };
    };
}
