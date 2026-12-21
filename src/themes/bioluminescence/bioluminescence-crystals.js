/**
 * Bioluminescence — the crystals that stand in the pool.
 *
 * One instanced draw of a six-sided, pointed prism. Every facet is a flat plane (the normal is
 * the triangle's own), shaded as a pale stone with no scene light and no framebuffer read: it
 * mirrors the cave's glow and the lamps by Fresnel, shows the far side's edges through the near
 * face as straight bands that slide as the eye moves, glows from its root (the mycelium feeds it)
 * and catches light on every arris.
 *
 * The crystals are the grotto's bells. A twist, three lines or the Great Bloom makes them
 * chime: a front of light runs root to point through every stone and splits into colours. A
 * chime that comes while another still rings adds to it: its front runs again from the roots
 * while the stones stay lit, so a cascade rings them in sequence, louder each time.
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    abs,
    attribute,
    cameraPosition,
    clamp,
    cos,
    cross,
    dFdx,
    dFdy,
    dot,
    float,
    fwidth,
    max,
    mix,
    normalize,
    positionGeometry,
    positionWorld,
    reflect,
    sin,
    smoothstep,
    step,
    uniform,
    varying,
    vec2,
    vec3,
} from 'three/tsl';
import {
    blAtmosphere,
    blBell,
    blClearLight,
    blFogColor,
    blLamps,
    blLockLight,
    blPart,
} from './bioluminescence-tsl.js';
import { Envelope } from './bioluminescence-envelope.js';

/** Height (0..1) of the shoulder under the point in the unit crystal. */
const SHOULDER = 0.78;
/** Corner radii of the unit crystal's six sides: a slightly irregular hexagon. */
const CORNERS = [1.0, 0.86, 1.04, 0.9, 1.0, 0.84];
/** Seconds a chime's front takes root to point, and its ring-down. */
const CHIME_RISE = 0.34;
const CHIME_FADE = 1.1;
/** Chimes waiting for their moment (a chime may be called a moment ahead). */
const CHIME_PENDING = 3;

function unitCrystal() {
    const positions = [];
    const facets = [];
    const corner = (k, y, taper, turn = 0) => {
        const a = (k % 6) * (Math.PI / 3) + turn;
        const r = CORNERS[k % 6] * taper;
        return [Math.cos(a) * r, y, Math.sin(a) * r];
    };
    for (let k = 0; k < 6; k++) {
        const a0 = corner(k, 0, 0.86);
        const a1 = corner(k + 1, 0, 0.86);
        const joint0 = 0.31 + 0.09 * Math.cos((k % 6) * (Math.PI / 3));
        const joint1 = 0.31 + 0.09 * Math.cos(((k + 1) % 6) * (Math.PI / 3));
        const m0 = corner(k, joint0, 1.06, 0.21);
        const m1 = corner(k + 1, joint1, 1.06, 0.21);
        const b0 = corner(k, SHOULDER, 0.84);
        const b1 = corner(k + 1, SHOULDER, 0.84);
        // The side: two triangles; aFacet.x runs −1..1 across it, aFacet.y is the height.
        positions.push(...a0, ...m0, ...a1, ...a1, ...m0, ...m1);
        facets.push(-1, 0, -1, joint0, 1, 0, 1, 0, -1, joint0, 1, joint1);
        positions.push(...m0, ...b0, ...m1, ...m1, ...b0, ...b1);
        facets.push(-1, joint0, -1, SHOULDER, 1, joint1, 1, joint1, -1, SHOULDER, 1, SHOULDER);
        // The point.
        positions.push(...b0, 0, 1, 0, ...b1);
        facets.push(-1, SHOULDER, 0, 1, 1, SHOULDER);
    }
    return { positions, facets };
}

/** A cheap per-instance [0,1) from an integer seed (vertex stage: exact). */
function fractHash(seed, k) {
    return seed.mul(k).mul(0.1031).fract().mul(seed.mul(0.37).add(k * 3.1))
        .fract();
}

/**
 * @param {object} u     shared grotto uniforms
 * @param {object} plan  the grotto's plan
 * @param {object} opts
 * @param {number} opts.count  crystals drawn (the plan's first N)
 */
