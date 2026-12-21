/** Short flights in the sky beside the well. Only a launch writes particle data.
 * The vertex shader follows a quadratic arc and stretches each glint along its
 * tangent. One bounded batch covers simultaneous drops, clears and celebrations.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, abs, attribute, clamp, exp, float, length, max, min, mix, positionGeometry,
    smoothstep, step, uniform, vec2, vec4, vertexStage,
} from 'three/tsl';
import { eventClearance } from './chromadelic-highway-events-fx.js';
import { LANE_COLORS_HEX } from './chromadelic-highway-road.js';
import { seededRandom } from './chromadelic-highway-planet-events.js';

const colors = LANE_COLORS_HEX.map((hex) => new THREE.Color(hex));
const gold = new THREE.Color('#ffbe52');
const ice = new THREE.Color('#77faff');
const rose = new THREE.Color('#ff64bd');
const accents = [ice, rose, gold];

export function createPrismSparks({ shared, count }) {
    const {
        uTime, uCardRectPx, uViewportPx, uBoardActive, uTwistMotion,
    } = shared;
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([
        -1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0,
    ], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    const stride = 12;
    const buffer = new THREE.InstancedInterleavedBuffer(new Float32Array(count * stride), stride);
    buffer.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('pathStart', new THREE.InterleavedBufferAttribute(buffer, 4, 0));
    geometry.setAttribute('pathBend', new THREE.InterleavedBufferAttribute(buffer, 4, 4));
    geometry.setAttribute('sparkLight', new THREE.InterleavedBufferAttribute(buffer, 4, 8));
    const uGain = uniform(1);
    const material = new THREE.MeshBasicNodeMaterial({
        transparent: true,
        premultipliedAlpha: true,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthTest: false,
        depthWrite: false,
        forceSinglePass: true,
    });
    material.name = 'chromadelic-sparks';
    const path = attribute('pathStart', 'vec4');
    const bend = attribute('pathBend', 'vec4');
    const light = attribute('sparkLight', 'vec4');
    const age = clamp(uTime.sub(bend.z).mul(bend.w), 0, 1);
    const t = mix(float(0.43), age, uTwistMotion);
    const life = smoothstep(0, 0.09, age).mul(float(1).sub(smoothstep(0.47, 1, age)));
    const right = step(0, path.x);
    const sign = right.mul(2).sub(1);
    const edge = mix(uViewportPx.x.mul(mix(0.41, 0.59, right)), mix(uCardRectPx.x, uCardRectPx.z, right), uBoardActive);
    const room = max(mix(edge, uViewportPx.x.sub(edge), right), 0);
    const scale = vec2(room.mul(sign), uViewportPx.y);
    const tangent = path.zw.add(bend.xy.mul(float(1).sub(t.mul(2)))).mul(scale);
    const speed = max(length(tangent), 0.001);
    const radius = max(2, min(uViewportPx.y.mul(0.008), room.mul(0.052))).mul(light.w);
    const stretch = min(speed.mul(bend.w).mul(0.034), radius.mul(9)).mul(uTwistMotion);
    material.vertexNode = Fn(() => {
        const origin = vec2(abs(path.x), path.y);
        const curve = origin.add(path.zw.mul(t)).add(bend.xy.mul(t.mul(float(1).sub(t))));
        const center = vec2(edge, 0).add(curve.mul(scale));
        const dir = tangent.div(speed);
        const axis = positionGeometry.xy;
        const along = axis.x.mul(radius).add(axis.x.sub(1).mul(stretch).mul(0.5));
        const offset = dir.mul(along).add(vec2(dir.y.negate(), dir.x).mul(axis.y.mul(radius)));
        const px = center.add(offset.mul(step(0.001, life)));
        return vec4(px.div(uViewportPx).mul(vec2(2, -2)).add(vec2(-1, 1)), 0.5, 1);
    })();
    const radiance = vertexStage(light.xyz.mul(life).mul(smoothstep(12, 56, room)));
    const aspect = vertexStage(stretch.div(max(radius, 0.001)));
    material.outputNode = Fn(() => {
        const q = positionGeometry.xy;
        const x = q.x.add(q.x.sub(1).mul(aspect).mul(0.5));
        const y = abs(q.y);
        const star = exp(abs(x).add(y).mul(-5.4)).mul(4.2);
        const trail = exp(y.mul(y).mul(-35)).mul(smoothstep(-1, 0.82, q.x))
            .mul(float(1).sub(smoothstep(-0.15, 0.22, x)));
        const glow = exp(x.mul(x).add(y.mul(y)).mul(-4)).mul(0.36);
        const energy = star.add(trail).add(glow).mul(eventClearance(shared)).mul(uGain);
        return vec4(radiance.mul(energy), 0);
    })();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = material.name;
    mesh.frustumCulled = false;
    mesh.renderOrder = 19;

    // Each family owns a slice. Repeated cascades cannot evict the perfect-clear finale.
    const ranges = {
        drop: [0, 0.08],
        clear: [0.08, 0.46],
        level: [0.46, 0.63],
        perfect: [0.63, 1],
        dusk: [0, 1],
    };
    let serial = 0;
    let end = -1;
    let density = 1;
    function reset() {
        serial = 0;
        end = -1;
        buffer.array.fill(0);
        geometry.instanceCount = 1;
        buffer.needsUpdate = true;
    }
    reset();
    function launch(kind, now, lines = 1) {
        if (kind === 'dusk') reset();
        const random = seededRandom(++serial * 7919);
        const [lo, hi] = ranges[kind];
        const start = Math.floor(lo * count);
        const limit = Math.floor(hi * count);
        const fraction = kind === 'clear' ? [0, 0.24, 0.46, 0.7, 1][lines] : 1;
        const size = Math.floor((limit - start) * density * fraction);
        buffer.array.fill(0, stride * start, stride * limit);
        for (let i = 0; i < size; i++) {
            const side = i % 2 ? 1 : -1;
            const j = Math.floor(i / 2);
            const strand = j % lines;
            const f = random();
            const g = random();
            let x = 0.04;
            let y = 0.64;
            let dx = 0.86 * f;
            let dy = 0;
            let bx = 0;
            let by = 0;
            let delay = 0.1 * g;
            let duration = 0.72;
            let color = ice;
            let gain = 1;
            if (kind === 'drop') {
                y = 0.86;
                dy = -0.22 * g;
                dx *= 0.58;
                by = -0.22;
                color = gold;
                duration = 0.32;
            } else if (kind === 'clear') {
                // Single skips across the horizon. Two streams cross. Three
                // fan upwards. Four peel apart into spectrum-coloured wings.
                const spread = strand - (lines - 1) * 0.5;
                dx = 0.42 + 0.55 * f;
                dy = (g - 0.5) * 0.078 - 0.08;
                if (lines === 2) {
                    y += spread * 0.16;
                    dy -= spread * 0.39;
                } else if (lines >= 3) {
                    dy -= 0.15 + spread * 0.16;
                    bx = 0.34;
                }
                by = lines === 4 ? 0.19 : -0.26 * f;
                delay += 0.055 * strand;
                duration = 0.53 + lines * 0.14;
                color = lines === 4 ? colors[(strand * 2 + (side > 0 ? 1 : 0)) % 7] : accents[strand];
            } else if (kind === 'level') {
                x += 0.91 * f;
                y = 0.95;
                dx = 0.02;
                dy = -0.92;
                duration = 0.86 + g * 0.62;
                delay += 0.24 * f;
                color = j % 3 ? gold : ice;
            } else if (kind === 'perfect') {
                // Two successive shells blossom on either side of the crown.
                const second = j % 3 === 0;
                const angle = j * 2.39996;
                const reach = 0.16 + 0.29 * f;
                x = second ? 0.38 : 0.61;
                y = second ? 0.72 : 0.5;
                dx = Math.cos(angle) * reach;
                dy = Math.sin(angle) * reach * 0.67 + 0.1;
                by = -0.44;
                delay += second ? 0.58 : 0.13;
                duration = 1.1 + g * 0.48;
                color = second ? gold : colors[j % 7];
                gain = 1.14;
            } else {
                x += f * 0.88;
                y = g * 0.43;
                dx = (random() - 0.5) * 0.18;
                dy = 0.53;
                duration = 2.8 + f;
                delay += random() * 1.8;
                color = j % 2 ? rose : gold;
                gain = 0.22;
            }
            const birth = now + delay;
            end = Math.max(end, birth + duration);
            const { array } = buffer;
            const offset = (start + i) * stride;
            array[offset] = x * side;
            array[offset + 1] = y;
            array[offset + 2] = dx;
            array[offset + 3] = dy;
            array[offset + 4] = bx;
            array[offset + 5] = by;
            array[offset + 6] = birth;
            array[offset + 7] = 1 / duration;
            array[offset + 8] = color.r * gain;
            array[offset + 9] = color.g * gain;
            array[offset + 10] = color.b * gain;
            array[offset + 11] = 0.58 + random() * 1.1;
        }
        geometry.instanceCount = Math.max(geometry.instanceCount, start + size);
        buffer.needsUpdate = true;
    }
    return {
        mesh,
        material,
        launch,
        reset,
        setDensity(value) { density = THREE.MathUtils.clamp(value, 0.25, 1); },
        update(now, gain) {
            uGain.value = gain;
            if (now > end) geometry.instanceCount = 1;
        },
        dispose() {
            geometry.dispose();
            material.dispose();
        },
    };
}
