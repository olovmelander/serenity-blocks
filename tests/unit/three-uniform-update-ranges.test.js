/* eslint-disable no-underscore-dangle */
import { readFileSync } from 'node:fs';
import {
    afterEach, describe, expect, it,
} from 'vitest';
import * as THREE from 'three/webgpu';
import { uniform, uniformGroup, vec3 } from 'three/tsl';
import { createTestBuilder, stubRenderer } from './helpers/tsl-node-build.js';
import {
    ensureUniformRangeCounters,
    useUniformRangeCounters,
    uniformRangeCountersActive,
    resetUniformRangeCountersForTests,
} from '../../src/rendering/three-uniform-update-ranges.js';

/**
 * three r187's uniforms groups tell "this uniform is already queued for upload" from a Set that is
 * filled and cleared at every upload; a long-lived group's Set leaves a dead table in V8's old
 * space each time, which only a major collection frees (a burst of late frames on the Odyssey map
 * 6-13 times a minute). The module answers the same question from a cycle counter. These pin the
 * three source it replaces, and drive real groups (built with no GPU) through three's own update
 * path with and without it.
 */
const src = readFileSync(new URL('../../node_modules/three/build/three.webgpu.js', import.meta.url), 'utf8')
    .replace(/\r\n/g, '\n');
const flat = (text) => text.replace(/\s+/g, ' ').trim();
const flatSrc = flat(src);

/** A uniforms group of three uniforms (a number, a vector, a colour) built by three's node builder. */
function makeGroup() {
    const group = uniformGroup(`pinned_${makeGroup.count += 1}`);
    const amount = uniform(0.25).setGroup(group);
    const offset = uniform(new THREE.Vector3(1, 2, 3)).setGroup(group);
    const tint = uniform(new THREE.Color(1, 0, 0)).setGroup(group);
    const material = new THREE.MeshBasicNodeMaterial();
    material.colorNode = vec3(tint).mul(amount).add(offset);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
    const builder = createTestBuilder(THREE.WGSLNodeBuilder, mesh, stubRenderer());
    builder.scene = new THREE.Scene();
    builder.camera = new THREE.PerspectiveCamera();
    builder.context.material = material;
    builder.material = material;
    builder.build();
    const bindGroups = builder.getBindings();
    const binding = bindGroups.flatMap((bindGroup) => bindGroup.bindings)
        .find((candidate) => candidate.isUniformsGroup === true && candidate.name === group.name);
    return {
        bindGroups, binding, amount, offset, tint,
    };
}
makeGroup.count = 0;

const ranges = (binding) => binding.updateRanges.map((range) => [range.start, range.count]);

/** Uploads the way Bindings._update does: update, read the ranges, clear when there were any. */
function upload(binding) {
    const updated = binding.update();
    const queued = ranges(binding);
    if (binding.updateRanges.length > 0) binding.clearUpdateRanges();
    return { updated, queued };
}

/** A minute of a scene in small: which ranges each upload cycle queues. */
function script(made) {
    const {
        binding, amount, offset, tint,
    } = made;
    const log = [];
    log.push(upload(binding)); // first upload: every uniform
    log.push(upload(binding)); // nothing changed
    amount.value = 0.5;
    log.push(upload(binding)); // one
    offset.value.set(4, 5, 6);
    tint.value.setRGB(0, 1, 0);
    log.push(upload(binding)); // two
    amount.value = 0.75;
    offset.value.set(7, 8, 9);
    // the same uniform asked for twice within one cycle queues once
    const [first] = binding.uniforms;
    binding.updateByType(binding.uniforms[1]);
    binding.addUniformUpdateRange(binding.uniforms[1]);
    binding.addUniformUpdateRange(first);
    binding.addUniformUpdateRange(first);
    log.push(upload(binding));
    log.push(upload(binding)); // nothing again
    amount.value = 0.25;
    log.push(upload(binding));
    return log;
}

afterEach(() => {
    resetUniformRangeCountersForTests();
});

