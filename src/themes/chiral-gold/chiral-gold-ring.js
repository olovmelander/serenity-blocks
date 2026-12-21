/**
 * Nested gold arches, filigree and crown ornaments.
 *
 * Behind the towers a ring of gold stands half sunk in the water, arching over the board. It is
 * three open bands nested one inside the next (each a torc: an open ring with a bead on either
 * end), turning in their common plane in alternating senses, so at rest it reads as one ring
 * whose gaps drift.
 *
 * A chain of clears opens it: one band after another leaves the plane and the ring becomes an
 * armillary sphere turning about the board, faster with every step. A clear sends a pair of
 * comets over the arch from both feet, one each way, to cross at the crown. The four-line strike
 * sets the whole ring alight from the crown down.
 */

import * as THREE from 'three/webgpu';
import {
    abs,
    attribute,
    cos,
    dot,
    exp,
    float,
    floor,
    mix,
    normalView,
    positionGeometry,
    positionViewDirection,
    sin,
    smoothstep,
    step,
    uniform,
    uv,
    varying,
    vec2,
    vec3,
    pow2,
} from 'three/tsl';
import {
    AURUM,
    COMET_SLOTS,
    STAGE,
    TAU,
    cgGoldMaterial,
    cgPart,
} from './chiral-gold-tsl.js';

/** The three bands, outermost first: radius, tube, arc (turns), and the sense each one turns in. */
export const BANDS = Object.freeze([
    Object.freeze({
        radius: STAGE.ring.radius, tube: 0.11, arc: 0.93, sense: 1,
    }),
    Object.freeze({
        radius: STAGE.ring.radius - 0.5, tube: 0.065, arc: 0.9, sense: -1,
    }),
    Object.freeze({
        radius: STAGE.ring.radius - 0.9, tube: 0.037, arc: 0.86, sense: 1,
    }),
]);

/** Angle (radians, from +X, counter-clockwise) a band's arc starts at when its spin is 0. */
const arcStart = (band) => -Math.PI / 2 + ((1 - band.arc) * TAU) / 2;

/** Wrap an angle into (−π, π]. */
const wrapPi = (x) => x.sub(floor(x.add(Math.PI).div(TAU)).mul(TAU));

/**
 * The bands' gold: one material for all three, made once per hall. A band's constants come from
 * its mesh (`userData.cgBand`: u.bandShape, u.bandIndex, u.bandSpin), the same numbers the three
 * materials once held as literals.
 */
function bandMaterial(u) {
    if (u.shared.band) return u.shared.band;
    const material = cgGoldMaterial('ChiralGoldBand');
    u.shared.band = material;
    const shape = u.bandShape;
    const index = u.bandIndex;
    const st = uv();
    const brush = u.noise(vec2(st.x.mul(shape.x), st.y.mul(2.0))).r;
    // Band 1 is the middle alloy; 0 and 2 the outer two.
    const alloy = mix(mix(u.alloyA, u.alloyC, index.mul(0.5)), u.alloyB, step(0.5, index).mul(step(index, 1.5)));
    const roughness = float(0.11).add(brush.mul(0.14));

    // The angle of this fragment round the ring as the hall sees it.
    const phi = st.x.mul(shape.y).add(shape.z).add(u.bandSpin);
    let comets = float(0.0);
    for (let i = 0; i < COMET_SLOTS; i++) {
        const A = u.cometA[i];
        // Each band takes the comet a breath after the one outside it.
        const age = u.time.sub(A.x).sub(shape.w);
        const head = A.w.add(A.y.mul(age));
        const d = wrapPi(phi.sub(head)).mul(A.y.sign());
        const lead = exp(d.mul(d).mul(-900.0));
        const tail = exp(d.mul(5.5)).mul(step(d, 0.0));
        const env = exp(age.mul(-0.85)).mul(step(0.0, age)).mul(A.z);
        comets = comets.add(lead.mul(2.2).add(tail).mul(env));
    }
    // The four-line strike lights the ring from the crown down both sides (aurum.z: the blaze's
    // gain, which another strike raises while it burns instead of lighting it again).
    const aAge = u.time.sub(u.aurum.x).sub(AURUM.hush);
    const fromCrown = abs(wrapPi(phi.sub(Math.PI / 2)));
    const lit = smoothstep(0.0, 0.5, aAge.mul(7.0).sub(fromCrown)).mul(step(0.0, aAge));
    const blaze = lit.mul(exp(aAge.mul(-0.5))).mul(u.aurum.z);
    // The crown (aurum.w): a back-to-back and a perfect clear light the top of the arch in the
    // alloy's own colour, and it stays lit while the back-to-backs keep coming.
    const crown = exp(fromCrown.mul(fromCrown).mul(-7.0)).mul(u.aurum.w);
    const rim = pow2(float(1.0).sub(abs(dot(normalView, positionViewDirection))));
    const hot = mix(u.glow, vec3(1.0, 0.93, 0.78), 0.55);
    // The blaze burns in the alloy's own gold, its brushing showing through: a ring of molten
    // colour, not a white hoop that hazes the hall.
    const blazeHot = mix(u.glow, vec3(1.0, 0.93, 0.78), 0.2);
    const glow = hot.mul(comets.mul(brush.mul(0.6).add(0.7)).mul(3.2))
        .add(u.glow.mul(u.heat).mul(rim.mul(1.3).add(0.12)))
        .add(blazeHot.mul(blaze).mul(brush.mul(1.0).add(0.4)).mul(1.0))
        .add(u.glow.mul(crown).mul(brush.mul(0.7).add(0.5)).mul(rim.mul(1.2).add(0.8)).mul(1.6))
        .add(u.glow.mul(u.audio.w).mul(rim).mul(0.3))
        .mul(u.emit);
    const bevel = smoothstep(0.78, 0.99, abs(cos(st.y.mul(TAU * 2))));
    const sheen = sin(phi.mul(9).sub(u.time.mul(0.52))).mul(0.34).add(0.46);
    material.colorNode = u.metal(alloy, roughness).mul(bevel.mul(0.24).add(0.76))
        .add(u.alloyC.mul(bevel).mul(sheen).mul(u.emit)).add(glow);
    return material;
}

