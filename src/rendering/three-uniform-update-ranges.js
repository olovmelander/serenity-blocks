// @ts-check
/**
 * three r187's uniform groups remember "this uniform is already queued for upload" in a Set that is
 * filled and cleared at every upload. This gives the same answer from a counter, with no Set.
 *
 * WHY: a uniforms group uploads only the uniforms that changed. `addUniformUpdateRange` queues a
 * uniform's range once per upload cycle and tells "already queued" from `_addedIndices`, a Set;
 * `clearUpdateRanges`, called after each upload, empties it with `clear()`. V8 gives a Set a NEW
 * table at every `clear()` and every time it grows, and allocates that table in the generation the
 * table it replaces lives in. A uniforms group lives as long as its material, so within a second
 * its Set's table has been promoted to the old generation, and from then on every upload of every
 * group leaves dead tables in OLD space. Nothing but a major collection (mark-compact) frees those,
 * and a major collection is seen: seven marking threads beside the renderer for some 15 ms and a
 * 5-7 ms pause on the main thread, a run of late frames.
 *
 * Measured 2026-12-09 on the Odyssey map at rest (High, 240 Hz panel, a minute a run): the heap
 * left after a young collection grew 5.4 MB/s at orb 22 and 2.9 MB/s at orb 8, every byte of it
 * dead, and a major collection came 6 and 13 times a minute. A sampled heap profile of what
 * outlived a young collection named the Set's `add` and `clear` under three's uniform updates for
 * nearly all of it. With the counter the old heap takes 0.5 and 0.7 MB/s and the major collections
 * are a third as many; in Koi Pond's play 0.75 became 0.28 MB/s and the bursts of late frames that
 * sat on a major collection went with it.
 *
 * What this does NOT change: after a major collection the browser's own collector cleans up, on
 * the page's thread, what every presented frame left behind, and that grows with the frames since
 * the last one. So at rest on the map at 240 Hz the late frames come in fewer, longer runs, not
 * fewer in all. The record is docs/ODYSSEY_PERF_AUDIT_2026-12-09.md, section 14.
 *
 * WHAT: both methods are replaced on three's own prototype. Each group counts its upload cycles;
 * a queued range carries the number of the cycle it was queued in. "Already queued" is "the range
 * carries this cycle's number", and clearing is the next number. The ranges, their order and the
 * bytes uploaded are the ones three produces: nothing a frame draws changes.
 *
 * The class is not exported, so it is taken from the first uniforms group a renderer binds: the
 * request arms the renderer's bindings component, which patches the class when the first bind
 * groups are created (before any uniform of that renderer is updated) and then steps aside. A
 * group caught in the middle of a cycle (another renderer was already drawing) may queue one range
 * twice, once: the same bytes written twice.
 *
 * Pinned by tests/unit/three-uniform-update-ranges.test.js against the installed three.
 */

const PATCHED = Symbol.for('serenity.uniformRangeCounters');
const ARMED = Symbol.for('serenity.uniformRangeCounters.armed');

/** three's UniformsGroup prototype once it carries the counter methods. */
let patchedProto = null;
/** A uniforms group this module does not recognise was met: three keeps its own bookkeeping. */
let gaveUp = false;
/** The bindings prototypes armed and not yet stood down (one per three build in the page). */
const armedOwners = new Set();

/**
 * The prototype that defines `name` for `object`, or null.
 * @param {any} object
 * @param {string} name
 * @returns {any}
 */
function ownerOf(object, name) {
    let proto = object ? Object.getPrototypeOf(object) : null;
    while (proto && !Object.prototype.hasOwnProperty.call(proto, name)) proto = Object.getPrototypeOf(proto);
    return proto;
}

/**
 * Replace the Set bookkeeping on the class `sample` is an instance of, once.
 * @param {any} sample a uniforms group (three's UniformsGroup or a subclass of it)
 * @returns {boolean} whether the class now counts cycles (false: not the class this was written for)
 */