describe('three\'s uniforms group (the code the counters replace)', () => {
    it('queues a uniform once per cycle from a Set and clears the Set after each upload', () => {
        expect(flatSrc).toContain(flat(`
            addUniformUpdateRange( uniform ) {
                const index = uniform.index;
                if ( this._addedIndices.has( index ) ) return;
                let range = this._updateRangeCache.get( index );
                if ( range === undefined ) {
                    range = { start: 0, count: 0 };
                    this._updateRangeCache.set( index, range );
                }
                range.start = uniform.offset;
                range.count = uniform.itemSize;
                this._addedIndices.add( index );
                this.updateRanges.push( range );
            }`));
        expect(flatSrc).toContain(flat(`
            clearUpdateRanges() {
                this._addedIndices.clear();
                super.clearUpdateRanges();
            }`));
        // the parent's clear, which the replacement still calls
        expect(flatSrc).toContain(flat(`
            clearUpdateRanges() {
                this.updateRanges.length = 0;
            }`));
    });

    it('uses the Set nowhere else: made in the constructor and in clone(), read by those two methods', () => {
        const uses = src.match(/_addedIndices\b[^\n]*/g).filter((line) => !line.startsWith('_addedIndices`'));
        expect(uses.map((line) => flat(line)).sort()).toEqual([
            '_addedIndices = new Set();', // constructor
            '_addedIndices = new Set();', // clone()
            '_addedIndices.add( index );',
            '_addedIndices.clear();',
            '_addedIndices.has( index ) ) return;',
        ]);
        expect(src.match(/addUniformUpdateRange\( uniform \) \{/g)).toHaveLength(1);
    });

    it('creates a render object\'s bind groups in Bindings._createBindings, before its first update', () => {
        expect(flatSrc).toContain(flat(`
            if ( renderObjectData.initialized !== true ) {
                // bind groups are created once per object
                this._createBindings( bindings );
                renderObjectData.initialized = true;
            }`));
        expect(flatSrc).toContain('this._bindings = new Bindings( backend, this._nodes, this._textures, '
            + 'this._attributes, this._pipelines, this.info );');
        expect(flatSrc).toContain(flat(`
            if ( binding.isBuffer && binding.updateRanges.length > 0 ) {
                binding.clearUpdateRanges();
            }`));
    });

    it('still churns the Set on a real group (when this fails, three fixed it: retire the module)', () => {
        const { binding } = makeGroup();
        expect(binding._addedIndices).toBeInstanceOf(Set);
        expect(binding._updateRangeCache).toBeInstanceOf(Map);
        binding.update();
        expect(binding._addedIndices.size).toBe(3);
        binding.clearUpdateRanges();
        expect(binding._addedIndices.size).toBe(0);
    });
});

describe('useUniformRangeCounters', () => {
    it('queues the same ranges in the same order as three, cycle by cycle', () => {
        const threes = script(makeGroup());
        const made = makeGroup();
        expect(useUniformRangeCounters(made.binding)).toBe(true);
        expect(uniformRangeCountersActive()).toBe(true);
        const ours = script(made);
        expect(ours).toEqual(threes);
        expect(ours.map((cycle) => cycle.queued.length)).toEqual([3, 0, 1, 2, 3, 0, 1]);
        expect(ours[4].queued).toEqual([[3, 1], [0, 3], [4, 3]]); // the order they were asked for in
    });

    it('never touches the Set again, and hands three the range objects of its own cache', () => {
        const made = makeGroup();
        useUniformRangeCounters(made.binding);
        const set = made.binding._addedIndices;
        set.add = () => { throw new Error('the Set was written'); };
        set.clear = () => { throw new Error('the Set was cleared'); };
        script(made);
        expect(set.size).toBe(0);
        made.amount.value = 9;
        made.binding.update();
        expect(made.binding.updateRanges).toHaveLength(1);
        expect(made.binding.updateRanges[0]).toBe(made.binding._updateRangeCache.get(made.binding.uniforms[1].index));
        expect(made.binding.updateRanges[0]).toMatchObject({ start: 3, count: 1 });
    });

    it('covers every group of the class at once, and a clone starts a cycle of its own', () => {
        const first = makeGroup();
        const second = makeGroup();
        useUniformRangeCounters(first.binding);
        expect(Object.getPrototypeOf(second.binding)).toBe(Object.getPrototypeOf(first.binding));
        expect(upload(second.binding).queued).toHaveLength(3);
        // mid-cycle: one uniform queued on the original, none on the clone
        second.amount.value = 2;
        second.binding.update();
        const clone = second.binding.clone();
        expect(clone.updateRanges).toEqual([]);
        clone.addUniformUpdateRange(clone.uniforms[1]);
        clone.addUniformUpdateRange(clone.uniforms[1]);
        expect(ranges(clone)).toEqual([[3, 1]]);
        expect(ranges(second.binding)).toEqual([[3, 1]]);
        expect(clone.updateRanges[0]).not.toBe(second.binding.updateRanges[0]);
        clone.clearUpdateRanges();
        expect(ranges(second.binding)).toEqual([[3, 1]]);
        clone.addUniformUpdateRange(clone.uniforms[1]);
        expect(ranges(clone)).toEqual([[3, 1]]);
    });

    it('adopts a group in the middle of three\'s cycle: at worst one range queued twice, once', () => {
        const made = makeGroup();
        made.binding.update(); // three's own method queued all three
        useUniformRangeCounters(made.binding);
        made.binding.addUniformUpdateRange(made.binding.uniforms[0]);
        made.binding.addUniformUpdateRange(made.binding.uniforms[0]);
        expect(ranges(made.binding)).toEqual([[0, 3], [3, 1], [4, 3], [0, 3]]);
        made.binding.clearUpdateRanges();
        made.amount.value = 3;
        expect(upload(made.binding).queued).toEqual([[3, 1]]);
        expect(upload(made.binding).queued).toEqual([]);
    });

    it('is undone by the reset, and patches once', () => {
        const made = makeGroup();
        const proto = Object.getPrototypeOf(Object.getPrototypeOf(made.binding));
        const { addUniformUpdateRange, clearUpdateRanges } = proto;
        expect(useUniformRangeCounters(made.binding)).toBe(true);
        const patched = proto.addUniformUpdateRange;
        expect(patched).not.toBe(addUniformUpdateRange);
        expect(useUniformRangeCounters(makeGroup().binding)).toBe(true);
        expect(proto.addUniformUpdateRange).toBe(patched);
        resetUniformRangeCountersForTests();
        expect(proto.addUniformUpdateRange).toBe(addUniformUpdateRange);
        expect(proto.clearUpdateRanges).toBe(clearUpdateRanges);
        expect(Object.prototype.hasOwnProperty.call(proto, '_serenityRangeCycle')).toBe(false);
        expect(uniformRangeCountersActive()).toBe(false);
    });

    it('leaves alone anything that is not three\'s class', () => {
        expect(useUniformRangeCounters(null)).toBe(false);
        expect(useUniformRangeCounters({})).toBe(false);
        // no Set: a three that no longer keeps one
        const otherProto = {
            addUniformUpdateRange() { this.touched = true; },
            clearUpdateRanges() { this.updateRanges.length = 0; },
        };
        const other = Object.assign(Object.create(otherProto), { updateRanges: [], _updateRangeCache: new Map() });
        const before = otherProto.addUniformUpdateRange;
        expect(useUniformRangeCounters(other)).toBe(false);
        expect(otherProto.addUniformUpdateRange).toBe(before);
        expect(uniformRangeCountersActive()).toBe(false);
    });
});

describe('ensureUniformRangeCounters', () => {
    /** A bindings component shaped like three's: `_createBindings` on its prototype. */
    function fakeRenderer() {
        class Bindings {
            constructor() { this.created = []; }

            _createBindings(bindGroups) { this.created.push(bindGroups); return 'made'; }
        }
        return { _bindings: new Bindings(), Bindings };
    }

    it('patches the class at the first bind groups that hold a uniforms group, then steps aside', () => {
        const renderer = fakeRenderer();
        const original = renderer.Bindings.prototype._createBindings;
        expect(ensureUniformRangeCounters(renderer)).toBe(true);
        expect(uniformRangeCountersActive()).toBe(false);
        expect(renderer.Bindings.prototype._createBindings).not.toBe(original);
        expect(ensureUniformRangeCounters(renderer)).toBe(true); // armed once

        const texturesOnly = [{ bindings: [{ isSampledTexture: true }, { isSampler: true }] }];
        expect(renderer._bindings._createBindings(texturesOnly)).toBe('made');
        expect(uniformRangeCountersActive()).toBe(false);
        expect(renderer.Bindings.prototype._createBindings).not.toBe(original);

        const made = makeGroup();
        expect(renderer._bindings._createBindings(made.bindGroups)).toBe('made');
        expect(renderer._bindings.created).toEqual([texturesOnly, made.bindGroups]);
        expect(uniformRangeCountersActive()).toBe(true);
        expect(renderer.Bindings.prototype._createBindings).toBe(original);
        expect(script(made).map((cycle) => cycle.queued.length)).toEqual([3, 0, 1, 2, 3, 0, 1]);

        // a second renderer (every theme start makes one) costs nothing
        const second = fakeRenderer();
        const secondOriginal = second.Bindings.prototype._createBindings;
        expect(ensureUniformRangeCounters(second)).toBe(true);
        expect(second.Bindings.prototype._createBindings).toBe(secondOriginal);
    });

    it('stands down when the class was patched through another renderer meanwhile', () => {
        const renderer = fakeRenderer();
        const original = renderer.Bindings.prototype._createBindings;
        ensureUniformRangeCounters(renderer);
        useUniformRangeCounters(makeGroup().binding);
        renderer._bindings._createBindings([{ bindings: [] }]);
        expect(renderer.Bindings.prototype._createBindings).toBe(original);
    });

    it('gives up for good on a uniforms group it does not know, and never breaks the create', () => {
        const renderer = fakeRenderer();
        const original = renderer.Bindings.prototype._createBindings;
        ensureUniformRangeCounters(renderer);
        const unknown = [{ bindings: [{ isUniformsGroup: true, updateRanges: [] }] }];
        expect(renderer._bindings._createBindings(unknown)).toBe('made');
        expect(uniformRangeCountersActive()).toBe(false);
        expect(renderer.Bindings.prototype._createBindings).toBe(original);
        expect(ensureUniformRangeCounters(fakeRenderer())).toBe(false);

        resetUniformRangeCountersForTests();
        const odd = fakeRenderer();
        ensureUniformRangeCounters(odd);
        expect(odd._bindings._createBindings(null)).toBe('made'); // not iterable: three's call still runs
        expect(ensureUniformRangeCounters(fakeRenderer())).toBe(false);
    });

    it('leaves alone what is not an initialised renderer', () => {
        expect(ensureUniformRangeCounters(null)).toBe(false);
        expect(ensureUniformRangeCounters({})).toBe(false);
        expect(ensureUniformRangeCounters({ _bindings: null })).toBe(false);
        expect(ensureUniformRangeCounters({ _bindings: {} })).toBe(false);
    });

    it('is asked for wherever the game initialises a renderer', () => {
        const line = "if (readFlag('uniformRangeCounters', true)) ensureUniformRangeCounters(";
        const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
        expect(read('src/themes/base-theme.js')).toContain(`${line}renderer);`);
        expect(read('src/rendering/odyssey/OdysseyBoardController.js')).toContain(`${line}this.renderer);`);
        expect(read('src/ui/effects/breathing/stage/breath-stage.js')).toContain(`${line}renderer);`);
        expect(read('src/playground/main.js')).toContain(`${line}renderer);`);
    });
});