// A goldsmith's dial behind the freely turning torcs. The scale, sun rays, and
// cut stones share a single indexed mesh. Its vertices carry the amount of
// extension at the tip, leaving the feet of the rays fixed during a strike.
function createDiadem(u, tier) {
    const points = [];
    const detail = [];
    const indices = [];
    const at = (a, r, z, value, extend = 0) => {
        points.push(Math.sin(a) * r, Math.cos(a) * r, z);
        detail.push(a, value, extend);
        return points.length / 3 - 1;
    };
    const stroke = (a, r, b, s, width, gain, rise = 0) => {
        const d = width * 0.5;
        const i = at(a - d / r, r, -0.22, gain);
        at(a + d / r, r, -0.22, gain);
        at(b - d / s, s, -0.22, gain * 0.72, rise);
        at(b + d / s, s, -0.22, gain * 0.72, rise);
        indices.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
    };
    // Two bevels meet on the ridge of each lozenge.
    const gem = (a, r, w, h, z, shine) => {
        const i = at(a, r - h, z, 0.14);
        at(a + w / r, r, z, shine);
        at(a, r + h, z, 0.36);
        at(a - w / r, r, z, 0.085);
        at(a, r, z + w, shine * 2.8);
        indices.push(i, i + 1, i + 4, i + 1, i + 2, i + 4, i + 2, i + 3, i + 4, i + 3, i, i + 4);
    };
    // An eight-point compass rose on the high point. Alternating bright
    // and dark triangular faces read at the scale of the queue above the well.
    const facet = (x, y, z, value) => at(Math.atan2(x, y), Math.hypot(x, y), z, value);
    const hub = facet(0, 8.29, 0.45, 3.2);
    for (let k = 0; k < 8; k++) {
        const a = (k * TAU) / 8;
        const r = k % 2 ? 0.34 : 0.62;
        const i = facet(Math.sin(a) * r, 8.29 + Math.cos(a) * r, 0.16, 0.6);
        facet(Math.sin(a - TAU / 16) * 0.14, 8.29 + Math.cos(a - TAU / 16) * 0.14, 0.18, 0.08);
        facet(Math.sin(a + TAU / 16) * 0.14, 8.29 + Math.cos(a + TAU / 16) * 0.14, 0.18, 1.3);
        indices.push(hub, i, i + 1, hub, i + 2, i);
    }
    const divisions = tier.shafts ? 12 : 6;
    const count = 24 * divisions;
    for (let k = 0; k < count; k++) {
        const a = (k / count) * TAU;
        const b = ((k + 1) / count) * TAU;
        const major = k % divisions === 0;
        const half = k % (divisions / 2) === 0;
        const height = major ? 0.65 : 0.13 + 0.28 * Math.cos(a * 12) ** 4;
        stroke(a, 8.19, a, 8.19 + height, major ? 0.045 : 0.022, half ? 0.96 : 0.39, height * 2.8);
        if (major && k !== 0) {
            gem(a, 8.57, 0.095, 0.31, -0.12, 1.2);
            gem(a, 7.76, 0.083, 0.153, 0.08, 0.86);
        }
        // Two rails and a twisted thread in the space between the inner hoops.
        const segment = (r, s, w, gain) => {
            const i = at(a, r, -0.16, gain);
            at(b, s, -0.16, gain);
            at(a, r + w, -0.16, gain);
            at(b, s + w, -0.16, gain);
            indices.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
        };
        segment(8.17, 8.17, 0.026, 0.72);
        segment(7.7, 7.7, 0.021, 0.47);
        if (tier.shafts) {
            segment(7.29 + Math.sin(a * 24) * 0.126, 7.29 + Math.sin(b * 24) * 0.126, 0.023, 0.71);
            segment(7.29 - Math.sin(a * 24) * 0.126, 7.29 - Math.sin(b * 24) * 0.126, 0.023, 0.44);
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geometry.setAttribute('aCut', new THREE.Float32BufferAttribute(detail, 3));
    geometry.setIndex(indices);
    const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    const cut = attribute('aCut', 'vec3');
    const sweep = sin(cut.x.mul(4).add(u.time.mul(0.55)));
    const twinkle = smoothstep(0.82, 1, sin(cut.x.mul(14).sub(u.time.mul(1.2))));
    const daylight = sweep.mul(0.29).add(0.5).add(twinkle.mul(1.05));
    const burst = u.aurum.w.mul(0.78).add(u.heat.mul(0.66));
    const length = u.sky.y.mul(0.21).add(sweep.mul(0.1)).add(burst.mul(sweep.mul(0.3).add(0.92)));
    const axis = vec3(sin(cut.x), cos(cut.x), 0);
    material.positionNode = positionGeometry.add(axis.mul(length).mul(cut.z));
    const intensity = daylight.add(burst.mul(1.3)).mul(cut.y);
    const tint = mix(u.glow, u.alloyC, twinkle.mul(0.72).add(0.18));
    material.colorNode = varying(tint.mul(intensity).mul(u.emit), 'cgCutLight');
    material.name = 'ChiralGoldDiadem';
    return cgPart(material.name, geometry, material, 1, true);
}

export function createRing(u, tier) {
    const group = new THREE.Group();
    group.name = 'ChiralGoldRing';
    group.position.set(0, STAGE.ring.y, STAGE.ring.z);
    const diadem = createDiadem(u, tier);
    group.add(diadem.mesh);
    const parts = [diadem];
    const beadGeometry = new THREE.SphereGeometry(1, 14, 10);
    const beadMaterial = cgGoldMaterial('ChiralGoldTorcEnds');
    beadMaterial.colorNode = u.metal(u.alloyA, float(0.08)).add(u.glow.mul(u.heat.mul(0.8)).mul(u.emit));

    const bands = BANDS.map((band, index) => {
        const spin = uniform(0);
        const pivot = new THREE.Group();
        pivot.name = `ChiralGoldBandPivot${index}`;
        const geometry = new THREE.TorusGeometry(band.radius, band.tube, 10, tier.ringSegments, band.arc * TAU);
        geometry.rotateZ(arcStart(band));
        const part = cgPart(`ChiralGoldBand${index}`, geometry, bandMaterial(u), 0, true);
        pivot.add(part.mesh);
        // A torc's two ends.
        for (let end = 0; end < 2; end++) {
            const a = arcStart(band) + end * band.arc * TAU;
            const bead = new THREE.Mesh(beadGeometry, beadMaterial);
            bead.name = `ChiralGoldTorcEnd${index}${end}`;
            bead.position.set(Math.cos(a) * band.radius, Math.sin(a) * band.radius, 0);
            bead.scale.setScalar(band.tube * 1.7);
            bead.frustumCulled = false;
            part.mesh.add(bead);
        }
        group.add(pivot);
        parts.push(part);
        const record = {
            ...band,
            index,
            pivot,
            mesh: part.mesh,
            spin,
            angle: 0,
            tiltX: 0,
            tiltY: 0,
            // Read per object by the shared band material: (brush scale, arc span, arc start, comet lag).
            shape: new THREE.Vector4(band.radius * 1.4, band.arc * TAU, arcStart(band), index * 0.05),
        };
        part.mesh.userData.cgBand = record;
        return record;
    });
    parts.push({
        mesh: null, material: beadMaterial, geometry: beadGeometry, reflected: true,
    });
    return {
        group, bands, parts, dial: diadem.mesh,
    };
}

/**
 * Place the bands for this frame. `spinAngle` is the ring's accumulated turn (radians);
 * `open[i]` is 0..1, how far band i has left the common plane; `time` drives the tumble.
 */
export function poseRing(ring, spinAngle, open, time, motion = 1) {
    ring.dial.rotation.z = Math.sin(time * 0.063) * 0.084 * motion;
    ring.dial.rotation.y = Math.sin(time * 0.114) * 0.12 * motion;
    for (let i = 0; i < ring.bands.length; i++) {
        const band = ring.bands[i];
        const o = open[i] || 0;
        band.angle = spinAngle * band.sense * (1 + i * 0.35) + i * 1.9;
        band.mesh.rotation.z = band.angle;
        band.spin.value = band.angle;
        // Out of the plane each band tumbles on its own axis: an armillary sphere.
        const rate = 0.16 + i * 0.07;
        const rest = (1 - o) * motion;
        const drift = Math.sin(time * 0.073 + i * 1.9) * rest;
        const turn = Math.cos(time * 0.081 + i * 2.1) * rest;
        const lean = 0.3 + 0.14 * Math.sin(time * rate + i * 2.1);
        const roll = 0.26 * Math.sin(time * rate * 1.37 + i * 1.3);
        band.tiltX = drift * (0.06 + i * 0.096) + o * lean * (i % 2 ? -1 : 1);
        band.tiltY = turn * (0.09 + i * 0.104) + o * (roll + (i === 1 ? 0.3 : -0.22));
        band.pivot.rotation.set(band.tiltX, band.tiltY, 0);
    }
}
