import { describe, expect, it } from 'vitest';
import { BufferAttribute } from 'three';
import { uniform } from 'three/tsl';
import WebGPUAttributeUtils from 'three/src/renderers/webgpu/utils/WebGPUAttributeUtils.js';
import { NimbusFx } from '../../src/themes/nimbus-veil/nimbus-veil-fx.js';

function uploadRecorder() {
    const writes = [];
    const utils = new WebGPUAttributeUtils({
        device: {
            queue: {
                writeBuffer(buffer, offset, data, start, count) {
                    const bytes = data.BYTES_PER_ELEMENT;
                    writes.push({ offset, source: start * bytes, size: count * bytes });
                },
            },
        },
        getBufferAttribute: (attr) => attr,
        get: () => ({ buffer: {} }),
    });
    return { writes, utils };
}

describe('r188 WebGPU attribute range coalescing', () => {
    it('sends a 32-sparkle burst as one write per Nimbus buffer without uploading unused slots', () => {
        const { writes, utils } = uploadRecorder();
        const fx = new NimbusFx({ time: uniform(0) }, { motes: 0, veils: 0, sparkles: 64 });
        try {
            for (let i = 0; i < 32; i++) {
                fx.spawnSparkle(1, i, 1, 2, 0, 1, 0, 2, { r: 1, g: 1, b: 1 }, 7);
            }
            for (const key of ['iSpawn', 'iVel', 'iLook', 'iMotion']) {
                const attr = fx.sparkles[key];
                expect(attr.updateRanges).toHaveLength(32);
                utils.updateAttribute(attr);
                expect(attr.updateRanges).toHaveLength(0);
            }
            expect(writes).toEqual(Array(4).fill({ offset: 0, source: 0, size: 512 }));
        } finally {
            fx.dispose();
        }
    });

    it('merges unordered, overlapping and touching spans without filling a gap', () => {
        const { writes, utils } = uploadRecorder();
        const attr = new BufferAttribute(new Float32Array(64), 4);
        attr.addUpdateRange(48, 4);
        attr.addUpdateRange(12, 8);
        attr.addUpdateRange(4, 12);
        attr.addUpdateRange(8, 4);
        attr.addUpdateRange(20, 4);
        utils.updateAttribute(attr);
        expect(writes).toEqual([
            { offset: 16, source: 16, size: 80 },
            { offset: 192, source: 192, size: 16 },
        ]);
    });
});
