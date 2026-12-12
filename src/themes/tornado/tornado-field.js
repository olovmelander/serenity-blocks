/**
 * Tornado — the prairie: the field to the horizon, the wheat round the lens, the power line.
 *
 * The ground is one disc shaded per pixel: wheat lit by the low sun that shines in under the
 * storm, gusts crossing it as pale sheen, the funnel's long shadow lying away from the sun, the
 * gust rings a locked piece sends out and the dust front of a four-line clear. Round the lens the
 * same field is real geometry: stalks with ears, bent toward the funnel by the inflow and laid
 * flat by the same rings, so the picture has a foreground that moves.
 *
 * The field is not one tone. Pools of sun drift across it (the deck lets the light through in
 * patches: bands of gold and shade out on the plain, a pool passing over the stalks at the
 * lens), tramlines run through the crop toward the place the funnel stands, a new level sends a
 * band of light in from the horizon, and a perfect clear lights all of it.
 */
import * as THREE from 'three/webgpu';
import {
    Fn,
    abs,
    attribute,
    cameraPosition,
    clamp,
    cos,
    dot,
    exp,
    float,
    fract,
    fwidth,
    length,
    max,
    mix,
    normalize,
    positionGeometry,
    positionWorld,
    sin,
    smoothstep,
    texture,
    varying,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';
import {
    POWER_LINE, POWER_LINE_ARM_YAW, TAU, WORLD, mulberry32, powerLinePole, powerLineReach, powerLineWire,
} from './tornado-core.js';
import {
    FLASHES, RINGS, funnelCentreNode, noiseAt, tnGauss,
} from './tornado-tsl.js';
import { drainSteps } from '../shared/build-steps.js';
import { WHEAT_INDICES, WHEAT_VERTICES } from './tornado-wheat-mesh.js';

/** How far the stalks reach from the lens, metres. */
export const WHEAT_REACH = 58;
const WHEAT_NEAR = 1.3;

/** The gust rings' light and push at a ground point: (rgb glow, push 0..1). */
function ringsAt(u, p) {
    // A plain sum (no variables): the stalks build this in the vertex stage outside any Fn.
    let glow = vec3(0.0);
    let push = float(0.0);
    for (let i = 0; i < RINGS; i += 1) {
        const shape = u.rings.element(i * 2); // (x, z, radius, strength)
        const paint = u.rings.element(i * 2 + 1); // (rgb, width)
        const front = tnGauss(length(p.sub(shape.xy)).sub(shape.z).div(max(paint.w, 0.5))).mul(shape.w);
        glow = glow.add(paint.rgb.mul(front));
        push = push.add(front);
    }
    return { glow, push };
}

/** Tramlines: pairs of wheel tracks this far apart, each this far off the pair's middle. */
const TRAM_EVERY = 24;
const TRAM_HALF = 0.95;

/**
 * The pools of sun on the field at a ground point, 0 (under the deck's shade) to 1: two reads
 * that drift with the weather. A perfect clear lights the whole field.
 */
function poolsAt(u, noise, p, level = null) {
    const read = (uvNode) => (level === null ? texture(noise, uvNode) : noiseAt(noise, uvNode, level));
    // Pools some thirty metres across (the stand at the lens is banded with them) inside
    // fields of light half a kilometre wide (the whole foreground goes gold, then into shade).
    const near = read(p.mul(vec2(0.0058, 0.013)).add(u.pools.mul(3.4))).b;
    const wide = read(p.div(1900.0).add(u.pools.mul(0.52)).add(0.31)).r;
    return mix(smoothstep(0.37, 0.59, near.mul(0.7).add(wide.mul(0.3))), float(1.0), u.open);
}

/** The band of sun a new level sends in from the horizon: 0..1 at `far` metres from the lens. */
function sweepAt(u, far) {
    return tnGauss(far.sub(u.sweep.x).div(u.sweep.z)).mul(u.sweep.y);
}

/**
 * The tramlines at a ground point, 0..1: two wheel tracks every TRAM_EVERY metres, run toward
 * the funnel (u.tram), the lens standing between two pairs.
 */
function tramAt(u, p) {
    const across = p.x.mul(u.tram.y).sub(p.y.mul(u.tram.x));
    const off = fract(across.div(TRAM_EVERY)).sub(0.5).abs().oneMinus()
        .sub(0.5)
        .mul(TRAM_EVERY);
    return tnGauss(off.abs().sub(TRAM_HALF).div(0.2));
}

/** The dust front of a four-line clear: 0..1 at a ground point. */
function shockAt(u, p) {
    const fromFoot = length(p.sub(u.axis.xz));
    return tnGauss(fromFoot.sub(u.shock.x).div(u.shock.x.mul(0.06).add(26.0))).mul(u.shock.y);
}

function createGround({ u, noise }) {
    const geometry = new THREE.CircleGeometry(12000, 48);
    geometry.rotateX(-Math.PI / 2);
    const material = new THREE.MeshBasicNodeMaterial({ fog: false });
    material.fragmentNode = Fn(() => {
        const p = positionWorld.xz.toVar();
        const far = length(positionWorld.sub(cameraPosition)).toVar();
        const sunXZ = normalize(u.sunDir.xz).toVar();

        // Gusts: pale sheen where the stalks lean and show their undersides.
        const g1 = texture(noise, p.div(95.0).add(u.gust)).r;
        const g2 = texture(noise, p.div(24.0).add(u.gust.mul(2.3))).g;
        const sheen = smoothstep(0.42, 0.8, g1).mul(g2.mul(0.5).add(0.5)).toVar();
        const grain = texture(noise, p.div(3.3)).a;
        // The deck lets the sun through in patches: pools of gold drifting over a shaded plain.
        const pool = poolsAt(u, noise, p).toVar();
        const light = mix(float(0.18), float(0.92), pool).mul(grain.mul(0.56).add(0.57)).toVar();
        light.addAssign(sheen.mul(0.25));
        // Tramlines: the crop is thin on the wheel tracks and the soil shows (lost where a track
        // is under a pixel, and broken here and there where the crop has closed over it).
        const tram = tramAt(u, p).mul(exp(far.div(-420.0)))
            .mul(smoothstep(0.3, 0.5, texture(noise, p.div(210.0)).g))
            .toVar();
        light.mulAssign(tram.mul(-0.26).add(1.0));

        // The funnel's shadow, lying away from the sun and widening.
        const rel = p.sub(funnelCentreNode(u, float(0.0)).xz).toVar();
        const along = dot(rel, sunXZ).negate().toVar();
        const across = rel.x.mul(sunXZ.y).sub(rel.y.mul(sunXZ.x));
        const width = max(along, 0.0).mul(0.1).add(float(WORLD.radiusGround).mul(u.girth).mul(1.4));
        const shadow = smoothstep(0.0, 60.0, along).mul(tnGauss(across.div(width)))
            .mul(exp(max(along, 0.0).div(-1900.0))).mul(u.contact);
        light.mulAssign(shadow.mul(-0.72).add(1.0));

        const col = mix(u.wheatShade, u.wheatLit, clamp(light, 0.0, 1.3)).toVar();
        col.mulAssign(smoothstep(22.0, 62.0, far).mul(0.76).add(0.24));
        const facing = dot(p.div(max(length(p), 0.01)), sunXZ).max(0.0);
        col.addAssign(u.sun.mul(tnGauss(facing.oneMinus().div(0.037))).mul(sheen.add(0.16))
            .mul(u.skyLight.x.mul(0.45)).mul(smoothstep(8.0, 58.0, far)));
        col.mulAssign(u.skyLight.w.mul(-0.5).add(1.0));
        // A new level: a band of sun runs in from the horizon (the hour's own light on the crop).
        col.mulAssign(sweepAt(u, far).mul(1.25).add(1.0));
        // Dust thickens toward the foot.
        col.assign(mix(col, u.dust.mul(0.8), exp(length(rel).div(-150.0)).mul(0.6)));

        const ring = ringsAt(u, p);
        col.addAssign(ring.glow.mul(0.22).add(u.wheatLit.mul(ring.push).mul(0.2)));
        const shock = shockAt(u, p);
        col.assign(mix(col, u.dust.mul(1.5).add(u.sun.mul(0.12)), clamp(shock, 0.0, 1.0).mul(0.8)));
        for (let i = 0; i < FLASHES; i += 1) {
            const f = u.flashes.element(i);
            const lit = exp(length(p.sub(f.xy)).div(max(f.w.mul(1.2), 1.0)).negate()).mul(f.z);
            col.addAssign(u.bolt.mul(lit).mul(0.13));
        }
        col.assign(mix(col, u.haze, exp(far.div(-2600.0)).oneMinus()));
        return vec4(col, 1.0);
    })();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 10;
    mesh.name = 'tornado-ground';
    return mesh;
}

function wheatGeometry(close) {
    const geometry = new THREE.InstancedBufferGeometry();
    if (close) {
        const count = WHEAT_VERTICES.length / 4;
        const positions = new Float32Array(count * 3);
        const parts = new Float32Array(count);
        for (let i = 0; i < count; i += 1) {
            for (let k = 0; k < 3; k += 1) positions[i * 3 + k] = WHEAT_VERTICES[i * 4 + k] * 0.001;
            parts[i] = WHEAT_VERTICES[i * 4 + 3];
        }
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geometry.setAttribute('aPart', new THREE.BufferAttribute(parts, 1));
        geometry.setIndex(WHEAT_INDICES);
        return geometry;
    }
    // One stalk: a strip five rows tall, widened into an ear near the top.
    const rowsUp = 5;
    const positions = [];
    const index = [];
    for (let r = 0; r <= rowsUp; r += 1) {
        positions.push(-0.5, r / rowsUp, 0, 0.5, r / rowsUp, 0);
        if (r < rowsUp) {
            const o = r * 2;
            index.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
        }
    }
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(index);
    return geometry;
}

function createWheat({ u, noise, tier }, close = false) {
    const geometry = wheatGeometry(close);
    // Replace strips with modelled heads within the tier's vertex budget.
    const heads = Math.round(tier.wheat ** 0.55);
    const count = close ? heads : tier.wheat - 15 * heads;
    const rand = mulberry32(close ? 431 : 4242);
    const data = new Float32Array(count * 4);
    for (let i = 0; i < count; i += 1) {
        // Dense underfoot, thinning with distance; a fan in front of the lens.
        const r = close ? 1.45 + rand() ** 1.4 * 3.8 : WHEAT_NEAR * (WHEAT_REACH / WHEAT_NEAR) ** rand();
        const a = (rand() - 0.5) * (close ? 1.61 : 1.86);
        data[i * 4] = Math.sin(a) * r;
        data[i * 4 + 1] = -Math.cos(a) * r;
        data[i * 4 + 2] = close ? 0.98 + rand() * 0.47 : 0.72 + rand() * 0.42;
        data[i * 4 + 3] = rand();
    }
    geometry.setAttribute('aStalk', new THREE.InstancedBufferAttribute(data, 4));
    geometry.instanceCount = count;

    const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false });
    const stalk = attribute('aStalk', 'vec4');
    const root = vec2(stalk.x, stalk.y);
    const { y } = positionGeometry;
    const seed = stalk.w;
    const range = length(root);

    const gustRead = noiseAt(noise, root.div(95.0).add(u.gust)).r;
    const gust = smoothstep(0.35, 0.8, gustRead);
    const ring = ringsAt(u, root);
    const shock = shockAt(u, root);
    // Toward the funnel with the inflow, each stalk turned a little its own way.
    const inflow = normalize(u.axis.xz.sub(root));
    const stray = fract(seed.mul(13.7)).sub(0.5).mul(1.5);
    const toFunnel = vec2(
        inflow.x.mul(cos(stray)).sub(inflow.y.mul(sin(stray))),
        inflow.x.mul(sin(stray)).add(inflow.y.mul(cos(stray))),
    );
    const lean = float(0.14).add(gust.mul(0.53)).add(u.fury.mul(0.45)).mul(fract(seed.mul(5.3)).mul(0.9).add(0.55))
        .mul(u.open.mul(-0.67).add(1.0))
        .add(ring.push.mul(0.9))
        .add(shock.mul(1.4));
    // Let the tip follow a beat behind the stem as a gust crosses the rows.
    const wave = dot(root, vec2(0.74, 0.56)).add(u.wind.mul(2.8)).sub(y.mul(1.3));
    const sway = sin(wave).mul(0.115).add(sin(wave.mul(1.32).add(seed.mul(40.0))).mul(0.055));
    const bend = clamp(lean.add(sway), 0.0, 1.5);
    // The crop is short on the wheel tracks.
    const tram = tramAt(u, root).mul(smoothstep(0.3, 0.5, noiseAt(noise, root.div(210.0)).g));
    const tall = stalk.z.mul(smoothstep(WHEAT_REACH * 0.72, WHEAT_REACH, range).oneMinus())
        .mul(tram.mul(-0.36).add(1.0));
    const tip = y.mul(y).mul(tall);
    // The ear: a bulge near the top; stalks further off are drawn wider so the field stays full.
    const ear = smoothstep(0.58, 0.8, y).mul(smoothstep(0.92, 1.0, y).mul(-0.75).add(1.0));
    const widthAt = float(0.0035).add(ear.mul(0.015)).mul(range.mul(0.075).add(1.0));
    const across = normalize(vec3(u.camRight.x, 0.0, u.camRight.z));
    let offset = across.mul(positionGeometry.x.mul(widthAt));
    if (close) {
        const angle = seed.mul(TAU).add(sway.mul(1.4));
        const p = positionGeometry;
        offset = vec3(
            p.x.mul(cos(angle)).sub(p.z.mul(sin(angle))),
            0,
            p.x.mul(sin(angle)).add(p.z.mul(cos(angle))),
        ).mul(1.36);
    }
    material.positionNode = vec3(root.x, 0.0, root.y)
        .add(offset)
        .add(vec3(0.0, y.mul(tall).mul(bend.mul(bend).mul(-0.26).add(1.0)), 0.0))
        .add(vec3(toFunnel.x, 0.0, toFunnel.y).mul(tip.mul(bend).mul(0.8)));

    const tone = varying(vec4(gust, ring.push.add(shock), seed, sway));
    const earAt = varying(ear);
    const ringGlow = varying(ring.glow);
    // The pool of sun this stalk stands in, and the band of light of a new level.
    const sunlit = varying(vec2(poolsAt(u, noise, root, 0), sweepAt(u, range)));
    const towardsSun = dot(normalize(root), normalize(u.sunDir.xz)).clamp(0, 1);
    const gild = varying(tnGauss(towardsSun.oneMinus().div(0.046)).mul(u.skyLight.x));
    const part = close ? varying(attribute('aPart', 'float')) : null;
    material.fragmentNode = Fn(() => {
        const far = length(positionWorld.sub(cameraPosition));
        const rim = gild.mul(1.65).add(0.21).mul(u.skyLight.y.mul(-0.3).add(1.0));
        const gleam = smoothstep(0.72, 1.04, tone.z.add(tone.w.mul(1.68))).toVar();
        if (close) {
            const head = smoothstep(1.5, 2.0, part);
            const keel = smoothstep(2.0, 3.0, part);
            const bristle = smoothstep(3.1, 4.0, part);
            const grain = mix(u.wheatShade.mul(0.53), u.wheatLit, keel.mul(0.62).add(0.17));
            const green = u.wheatShade.mul(vec3(0.79, 1.0, 0.72)).mul(y.add(0.44));
            const closeCol = mix(green, grain, head).mul(tone.z.mul(0.89).add(0.36)).toVar();
            closeCol.mulAssign(sunlit.x.mul(0.8).add(0.39));
            closeCol.addAssign(u.sun.mul(keel.mul(0.5).add(bristle).add(0.08)).mul(rim)
                .mul(gleam.add(0.44)).mul(sunlit.x.add(0.25)));
            closeCol.mulAssign(sunlit.y.mul(1.8).add(1.0));
            closeCol.addAssign(ringGlow.mul(0.43).mul(y));
            return vec4(closeCol.mul(u.skyLight.w.mul(-0.58).add(1)), 1.0);
        }
        // Dark between the stalks, the ears catching the low sun from behind.
        const lift = smoothstep(0.25, 1.0, clamp(y, 0.0, 1.0)).mul(tone.z.mul(0.5).add(0.5))
            .mul(clamp(abs(positionGeometry.x).mul(2.0), 0.0, 1.0).mul(-0.35).add(1.0));
        const col = mix(u.wheatShade.mul(0.85), u.wheatLit.mul(1.05), lift).toVar();
        col.mulAssign(mix(vec3(0.86, 1.0, 0.78), vec3(1.12, 0.94, 0.8), fract(tone.z.mul(7.31))));
        col.mulAssign(tone.x.mul(0.66).add(0.38).add(tone.w));
        col.mulAssign(mix(float(0.32), float(1.18), sunlit.x).mul(sunlit.y.mul(1.65).add(1.0)));
        // The stem low down is greener and in the crop's own shade.
        const low = smoothstep(0.05, 0.45, clamp(y, 0.0, 1.0)).oneMinus();
        col.assign(mix(col, col.mul(vec3(0.62, 0.7, 0.42)), low.mul(0.7)));
        // The ear: rows of grain (spikelets) up its length, each rounded, its edge catching the
        // light; faded to their mean where a row is under a pixel (far stalks).
        const earF = clamp(earAt, 0.0, 1.0);
        const rows = clamp(y, 0.0, 1.0).sub(0.58).div(0.4).mul(11.0)
            .add(tone.z.mul(3.0));
        const rowRoom = float(1.0).sub(smoothstep(0.3, 0.7, fwidth(rows)));
        const grain = cos(rows.mul(TAU)).mul(0.5).add(0.5);
        const rounded = clamp(abs(positionGeometry.x).mul(2.0), 0.0, 1.0);
        col.mulAssign(mix(float(1.0), grain.mul(0.32).add(0.78).mul(rounded.mul(-0.25).add(1.1)), earF.mul(rowRoom)));
        col.addAssign(u.sun.mul(earF).mul(gleam.mul(0.63).add(0.16)).mul(rim)
            .mul(mix(float(1.0), grain.mul(0.6).add(0.7), rowRoom))
            .mul(sunlit.x.mul(0.85).add(0.15)));
        col.mulAssign(u.skyLight.w.mul(-0.58).add(1));
        col.addAssign(ringGlow.mul(0.42).mul(lift).add(u.wheatLit.mul(tone.y).mul(0.18)));
        col.assign(mix(col, u.haze, exp(far.div(-2600.0)).oneMinus()));
        return vec4(col, 1.0);
    })();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = close ? 11 : 12;
    mesh.name = close ? 'tornado-ears' : 'tornado-wheat';
    return mesh;
}

