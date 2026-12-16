/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * THE FLOCK — the fold's fourth place (orb 53: Murmuration).
 *
 * Veils of motes of light wheeling over a dusk horizon and its still water: thousands of them,
 * lit only where the flock is, in thin sheets that drape and fold as starlings fly.
 *
 * Walked layer by layer: planes across the way ahead, a scattering of motes on each, met where
 * the ray crosses the plane, so every mote stands at one place in the room and is counted once.
 */
import {
    Loop, abs, clamp, dot, exp, float, floor, int, length, max, mix, normalize, sin, smoothstep, vec2, vec3,
} from 'three/tsl';
import { hash21 } from '../shared/odyssey-tsl-noise.js';
import {
    N, TAU, frameRows, gauss, glowAt, sq, turn,
} from './fold-tools.tsl.js';

export const FLOCK = Object.freeze({
    frame: [9, -15, -3],
    /** The planes' spacing along the way, and the motes' grid on each. */
    layer: 1.05,
    cell: 0.6,
    mote: 0.014,
    glowK: 280000,
    fog: 0.048,
    /** How thick a veil is, in the slow field's own units. */
    veil: 0.125,
});

const ROWS = frameRows(FLOCK.frame);

export function placeFlock({
    rd, tm, zEye, mood, event, eventAge, steps,
}) {
    const V = FLOCK;
    const r = turn(rd, ROWS).toVar();
    const fz = max(r.z, 0.08).toVar();
    const slope = r.xy.div(fz).toVar();
    const along = float(1).div(fz).toVar();
    const acc = vec3(0).toVar();
    const base = floor(zEye.div(V.layer)).toVar();
    const off = zEye.div(V.layer).sub(base).toVar();
    const drift = vec3(tm.mul(0.013), tm.mul(-0.006), tm.mul(0.021)).toVar();
    const lean = mood.x.sub(0.5).mul(0.08).toVar();
    // The happening: the whole flock turns, a wave of light running through it.
    const turnAt = float(30).sub(eventAge.mul(3.4)).toVar();
    // P2-C: trim redundant far layers (~22% GPU savings on Flock) while increasing layer spacing
    // proportionally so depth coverage stays identical.
    const flockLayers = Math.max(10, Math.round(steps * 0.78));
    Loop({
        start: int(0), end: int(flockLayers), type: 'int', condition: '<', name: 'flockLayer',
    }, ({ flockLayer }) => {
        const zk = float(flockLayer).add(1).sub(off).mul(V.layer)
            .toVar();
        const layerId = base.add(float(flockLayer)).add(1).toVar();
        // Carry the points bodily through two opposing currents. Move
        // the sampling frame before choosing the cell, so a moving mote
        // never jumps to a new seed at the edge of its old cell.
        const sweep = layerId.mul(0.41).sub(tm.mul(0.33));
        const lx = slope.x.mul(zk).add(sin(sweep).mul(0.96));
        const rise = sin(lx.mul(0.35).add(sweep)).mul(0.91);
        const ly = slope.y.mul(zk).add(rise);
        const hit = vec2(lx.add(sin(ly.mul(0.54).sub(sweep)).mul(0.63)), ly).toVar();
        // Non-linear per-layer hashed grid origin shift: breaks linear slope*layerId moire
        // resonance so cell boundaries across depth planes can never align at any viewing angle.
        const layerShift = vec2(
            hash21(vec2(layerId, float(13.7))),
            hash21(vec2(layerId, float(47.3))),
        ).mul(V.cell).toVar();
        const cell = floor(hit.add(layerShift).div(V.cell).add(0.5)).toVar();
        const seed = cell.add(vec2(layerId.mul(17.0), layerId.mul(31.0))).toVar();
        const h1 = hash21(seed).toVar();
        const h2 = hash21(seed.yx.add(7.7)).toVar();
        // P2-C (fixes audit F2 square-clipped stars): tighten cell jitter from +-0.43 to +-0.27
        // and apply a smooth radial window reaching exact 0 before the cell boundary (0.23 * cell)
        // so mote halos never clip into square tiles on near layers or inside opening portals.
        const centre = cell.mul(V.cell).sub(layerShift).add(vec2(h1, h2).sub(0.5).mul(V.cell * 0.54)).toVar();
        const t = zk.mul(along).toVar();
        const delta = hit.sub(centre).toVar();
        const distToMote = length(delta).toVar();
        const cellWindow = float(1).sub(smoothstep(V.cell * 0.13, V.cell * 0.225, distToMote));
        // Hold the glow inside the old window. Close by, the wings
        // bank to either side of the light and catch the turning wave.
        const sweepY = delta.y.sub(abs(delta.x).mul(sin(tm.mul(2.4).add(h1.mul(TAU)))).mul(0.71));
        const shape = length(vec2(delta.x.mul(0.45), sweepY.mul(1.68)));
        const wing = mix(shape, distToMote, smoothstep(1.0, 7.0, t));
        const glow = glowAt(wing.sub(V.mote), t, V.glowK).mul(cellWindow);
        // Flowing starling ribbon currents draped gently across the dusk sky, rotated off the
        // lattice noise's integer axes so no faint grid seams ever appear in distant density.
        const ribbonWave = sin(centre.x.mul(0.22).add(layerId.mul(0.24)).sub(tm.mul(0.24))).mul(0.65);
        const atRaw = vec3(centre.x, centre.y.add(ribbonWave), layerId.mul(V.layer)).mul(0.105).add(drift).toVar();
        const at = vec3(
            dot(atRaw, vec3(0.36, 0.48, -0.80)),
            dot(atRaw, vec3(-0.80, 0.60, 0.0)),
            dot(atRaw, vec3(0.48, 0.64, 0.60)),
        ).toVar();
        const field = N(at).mul(0.68).add(N(at.mul(2.1).add(vec3(5.3, 1.9, 8.7))).mul(0.32)).toVar();
        const stream = centre.y.mul(0.107).sub(0.29).sub(sin(centre.x.mul(0.245).sub(tm.mul(0.22))
            .add(layerId.mul(0.033))).mul(0.49));
        const formation = gauss(stream.mul(6.7)).toVar();
        const centreLine = field.sub(0.5).sub(lean).add(ribbonWave.mul(0.09));
        const veil = float(1).sub(smoothstep(V.veil * 0.16, V.veil * 0.72, abs(centreLine)));
        const body = smoothstep(0.28, 0.62, N(at.mul(0.37).add(vec3(3.1, 7.7, 1.3))));
        // Each mote its own brightness, and a slow beat (a wing catching the light).
        const size = sq(fract2(h1, h2)).mul(0.9).add(0.25);
        const beat = sin(tm.mul(2.2).add(h1.mul(TAU))).mul(0.2).add(0.8);
        const wave = gauss(zk.sub(turnAt).add(centre.x.mul(0.6)).div(3.0)).mul(event);
        const distant = float(1).sub(smoothstep(flockLayers - 4, flockLayers, zk.div(V.layer)));
        const fade = smoothstep(0.5, 2.6, zk).mul(exp(t.mul(-V.fog))).mul(distant);
        const tone = mix(vec3(1.0, 0.84, 0.70), vec3(0.66, 0.72, 1.0), smoothstep(3.0, 20.0, t));
        // A whole wing banks into the sun together. Keep the distant
        // birds silver, then pick out a rose edge along the nearer turn.
        const banking = smoothstep(0.0, 0.6, ribbonWave).mul(float(1).sub(smoothstep(5.0, 22.0, t)));
        const blues = vec3(0.20, 0.83, 1.0);
        const tuft = smoothstep(0.15, 0.78, ribbonWave.add(0.16));
        const bank = mix(blues, tone, tuft);
        const feathers = mix(bank, vec3(1.0, 0.39, 0.12), banking.mul(beat));
        const mass = veil.mul(body.mul(0.48).add(0.04)).add(formation.mul(0.88));
        acc.addAssign(feathers.mul(glow.mul(mass).mul(size).mul(beat)
            .mul(fade)
            .mul(wave.mul(2.0).add(banking.mul(0.68)).add(0.82))));
    });
    // The dusk it wheels in: deep violet overhead, a band of rose light low on a far horizon,
    // and still water under it holding a dim image of the band + shimmering flock reflections.
    const up = r.y.add(0.16).toVar();
    const sky = mix(vec3(0.036, 0.016, 0.066), vec3(0.005, 0.004, 0.020), smoothstep(0.0, 0.7, up));
    const glowDir = clamp(dot(normalize(vec3(r.x, 0.0, r.z)), vec3(0.42, 0.0, 0.907)), 0.0, 1.0).toVar();
    const bandCol = mix(vec3(0.34, 0.08, 0.30), vec3(1.0, 0.44, 0.26), sq(sq(glowDir)).mul(mood.y.mul(0.4).add(0.6)));
    const band = exp(abs(up).mul(-13.0)).mul(sq(glowDir).mul(0.85).add(0.15));
    // Mix through the band of haze at the horizon. Resolve individual
    // wavelets only below it, where their reflected faces are visible.
    const inWater = float(1).sub(smoothstep(-0.027, 0.008, up)).toVar();
    const water = mix(vec3(0.014, 0.008, 0.030), vec3(0.003, 0.003, 0.012), smoothstep(0.0, 0.5, up.negate()));
    const lane = exp(abs(up).mul(-3.2)).mul(sq(sq(glowDir))).mul(inWater).mul(0.10);
    const phase = up.mul(164).add(tm.mul(0.48));
    const bend = sin(r.x.mul(23).add(up.mul(46)).sub(tm.mul(0.31))).mul(0.61);
    const ripple = N(vec3(r.x.mul(21), r.z.mul(5.5).add(tm.mul(0.16)), phase.add(bend)));
    const crests = smoothstep(0.38, 0.83, ripple).toVar();
    const flockMirror = crests.mul(exp(abs(up).mul(-5.0))).mul(inWater).mul(0.044);
    const shimmer = mix(float(1), crests.mul(1.41).add(0.35), smoothstep(0.012, 0.08, up.negate()));
    const dusk = mix(sky, water, inWater)
        .add(bandCol.mul(band.mul(0.42).add(lane.mul(shimmer))))
        .add(vec3(0.41, 0.78, 1.0).mul(flockMirror));
    return dusk.add(acc.mul(1.25));
}

/** A third number in 0..1 from two hashes (their sum's fraction): spares a third hash a mote. */
function fract2(a, b) {
    const s = a.mul(7.0).add(b.mul(13.0));
    return s.sub(floor(s));
}