export function createCrystals(u, plan, { count }) {
    const n = Math.min(count, plan.crystals.length);
    const aBase = new Float32Array(Math.max(1, n) * 4);
    const aAxis = new Float32Array(Math.max(1, n) * 4);
    const aLook = new Float32Array(Math.max(1, n) * 4);
    for (let i = 0; i < n; i++) {
        const c = plan.crystals[i];
        aBase.set([c.x, c.y, c.z, c.height], i * 4);
        aAxis.set([c.axis[0], c.axis[1], c.axis[2], c.radius], i * 4);
        aLook.set([c.yaw, c.hue, c.seed, i], i * 4);
    }
    const unit = unitCrystal();
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(unit.positions, 3));
    geometry.setAttribute('aFacet', new THREE.Float32BufferAttribute(unit.facets, 2));
    geometry.setAttribute('aBase', new THREE.InstancedBufferAttribute(aBase, 4));
    geometry.setAttribute('aAxis', new THREE.InstancedBufferAttribute(aAxis, 4));
    geometry.setAttribute('aLook', new THREE.InstancedBufferAttribute(aLook, 4));
    geometry.instanceCount = n;

    const base = attribute('aBase', 'vec4');
    const axis = attribute('aAxis', 'vec4');
    const look = attribute('aLook', 'vec4');
    const facet = attribute('aFacet', 'vec2');
    /**
     * The chime: (when the latest front left the roots, how loud the stones ring now, 1 while a
     * front runs over stones still lit by an earlier one). The world's chimes add to one swell;
     * update() writes what it reads.
     */
    const chime = uniform(new THREE.Vector3(-100, 0, 0));
    const ringing = new Envelope({ release: CHIME_FADE, ceiling: 1.5, knee: 1.1 });
    const fronts = new Float64Array(CHIME_PENDING).fill(Infinity);

    // They stand in the water: an upright screen draws them nearer the middle with the courts.
    const root = vec3(base.x.mul(u.squeeze), base.y, base.z);
    const g = positionGeometry;
    const s1 = fractHash(look.z, 1.7);
    const s2 = fractHash(look.z, 5.3);
    // Individual faces terminate at different heights, as in a cluster of intergrown quartz.
    const shoulder = s1.mul(0.23).add(0.61).add(g.x.mul(s2.sub(0.5)).mul(0.25))
        .add(g.z.mul(s1.sub(0.5)).mul(0.17));
    const y = mix(
        g.y.mul(shoulder.div(SHOULDER)),
        shoulder.add(g.y.sub(SHOULDER).div(1 - SHOULDER).mul(float(1.0).sub(shoulder))),
        step(SHOULDER, g.y),
    );
    const apex = step(0.999, g.y);
    const cy = cos(look.x);
    const sy = sin(look.x);
    const squash = s2.mul(0.3).add(0.82);
    const lx = g.x.mul(cy).sub(g.z.mul(sy)).mul(squash).add(apex.mul(s1.sub(0.5)).mul(0.55));
    const lz = g.x.mul(sy).add(g.z.mul(cy)).add(apex.mul(s2.sub(0.5)).mul(0.55));
    const up = axis.xyz;
    const side = normalize(cross(up, vec3(0.0, 0.0, 1.0)));
    const fwd = cross(side, up);

    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'BioluminescenceCrystals';
    material.fog = false;
    material.side = THREE.DoubleSide;
    material.positionNode = root.add(up.mul(y.mul(base.w))).add(side.mul(lx).add(fwd.mul(lz)).mul(axis.w));

    const vLook = varying(vec3(look.y, fractHash(look.z, 2.9), base.w), 'blCrystalLook');
    const interior = varying(g, 'blCrystalInterior');
    const vRing = varying(blLockLight(u, root), 'blCrystalRing');
    const vClear = varying(blClearLight(u, root), 'blCrystalClear');

    material.colorNode = Fn(() => {
        const p = positionWorld;
        const toCam = normalize(cameraPosition.sub(p)).toVar();
        const face = normalize(cross(dFdx(p), dFdy(p))).toVar();
        const facing = dot(face, toCam);
        const N = face.mul(step(0.0, facing).mul(2.0).sub(1.0)).toVar();
        const V = toCam.negate().toVar();
        const t = facet.y.clamp(0, 1).toVar();
        const ndv = clamp(dot(N, toCam), 0.0, 1.0).toVar();
        const rnd = vLook.y;
        // Each stone leans to the crystal hue, to the caps' or to the accent.
        const tint = mix(mix(u.crystal, mix(u.crystal, u.primary, 0.6), step(0.35, vLook.x)), mix(u.crystal, u.accent, 0.55), step(0.72, vLook.x)).toVar();

        // ── Mirror: the cave's glow and the lamps, by Fresnel ──
        const R = reflect(V, N).toVar();
        const oneMinus = float(1.0).sub(ndv);
        const fres = oneMinus.mul(oneMinus).mul(oneMinus).mul(0.9).add(0.06);
        const lampsR = blLamps(u, p, R).toVar();
        const mirror = blFogColor(u, R).mul(2.55).add(lampsR.mul(0.74));

        // ── The stone: lit facets, each cut a little differently ──
        const cut = sin(dot(N, vec3(12.9, 78.2, 37.7)).add(rnd.mul(20.0))).mul(0.5).add(0.5);
        const growth = sin(t.mul(vLook.z).mul(9.0).add(rnd.mul(30.0))).mul(0.09).add(0.95);
        const lit = blLamps(u, p, N).toVar();
        const front = tint.mul(lit.mul(0.32).add(u.ambient.mul(1.35))).mul(cut.mul(1.14).add(0.08)).mul(growth);

        // ── Within: the far edges seen through the near face, inclusions, a root that glows ──
        const ghost = facet.x.mul(1.6).add(V.x.mul(1.5)).add(V.z.mul(0.9)).add(rnd.mul(6.0));
        const planes = blBell(ghost.fract().sub(0.5).mul(3.4)).mul(0.55);
        // Two buried chevron-shaped growth fronts. Their apparent position changes by facet
        // as the camera moves; the inclusion behind one face continues inside the next.
        const insetX = interior.x.add(V.x.mul(0.2)).sub(N.x.mul(0.1));
        const insetZ = interior.z.add(V.z.mul(0.16));
        const fold = abs(insetX.mul(0.70).add(insetZ.mul(0.44)).add(rnd.sub(0.5).mul(0.35)));
        const lower = t.sub(rnd.mul(0.20).add(0.23)).add(fold.mul(0.19)).sub(insetZ.mul(0.09));
        const upper = t.sub(rnd.mul(0.12).add(0.56)).add(fold.mul(0.23)).add(insetX.mul(0.14));
        const seam = blBell(lower.mul(78)).add(blBell(upper.mul(95))).toVar();
        const window = smoothstep(-0.02, 0.02, lower).mul(smoothstep(-0.025, 0.02, upper).oneMinus());
        const mineral = mix(u.plankton, u.accent, smoothstep(0.22, 0.88, rnd).mul(0.74).add(0.16));
        const inside = p.mul(0.9).add(V.mul(0.55));
        const grit = u.noise(vec2(inside.x.mul(2.3).add(inside.z), inside.y.mul(2.1)).add(V.xy.mul(0.7))).a;
        const specks = smoothstep(0.72, 0.9, grit).mul(sin(u.time.mul(1.9).add(grit.mul(60.0))).mul(0.5).add(0.5));
        const breathe = sin(u.time.mul(0.55).add(rnd.mul(40.0))).mul(0.18).add(0.82);
        const low = float(1.0).sub(t);
        const core = tint.mul(tint).mul(low.mul(low).mul(low).mul(1.3).add(0.032))
            .mul(breathe).mul(u.power.mul(0.82).add(1.0));
        // A second, displaced reflection inside the stone breaks across each facet.
        // The narrow spectral edge moves with the viewer and the passing light.
        const prism = t.mul(3.2).add(insetX.mul(N.z)).add(insetZ.mul(0.64)).add(N.x.mul(1.4))
            .add(grit.mul(0.29))
            .add(u.tide.z.mul(0.23));
        const fracture = blBell(prism.fract().sub(0.5).mul(7.5)).mul(grit);
        const fire = mix(u.primary, vec3(1, 0.43, 0.16), smoothstep(0.4, 0.96, cut));
        const bevel = smoothstep(0.63, 0.85, t).mul(planes).mul(cut);
        const within = tint.mul(planes).mul(lit.mul(0.14).add(u.fogFar.mul(1.45)))
            .add(core.mul(planes.mul(0.37).add(0.34)))
            .add(mineral.mul(window).mul(cut.mul(0.36).add(0.032)).mul(breathe))
            .add(mix(mineral, tint, 0.34).mul(seam).mul(cut.mul(1.05).add(0.26)))
            .add(fire.mul(fracture.mul(cut.mul(0.63).add(0.08)).add(bevel.mul(1.7))))
            .add(mix(tint, vec3(1.0), 0.55).mul(specks).mul(1.36));

        // ── The chime: a front of light root to point, split into colours ──
        const age = u.time.sub(chime.x);
        const rise = age.div(CHIME_RISE);
        const env = chime.y;
        // The front, and behind it the whole stone, held lit (at once, when it was still lit).
        const band = blBell(t.sub(rise).div(0.3)).add(max(step(rise, 1.6).oneMinus(), chime.z).mul(0.35));
        const split = vec3(
            sin(facet.x.mul(2.4).add(t.mul(7.0)).add(rnd.mul(9.0))),
            sin(facet.x.mul(2.4).add(t.mul(7.0)).add(rnd.mul(9.0)).add(2.1)),
            sin(facet.x.mul(2.4).add(t.mul(7.0)).add(rnd.mul(9.0)).add(4.2)),
        ).mul(0.5).add(0.5);
        const ring = mix(tint, split.mul(1.5), 0.52).mul(band.add(planes.mul(0.5))).mul(env)
            .mul(cut.mul(1.4).add(0.46));

        // ── Edges: every arris and the shoulder catch the light ──
        const ew = fwidth(facet.x).mul(1.1).add(0.016);
        const sw = fwidth(facet.y).mul(1.3).add(0.002);
        const arris = max(
            smoothstep(float(1.0).sub(ew.mul(2.2)), float(1.0).sub(ew.mul(0.5)), abs(facet.x)),
            float(1.0).sub(smoothstep(sw.mul(0.5), sw.mul(2.0), abs(facet.y.sub(SHOULDER)))).mul(0.7),
        );
        const edge = blFogColor(u, N).mul(3.0).add(lit.mul(0.26)).add(tint.mul(0.14))
            .add(fire.mul(blBell(t.sub(u.tide.z).add(rnd.mul(0.3)).mul(7))).mul(2.4))
            .add(ring.mul(0.5));

        // An inclusion interrupts a reflected highlight and the bright arris along a shard.
        const polish = window.mul(-0.69).add(1.0);
        const body = front.mul(window.mul(-0.63).add(1.0)).add(within);
        const col = mix(body, mirror.mul(polish), fres.mul(polish)).mul(u.breath).toVar();
        col.addAssign(edge.mul(arris).mul(polish).mul(u.breath.mul(0.8).add(0.2)));
        col.addAssign(ring);
        // Gameplay light that travels over the pool lights the stone from below.
        col.addAssign(vRing.mul(mix(tint, vec3(1.0), 0.4)).mul(low.mul(low).mul(1.5).add(0.25)));
        col.addAssign(vClear.rgb.mul(tint).mul(cut.mul(0.59).add(0.12)));
        col.addAssign(tint.mul(vClear.w).mul(0.18).mul(low.add(0.3)));
        return blAtmosphere(u, col, p);
    })();

    const part = blPart('BioluminescenceCrystals', geometry, material, -29);
    part.count = n;
    part.uniforms = { chime };
    /** Ring every crystal at `time` (which may be a moment ahead), on top of any ring still sounding. */
    part.chime = (time, strength = 1) => {
        if (!(strength > 0) || !Number.isFinite(time)) return;
        ringing.hit(strength, time);
        // Its front waits for its moment (the queue is short: a full one keeps the latest).
        let slot = fronts.indexOf(Infinity);
        if (slot < 0) {
            slot = 0;
            for (let k = 1; k < CHIME_PENDING; k++) if (fronts[k] < fronts[slot]) slot = k;
        }
        fronts[slot] = time;
    };
    /** How loud the stones ring at `time`. */
    part.ringAt = (time) => ringing.valueAt(time);
    /** When the latest front that has left the roots by now left them. */
    part.update = (time) => {
        ringing.advance(time);
        let due = -Infinity;
        for (let k = 0; k < CHIME_PENDING; k++) {
            if (fronts[k] <= time) {
                due = Math.max(due, fronts[k]);
                fronts[k] = Infinity;
            }
        }
        if (due > -Infinity) {
            // Were the stones still lit (as last shown) when this front set off? Then they stay lit
            // behind it. One still on its way up leaves the hold as it was; from silence, a fresh
            // sweep from the roots.
            const before = chime.value.y;
            if (!(before > 0.05)) chime.value.z = 0;
            else if (due - chime.value.x > CHIME_RISE * 1.6) chime.value.z = 1;
            chime.value.x = due;
        }
        chime.value.y = ringing.valueAt(time);
    };
    part.reset = () => {
        ringing.reset();
        fronts.fill(Infinity);
        chime.value.set(-100, 0, 0);
    };
    return part;
}