export function useUniformRangeCounters(sample) {
    const proto = ownerOf(sample, 'addUniformUpdateRange');
    if (!proto) return false;
    if (proto[PATCHED]) return true;
    const parent = Object.getPrototypeOf(proto);
    const add = proto.addUniformUpdateRange;
    const clear = Object.prototype.hasOwnProperty.call(proto, 'clearUpdateRanges') ? proto.clearUpdateRanges : null;
    if (typeof add !== 'function' || typeof clear !== 'function' || typeof parent?.clearUpdateRanges !== 'function'
        || !(sample._addedIndices instanceof Set) || !(sample._updateRangeCache instanceof Map)
        || !Array.isArray(sample.updateRanges)) {
        return false;
    }
    // A fresh range carries -1, a group counts from 0: a range is queued when the two agree.
    Object.defineProperty(proto, '_serenityRangeCycle', {
        value: 0, writable: true, configurable: true, enumerable: false,
    });
    proto.addUniformUpdateRange = function serenityAddUniformUpdateRange(uniform) {
        const { index } = uniform;
        const cycle = this._serenityRangeCycle;
        let range = this._updateRangeCache.get(index);
        if (range === undefined) {
            range = { start: 0, count: 0, cycle: -1 };
            this._updateRangeCache.set(index, range);
        } else if (range.cycle === cycle) {
            return; // queued in this cycle already (three: _addedIndices.has( index ))
        }
        range.cycle = cycle;
        range.start = uniform.offset;
        range.count = uniform.itemSize;
        this.updateRanges.push(range);
    };
    proto.clearUpdateRanges = function serenityClearUpdateRanges() {
        this._serenityRangeCycle += 1; // three: _addedIndices.clear()
        parent.clearUpdateRanges.call(this);
    };
    proto[PATCHED] = { add, clear };
    patchedProto = proto;
    return true;
}

/**
 * Look for a uniforms group among bind groups about to be created, and patch its class.
 * @param {any} bindGroups
 * @returns {boolean} whether the search is over (patched, or a group this module does not know)
 */
function findUniformsGroup(bindGroups) {
    try {
        for (const bindGroup of bindGroups) {
            for (const binding of bindGroup.bindings) {
                if (binding?.isUniformsGroup === true) {
                    if (!useUniformRangeCounters(binding)) gaveUp = true;
                    return true;
                }
            }
        }
    } catch {
        gaveUp = true; // an unfamiliar shape: three keeps its own bookkeeping
        return true;
    }
    return false;
}

/** @param {any} owner an armed bindings prototype */
function standDown(owner) {
    const entry = owner[ARMED];
    if (!entry) return;
    if (owner._createBindings === entry.armed) owner._createBindings = entry.createBindings;
    delete owner[ARMED];
    armedOwners.delete(owner);
}

/**
 * Ask for the counter bookkeeping on every uniforms group of the page. Call it once a renderer is
 * initialised (its bindings component exists from `init()` on) and before it draws; later calls
 * are free.
 * @param {any} renderer an initialised three renderer (anything else is left alone)
 * @returns {boolean} whether the class is patched, or will be at this renderer's first bind groups
 */
export function ensureUniformRangeCounters(renderer) {
    if (patchedProto !== null) return true;
    if (gaveUp) return false;
    const owner = ownerOf(renderer?._bindings, '_createBindings');
    if (!owner) return false;
    if (owner[ARMED]) return true;
    const createBindings = owner._createBindings;
    if (typeof createBindings !== 'function') return false;
    const armed = function serenityCreateBindings(bindGroups, ...rest) {
        if (patchedProto !== null || gaveUp || findUniformsGroup(bindGroups)) standDown(owner);
        return createBindings.call(this, bindGroups, ...rest);
    };
    owner._createBindings = armed;
    owner[ARMED] = { createBindings, armed };
    armedOwners.add(owner);
    return true;
}

/** Whether three's uniforms groups count cycles now (diagnostics and tests). */
export function uniformRangeCountersActive() {
    return patchedProto !== null;
}

/** Put three's own methods back and forget everything (tests only: between upload cycles). */
export function resetUniformRangeCountersForTests() {
    for (const owner of [...armedOwners]) standDown(owner);
    if (patchedProto !== null) {
        const { add, clear } = patchedProto[PATCHED];
        patchedProto.addUniformUpdateRange = add;
        patchedProto.clearUpdateRanges = clear;
        delete patchedProto[PATCHED];
        delete patchedProto._serenityRangeCycle;
    }
    patchedProto = null;
    gaveUp = false;
}
