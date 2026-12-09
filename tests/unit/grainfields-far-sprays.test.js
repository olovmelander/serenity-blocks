/**
 * Grainfields — the far trees' sprays (grainfields-forest.js coarseSpray): a spray drawn from a
 * share of its leaves, each as much wider, so it keeps its outline and its cover.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { SPRAY_FAR, coarseSpray } from '../../src/themes/grainfields/grainfields-forest.js';

/** A needle: a flat quad from (x, 0) up to (x, length), `width` wide, facing +z. */
const needle = (x, length, width) => ({
    position: [
        x - width / 2, 0, 0, x + width / 2, 0, 0, x + width / 2, length, 0, x - width / 2, length, 0,
    ],
    // tip weight, leaf id, shade, leaf
    paint: [0, 40, 200, 255, 0, 40, 200, 255, 255, 40, 200, 255, 255, 40, 200, 255],
    index: [0, 1, 2, 0, 2, 3],
});

/** A spray of `count` needles side by side, and a twig of one wood triangle. */
const spray = (count, { length = 1, width = 0.04 } = {}) => {
    const position = [];
    const paint = [];
    const index = [];
    for (let i = 0; i < count; i += 1) {
        const n = needle(i * 0.1, length, width);
        const first = position.length / 3;
        position.push(...n.position);
        paint.push(...n.paint);
        index.push(...n.index.map((v) => v + first));
    }
    const first = position.length / 3;
    position.push(0, -0.2, 0, 0.02, -0.2, 0, 0.01, 0, 0);
    paint.push(0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255, 0);
    index.push(first, first + 1, first + 2);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(position.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(paint), 4, true));
    geometry.setIndex(index);
    return geometry;
};

/** The summed area of a geometry's triangles. */
const area = (geometry) => {
    const position = geometry.getAttribute('position');
    const index = geometry.getIndex().array;
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    let sum = 0;
    for (let i = 0; i < index.length; i += 3) {
        a.fromBufferAttribute(position, index[i]);
        b.fromBufferAttribute(position, index[i + 1]);
        c.fromBufferAttribute(position, index[i + 2]);
        sum += b.sub(a).cross(c.sub(a)).length() / 2;
    }
    return sum;
};

describe('grainfields: a far tree\'s spray', () => {
    it('is drawn from a third of its needles from 240 m on', () => {
        expect(SPRAY_FAR.from).toBe(240);
        expect(SPRAY_FAR.keep).toBeCloseTo(1 / 3, 6);
    });

    it('keeps every third needle, three times as wide and no longer, and leaves the twig out', () => {
        const authored = spray(9);
        const far = coarseSpray(authored);
        // three needles of two triangles each; the twig's triangle is gone
        expect(far.getIndex().count).toBe(3 * 6);
        expect(far.getAttribute('position').count).toBe(3 * 4);
        far.computeBoundingBox();
        expect(far.boundingBox.min.y).toBeCloseTo(0, 6);
        expect(far.boundingBox.max.y).toBeCloseTo(1, 6);
        // the needles kept cover what all nine did
        const leaves = area(authored) - (0.02 * 0.2) / 2;
        expect(area(far)).toBeCloseTo(leaves, 6);
        // each stands where it stood: about its own axis
        const position = far.getAttribute('position');
        const xs = Array.from({ length: position.count }, (_, i) => position.getX(i));
        const centres = [0, 1, 2].map((k) => (Math.min(...xs.slice(k * 4, k * 4 + 4)) + Math.max(...xs.slice(k * 4, k * 4 + 4))) / 2);
        centres.forEach((x) => expect(Math.round(x * 10) % 3, `needle at ${x}`).toBe(2));
        const widths = [0, 1, 2].map((k) => Math.max(...xs.slice(k * 4, k * 4 + 4)) - Math.min(...xs.slice(k * 4, k * 4 + 4)));
        widths.forEach((w) => expect(w).toBeCloseTo(0.12, 6));
        far.dispose();
        authored.dispose();
    });

    it('carries each kept vertex\'s normal and paint over as they were', () => {
        const authored = spray(6);
        const far = coarseSpray(authored);
        const normal = far.getAttribute('normal');
        const paint = far.getAttribute('color');
        for (let i = 0; i < normal.count; i += 1) {
            expect([normal.getX(i), normal.getY(i), normal.getZ(i)]).toEqual([0, 0, 1]);
            expect(paint.getY(i)).toBeCloseTo(40 / 255, 6);
            expect(paint.getZ(i)).toBeCloseTo(200 / 255, 6);
            expect(paint.getW(i)).toBeCloseTo(1, 6);
        }
        // base and tip keep their weights (the wind's flutter and the light read them)
        expect([0, 1, 2, 3].map((i) => Math.round(paint.getX(i)))).toEqual([0, 0, 1, 1]);
        far.dispose();
        authored.dispose();
    });

    it('grows a broad leaf about its middle, keeping its shape', () => {
        // three square leaves: each kept one covers three, and stays square
        const authored = spray(3, { length: 0.1, width: 0.08 });
        const far = coarseSpray(authored);
        expect(far.getIndex().count).toBe(6);
        far.computeBoundingBox();
        const size = far.boundingBox.getSize(new THREE.Vector3());
        expect(size.x / size.y).toBeCloseTo(0.8, 5);
        expect(size.x * size.y).toBeCloseTo(3 * 0.1 * 0.08, 6);
        far.dispose();
        authored.dispose();
    });

    it('with every leaf kept is the authored leaves', () => {
        const authored = spray(4);
        const whole = coarseSpray(authored, 1);
        expect(whole.getIndex().count).toBe(4 * 6);
        expect(area(whole)).toBeCloseTo(4 * 0.04, 6);
        whole.dispose();
        authored.dispose();
    });
});
