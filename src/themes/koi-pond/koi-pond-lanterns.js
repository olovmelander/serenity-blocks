/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * A procession of floating paper lanterns. The ordinary procession passes
 * slowly down one side of the pond. A new level lights both sides in turn.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, abs, attribute, cos, fract, max, mix, positionGeometry, sin, smoothstep, uv, vec2, vec3, vec4,
} from 'three/tsl';
import { smooth } from './koi-pond-core.js';

export const PAPER_COUNT = 8;
const AMBER = [1.0, 0.39, 0.066];
const CORAL = [1.0, 0.13, 0.078];

/** The raft, rim, paper and recessed candle share one four-sided lathe. */
function frame() {
    const shape = [
        [0.19, 0], [0.225, 0.042], [0.225, 0.061], [0.156, 0.064],
        [0.156, 0.31], [0.166, 0.315], [0.166, 0.332], [0.141, 0.332],
        [0.139, 0.271], [0, 0.271],
    ];
    const positions = [];
    const uvs = [];
    const indices = [];
    shape.forEach(([r, h], j) => {
        for (let k = 0; k <= 4; k += 1) {
            const angle = (k * Math.PI) / 2;
            positions.push(Math.sin(angle) * r, h, Math.cos(angle) * r);
            uvs.push(k, j);
            if (j === 0 || k === 4) continue;
            const a = j * 5 + k;
            indices.push(a - 5, a - 4, a, a, a - 4, a + 1);
        }
    });
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.instanceCount = 0;
    return geometry;
}

export class PaperLanterns {
    constructor(light) {
        this.levelAt = -Infinity;
        const geometry = frame();
        const data = new Float32Array(PAPER_COUNT * 8);
        this.buffer = new THREE.InstancedInterleavedBuffer(data, 8);
        this.buffer.setUsage(THREE.DynamicDrawUsage);
        geometry.setAttribute('aRaft', new THREE.InterleavedBufferAttribute(this.buffer, 4, 0));
        geometry.setAttribute('aPaper', new THREE.InterleavedBufferAttribute(this.buffer, 4, 4));
        const pose = attribute('aRaft', 'vec4');
        const paper = attribute('aPaper', 'vec4');
        const material = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
        material.name = 'Koi Pond — paper lanterns';
        material.positionNode = Fn(() => {
            const p = positionGeometry.mul(pose.w);
            const c = cos(pose.z);
            const s = sin(pose.z);
            const foot = vec2(p.x.mul(c).sub(p.z.mul(s)), p.x.mul(s).add(p.z.mul(c)));
            const slope = light.surfaceAt(pose.xy).xy.clamp(-0.15, 0.15);
            const xz = pose.xy.add(foot).sub(slope.mul(p.y));
            return vec3(xz.x, p.y.add(slope.dot(foot)).add(0.012), xz.y);
        })();
        material.fragmentNode = Fn(() => {
            const across = abs(fract(uv().x).sub(0.5));
            const row = uv().y;
            const distance = abs(row.sub(3.5)).toVar();
            const ribs = smoothstep(0.438, 0.48, across).oneMinus();
            const shade = smoothstep(0.427, 0.5, distance).oneMinus().mul(ribs);
            const candle = smoothstep(6.99, 7.07, row);
            const wick = smoothstep(8.35, 8.93, row);
            const glow = max(wick, smoothstep(0.03, 0.5, distance.add(across.mul(0.33))).oneMinus());
            const dye = mix(paper.rgb, vec3(1, 0.73, 0.34), glow.mul(0.72));
            const fold = cos(row.mul(42)).mul(0.053).add(0.95);
            const lacquer = vec3(0.082, 0.028, 0.016).mul(across.add(0.52));
            const edge = smoothstep(1.69, 1.94, row).mul(smoothstep(2.0, 2.26, row).oneMinus());
            const wood = lacquer.add(paper.rgb.mul(edge.mul(0.53)));
            const lightLevel = glow.mul(1.94).add(1.14).mul(fold).add(wick.pow2().mul(1.27));
            const fire = dye.mul(lightLevel).mul(paper.w);
            return vec4(mix(wood, fire, max(shade, candle)).mul(light.u.breath.mul(0.74).add(0.26)), 1.0);
        })();
        this.material = material;
        this.geometry = geometry;
        this.mesh = new THREE.Mesh(geometry, material);
        this.mesh.name = material.name;
        this.mesh.frustumCulled = false;
    }

    /** The path is sampled from absolute time, so seeking to any night reproduces it. */
    update(time, pools, start, aspect, reduced, farewell) {
        const age = time - this.levelAt;
        const cycle = Math.floor((time + 39) / 73);
        let alive = 0;
        if (!reduced && !farewell) {
            // Crossfade the quiet procession while the staggered launch has free slots.
            const quiet = 1 - smooth(0, 0.84, age) + smooth(11.25, 13, age);
            if (quiet > 0) {
                alive = this.writeFleet(time, pools, start, aspect, 0, time + 39 - cycle * 73, cycle, quiet);
            }
            if (age >= 0 && age < 12) {
                alive = this.writeFleet(time, pools, start, aspect, alive, age, cycle, 1, true);
            }
        }
        for (let i = alive; i < this.geometry.instanceCount; i += 1) pools.set(start + i, 0, 0, 0, 0, AMBER);
        this.geometry.instanceCount = alive;
        if (alive) this.buffer.needsUpdate = true;
    }

    writeFleet(time, pools, start, aspect, offset, elapsed, cycle, gain, festival = false) {
        const count = festival ? PAPER_COUNT : 3;
        const d = this.buffer.array;
        let alive = offset;
        for (let i = 0; i < count && alive < PAPER_COUNT; i += 1) {
            const rank = festival ? Math.floor(i / 2) : i;
            const t = elapsed - i * (festival ? 0.24 : 1.68);
            const duration = festival ? 10 : 19;
            if (t <= 0 || t >= duration) continue;
            const side = (festival ? i % 2 : cycle % 2) ? 1 : -1;
            const open = gain * smooth(0, festival ? 0.65 : 2.2, t) * (1 - smooth(duration - 2.5, duration, t));
            const phase = i * 2.52 + time * 0.36;
            const bend = Math.sin(phase + rank * 0.8);
            const underLedger = side > 0 && aspect > 1;
            const lane = Math.min(2.55, 1.74 + aspect * 0.54);
            const z = (festival ? 0.58 : -0.18) + (t / duration) * 2.36 - rank * 0.74 + (underLedger ? 0.62 : 0);
            // Turn inside the pink lily raft as the current reaches the left foreground.
            const track = lane + bend * 0.29 + 0.24 * (rank % 2) + (underLedger ? 0.33 : 0);
            const skirt = side < 0 ? smooth(0.72, 1.56, z) : 0;
            const x = side * (track + (1.97 + 0.1 * bend - track) * skirt);
            const hue = (i + (festival ? 0 : cycle)) % 3 === 0 ? CORAL : AMBER;
            const o = alive * 8;
            d[o] = x;
            d[o + 1] = z;
            d[o + 2] = phase * 0.45 + Math.sin(phase) * 0.32;
            d[o + 3] = open * (1.14 - rank * 0.08);
            d[o + 4] = hue[0];
            d[o + 5] = hue[1];
            d[o + 6] = hue[2];
            d[o + 7] = open * (1 + 0.085 * Math.sin(time * 6.3 + i));
            pools.set(start + alive, x, z, 0.72, d[o + 7] * 0.37, hue);
            alive += 1;
        }
        return alive;
    }
}