/**
 * The power line (POWER_LINE, tornado-core.js): poles with a cross-arm, three wires sagging
 * between them, dark against the gap, for scale. The wires come in from a pole behind the lens
 * (out of frame on the right) and the line runs on until it is lost in the haze at the horizon.
 */
function createPoles({ u }) {
    const parts = [];
    const {
        height, armDrop, armLength, armThick, count,
    } = POWER_LINE;
    const pole = { x: 0, z: 0, tilt: 0 };
    // Pole −1 stands behind the lens and is never in view: only its wires are drawn.
    for (let i = 0; i < count; i += 1) {
        powerLinePole(i, pole);
        const post = new THREE.CylinderGeometry(0.145, 0.205, height, 7);
        post.translate(0, height / 2, 0);
        post.rotateZ(pole.tilt);
        post.translate(pole.x, 0, pole.z);
        // Square across the line, then leaned with the post (powerLineAttach follows the same steps).
        const arm = new THREE.BoxGeometry(armLength, armThick, armThick);
        arm.rotateY(POWER_LINE_ARM_YAW);
        arm.translate(0, height - armDrop, 0);
        arm.rotateZ(pole.tilt);
        arm.translate(pole.x, 0, pole.z);
        parts.push(post, arm);
        if (i < 5) {
            const fit = (piece, x, y) => {
                piece.translate(x, y, 0);
                piece.rotateY(POWER_LINE_ARM_YAW);
                piece.rotateZ(pole.tilt);
                piece.translate(pole.x, 0, pole.z);
                parts.push(piece);
            };
            const bar = height - armDrop;
            for (const sign of [-1, 1]) {
                const brace = new THREE.BoxGeometry(1.37, 0.078, 0.075);
                brace.rotateZ(sign * 0.68);
                fit(brace, sign * 0.55, bar - 0.48);
                const pin = sign * POWER_LINE.wireSpread;
                fit(new THREE.CylinderGeometry(0.084, 0.11, 0.25, 6), pin, bar + 0.18);
                fit(new THREE.CylinderGeometry(0.12, 0.14, 0.065, 6), pin, bar + 0.25);
            }
            fit(new THREE.BoxGeometry(0.38, 0.13, 0.37), 0, bar - 0.93);
        }
    }
    // Wire ribbons expand vertically with distance. Their ends
    // stay pegged to the pole as a gust lifts the belly of each wire.
    const spans = [];
    const at = [0, 0, 0];
    for (let i = -1; i + 1 < count; i += 1) {
        const segments = i < 1 ? 32 : 8;
        for (let w = -1; w <= 1; w += 1) {
            for (let s = 0; s <= segments; s += 1) {
                const t = s / segments;
                powerLineWire(i, w, t, at);
                const slack = Math.sin(t * Math.PI);
                const put = (sign) => spans.push(at[0], at[1], at[2], sign, slack, w);
                if (s > 0) {
                    put(-1);
                    put(1);
                }
                if (s < segments) {
                    put(-1);
                    put(1);
                }
                // Fill each quad below from four consecutive corners.
            }
        }
    }
    // Keep poles and wires in a single draw.
    let total = 0;
    parts.forEach((g) => {
        total += (g.index ? g.index.count : g.attributes.position.count);
    });
    const corners = (spans.length / 24) * 6;
    const merged = new Float32Array((total + corners) * 3);
    const cable = new Float32Array(merged.length);
    let o = 0;
    parts.forEach((g) => {
        const pos = g.attributes.position;
        const put = (vi) => {
            merged[o] = pos.getX(vi);
            merged[o + 1] = pos.getY(vi);
            merged[o + 2] = pos.getZ(vi);
            o += 3;
        };
        if (g.index) for (let i = 0; i < g.index.count; i += 1) put(g.index.getX(i));
        else for (let i = 0; i < pos.count; i += 1) put(i);
        g.dispose();
    });
    const order = [0, 1, 2, 1, 3, 2];
    for (let i = 0; i < spans.length; i += 24) {
        for (const corner of order) {
            const k = i + corner * 6;
            for (let j = 0; j < 3; j += 1) {
                merged[o] = spans[k + j];
                cable[o] = spans[k + 3 + j];
                o += 1;
            }
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(merged, 3));
    geometry.setAttribute('aCable', new THREE.BufferAttribute(cable, 3));
    const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false });
    const reach = powerLineReach();
    const wire = attribute('aCable', 'vec3');
    const spanRange = length(positionGeometry.sub(cameraPosition));
    const flutter = sin(u.wind.mul(2.5).add(positionGeometry.z.mul(0.13)).add(wire.z.mul(0.7)));
    const movement = wire.y.mul(u.fury.mul(0.22).add(0.058)).mul(flutter);
    const thickness = max(spanRange.mul(u.pixelAngle).mul(0.64), 0.033);
    material.positionNode = positionGeometry.add(vec3(movement, movement.mul(0.74), 0))
        .add(u.camUp.mul(wire.x.mul(thickness)));
    const isWire = varying(abs(wire.x));
    material.fragmentNode = Fn(() => {
        const far = length(positionWorld.sub(cameraPosition));
        // The haze, and past halfway out the line dissolves into it, gone by the last pole.
        const clear = exp(far.div(-2600.0)).mul(smoothstep(reach * 0.5, reach, far).oneMinus());
        const fade = clear.mul(isWire.mul(-0.2).add(1.0));
        const col = mix(vec3(0.009, 0.007, 0.011), u.haze, fade.oneMinus());
        return vec4(col, 1.0);
    })();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 14;
    mesh.name = 'tornado-poles';
    return mesh;
}

export function createField(options) {
    return drainSteps(createFieldSteps(options));
}

/**
 * `createField` as steps (the world's build breathes between them: shared/build-steps.js): the
 * ground and the wheat, then the power line. In one task the field held 17 ms of the Tornado's
 * first-visit switch (the power line 11 ms, the wheat 6 ms; 2026-10-31).
 */
export function* createFieldSteps({ u, noise, tier }) {
    const ground = createGround({ u, noise });
    const wheat = createWheat({ u, noise, tier });
    const ears = createWheat({ u, noise, tier }, true);
    wheat.add(ears);
    yield 'ground and wheat';
    const poles = createPoles({ u });
    return {
        ground,
        wheat,
        poles,
        dispose() {
            [ground, wheat, ears, poles].forEach((m) => {
                m.geometry.dispose();
                m.material.dispose();
            });
        },
    };
}
