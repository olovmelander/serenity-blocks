/**
 * The water that still holds together before it breaks into drops.
 * One strip per stream, in a single instanced draw. Each follows a parabola
 * from the vent to the ground or winds up the moving axis of a steam devil.
 * The lit interval travels down the curve. Beyond it the tail breaks up
 * into beads. All ages are local to the same sources that feed the steam.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, abs, attribute, cos, dot, float, length, max, mix,
    positionGeometry, sin, smoothstep, step, varying, vec2, vec3, vec4,
} from 'three/tsl';
import {
    BOILS_MAX, BOIL_THIN, CHALICE, EVENT_SLOTS, IRIS_RADIUS, LADDER_MAX, TAU,
    smooth, tbCardClear, tbFxMaterial, tbPart,
} from './thermal-bloom-tsl.js';

const AQUA = [0.09, 0.88, 1];
const GOLD = [1, 0.59, 0.11];
const ROSE = [1, 0.23, 0.31];
const OPAL = [0.56, 1, 0.92];
const SPECTRUM = [AQUA, OPAL, GOLD, ROSE, GOLD, OPAL];
// 16 boil-overs × 5, 12 fills, 10 rungs × 2, the devils, 12 cone jets
// and 24 at the Iris. Unused streams never enter the vertex stage.
const FAN = 12;
const CROWN = 24;
const BLOOM = { life: 4.6, source: 0.24, travel: 0.59 };
const RETURN = { life: 2.8, source: 0.84, travel: -0.75 };
const PERFECT = { life: 11, source: 0.24, travel: 0.94 };
const CAPACITY = BOILS_MAX * 5 + EVENT_SLOTS.fills + LADDER_MAX * 2 + EVENT_SLOTS.devils * 2 + FAN + CROWN;
const STRIDE = 16;

function streamMaterial(u) {
    const material = tbFxMaterial('ThermalBloomStreams');
    const start = attribute('tbOrigin', 'vec4'); // xyz and width at reference height
    const arc = attribute('tbArc', 'vec4'); // horizontal travel, height, spiral radius
    const light = attribute('tbLight', 'vec4'); // tint and power
    const interval = attribute('tbFlight', 'vec4'); // tail, tip, flow, angle
    const st = positionGeometry.xy;
    const k = mix(interval.x, interval.y, st.y);
    const vFlow = varying(vec4(st.x, k, interval.z, st.y), 'tbFlow');
    const vLight = varying(light, 'tbColour');
    material.positionNode = Fn(() => {
        const spiral = step(0.01, arc.w);
        const angle = k.mul(9.4).add(interval.w);
        const orbit = vec2(cos(angle), sin(angle));
        const radius = arc.w.mul(k.mul(0.6).add(0.53));
        const gust = sin(u.weather.w.mul(1.7).add(interval.w).add(k.mul(4.5)));
        const bow = k.mul(k.oneMinus()).mul(arc.y).mul(spiral.oneMinus());
        const lateral = arc.xz.mul(k).add(orbit.mul(radius))
            .add(u.windDir.mul(gust.mul(0.065).add(0.16)).mul(bow));
        const lift = mix(k.mul(k.oneMinus()).mul(4), k, spiral).mul(arc.y);
        const p = start.xyz.add(vec3(lateral.x, lift, lateral.y)).toVar();
        // Keep the strip perpendicular to the projected tangent, including
        // at the apex. A jet pointing straight at the camera narrows to zero.
        const dxz = arc.xz.add(vec2(orbit.y.negate(), orbit.x).mul(radius.mul(9.4))).add(orbit.mul(arc.w.mul(0.6)));
        const dy = mix(float(4).sub(k.mul(8)), float(1), spiral).mul(arc.y);
        const tangent = vec3(dxz.x, dy, dxz.y);
        const axis = vec2(dot(tangent, u.camRight), dot(tangent, u.camUp));
        const side = u.camUp.mul(axis.x).sub(u.camRight.mul(axis.y)).div(max(length(axis), 0.001));
        const size = max(u.pixelAngle.mul(1.35), start.w.mul(0.0013)).mul(length(p.sub(u.camPos)));
        return p.add(side.mul(st.x.mul(size)));
    })();
    material.colorNode = Fn(() => {
        const across = abs(vFlow.x);
        const flow = vFlow.y.mul(19).sub(vFlow.z);
        const bead = smoothstep(0.38, 0.96, sin(flow.mul(TAU)));
        const breakup = smoothstep(0.17, 0.84, vFlow.y).mul(0.98);
        const sparkle = smoothstep(0.51, 0.98, sin(flow.mul(2.85))).mul(bead);
        const thread = smoothstep(0.04, 0.42, across).oneMinus();
        const haze = smoothstep(0.02, 1, across).oneMinus();
        const fade = smoothstep(0, 0.11, vFlow.w).mul(smoothstep(0.83, 1, vFlow.w).oneMinus());
        const current = mix(float(1), bead, breakup);
        const silver = thread.mul(current.mul(0.78).add(sparkle.mul(1.25)));
        const tint = haze.mul(current.mul(0.58).add(0.1));
        const colour = vLight.rgb.mul(tint.add(silver)).add(vec3(0.75, 0.92, 1).mul(silver.mul(0.53)));
        const intensity = vLight.w.mul(fade).mul(tbCardClear(u, 0.025));
        return vec4(colour.mul(intensity), 0);
    })();
    return material;
}

export function createStreams(u, tier) {
    const segments = tier.matOctaves === 1 ? 18 : 32;
    const g = new THREE.InstancedBufferGeometry();
    const points = [];
    const indices = [];
    for (let i = 0; i <= segments; i++) {
        const v = i / segments;
        const j = 2 * i;
        points.push(-1, v, 0, 1, v, 0);
        if (i !== segments) indices.push(j, j + 1, j + 2, j + 2, j + 1, j + 3);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    g.setIndex(indices);
    const buffer = new THREE.InstancedInterleavedBuffer(new Float32Array(CAPACITY * STRIDE), STRIDE);
    buffer.setUsage(THREE.DynamicDrawUsage);
    ['tbOrigin', 'tbArc', 'tbLight', 'tbFlight'].forEach((name, i) => {
        g.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, 4, i * 4));
    });
    const part = tbPart('ThermalBloomStreams', g, streamMaterial(u), 65);
    g.instanceCount = 0;
    let count = 0;
    let calm = false;
    let intensity = 1;
    const jet = (x, y, z, width, dx, height, dz, colour, power, age, duration, seed, twist = 0, sinceFeed = age) => {
        if (age <= 0 || sinceFeed >= duration || count >= CAPACITY) return;
        const row = count++;
        const held = duration === Infinity;
        const fade = smooth(0, 0.24, age) * (held ? 1 : 1 - smooth(duration * 0.68, duration, sinceFeed));
        const head = smooth(0, Math.min(1.45, duration * 0.54), age);
        const tail = held ? 0 : smooth(duration * 0.61, duration + 0.15, sinceFeed);
        const flow = calm ? seed : age * 3.4 + seed;
        g.attributes.tbOrigin.setXYZW(row, x, y, z, width);
        g.attributes.tbArc.setXYZW(row, dx, height, dz, twist);
        g.attributes.tbLight.setXYZW(row, colour[0], colour[1], colour[2], power * fade * intensity);
        const spin = calm || !twist ? 0 : age * 2.4;
        g.attributes.tbFlight.setXYZW(row, tail, head, flow, seed + spin);
    };
    part.update = (world, t) => {
        count = 0;
        calm = world.reducedMotion;
        intensity = (calm ? 0.56 : 1) * (1 - world.cold);
        const {
            plan, perfect, quad, flower,
        } = world;
        const [ex, , ez] = plan.eye;
        const [cx, cy, cz] = plan.chalice;
        // A lock opens a low, coloured cup. A hard drop pierces it with
        // a taller, narrower sheaf that follows the speed of the drop.
        for (const b of world.boils) {
            const age = t - b.start;
            if (age > 1.65) continue;
            const size = b.cell * (b.narrow ? 0.48 : 1);
            const rays = b.hard ? 5 : 4;
            const thin = b.cut < 0 ? 1 : 1 - smooth(b.cut, b.cut + BOIL_THIN, t);
            if (thin === 0) continue;
            for (let i = 0; i < rays; i++) {
                const a = (i * TAU) / rays + b.seed;
                const reach = size * (b.hard ? 2.4 : 3.1);
                const high = size * (b.hard ? 4.7 + 4 * b.drop : 1.35) * (1 + 0.19 * Math.cos(a * 2));
                jet(
                    b.x,
                    b.y,
                    b.z,
                    b.hard ? 3.8 : 3.2,
                    reach * Math.cos(a),
                    high,
                    reach * Math.sin(a),
                    b.rgb,
                    (b.hard ? 1.36 : 1.1) * thin,
                    age,
                    b.hard ? 1.65 : 1.08,
                    a,
                );
            }
        }
        // One arch for each sealed line, on either bank. The existing fill
        // schedule staggers both the rows and their downstream cascades.
        for (const f of world.fills) {
            const age = t - f.start;
            if (age < 0 || age >= 2.35) continue;
            const dir = (f.side ? 1 : -1) * (world.mirrored ? -1 : 1);
            const y = f.side ? world.parts.terraces?.heightAt?.(f.x, f.z) || 0 : 0;
            const wave = f.code % 3;
            jet(
                f.x,
                y + 0.28,
                f.z,
                3.9,
                dir * f.cell * (5.6 + wave),
                f.cell * (2.4 + wave * 0.55),
                f.cell * -0.75,
                wave === 1 ? GOLD : AQUA,
                1.32,
                age,
                2.35,
                f.code,
            );
        }
        // A fed chain leaves a pair of flaring spouts on each rung. When
        // the chain breaks, their trails fall away in descending order.
        for (const v of world.ladder) {
            const age = t - v.start;
            const dying = t - v.out;
            const released = v.out > v.start && dying >= 0;
            const fall = released ? smooth(0, 1.6, dying) : 0;
            if (fall >= 1) continue;
            const height = v.cell * (2.3 + Math.min(v.link, 10) * 0.26) * (1 - fall);
            for (let i = -1; i <= 1; i += 2) {
                jet(
                    v.x,
                    v.y,
                    v.z,
                    3,
                    v.cell * i * (1.2 + 3 * fall),
                    height,
                    v.cell * -1.5,
                    v.rgb,
                    0.93 * (1 - fall),
                    age,
                    Infinity,
                    v.link + i,
                );
            }
        }
        // A twist unwinds in two coloured threads around each moving funnel.
        for (const d of world.devils) {
            for (let i = 0; i < 2; i++) {
                jet(
                    d.x,
                    0.25,
                    d.z,
                    3.1,
                    0,
                    d.height * 0.72,
                    0,
                    i ? AQUA : ROSE,
                    1.18,
                    (t - d.start) * 1.8,
                    d.life * 1.8,
                    d.seed + i * Math.PI,
                    d.radius * 1.55,
                );
            }
        }
        // A four-line column sheds a fan of secondary, pearl-tipped jets.
        // A feed prolongs the tail without cutting off the head of a live jet.
        const erupt = t - quad.at;
        const fed = t - quad.kickAt;
        if (erupt >= 0 && fed < 9) {
            for (let i = 0; i < FAN; i++) {
                const a = i * 2.4;
                const spread = 14 + (i % 5) * 4.6;
                const delay = 0.4 + (i % 4) * 0.17;
                jet(
                    cx,
                    cy + CHALICE.height,
                    cz,
                    4.1,
                    Math.cos(a) * spread,
                    19 + (i % 4) * 7.6,
                    Math.sin(a) * spread,
                    i % 3 ? OPAL : GOLD,
                    1.4,
                    erupt - delay,
                    7.8,
                    i,
                    0,
                    fed - delay,
                );
            }
        }
        // Back-to-back stamens unfold from the throat. A perfect clear
        // opens a much higher crown, in two staggered flights of twelve.
        const crowned = t - perfect.fedAt < 12;
        // When a streak breaks, a low ring folds back into the water.
        // Leave the larger crown intact if the break follows a perfect clear.
        const closing = !crowned && world.b2b === 0 && world.lastB2BBreak > flower.at;
        const flowerAt = closing ? world.lastB2BBreak : flower.at;
        const open = t - (crowned ? perfect.at : flowerAt);
        const pattern = closing ? RETURN : BLOOM;
        const { life, source, travel } = crowned ? PERFECT : pattern;
        if (open >= 0 && (crowned || open < life)) {
            const rays = crowned ? CROWN : 6 + 2 * flower.level;
            const radius = IRIS_RADIUS * (1 + world.heat);
            const ox = ex + (ex - world.heatAnchor[0]) * world.heat;
            const oz = ez + (ez - world.heatAnchor[1]) * world.heat;
            const from = radius * source;
            const reach = radius * travel;
            for (let i = 0; i < rays; i++) {
                const a = (i * TAU) / rays + (crowned ? perfect.at % TAU : flower.turn);
                const x = Math.cos(a);
                const z = Math.sin(a);
                const high = crowned ? (i % 2 ? 31 : 48) + Math.cos(a * 3) * 8 : 8 + flower.level * 2;
                const delay = crowned ? (i % 2) * 0.68 + 0.17 * Math.sin(a) + 0.21 : 0;
                jet(
                    ox + x * from,
                    0,
                    oz + z * from,
                    crowned ? 4.65 : 3.3,
                    x * reach,
                    closing ? 4.5 : high,
                    z * reach,
                    closing ? OPAL : SPECTRUM[i % SPECTRUM.length],
                    crowned ? 1.68 : 0.97,
                    open - delay,
                    life,
                    i * 0.78,
                    0,
                    crowned ? t - perfect.fedAt - delay : open,
                );
            }
        }
        g.instanceCount = count;
        if (count) {
            buffer.clearUpdateRanges();
            buffer.addUpdateRange(0, count * STRIDE);
            buffer.needsUpdate = true;
        }
    };
    return part;
}
