/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * @fileoverview Urban Dreams (Chapter 8) — TSL/WebGPU conversion.
 *
 * Part of the Odyssey AAA WebGPU migration (P3 — chapter level-up). See
 * docs/ODYSSEY_MODE_AAA_OVERHAUL_PLAN.md §5/§6. Faithful TSL ports of urban-dreams.js's
 * six GLSL ShaderMaterials — the night-sky gradient backstop, the procedural
 * lit-window city facades, the energy-conduit spire core, the holographic signs, the
 * wet neon reflection plane, and the ground neon haze — rebuilt as NodeMaterials so
 * they run on the WebGPURenderer and its WebGL2 fallback (one codebase, both backends).
 *
 * Urban Dreams is the highest-contrast world: a neon megastructure over a procedurally
 * lit city at night with wet reflections, holographic signage and rain. The live chapter
 * imports ODYSSEY_NOISE_GLSL (od_* value noise), so the `fbm2`/`od_hash21` calls map to
 * `fbm2`/`hash21` from the shared TSL noise lib at the same scales/frequencies.
 *
 * 2026-10-20 NEON CITY overhaul (docs/ODYSSEY_OVERHAUL_CH8_2026-10.md): the sky (a smog
 * ceiling lit from below, sheet lightning), the facades (lit by the city's glow map, standing
 * in the neon air) and the wet boulevard (traffic, kerb LEDs, the Retrosun traced in the
 * water) are rewritten here on the shared neon modules in ./shared/odyssey-neon-*.js; the
 * spire lost its torus frames and cone for a needle mast and a beacon. The holo signs, ground
 * haze, haze stack and curtain wall builders below are no longer used by the live chapter
 * (kept for the standalone pilot harness, createUrbanDreamsPilotTSL).
 */

import * as THREE from 'three/webgpu';
import {
    abs,
    atan,
    attribute,
    cameraPosition,
    clamp,
    cross,
    dot,
    exp,
    float,
    floor,
    fract,
    fwidth,
    Fn,
    length,
    max,
    min,
    mix,
    mod,
    modelWorldMatrixInverse,
    normalize,
    normalView,
    oneMinus,
    positionGeometry,
    positionLocal,
    positionViewDirection,
    pow,
    reflect,
    sin,
    smoothstep,
    step,
    uniform,
    varying,
    uv,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';
import { SPIRE_FACES, SPIRE_POINTS } from './shared/odyssey-spire-mesh.js';
import { COUPE, COUPE_TRIANGLES } from './shared/odyssey-boulevard-mesh.js';
import { acquireChapterLight } from './shared/chapter-light-pool.js';
import {
    CH8_CITY_LAYOUT,
    STREET_Y,
    bakeNeonGlow,
    bakeNeonWallGlow,
    dealCityTowers,
    planNeonSigns,
} from './shared/odyssey-neon-city-plan.js';
import {
    createNeonCityUniforms,
    createNeonGlowTexture,
    createNeonWallGlowTexture,
    neonAtmosphere,
    neonCityPos,
    neonGlow,
    neonIgnition,
    neonPortalOpacity,
    neonSpireLight,
} from './shared/odyssey-neon-light.tsl.js';
import { neonSkyLite } from './shared/odyssey-neon-sky.tsl.js';
import { DRUM_FACETS, createNeonFacadeMaterial } from './shared/odyssey-neon-facade.tsl.js';
import { NEON_WALL_KIT } from './shared/odyssey-neon-wall-kit.js';
import { planNeonArchitecture } from './shared/odyssey-neon-architecture.js';
import { hash21 } from './shared/odyssey-tsl-noise.js';
import { latticeNoise3 } from './shared/odyssey-lattice-noise.js';
import { makeQuadInstancedGeometry } from './shared/odyssey-tsl-billboard.js';

/**
 * fbm2's octave walk (rotate by mat2(0.8, 0.6, -0.6, 0.8), lacunarity 2.02, amplitude 0.5^k)
 * read from the shared baked lattice — one texture fetch per octave instead of noise2's four
 * hashes (seamless pass). Each octave samples its own INTEGER z-plane of the lattice: a
 * half-integer z would average two planes and shrink the noise's spread, moving every
 * threshold tuned against noise2.
 * @param {*} pInput vec2 node
 * @param {number} octaves
 * @returns {*} float node in ~[0, sum of amplitudes]
 */
export function latticeFbm2(pInput, octaves = 3) {
    let value = float(0.0);
    let amplitude = 0.5;
    let p = vec2(pInput);
    for (let i = 0; i < octaves; i += 1) {
        value = value.add(latticeNoise3(vec3(p.x, p.y, 3 + i * 11)).mul(amplitude));
        const rx = p.x.mul(0.80).add(p.y.mul(-0.60));
        const ry = p.x.mul(0.60).add(p.y.mul(0.80));
        p = vec2(rx, ry).mul(2.02);
        amplitude *= 0.5;
    }
    return value;
}

const CYAN = 0x00f2ff;
const MAGENTA = 0xff3fb4;

// ── STAGE-SPACE billboards ─────────────────────────────────────────────────────────
// The shared billboardWorld()/billboardVerticalWorld() take `center` in WORLD space, but
// every urban billboard lives in the ROTATED corridor (or the translated chapter group), so
// their camera vector mixed spaces: the quads faced the WORLD ORIGIN, and inside the
// corridor rotation the Retrosun disc turned nearly edge-on (it read as a dark smudge).
// These variants bring the camera into the mesh's LOCAL space first, so a quad faces the
// camera from any parent transform, with the stage's local +Y as its up (scanlines and
// haze columns stay level with the city horizon).

/**
 * Camera-facing quad corner in LOCAL space (any parent transform), up = local +Y.
 * @param {*} center vec3 local-space centre
 * @param {*} size float half-extent (local units)
 * @returns {*} vec3 local position
 */
export function billboardStage(center, size) {
    const camLocal = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1.0)).xyz;
    const toCam = normalize(camLocal.sub(center));
    const right = normalize(cross(vec3(0.0, 1.0, 0.0), toCam));
    const up = cross(toCam, right);
    const corner = positionLocal.xy;
    return center.add(right.mul(corner.x.mul(size))).add(up.mul(corner.y.mul(size)));
}

/**
 * Yaw-only camera-facing quad in LOCAL space (stands upright on local +Y).
 * @param {*} center vec3 local-space centre
 * @param {*} sizeXY vec2 (half-width, half-height)
 * @returns {*} vec3 local position
 */
export function billboardStageVertical(center, sizeXY) {
    const camLocal = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1.0)).xyz;
    const toCam = camLocal.sub(center);
    const flat = normalize(vec3(toCam.x, 0.0, toCam.z));
    const right = normalize(cross(vec3(0.0, 1.0, 0.0), flat));
    const corner = positionLocal.xy;
    const size = vec2(sizeXY);
    return center.add(right.mul(corner.x.mul(size.x))).add(vec3(0.0, 1.0, 0.0).mul(corner.y.mul(size.y)));
}

// ── Night-sky gradient dome (-100 backstop; must NOT bloom) ───────────────────────

export function createSkyGradientTSL(uTime, uEnergy, { uReveal, uStorm, uClear } = {}) {
    const uTimeNode = uTime ?? uniform(0);
    const uEnergyNode = uEnergy ?? uniform(0.45);
    const revealNode = uReveal ?? uniform(0);
    const stormNode = uStorm ?? uniform(0);
    // The journey's end (0..1): the smog thins to wisps over a clear night, for the journey's
    // constellation (urban-dreams.js).
    const clearNode = uClear ?? uniform(0);
    const uOpacity = uniform(1.0);

    // 2026-10-20 NEON CITY (after Neon District's sky, neon-district-sky.js createSky): the sky
    // over a city in the rain is a CEILING OF SMOG LIT FROM BELOW. The old dome (a gradient, a
    // drifting fbm band and a field of hashed "bokeh" dots) read as a synthwave poster; this one
    // is low cloud, rose over one district and cyan over the next, brightest where it hangs
    // nearest the city, with dark gaps between the billows. At the horizon it is the city's own
    // haze, a little brighter than anything standing in it, so the far towers stand dark against
    // it. It brightens as the spire fires.
    const colorNode = Fn(() => {
        const dir = normalize(positionLocal).toVar();
        const up = max(dir.y, 0.0).toVar();
        const azimuth = atan(dir.z, dir.x);

        // The low sky: the city's haze, brightest at the horizon.
        const low = mix(vec3(0.085, 0.032, 0.12), vec3(0.03, 0.015, 0.05), smoothstep(0.0, 0.3, up));
        const pool = sin(azimuth.mul(3.0).add(uTimeNode.mul(0.03))).mul(0.5).add(0.5);
        const band = mix(vec3(0.14, 0.03, 0.2), vec3(0.02, 0.16, 0.24), pool)
            .mul(exp(up.mul(-9.0))).mul(uEnergyNode.mul(0.3).add(0.65));

        // The smog ceiling: the view ray meets a slab overhead.
        const cuv = vec2(dir.x, dir.z).div(up.add(0.12)).toVar();
        const drift = uTimeNode.mul(0.004);
        const n1 = latticeNoise3(vec3(cuv.x.mul(1.1).add(drift), cuv.y.mul(1.1).add(drift.mul(0.6)), 4.2));
        const n2 = latticeNoise3(vec3(cuv.x.mul(3.1).sub(drift.mul(1.7)), cuv.y.mul(3.1).add(drift), 9.1));
        const body = n1.mul(0.62).add(n2.mul(0.38));
        // At the journey's end the smog thins from its gaps outward, to wisps over a clear night.
        const clear = clearNode.toVar();
        const cloud = smoothstep(clear.mul(0.3).add(0.34), clear.mul(0.24).add(0.66), body);
        const veil = smoothstep(0.03, 0.24, up);
        // The city lights the cloud bottoms: rose over one district, cyan over the next.
        const district = smoothstep(0.38, 0.62, latticeNoise3(vec3(cuv.x.mul(0.16), cuv.y.mul(0.16), 1.3)));
        const tint = mix(vec3(1.0, 0.12, 0.48), vec3(0.08, 0.6, 1.0), district);
        // Billows: lit from below, so the bottom of each lump is bright and its top is shade.
        const billow = smoothstep(0.45, 0.85, n2).mul(0.5).add(0.75);
        const underlight = mix(vec3(0.09, 0.034, 0.13), tint.mul(0.12), 0.42)
            .mul(exp(up.mul(-1.9)).mul(1.6).add(0.12))
            .mul(billow)
            .mul(revealNode.mul(0.25).add(1.0))
            .mul(clear.mul(-0.45).add(1.0));
        // The gaps: smog-dark, then a clear night, deep blue overhead.
        const night = mix(vec3(0.010, 0.012, 0.03), vec3(0.003, 0.004, 0.014), smoothstep(0.1, 0.8, up));
        const gap = mix(vec3(0.006, 0.005, 0.016), night, clear);
        const ceiling = mix(gap, underlight, cloud);
        // Sheet lightning inside the smog now and then (Neon District's storm): a patch of the
        // ceiling lit cold from within for a moment (resolveUrbanStorm drives it).
        const cell = latticeNoise3(vec3(cuv.x.mul(0.22).add(uTimeNode.mul(0.01)), cuv.y.mul(0.22), 7.7));
        const sheet = smoothstep(0.5, 0.8, cell).mul(cloud.mul(0.7).add(0.3)).mul(veil);
        return mix(low.add(band), ceiling, veil)
            .add(vec3(0.5, 0.62, 1.0).mul(sheet).mul(stormNode).mul(0.55));
    })();

    const material = new THREE.MeshBasicNodeMaterial();
    material.colorNode = colorNode;
    // (No portal gate here: this dome is the standalone pilot page's backstop and has no neon
    // rig; the game's sky is odyssey-neon-sky.tsl.js.)
    material.opacityNode = uOpacity;
    material.uniforms = { uOpacity }; // ecotone crossfade bridge (manager reads material.uniforms)
    material.side = THREE.BackSide;
    material.transparent = true;
    material.depthWrite = false;

    // 440 -> 1800 (seamless pass). The paint is purely directional (normalize(positionLocal)),
    // so the radius only sets DEPTH — and at 440 the dome sat in FRONT of the far tower ranks
    // (z to -650), the Retrosun (-700) and the far street (-1220). That never showed while the
    // dome drew first and everything painted over it; once the towers draw first and occlude
    // (urban-dreams.js update), the dome must lie behind every piece of the city.
    const geometry = new THREE.SphereGeometry(1800, 32, 20);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = -100;
    return { mesh, material, geometry };
}

// ── Synthwave sun hero backdrop (additive disc + scanlines + halo; bloom-eligible) ─

export const CH8_RETROSUN_SHADER_SETTINGS = Object.freeze({
    // 2026-10: 320 → 150. At the -700 station the old disc subtended ~45 deg (70 % of frame
    // height) and only ever showed as a bright slot between towers; ~22 deg reads as a
    // colossal sun sitting on the skyline, as the creative plan intended (25–30 % of frame).
    // NB these are billboard QUAD SIZES (half-extent = size / 2): disc radius 130 u.
    sunRadius: 260,
    haloRadius: 600,
    discAlpha: 0.92,
    haloAlpha: 0.16,
    alphaCap: 0.96,
});

// Integrate a repeating strip over the pixel footprint instead of thresholding its centre.
// The primitive also covers repeat boundaries; deriving AFTER fract would widen those
// boundaries and leave the thin ribs crawling as the camera moves. Once a period is
// subpixel, retain its mean light rather than resolving a flickering grid.
const spireBandCoverage = /* @__PURE__ */ Fn(([phase, start, duty]) => {
    const footprint = max(fwidth(phase), 1e-4).toVar();
    const lo = phase.sub(start).sub(footprint.mul(0.5)).toVar();
    const hi = lo.add(footprint).toVar();
    const integral = (x) => floor(x).mul(duty).add(min(fract(x), duty));
    const coverage = clamp(integral(hi).sub(integral(lo)).div(footprint), 0, 1);
    return mix(coverage, duty, smoothstep(0.5, 1.0, footprint));
}).setLayout({
    name: 'od_spire_band_coverage',
    type: 'float',
    inputs: [
        { name: 'phase', type: 'float' },
        { name: 'start', type: 'float' },
        { name: 'duty', type: 'float' },
    ],
});

/**
 * The iconic 80s SYNTHWAVE SUN — a large glowing disc sitting on the horizon DEAD AHEAD
 * down the neon canyon (centerline, beyond the finale spire) so the camera sees it the
 * whole journey and at the finale. Built as TWO camera-facing billboard quads via the
 * shared helper (NO ShaderMaterial, runs on WebGPURenderer):
 *
 *   • a wide SOFT HALO quad behind everything (the bloom-feeding atmospheric glow), and
 *   • the SUN DISC quad itself, carrying:
 *       - a vertical gradient (hot white/yellow top → orange → hot magenta/pink bottom),
 *       - the classic horizontal SCANLINE GAPS that widen toward the bottom (the retro
 *         "venetian blind" sun cut by the horizon haze),
 *       - a soft circular disc mask feathered to 0 before the quad edge.
 *
 * Both quads are ADDITIVE and CAPPED well below 1.0 (soft-feathered; ACES + threshold
 * bloom downstream) so the disc glows without a white blowout. The disc + halo are tagged
 * emitsBloom so the MRT selective-bloom pass gilds them. The shared finale `uReveal` ramp
 * is taken so the sun swells/heats up as the journey ignites; defaults to a lit baseline
 * so the hero disc is always present (never a dead card). The chapter update() ticks
 * uTime/uEnergy and (optionally) uReveal exactly as it does the spire conduit.
 *
 * @param {*} uTime uniform(0) time node
 * @param {*} uEnergy uniform(0.45) energy node
 * @param {{uReveal?:*}} opts shared finale reveal uniform (0 idle → 1 ignited)
 */
export function createSynthwaveSunTSL(uTime, uEnergy, { uReveal, uDawn } = {}) {
    const uTimeNode = uTime ?? uniform(0);
    const uEnergyNode = uEnergy ?? uniform(0.45);
    const uRevealNode = uReveal ?? uniform(0.4);
    // FIRST LIGHT (2026-11-17, the journey's ending): 0 is the evening disc (and chapter 7's copy
    // of it, which never passes one), 1 the dawn's: gold where it was rose, its cuts thinned to a
    // few bars of cloud across its foot, brighter.
    const dawnNode = uDawn ?? uniform(0);

    // World half-extents: the disc reads as a colossal sun far down the canyon. Two
    // instances share ONE mesh — index 0 = soft halo (wider, dimmer), index 1 = disc.
    // Creative plan ch8 item 1 (sun visibility): radius raised 240 → 320 so the disc
    // subtends ~25–30% of frame height from mid-chapter at its -1180 station.
    const SUN_RADIUS = CH8_RETROSUN_SHADER_SETTINGS.sunRadius;
    const HALO_RADIUS = CH8_RETROSUN_SHADER_SETTINGS.haloRadius;
    const count = 2;
    const bases = new Float32Array(count * 3); // both at the group origin (group is placed)
    const sizes = new Float32Array(count);
    const kinds = new Float32Array(count); // 0 = halo, 1 = disc
    sizes[0] = HALO_RADIUS;
    sizes[1] = SUN_RADIUS;
    kinds[0] = 0.0;
    kinds[1] = 1.0;

    const aBase = attribute('aBase', 'vec3');
    const aSize = attribute('aSize', 'float');
    const aKind = attribute('aKind', 'float');

    // Subtle heat-haze breathing so the sun feels alive; the reveal heats it further.
    const breathe = sin(uTimeNode.mul(0.45)).mul(0.04).add(1.0);
    const revealHeat = uRevealNode.mul(0.16).add(1.0); // disc swells ~16% on ignition
    const size = aSize.mul(breathe).mul(revealHeat);
    const positionNode = billboardStage(aBase, size);

    // Sprite coords: cx,cy in [-0.5,0.5]; vTop in [0,1] (0 bottom → 1 top) for the gradient.
    const cuv = uv();
    const cx = cuv.x.sub(0.5);
    const cy = cuv.y.sub(0.5);
    const vTop = cuv.y; // 0 bottom, 1 top
    const dist = length(vec2(cx, cy));

    // VERTICAL SUN GRADIENT: hot white/yellow crown → warm orange belly → hot magenta/pink
    // base, the canonical synthwave ramp. Two mixes give the three-stop blend.
    const hotTop = mix(vec3(1.14, 0.69, 0.16), vec3(1.37, 0.93, 0.40), dawnNode);
    const mid = mix(vec3(1.08, 0.205, 0.028), vec3(1.23, 0.36, 0.09), dawnNode);
    const base = mix(vec3(0.94, 0.012, 0.23), vec3(1.15, 0.10, 0.15), dawnNode);
    const lower = mix(base, mid, smoothstep(0.0, 0.54, vTop));
    const discColor = mix(lower, hotTop, smoothstep(0.46, 0.99, vTop));

    // Integrate each cut in the same shader on both sides of the portal.
    // The thin warm lip survives the long approach without a crawling edge.
    const phase = vTop.mul(13);
    const cut = oneMinus(smoothstep(0.0, 0.66, vTop)).mul(0.83).mul(dawnNode.mul(-0.49).add(1));
    const scanMask = spireBandCoverage(phase, cut, oneMinus(cut));
    const lip = spireBandCoverage(phase, cut, float(0.064)).mul(smoothstep(0.01, 0.17, cut));
    const discMask = oneMinus(smoothstep(0.428, 0.481, dist));
    const rim = smoothstep(0.38, 0.444, dist).mul(vec3(0.52, 0.25, 0.074));
    const haloFall = pow(oneMinus(dist.mul(2.0)).max(0.0), 2.2);
    const haloTint = mix(vec3(1.0, 0.07, 0.25), vec3(1.0, 0.32, 0.06), vTop);

    const isDisc = aKind; // 1 for disc, 0 for halo
    const isHalo = oneMinus(aKind);

    // ENERGY/REVEAL gain — the sun heats up with the music + ignites at the finale, but the
    // additive output is capped < 1.0 (soft) so the bloom gilds it without clipping to white.
    const energyGain = uEnergyNode.mul(0.3).add(0.85);
    const revealGain = uRevealNode.mul(0.45).add(0.7);

    // Compose: disc path (gradient × scanlines × mask, + rim) OR halo path (radial × tint).
    const discOut = discColor.add(rim).add(vec3(0.53, 0.26, 0.055).mul(lip)).mul(scanMask).mul(discMask);
    const horizon = exp(abs(cy).mul(-43)).mul(0.29);
    const corona = exp(abs(dist.sub(0.19)).mul(-26)).mul(0.25);
    const haloOut = haloTint.mul(haloFall.mul(0.54).add(horizon).add(corona));
    // The day sky is brighter than the night behind this additive disc. Taper the
    // centre at sunrise so the apricot bands and gold limb survive the exposure.
    const dawnVeil = dawnNode.mul(oneMinus(smoothstep(0.32, 0.458, dist)));
    const face = discOut.mul(oneMinus(vec3(0.17, 0.38, 0.52).mul(dawnVeil)));
    const color = face.mul(isDisc).add(haloOut.mul(isHalo)).mul(energyGain).mul(revealGain);

    // Per-kind alpha so the disc reads crisp and the halo stays gossamer; both capped soft.
    const discAlpha = scanMask.mul(discMask).mul(CH8_RETROSUN_SHADER_SETTINGS.discAlpha);
    const haloAlpha = haloFall.mul(CH8_RETROSUN_SHADER_SETTINGS.haloAlpha);
    const alpha = clamp(
        discAlpha.mul(isDisc).add(haloAlpha.mul(isHalo)).mul(breathe).mul(revealGain),
        0.0,
        CH8_RETROSUN_SHADER_SETTINGS.alphaCap,
    );

    const uOpacity = uniform(1); // ecotone crossfade (backlog #4)
    const material = new THREE.MeshBasicNodeMaterial();
    material.positionNode = positionNode;
    material.colorNode = color;
    material.opacityNode = alpha.mul(uOpacity);
    material.uniforms = { uOpacity }; // ecotone crossfade bridge
    material.transparent = true;
    material.depthWrite = false;
    material.side = THREE.DoubleSide;
    // Camera-facing quads cannot overlap themselves: one pass, not a back + front split.
    material.forceSinglePass = true;
    material.blending = THREE.NormalBlending;
    material.userData.emitsBloom = true;

    const geometry = makeQuadInstancedGeometry(count, {
        aBase: { array: bases, itemSize: 3 },
        aSize: { array: sizes, itemSize: 1 },
        aKind: { array: kinds, itemSize: 1 },
    });
    // Two coincident quads at the group origin (max half-extent ~halo×breathe×heat ≈ 560);
    // a real bounding sphere lets the bounded set-piece frustum-cull when off-screen.
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 600);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'synthwave-sun-tsl';
    mesh.frustumCulled = true;
    mesh.renderOrder = -95; // behind the city/spire, in front of the sky dome (-100)
    mesh.userData.readability = CH8_RETROSUN_SHADER_SETTINGS;
    return {
        mesh, material, geometry, uReveal: uRevealNode,
    };
}

// ── Skyline silhouette cards + horizon haze (creative plan ch8 item 2) ─────────────
//
// Flat near-black roofline cards placed between the Retrosun and the last tower rank
// so the sun rises BEHIND a city that reads kilometres deep — jagged rooflines,
// setbacks and antenna spikes, partially occluding the disc. No bloom; uOpacity
// exposed (material.uniforms) so the ecotone crossfade reaches the cards.
export function createSkylineSilhouetteTSL(uTime = uniform(0), {
    seedOffset = 0, lift = 0, uFade = null, neon = null,
} = {}) {
    const uOpacity = uniform(1);
    const vUv = uv();
    // The silhouette is static; uTime stays in the signature for builder uniformity
    // and is referenced as a no-op so the shared clock contract holds.
    const t0 = uTime.mul(0.0);
    // Blocky roofline: per-column heights hashed over ~26 columns, a narrower second
    // tier (setbacks), and antenna spikes on ~15% of blocks.
    const col = vUv.x.mul(26.0).add(t0).floor();
    const roofH = hash21(vec2(col, 3.7 + seedOffset)).mul(0.42).add(0.18);
    const tier2 = hash21(vec2(col, 9.1 + seedOffset)).mul(0.2);
    const cx = fract(vUv.x.mul(26.0));
    const setback = step(0.25, cx).mul(step(cx, 0.75));
    const roof = step(vUv.y, roofH).max(step(vUv.y, roofH.add(tier2)).mul(setback));
    const spike = step(0.85, hash21(vec2(col, 17.3 + seedOffset)))
        .mul(step(cx.sub(0.5).abs(), 0.03))
        .mul(step(vUv.y, roofH.add(tier2).add(0.22)));
    const mask = roof.max(spike);

    const material = new THREE.MeshBasicNodeMaterial();
    // Near-black silhouette; `lift` nudges the nearer card faintly blue so the two
    // ranks separate (#0A0F1F near, #07050F far — never RGB 0,0,0).
    material.colorNode = vec3(0.027 + lift, 0.02 + lift * 1.4, 0.059 + lift * 2.2);
    // `uFade` (optional, the chapter's): the cards fill the horizon seen from the street; once the
    // eye rises over the roofs their flat bottom edge would show, so they fade (THE RISE).
    const cardOpacity = neon?.portalSolid ? mix(uOpacity, float(1.0), neon.portalSolid) : uOpacity;
    material.opacityNode = uFade ? mask.mul(cardOpacity).mul(uFade) : mask.mul(cardOpacity);
    material.transparent = true;
    material.depthWrite = false;
    material.side = THREE.DoubleSide;
    // A flat card cannot overlap itself, so the back/front split pass is pure overhead.
    material.forceSinglePass = true;
    material.uniforms = { uOpacity }; // ecotone crossfade bridge

    const geometry = new THREE.PlaneGeometry(1700, 300, 1, 1);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'skyline-silhouette';
    mesh.frustumCulled = false;
    return {
        mesh, material, geometry, uniforms: { uOpacity },
    };
}

// The magenta-violet HORIZON HAZE band — the chapter's missing mid-value layer: lifts
// the void's black floor behind the skyline and fakes kilometres of city light
// pollution (#C600FF bridging into #580E91, per the Outrun gradient rule).
export function createHorizonHazeTSL(uTime = uniform(0)) {
    const uOpacity = uniform(1);
    const vUv = uv();
    // The haze is static; uTime stays in the signature for builder uniformity.
    const t0 = uTime.mul(0.0);
    const colorNode = mix(
        vec3(0.345, 0.055, 0.569), // cyber grape #580E91
        vec3(0.776, 0.0, 1.0), // deep magenta #C600FF
        oneMinus(vUv.y).mul(0.8).add(t0),
    );
    // Feathered ends too (2026-11-01): from the street only the band's middle shows, but the
    // journey's end rises over the roofs (JOURNEY_END_RISE) and its flat ends showed as panels.
    const band = smoothstep(0.0, 0.25, vUv.y).mul(oneMinus(smoothstep(0.55, 1.0, vUv.y)))
        .mul(smoothstep(0.0, 0.22, vUv.x)).mul(oneMinus(smoothstep(0.78, 1.0, vUv.x)));

    const material = new THREE.MeshBasicNodeMaterial();
    material.colorNode = colorNode.mul(0.68);
    material.opacityNode = band.mul(0.66).mul(uOpacity);
    material.transparent = true;
    material.depthWrite = false;
    material.side = THREE.DoubleSide;
    // A flat band cannot overlap itself, so the back/front split pass is pure overhead.
    material.forceSinglePass = true;
    material.blending = THREE.NormalBlending;
    material.uniforms = { uOpacity }; // ecotone crossfade bridge

    const geometry = new THREE.PlaneGeometry(1800, 340, 1, 1);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'horizon-haze-band';
    mesh.frustumCulled = false;
    return {
        mesh, material, geometry, uniforms: { uOpacity },
    };
}

// ── Procedural night-tower facade (dark glass mass + sparse clustered lit floors) ────

export const CH8_FACADE_VALUE_SETTINGS = Object.freeze({
    // (The window module, a bay and a storey for each style, is NEON_FACADE_MODULE in
    // shared/odyssey-neon-architecture.js since 2026-11-25: the wall kit stands on it too.)
    // Fraction of a lit floor's windows that are on (runs of 4 bays switch together).
    floorFill: 0.68,
    // Scattered single lit windows on dark floors, as a fraction of occupancy.
    scatter: 0.1,
    // Emission gains (kept < 1 so bloom gilds the brightest windows, never clips).
    warmGain: 0.62,
    coolGain: 0.5,
    neonGain: 0.72,
    trimGain: 0.85,
    // Dark-glass body + sky reflection.
    glassReflect: 0.2,
    edgeSheen: 0.035,
    // Atmospheric depth (light-pollution haze) — near towers darkest, far towers lift
    // toward the horizon haze so the ranks separate into silhouette layers.
    hazeNear: 140,
    hazeFar: 1000,
    hazeMax: 0.86,
    // Finale ignition: corridor-plane spire position (x, z) and the lit-floor multiplier a
    // building jumps to once the ignition ring has passed it (arrival level is uCityLight).
    spire: [0, -560],
    ignitedLight: 1.3,
});

/**
 * The neon city's shared uniforms for a builder called WITHOUT the chapter (the pilot harness,
 * unit tests): the planned city's glow map, an identity corridor transform.
 */
export function createDefaultNeon(uTime, uEnergy, {
    uCityLight, uIgniteRadius, uDim, uRainDensity,
} = {}) {
    const { signs } = planNeonSigns(dealCityTowers());
    return createNeonCityUniforms({
        uTime: uTime ?? uniform(0),
        uEnergy: uEnergy ?? uniform(0.45),
        uCityLight: uCityLight ?? uniform(1),
        uIgniteRadius: uIgniteRadius ?? uniform(0),
        uDim: uDim ?? uniform(0),
        uRainDensity: uRainDensity ?? uniform(1),
    }, createNeonGlowTexture(bakeNeonGlow(signs)), createNeonWallGlowTexture(bakeNeonWallGlow(signs)));
}

/**
 * ONE shared facade NodeMaterial for every tower box, tier, ledge and drum of the city. Per-instance
 * attributes carry the variation:
 *   aFacade = vec4(seed, occupancy, warmBias, hero)   hero 0 none / 1 cyan / 2 magenta
 *   aDims   = vec3(width, height, depth)              world size (= instance scale)
 *   aArch   = vec4(style, foot above the street, masonry tint, part)
 *
 * The material itself is shared/odyssey-neon-facade.tsl.js (2026-11-25 rebuild: walls with depth,
 * rooms behind recessed glass, a base, a shaft and a top, the signs' spill, roofs worth flying
 * over). `uCityLight` (0..1.2) switches floors on (the finale ignition), `uDim` gutters whole
 * buildings out one by one (the resolve).
 */
function createFacadeMaterial(uTime, uEnergy, {
    uCityLight, uDim, neon, interiors = true,
} = {}) {
    return createNeonFacadeMaterial(uTime, uEnergy, {
        uCityLight, uDim, neon, interiors, relief: interiors, settings: CH8_FACADE_VALUE_SETTINGS,
    });
}

// Shared street datum, the deterministic PRNG and the corridor-space city plan now live in the
// three-free plan module (2026-10-20 neon overhaul), so the signs and the glow map are dealt from
// the very towers the facades draw. Re-exported here for the chapter's existing importers.
export { CH8_CITY_LAYOUT };

/** One instanced draw of facade parts (the dealt towers' bases, their upper tiers, or their drums). */
function createFacadeInstances(boxes, material, name, geometry = new THREE.BoxGeometry(1, 1, 1)) {
    const count = Math.max(1, boxes.length);
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.name = name;
    mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    const facadeArray = new Float32Array(count * 4); // seed, occupancy, warmBias, hero
    const dimsArray = new Float32Array(count * 3); // width, height, depth
    const archArray = new Float32Array(count * 4); // style, foot above the street, tint, part
    const scratchMatrix = new THREE.Matrix4();
    const scratchPos = new THREE.Vector3();
    const scratchQuat = new THREE.Quaternion();
    const scratchScale = new THREE.Vector3();
    boxes.forEach((box, instance) => {
        scratchPos.set(box.x, box.y, box.z);
        scratchScale.set(box.width, box.height, box.depth);
        scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
        mesh.setMatrixAt(instance, scratchMatrix);
        facadeArray.set([box.seed, box.occupancy, box.warmBias, box.hero], instance * 4);
        dimsArray.set([box.width, box.height, box.depth], instance * 3);
        archArray.set([box.style ?? 0, box.base ?? 0, box.tint ?? 0.5, box.part ?? 0], instance * 4);
    });
    mesh.count = boxes.length;
    mesh.instanceMatrix.needsUpdate = true;
    geometry.setAttribute('aFacade', new THREE.InstancedBufferAttribute(facadeArray, 4));
    geometry.setAttribute('aDims', new THREE.InstancedBufferAttribute(dimsArray, 3));
    geometry.setAttribute('aArch', new THREE.InstancedBufferAttribute(archArray, 4));
    mesh.computeBoundingSphere();
    return mesh;
}

export function createCityBlocksTSL(uTime, uEnergy, {
    uCityLight, uIgniteRadius, uDim, bankCount, neon, signs, interiors = true,
} = {}) {
    const uTimeNode = uTime ?? uniform(0);
    const uEnergyNode = uEnergy ?? uniform(0.45);

    const group = new THREE.Group();
    group.name = 'city-blocks-tsl';

    // A CITY-AT-NIGHT the camera flies over and through. This group is parented into the
    // path-aligned corridor container (urban-dreams.js) and the camera rides that same
    // stage frame, so local -Z is the camera's travel and local +Y is screen-up.
    //
    // 2026-10 re-stage: the old canyon stacked ever-TALLER walls toward the horizon, so the
    // camera saw a sky slot and never the sun, skyline or city. Now the mid/far city sits
    // mostly BELOW the eye (seen from above: rooftops, glowing street canyons), the lane is
    // flanked by a near wall the camera threads "within", a handful of tall towers break the
    // skyline, and eight hero towers carry neon edge trim. Six lateral banks fill the wide
    // frame out to the horizon; the skyline cards carry the city beyond farZ.
    // Low tier drops the OUTERMOST banks (the skyline cards carry the horizon behind them);
    // the layout is still dealt for every bank so the kept towers are identical on all tiers
    // (dealCityTowers, odyssey-neon-city-plan.js).
    //
    // 2026-11-17 THE ARCHITECTURE: every dealt tower is now a building (a style, setbacks,
    // ledges, a penthouse; shared/odyssey-neon-architecture.js). Its base is still one box in
    // the dealt order (`city-tower-instances-tsl`); the upper tiers, penthouses and ledges are a
    // second draw of the same material (`city-tower-tiers-tsl`).
    const dealt = dealCityTowers(bankCount);
    const architecture = planNeonArchitecture(dealt, signs ?? planNeonSigns(dealt).signs);
    const neonUniforms = neon ?? createDefaultNeon(uTimeNode, uEnergyNode, { uCityLight, uIgniteRadius, uDim });
    const facadeMaterial = createFacadeMaterial(uTimeNode, uEnergyNode, {
        uCityLight, uIgniteRadius, uDim, neon: neonUniforms, interiors,
    });
    const towers = createFacadeInstances(architecture.bases, facadeMaterial, 'city-tower-instances-tsl');
    towers.userData.towers = dealt;
    group.add(towers);
    const tiers = createFacadeInstances(architecture.tiers, facadeMaterial, 'city-tower-tiers-tsl');
    group.add(tiers);
    // The drums: the same material on a prism whose uv runs round it.
    const rounds = architecture.rounds.length
        ? createFacadeInstances(
            architecture.rounds,
            facadeMaterial,
            'city-tower-rounds-tsl',
            new THREE.CylinderGeometry(0.5, 0.5, 1, DRUM_FACETS, 1),
        )
        : null;
    if (rounds) group.add(rounds);

    return {
        group,
        geometries: [towers.geometry, tiers.geometry, ...(rounds ? [rounds.geometry] : [])],
        materials: [facadeMaterial],
        material: facadeMaterial,
        towers: dealt,
        architecture,
    };
}

// ── Continuous curtain-wall backdrop (dim lit facade so gaps never show raw black) ──

/**
 * One tall, dim, continuous wall mesh per side BEHIND every block bank. Where the gaps
 * between canyon towers would otherwise reveal pure black, this curtain shows a faint
 * indigo facade with sparse lit windows — the void always reads as "a distant lit wall,"
 * never RGB-black. Far cheaper than more towers: two long boxes, low-detail facade.
 */
export function createCurtainWallTSL(uTime, uEnergy) {
    const uTimeNode = uTime ?? uniform(0);
    const uEnergyNode = uEnergy ?? uniform(0.45);

    const group = new THREE.Group();
    group.name = 'curtain-wall-backdrop-tsl';
    const geometries = [];
    const materials = [];

    const WALL_LEN = 1400;
    const WALL_H = 420;
    const WALL_Z = -520; // centred along the corridor span

    [-1, 1].forEach((side) => {
        const vUv = uv();
        // Coarse window grid — dim, sparse, indigo. Reads only as a faint lit backdrop.
        const g = vUv.mul(vec2(56.0, 22.0));
        const cell = g.floor();
        const f = fract(g);
        const pane = step(0.18, f.x).mul(step(f.x, 0.82))
            .mul(step(0.16, f.y)).mul(step(f.y, 0.86));
        const r = hash21(cell.add(side * 13.0));
        const on = step(0.62, r); // most curtain windows dark
        const flick = sin(uTimeNode.mul(r.mul(2.0).add(0.4)).add(r.mul(50.0))).mul(0.2).add(0.8);
        const wtint = mix(vec3(0.0, 0.14, 0.2), vec3(0.16, 0.04, 0.16), fract(r.mul(5.7)));

        // Deep indigo base so the wall body is never black, plus faint windows on top.
        const baseWall = vec3(0.020, 0.018, 0.044);
        const color = baseWall.add(
            wtint.mul(pane).mul(on).mul(flick).mul(uEnergyNode.mul(0.22).add(0.34)),
        );

        const uOpacity = uniform(1); // ecotone crossfade (backlog #4)
        const material = new THREE.MeshBasicNodeMaterial();
        material.colorNode = color;
        material.opacityNode = uOpacity;
        material.uniforms = { uOpacity }; // ecotone crossfade bridge
        material.side = THREE.FrontSide;
        // No emitsBloom — the curtain is a backdrop, not a bloom source.

        const geometry = new THREE.BoxGeometry(8, WALL_H, WALL_LEN);
        const mesh = new THREE.Mesh(geometry, material);
        // Behind the outer skyline bank, facing the lane; base near the street datum.
        mesh.position.set(side * 150, STREET_Y + WALL_H * 0.5 - 40, WALL_Z);
        mesh.renderOrder = -90; // behind towers, in front of the sky dome (-100)
        group.add(mesh);
        geometries.push(geometry);
        materials.push(material);
    });

    return {
        group, geometries, materials, material: materials[0],
    };
}

// ── Megastructure shell: dark silhouette + energy seams that ignite (bloom-eligible) ──

function createConduitMaterial(uTime, uEnergy, {
    colorA, colorB, uReveal, salute, neon = null,
} = {}) {
    const uColorA = uniform(new THREE.Color(colorA ?? CYAN));
    const uColorB = uniform(new THREE.Color(colorB ?? MAGENTA));
    // Finale reveal ramp (0 baseline glow → 1 full payoff) so the spire ignites as the
    // camera approaches the final node. Defaults to a lit baseline so the structure is
    // always present (never an unlit dead column), then blooms toward 100% progress.
    const uRevealNode = uReveal ?? uniform(1.0);

    // Finishes in first_light.py: glass, bronze, light channel, eaves, gallery.
    const finish = attribute('aSpireFinish', 'float');
    const on = (index) => oneMinus(step(0.5, abs(finish.sub(index))));
    const glass = on(0);
    const bronze = on(1);
    const channel = on(2);
    const eave = on(3);
    const gallery = on(4);
    const height = attribute('aSpireHeight', 'float');
    const p = positionGeometry;
    const normal = normalize(normalView);
    const fres = pow(oneMinus(clamp(dot(normal, positionViewDirection), 0, 1)), 2.0);
    const dawn = neon?.sky?.dawn ?? float(0);
    const sunset = mix(vec3(0.63, 0.125, 0.18), vec3(1.0, 0.57, 0.25), dawn);
    const gold = vec3(1.0, 0.50, 0.16);
    const across = p.x.add(p.z.mul(0.52));
    const ribs = spireBandCoverage(across.mul(0.20), float(0.81), float(0.12));
    const floors = spireBandCoverage(p.y.mul(0.24), float(0.56), float(0.28));
    const lining = spireBandCoverage(p.y.mul(0.053), float(0.86), float(0.092));
    const key = clamp(normal.x.mul(-0.74).add(normal.y.mul(0.48)).add(0.26), 0, 1);
    const grade = sin(height.mul(15.7).sub(0.68)).mul(0.5).add(0.5);
    const tint = mix(uColorA, uColorB, grade);
    const reflected = mix(vec3(0.042, 0.082, 0.23), sunset, key);
    const sheen = key.mul(0.28).add(fres.mul(0.44)).add(floors.mul(0.085));
    const body = vec3(0.010, 0.006, 0.026)
        .add(reflected.mul(sheen).mul(glass.add(bronze.mul(0.4))))
        .add(gold.mul(key.mul(key)).mul(bronze).mul(0.35));

    // The seams resolve down to their mean coverage. A single front
    // races past the terraces, then the channels breathe along the spine.
    const pulse = sin(height.mul(49).sub(uTime.mul(2.6))).mul(0.5).add(0.5);
    const surgePhase = uRevealNode.mul(1.24).sub(0.12);
    const surge = oneMinus(smoothstep(0.0, 0.105, abs(height.sub(surgePhase)))).mul(uRevealNode);
    const glow = uRevealNode.mul(0.88).add(0.12).mul(uEnergy.mul(0.34).add(0.86));
    const strips = ribs.mul(0.43).add(lining.mul(0.36)).add(floors.mul(0.12));
    const chase = channel.mul(pulse.mul(0.84).add(0.66)).add(glass.mul(strips));
    const lit = tint.mul(chase).mul(glow).add(vec3(1, 0.89, 0.72).mul(surge).mul(channel.add(0.42)));
    const windows = gallery.mul(oneMinus(ribs.mul(0.72))).mul(glow.mul(0.46).add(0.11));
    const terrace = mix(gold, vec3(1, 0.92, 0.58), surge)
        .mul(eave.mul(glow.add(0.22)).add(windows));

    const uOpacity = uniform(1); // ecotone crossfade (backlog #4)
    const material = new THREE.MeshBasicNodeMaterial();
    // Pool the boulevard's reflected colour around the foot. The
    // podium should disappear into the same wet air as its neighbours.
    const streetAir = neon?.mistLow ?? vec3(0.045, 0.016, 0.07);
    const foot = oneMinus(smoothstep(0.0, 0.29, height));
    const haze = streetAir.mul(foot.mul(2.4)).add(sunset.mul(foot.mul(0.055)));
    // At the last win a second, gold front reaches the crown exactly as the city wave
    // starts. Let it run up the flutes and catch on the projecting lips of the galleries.
    const distance = height.sub(salute.x);
    const crest = oneMinus(smoothstep(0, 0.095, abs(distance)));
    const wake = smoothstep(-0.49, -0.07, distance).mul(oneMinus(smoothstep(-0.04, 0.02, distance)));
    const burn = crest.mul(channel.add(eave).mul(1.7).add(0.65))
        .add(wake.mul(channel.add(strips).add(gallery)).mul(0.79));
    const firstLight = mix(gold, vec3(1, 0.94, 0.73), crest).mul(burn).mul(salute.y);
    material.colorNode = body.add(lit).add(terrace).add(haze).add(firstLight);
    material.opacityNode = neon?.portalSolid ? mix(uOpacity, float(1.0), neon.portalSolid) : uOpacity;
    material.uniforms = { uOpacity }; // ecotone crossfade bridge
    material.transparent = true;
    material.depthWrite = true;
    material.blending = THREE.NormalBlending;
    material.userData.emitsBloom = true;
    return material;
}

// The blade, flutes, overhanging galleries and mast share a draw. Duplicate
// corners at hard edges so a glazing panel never borrows a brass normal.
const CROWN_Y = 520;
function spireGeometry() {
    const count = (SPIRE_FACES.length / 4) * 3;
    const pos = new Float32Array(count * 3);
    const rise = new Float32Array(count);
    const surface = new Float32Array(count);
    let dst = 0;
    for (let i = 0; i < SPIRE_FACES.length; i += 4) {
        for (let c = 0; c < 3; c += 1) {
            const src = SPIRE_FACES[i + c] * 3;
            pos[dst * 3] = SPIRE_POINTS[src] / 100;
            pos[dst * 3 + 1] = SPIRE_POINTS[src + 1] / 100;
            pos[dst * 3 + 2] = SPIRE_POINTS[src + 2] / 100;
            rise[dst] = pos[dst * 3 + 1] / CROWN_Y;
            surface[dst] = SPIRE_FACES[i + 3];
            dst += 1;
        }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSpireHeight', new THREE.BufferAttribute(rise, 1));
    geo.setAttribute('aSpireFinish', new THREE.BufferAttribute(surface, 1));
    geo.computeVertexNormals();
    return geo;
}

/** One continuous ignition from the street datum to the beacon. */
export function createNeonCitySpireTSL(uTime, uEnergy, { neon = null } = {}) {
    const uTimeNode = uTime ?? uniform(0);
    const uEnergyNode = uEnergy ?? uniform(0.45);
    // FINALE REVEAL uniform — the chapter update() ramps this 0→1 as path progress nears
    // 100%, igniting the megastructure as the closing payoff behind the final node.
    const uReveal = uniform(0.4);

    const group = new THREE.Group();
    group.name = 'neon-megastructure-spire-tsl';
    // DEAD AHEAD on the end-of-path sightline: x=0 keeps it on the corridor centerline
    // (parented into the path-aligned container in urban-dreams.js, so local -Z is the
    // camera's forward axis). Lowered to y=-40 so the base sits on the wet-street datum and
    // the spire towers from BELOW the street past the top of frame; z=-560 pulls it nearer
    // so the colossal silhouette dominates the centerline as the journey's final hero image.
    // 2026-10: base now stands ON the street (group y = STREET_Y; tiers authored from 0).
    group.position.set(0, STREET_Y, -560);

    const geometries = [];
    const materials = [];

    const salute = uniform(new THREE.Vector3(-1, 0, 0)); // height, energy, crown radiance
    group.userData.salute = salute;
    const conduit = createConduitMaterial(uTimeNode, uEnergyNode, {
        colorA: CYAN, colorB: MAGENTA, uReveal, salute, neon,
    });
    const tower = spireGeometry();
    const core = new THREE.Mesh(tower, conduit);
    core.name = 'first-light-tower';
    group.add(core);
    geometries.push(tower);
    materials.push(conduit);

    const beaconMaterial = new THREE.MeshBasicNodeMaterial();
    const blink = step(fract(uTimeNode.mul(0.75)), 0.12);
    const beaconUv = uv().sub(0.5);
    // The existing beacon quad opens to carry the corona. Keep the red pilot light
    // at its original angular size inside it, even at the crest of the wave.
    const extent = salute.z.mul(12).add(1);
    const pilot = beaconUv.mul(extent);
    const beaconR2 = dot(pilot, pilot).mul(4.0);
    const axes = abs(beaconUv);
    const radius = length(beaconUv);
    const rays = exp(axes.x.mul(-96)).add(exp(axes.y.mul(-125)).mul(1.5));
    const ring = exp(abs(radius.sub(0.247)).mul(-170)).mul(0.32);
    const light = exp(radius.mul(-7)).mul(2.2).add(rays).add(ring)
        .mul(oneMinus(smoothstep(0.07, 0.49, radius)))
        .mul(salute.z);
    const corona = vec3(1, 0.61, 0.24).mul(light);
    const beaconGlow = exp(beaconR2.mul(-14.0)).mul(2.2).add(exp(beaconR2.mul(-3.0)).mul(0.25));
    const beaconOpacity = uniform(1);
    beaconMaterial.colorNode = vec4(
        vec3(1.0, 0.12, 0.08).mul(beaconGlow).mul(blink.mul(0.9).add(0.1)).add(corona)
            .mul(beaconOpacity),
        0.0,
    );
    beaconMaterial.positionNode = billboardStage(vec3(0.0, CROWN_Y + 2.0, 0.0), extent.mul(16.0));
    beaconMaterial.uniforms = { uOpacity: beaconOpacity };
    beaconMaterial.transparent = true;
    beaconMaterial.depthWrite = false;
    // Premultiplied 'over' with alpha 0: pure addition that leaves the target's alpha alone.
    beaconMaterial.blending = THREE.CustomBlending;
    beaconMaterial.blendSrc = THREE.OneFactor;
    beaconMaterial.blendDst = THREE.OneMinusSrcAlphaFactor;
    beaconMaterial.blendSrcAlpha = THREE.OneFactor;
    beaconMaterial.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
    beaconMaterial.side = THREE.DoubleSide;
    beaconMaterial.forceSinglePass = true;
    const beaconGeo = new THREE.PlaneGeometry(1, 1);
    const beaconSprite = new THREE.Mesh(beaconGeo, beaconMaterial);
    beaconSprite.name = 'spire-beacon';
    beaconSprite.frustumCulled = false;
    group.add(beaconSprite);
    geometries.push(beaconGeo);
    materials.push(beaconMaterial);

    // EXPANDING SHOCK RING — an additive torus at the crown that, on the reveal, scales
    // outward (eased) and fades, a triumphant pulse radiating from the ignited beacon. Its
    // base scale is tiny so at reveal=0 it's invisible; the chapter update() drives the
    // reveal-eased scale + opacity each frame. Soft additive, capped — bloom gilds it.
    // Unit-radius, hair-thin torus scaled to the pulse RADIUS (2026-10): the old 8/1.4 torus
    // scaled ~30x grew a 40-u tube — a fat teal donut parked over the skyline.
    const shockRingGeo = new THREE.TorusGeometry(1, 0.011, 6, 128);
    const shockRingMat = new THREE.MeshBasicMaterial({
        color: CYAN,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
    });
    const shockRing = new THREE.Mesh(shockRingGeo, shockRingMat);
    shockRing.rotation.x = Math.PI * 0.5; // lies flat, expands across the canyon
    shockRing.position.y = CROWN_Y;
    shockRing.scale.setScalar(0.001);
    group.add(shockRing);
    geometries.push(shockRingGeo);
    group.userData.shockRing = shockRing;

    // Beacon light atop the spire — left as-is.
    const beacon = acquireChapterLight(8, 'PointLight', { color: 0xff66c4, intensity: 0.8, distance: 520 });
    beacon.position.set(0, CROWN_Y + 14, 0);
    group.add(beacon);
    group.userData.beacon = beacon;
    // Expose the reveal uniform so the chapter update() can ramp it with progress.
    group.userData.uReveal = uReveal;

    return {
        group, geometries, materials, material: materials[0], uReveal, shockRing,
    };
}

// ── Holographic sign (scanlines + scroll + flicker; additive, bloom-eligible) ─────

function createSignMaterial(uTime, uEnergy, { color, glyphGrid = [18, 5] } = {}) {
    const uColor = uniform(new THREE.Color(color ?? CYAN));

    const vUv = uv();

    const scan = sin(vUv.y.add(uTime.mul(0.12)).mul(60.0)).mul(0.5).add(0.5);
    const scroll = step(0.5, fract(vUv.x.mul(6.0).sub(uTime.mul(0.35))));
    const glyphs = hash21(vUv.mul(vec2(glyphGrid[0], glyphGrid[1])).floor().add(uTime.mul(1.2).floor()));
    const body = scan.mul(0.4).add(0.35)
        .mul(scroll.mul(0.5).add(0.5))
        .mul(glyphs.mul(0.6).add(0.6));
    const edge = smoothstep(0.0, 0.06, vUv.x)
        .mul(smoothstep(1.0, 0.94, vUv.x))
        .mul(smoothstep(0.0, 0.12, vUv.y))
        .mul(smoothstep(1.0, 0.88, vUv.y));
    const a = body.mul(edge).mul(uEnergy.mul(0.4).add(0.45));

    const uOpacity = uniform(1); // ecotone crossfade (backlog #4)
    const material = new THREE.MeshBasicNodeMaterial();
    material.colorNode = uColor.mul(body.add(0.8));
    material.opacityNode = a.mul(uOpacity);
    material.uniforms = { uOpacity }; // ecotone crossfade bridge
    material.transparent = true;
    material.depthWrite = false;
    material.blending = THREE.AdditiveBlending;
    material.side = THREE.DoubleSide;
    // Additive + no depth write: the DoubleSide back/front split buys nothing (seamless pass).
    material.forceSinglePass = true;
    material.userData.emitsBloom = true;
    return material;
}

export function createHologramSignsTSL(uTime, uEnergy, options = {}) {
    const uTimeNode = uTime ?? uniform(0);
    const uEnergyNode = uEnergy ?? uniform(0.45);

    const group = new THREE.Group();
    group.name = 'hologram-sign-stack-tsl';
    const geometries = [];
    const materials = [];

    // 2026-10: the four signs sat at z -560..-690 (beyond everything the camera reaches,
    // stacked behind the spire). They now line the boulevard along the camera's whole
    // travel and on into the distance: tall BLADE signs projecting from the facades toward
    // the lane (vertical glyph columns, Blade Runner style) and a few wide MARQUEES at the
    // tower bases. Four shared materials (blade/marquee x cyan/magenta), still 4 pipelines.
    const bladeGeo = new THREE.PlaneGeometry(5, 24);
    const marqueeGeo = new THREE.PlaneGeometry(30, 6);
    geometries.push(bladeGeo, marqueeGeo);
    const mats = {
        bladeCyan: createSignMaterial(uTimeNode, uEnergyNode, { color: CYAN, glyphGrid: [2, 12] }),
        bladeMagenta: createSignMaterial(uTimeNode, uEnergyNode, { color: MAGENTA, glyphGrid: [2, 12] }),
        marqueeCyan: createSignMaterial(uTimeNode, uEnergyNode, { color: CYAN, glyphGrid: [16, 3] }),
        marqueeMagenta: createSignMaterial(uTimeNode, uEnergyNode, { color: MAGENTA, glyphGrid: [16, 3] }),
    };
    materials.push(...Object.values(mats));
    // [kind, side, x-offset from the lane, y, z]
    const configs = [
        ['blade', -1, 27, 8, 92], ['blade', 1, 27, -6, 60], ['marquee', -1, 29, -40, 34],
        ['blade', 1, 28, 14, 6], ['blade', -1, 28, -12, -36], ['marquee', 1, 30, -38, -70],
        ['blade', -1, 30, 22, -110], ['blade', 1, 29, 4, -160], ['blade', -1, 31, -8, -230],
        ['marquee', -1, 31, -34, -280], ['blade', 1, 31, 18, -320], ['blade', -1, 32, 30, -410],
    ];
    // Low tier keeps every other sign (the near ones carry the boulevard read either way).
    const stride = options.signStride ?? 1;
    configs.forEach(([kind, side, offset, y, z], index) => {
        if (index % stride !== 0) return;
        const blade = kind === 'blade';
        const cyan = (index % 3) !== 1;
        let material;
        if (blade) material = cyan ? mats.bladeCyan : mats.bladeMagenta;
        else material = cyan ? mats.marqueeCyan : mats.marqueeMagenta;
        const sign = new THREE.Mesh(blade ? bladeGeo : marqueeGeo, material);
        sign.position.set(side * offset, y, z);
        // Blades face down the boulevard toward the camera; marquees angle toward the lane.
        sign.rotation.y = blade ? 0 : side * -0.5;
        group.add(sign);
    });

    return {
        group, geometries, materials, material: materials[0],
    };
}

// ── The wet boulevard (NO bloom of its own; its lights bloom) ─────────────────────

export const CH8_WET_STREET_SETTINGS = Object.freeze({
    width: 720,
    length: 1400,
    // The boulevard's cross-section (corridor x): road, kerb LED strip, the walk to the walls.
    roadHalf: 18.5,
    kerbHalf: 19.3,
    walkHalf: 24,
    // Six traffic lanes (|x| centres): coming toward the eye on the left, going on the right.
    lanes: [4.6, 9.8, 15.0],
    carCell: 15,
    reflectGain: 0.85,
    sunReflectGain: 0.6,
});

// The same cell, density swell and clock drive the lamps in the street
// shader and their bodies. Sample the whole car at its centre so the
// pulse cannot cut the roof in half. Both ends of the pulse ease away.
function trafficCell(cell, key, time, frequency, lane) {
    const seed = hash21(vec2(cell, key)).toVar();
    const centre = cell.add(seed.mul(0.5).add(0.25)).mul(CH8_WET_STREET_SETTINGS.carCell).toVar();
    const pulse = sin(centre.mul(0.011).add(time.mul(frequency)).add(lane)).mul(0.24).add(0.42);
    const presence = smoothstep(pulse.sub(0.028), pulse.add(0.028), seed);
    return { seed, centre, presence };
}

/**
 * Near traffic, one instanced draw. Beyond the resolving distance the
 * street keeps its own lights and reflections. At most 12 cells either
 * way from the eye. Both recycled ends lie past the full fade at 160.
 */
export function createBoulevardTraffic(N, time) {
    const S = CH8_WET_STREET_SETTINGS;
    const geometry = new THREE.InstancedBufferGeometry();
    const points = [];
    const normals = [];
    const panels = [];
    for (let i = 0; i < COUPE.length; i += 7) {
        points.push(COUPE[i] / 100, COUPE[i + 1] / 100, COUPE[i + 2] / 100);
        normals.push(COUPE[i + 3] / 127, COUPE[i + 4] / 127, COUPE[i + 5] / 127);
        panels.push(COUPE[i + 6]);
    }
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geometry.setAttribute('aFacet', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('aPanel', new THREE.Float32BufferAttribute(panels, 1));
    geometry.setIndex(COUPE_TRIANGLES);
    const seats = [];
    const keys = [];
    [-1, 1].forEach((side) => {
        S.lanes.forEach((lane, i) => {
            for (let k = -12; k <= 12; k += 1) {
                keys.push(lane * side * 7.13 + 3.1);
                seats.push(lane * side, -(15 + i * 4.5) * side, 0.21 + i * 0.05, k);
            }
        });
    });
    geometry.setAttribute('aLane', new THREE.InstancedBufferAttribute(new Float32Array(seats), 4));
    geometry.setAttribute('aLaneKey', new THREE.InstancedBufferAttribute(new Float32Array(keys), 1));
    geometry.instanceCount = seats.length / 4;

    const lane = attribute('aLane', 'vec4');
    const material = new THREE.MeshBasicNodeMaterial();
    const look = varying(vec4(0), 'vBoulevardCar');
    const facet = varying(vec3(0), 'vBoulevardFacet');
    const local = varying(positionGeometry, 'vBoulevardBody');
    material.positionNode = Fn(() => {
        const offset = time.mul(lane.y);
        const dir = lane.y.sign();
        const cell = floor(N.camCity.z.sub(offset).div(S.carCell)).add(lane.w);
        const { seed, centre, presence } = trafficCell(cell, attribute('aLaneKey', 'float'), time, lane.z, lane.x);
        const z = centre.add(offset);
        const x = lane.x.add(seed.sub(0.5).mul(0.9));
        const fade = oneMinus(smoothstep(98, 160, abs(z.sub(N.camCity.z))))
            .mul(oneMinus(smoothstep(165, 230, abs(N.camCity.y.sub(STREET_Y)))))
            .mul(oneMinus(smoothstep(652, 692, abs(z.add(520))))).mul(presence);
        const tall = smoothstep(0.52, 0.92, seed);
        const rotation = vec3(dir, 1, dir);
        const pos = positionGeometry.mul(rotation).mul(vec3(1, tall.mul(0.26).add(0.96), 1));
        facet.assign(attribute('aFacet', 'vec3').mul(rotation));
        look.assign(vec4(seed, dir, fade, attribute('aPanel', 'float')));
        return pos.mul(smoothstep(0, 0.02, fade)).add(vec3(x, STREET_Y, z));
    })();
    const pc = neonCityPos(N, 'vBoulevardPos');
    material.colorNode = Fn(() => {
        const n = normalize(facet);
        const view = normalize(pc.sub(N.camCity));
        const ray = reflect(view, n).toVar();
        const ign = neonIgnition(N, pc);
        const glow = neonGlow(N, pc, 0).mul(ign.level).toVar();
        // A different coat for each car. The passing signs slide over
        // the glass separately from the softer colour on the doors.
        const paint = mix(vec3(0.022, 0.051, 0.14), vec3(0.38, 0.03, 0.058), look.x);
        const pearl = mix(paint, vec3(0.36, 0.42, 0.51), smoothstep(0.76, 0.81, look.x));
        const flash = smoothstep(0.57, 0.96, sin(pc.z.mul(0.29).add(ray.x.mul(2.5))).mul(0.5).add(0.5));
        const signs = mix(vec3(0.06, 0.55, 0.98), vec3(1, 0.1, 0.56), look.y.mul(0.5).add(0.5));
        const strip = signs.mul(flash.mul(0.20).add(ign.front.mul(0.75))).add(glow.mul(0.14));
        const passing = smoothstep(0.77, 0.99, sin(pc.z.mul(0.47).add(ray.z.mul(5.6))));
        const edge = smoothstep(0.43, 0.98, abs(ray.x)).mul(0.20);
        const sheen = signs.mul(passing.mul(0.27).add(edge)).mul(ign.level);
        const coat = pearl.mul(n.y.mul(0.21).add(0.19)).add(strip.mul(0.22)).add(sheen.mul(0.64));
        const glass = vec3(0.005, 0.011, 0.024).add(strip.mul(0.29)).add(sheen)
            .add(N.sky.haze.mul(max(ray.y, 0)).mul(0.12));
        const panel = (id) => oneMinus(step(0.5, abs(look.w.sub(id))));
        const shell = mix(mix(coat, glass, panel(1)), vec3(0.006, 0.004, 0.012), panel(2));
        const trim = strip.add(vec3(0.16, 0.12, 0.18)).mul(panel(3));
        const lens = smoothstep(0.34, 0.51, abs(local.x)).mul(panel(4));
        const lamp = mix(vec3(2.5, 0.055, 0.028), vec3(3.0, 2.64, 2.1), step(0, local.z));
        const lacquer = shell.add(trim).add(lamp.mul(lens));
        return mix(lacquer, neonAtmosphere(N, lacquer, pc, vec3(0)), smoothstep(25, 155, length(pc.sub(N.camCity))));
    })();
    const uOpacity = uniform(1);
    material.name = 'odyssey-boulevard-coupe';
    material.uniforms = { uOpacity };
    material.opacityNode = neonPortalOpacity(N, uOpacity, pc).mul(look.z);
    material.transparent = true;
    material.depthWrite = false;
    material.fog = false;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'boulevard-traffic';
    mesh.renderOrder = -79;
    mesh.frustumCulled = false;
    return mesh;
}

/**
 * The boulevard 70 u below the eye, after Neon District's wet street (neon-district-street.js
 * createStreet), re-scaled from a street you stand in to a canyon floor you fly over: asphalt
 * with worn lane paint, a zebra crossing every block, puddles gathered in the gutters, chasing LED
 * strips down both kerbs, the shopfronts' light pooled along the walls, RIVERS OF TRAFFIC (white
 * headlights coming up the left lanes, red tail lights going down the right, each dragging its
 * streak across the wet road), and in the water the walls' signs smeared into streaks and the
 * Retrosun's reflection traced analytically along the mirrored view ray (never a mirror pass:
 * the 7->8 carry hands the sun over pixel for pixel, a second render of it would pop).
 * @param {*} uTime
 * @param {*} uEnergy
 * @param {{neon?: object, uSunVisible?: *}} [opts]
 */
export function createWetReflectionPlaneTSL(uTime, uEnergy, { neon, uSunVisible } = {}) {
    const uTimeNode = uTime ?? uniform(0);
    const uEnergyNode = uEnergy ?? uniform(0.45);
    const N = neon ?? createDefaultNeon(uTimeNode, uEnergyNode);
    const S = CH8_WET_STREET_SETTINGS;
    const sunVisible = uSunVisible ?? uniform(1);
    const pcVarying = neonCityPos(N, 'vStreetPos');

    const colorNode = Fn(() => {
        const pc = pcVarying.toVar();
        const { x } = pc;
        const { z } = pc;
        const ax = abs(x).toVar();
        const rel = pc.sub(N.camCity).toVar();
        const dist = length(rel).max(1e-3).toVar();
        const V = rel.div(dist).toVar();
        // Screen footprint of a unit of street (fwidth up front: uniform control flow).
        const fx = fwidth(x).toVar();
        const fz = fwidth(z).toVar();
        const ign = neonIgnition(N, pc);
        const glowLow = neonGlow(N, pc, 1).toVar();
        const glowSign = neonGlow(N, pc, 0).mul(ign.level).toVar();

        // ── Puddles and grain ──
        const n1 = latticeNoise3(vec3(x.mul(0.05), z.mul(0.028), 1.7));
        const n2 = latticeNoise3(vec3(x.mul(0.23), z.mul(0.19), 7.3)).toVar();
        const road = oneMinus(smoothstep(S.roadHalf - 0.15, S.roadHalf + 0.15, ax)).toVar();
        const gutter = exp(abs(ax.sub(S.roadHalf - 1.0)).mul(-1.2)).mul(0.24);
        // Break up the long puddles along the six worn wheel tracks.
        // Leave the averaged road colour when the texture is subpixel.
        const near = oneMinus(smoothstep(0.25, 1.24, max(fx, fz))).toVar();
        const lanePhase = abs(fract(ax.sub(4.6).div(5.2).add(0.5)).sub(0.5)).mul(5.2);
        const tracks = oneMinus(smoothstep(0.11, 0.48, abs(lanePhase.sub(0.73)))).mul(road).mul(near);
        const grain = latticeNoise3(vec3(x.mul(1.7), z.mul(2.6), 13.7));
        const grit = grain.sub(0.5).mul(near).mul(road.mul(0.52).add(0.24)).toVar();
        const ink = n1.add(gutter).add(n2.mul(0.17)).add(grit.mul(0.17)).sub(tracks.mul(0.09));
        const puddle = smoothstep(0.49, 0.66, ink).mul(N.wet).mul(road.mul(0.38).add(0.62)).toVar();

        // ── Paint: a double centre line, lane dashes, edge lines, a zebra every block ──
        const aa = fx.add(0.012);
        const stripe = (centre, halfWidth) => oneMinus(smoothstep(
            float(halfWidth).sub(aa),
            float(halfWidth).add(aa),
            abs(ax.sub(centre)),
        ));
        const wear = smoothstep(0.1, 0.62, n2.add(grit.mul(0.42))).mul(0.82).add(0.18);
        const centreLine = stripe(0.36, 0.115);
        const dash = max(stripe(7.2, 0.15), stripe(12.4, 0.15))
            .mul(spireBandCoverage(z.div(9), float(0), float(0.42)));
        const edgeLine = stripe(S.roadHalf - 0.7, 0.13);
        const inCross = spireBandCoverage(z.add(40).div(90), float(0.0067), float(0.055));
        const zebra = inCross.mul(spireBandCoverage(x.div(1.7), float(0), float(0.53)))
            .mul(oneMinus(smoothstep(S.roadHalf - 1.6, S.roadHalf - 1.1, ax)));
        const white = max(max(dash, edgeLine), zebra).mul(wear).mul(road);
        const amber = centreLine.mul(wear).mul(road).mul(oneMinus(inCross));
        const asphalt = vec3(0.022, 0.026, 0.035).mul(n2.mul(0.6).add(grit.mul(0.55)).add(0.7))
            .mul(oneMinus(tracks.mul(0.36)));
        const joint = max(
            spireBandCoverage(z.div(2.4), float(0), float(0.045)),
            spireBandCoverage(x.div(1.3), float(0), float(0.06)),
        );
        const walk = vec3(0.058, 0.059, 0.075).mul(n2.mul(0.4).add(0.8)).mul(oneMinus(joint.mul(0.68)));
        const albedo = mix(walk, asphalt, road).toVar();
        albedo.assign(mix(albedo, vec3(0.16, 0.165, 0.18), white.mul(0.75)));
        albedo.assign(mix(albedo, vec3(0.2, 0.11, 0.015), amber.mul(0.8)));

        // ── Light: the shopfronts along the walls, the mist's glow, the spire ──
        const nearWall = exp(max(float(S.walkHalf).sub(ax), 0.0).mul(-1 / 6));
        const shops = glowLow.mul(ign.level).mul(nearWall.mul(1.7).add(0.12));
        // The street lamps' pools (odyssey-neon-wall-kit.js stands the posts): amber, one every
        // `lampEvery` down each kerb, the two kerbs out of step.
        const K = NEON_WALL_KIT;
        const lampSide = x.sign();
        const lampDz = fract(z.sub(lampSide.mul(K.lampStagger)).sub(K.zNear).div(K.lampEvery).add(0.5)).sub(0.5)
            .mul(K.lampEvery);
        const lampDx = ax.sub(K.lampX - K.lampReach);
        const lampD2 = lampDx.mul(lampDx).add(lampDz.mul(lampDz));
        const lampPool = float(1.0).div(lampD2.mul(1 / 14).add(1.0))
            .mul(smoothstep(K.zFar - 215, K.zFar - 190, z)).mul(oneMinus(smoothstep(K.zNear, K.zNear + 12, z)))
            .mul(ign.level)
            .toVar();
        const lampLight = vec3(1.0, 0.55, 0.2).mul(lampPool);
        const light = N.mistLow.mul(0.9).add(shops).add(neonSpireLight(N, pc, vec3(0.0, 1.0, 0.0)))
            .add(lampLight.mul(1.5))
            .add(N.sky.burst.mul(0.3));

        // ── Kerb LED strips: dashed, chasing, rose down the left and cyan down the right ──
        const led = stripe(S.kerbHalf, 0.08).mul(step(fract(z.div(2.4)), 0.72));
        const chase = smoothstep(0.72, 1.0, fract(z.mul(0.035).add(uTimeNode.mul(ign.level.mul(0.6).add(0.25)))));
        const ledCol = mix(vec3(1.0, 0.08, 0.4), vec3(0.05, 0.75, 1.0), step(0.0, x))
            .mul(chase.mul(1.3).add(0.32)).mul(ign.level).toVar();
        const spill = exp(abs(ax.sub(S.kerbHalf)).mul(-1.6)).mul(0.07);

        // ── Traffic: three lanes coming (white) on the left, three going (red) on the right ──
        const cars = vec3(0.0).toVar();
        const carStreaks = vec3(0.0).toVar();
        const wheels = float(0).toVar();
        const contact = float(0).toVar();
        const sigX = max(fx.mul(0.9), 0.3);
        const sigZ = max(fz.mul(0.9), 0.3);
        // A light spread over more than its own size keeps its energy (it merges into a river).
        const spread = float(0.3).div(sigX).mul(float(0.3).div(sigZ)).min(1.0)
            .max(0.12);
        [-1, 1].forEach((dirSide) => {
            // dirSide -1 = left lanes, coming toward the eye (+z); +1 = right lanes, going (-z).
            const dir = -dirSide;
            const tint = dirSide < 0 ? vec3(1.0, 0.92, 0.8).mul(2.6) : vec3(1.0, 0.07, 0.03).mul(2.1);
            S.lanes.forEach((laneX, li) => {
                const lane = laneX * dirSide;
                const speed = 15 + li * 4.5;
                const zz = z.sub(uTimeNode.mul(speed * dir));
                const cell = floor(zz.div(S.carCell));
                const { seed: h, centre: cz, presence: present } = trafficCell(cell, lane * 7.13 + 3.1, uTimeNode, 0.21 + li * 0.05, lane);
                const dz = zz.sub(cz).sub(2.1);
                const dx = abs(x.sub(lane).sub(h.sub(0.5).mul(0.9))).sub(0.72);
                const px = dx.div(sigX);
                const pz = dz.div(sigZ);
                const lamp = exp(px.mul(px).add(pz.mul(pz)).negate());
                cars.addAssign(tint.mul(lamp.mul(spread).mul(present)));
                const shade = oneMinus(smoothstep(0.08, 0.79, dx))
                    .mul(oneMinus(smoothstep(1.17, 3.2, abs(dz.add(2.1)))));
                contact.addAssign(shade.mul(present));
                const tail = smoothstep(0.0, 0.17, oneMinus(fract(zz.div(S.carCell))));
                // Only the oncoming headlights cast a fan past the bonnet.
                if (dir > 0) {
                    const beam = oneMinus(smoothstep(0, 0.61, abs(dx).sub(dz.mul(0.12))))
                        .mul(smoothstep(-0.2, 0.85, dz)).mul(oneMinus(smoothstep(1.6, 6, dz)));
                    cars.addAssign(vec3(0.09, 0.094, 0.14).mul(beam).mul(present).mul(tail));
                }
                // The wet road drags each light toward the eye.
                const run = max(dz, 0.0);
                const streak = exp(px.mul(px).mul(-0.5)).mul(exp(run.mul(-1 / 4)))
                    .mul(smoothstep(-0.2, 0.54, dz)).mul(tail);
                carStreaks.addAssign(tint.mul(streak.mul(present).mul(0.24)));
                // A short wake trails the back axle. Keep the lamp's own
                // reflection pointing toward the eye in both directions.
                const wake = zz.sub(cz).mul(-dir).sub(1.3);
                const spray = oneMinus(smoothstep(0.1, 0.52, abs(dx.sub(wake.mul(0.085)))))
                    .mul(smoothstep(0.0, 0.7, wake)).mul(oneMinus(smoothstep(0.7, 3.0, wake)));
                wheels.addAssign(spray.mul(present));
            });
        });

        // ── The mirror ──
        const cosT = clamp(V.y.negate(), 0.0, 1.0);
        const mm = oneMinus(cosT);
        const fres = float(0.03).add(mm.mul(mm).mul(mm).mul(mm).mul(mm)
            .mul(0.97));
        const fresEff = max(fres, puddle.mul(0.32).add(0.05));
        const gloss = mix(float(0.45), float(1.0), puddle);
        // Wet asphalt drags the walls' signs into long streaks.
        const drag = latticeNoise3(vec3(x.mul(0.32).add(n2.mul(0.8)), z.mul(0.011), 3.3));
        // Rain shears long reflections. Keep the fine streaks close enough
        // to resolve and let the existing traffic light the puddles.
        const ripple = sin(z.mul(5.2).add(x.mul(0.76)).sub(uTimeNode.mul(1.6)).add(n2.mul(11)))
            .mul(near).mul(N.uRainDensity).mul(road.mul(0.61).add(0.14));
        const broken = drag.add(grit.mul(0.28)).add(ripple.mul(0.092));
        const streaks = smoothstep(0.31, 0.81, broken).toVar();
        const slope = vec2(
            n2.sub(0.5).add(grit.mul(0.24)),
            latticeNoise3(vec3(x.mul(0.31), z.mul(0.27), 11.1)).sub(0.5).add(ripple.mul(0.069)),
        )
            .mul(mix(float(0.091), float(0.027), puddle));
        const nrm = normalize(vec3(slope.x, 1.0, slope.y));
        const R = reflect(V, nrm);
        const sunAt = N.sunPos;
        const toSun = normalize(sunAt.sub(pc));
        const cosA = clamp(dot(R, toSun), 0.0, 1.0);
        const disc = smoothstep(0.9855, 0.9905, cosA);
        const c2 = cosA.mul(cosA);
        const c8 = c2.mul(c2).mul(c2.mul(c2));
        const aureole = c8.mul(c8).mul(c8).mul(0.18);
        // Which part of the disc the mirrored ray meets: its pink base, orange belly or yellow crown.
        const tDisc = clamp(R.y.sub(toSun.y).div(0.32).add(0.5), 0.0, 1.0);
        const sunCol = mix(
            vec3(1.1, 0.03, 0.18),
            mix(vec3(1.2, 0.28, 0.02), vec3(1.25, 0.84, 0.24), smoothstep(0.6, 1.0, tDisc)),
            smoothstep(0.0, 0.55, tDisc),
        );
        const sunRefl = sunCol.mul(disc.mul(1.3).add(aureole)).mul(sunVisible).mul(S.sunReflectGain);
        // THE CANYON IN THE WATER (2026-11-17): the mirrored ray is followed across the boulevard
        // to the wall it meets. Below the roofs it finds that wall's signs (the glow map at the
        // place it lands) and a scatter of lit windows; above them it finds the sky, so the strip
        // of sky between the towers lies down the middle of the wet road, with the sun in it.
        const wallSide = R.x.sign();
        const tWall = float(S.walkHalf + 1.0).sub(x.mul(wallSide)).div(max(abs(R.x), 0.05)).toVar();
        const yHit = R.y.mul(tWall).toVar();
        const zHit = z.add(R.z.mul(tWall)).toVar();
        const roofLine = sin(zHit.mul(0.071)).mul(16.0).add(sin(zHit.mul(0.023).add(wallSide.mul(1.7))).mul(22.0))
            .add(84.0);
        const seeSky = smoothstep(roofLine.sub(8.0), roofLine.add(8.0), yHit).toVar();
        // Standing water holds the sky whole; the wet asphalt between the puddles only a dim blur
        // of it, so the road stays dark and the puddles are pools of sky.
        // Under a closed deck the water holds the cloud's dark belly, not the clear vault.
        const skyR = neonSkyLite(N.sky, R).min(vec3(0.6, 0.6, 0.6)).mul(mix(float(0.12), float(0.62), puddle))
            .mul(N.sky.cover.mul(-0.8).add(1.0));
        const wallSigns = neonGlow(N, vec3(wallSide.mul(30.0), yHit.add(STREET_Y), zHit), 0).mul(ign.level)
            .mul(exp(max(yHit.sub(46.0), 0.0).mul(-1 / 26)));
        // Project lit window banks into the puddles. Filter the whole
        // bank where the reflection stretches across several stories.
        const paneAt = vec2(zHit.div(3.1), yHit.div(3.6)).toVar();
        const paneWidth = fwidth(paneAt);
        const resolved = oneMinus(smoothstep(0.25, 1.05, max(paneWidth.x, paneWidth.y)));
        const paneKey = mod(floor(paneAt).add(vec2(wallSide.mul(31), 0)), vec2(1024, 1024));
        const winLit = smoothstep(0.66, 0.89, hash21(paneKey));
        const inside = abs(fract(paneAt).sub(0.5));
        const aperture = oneMinus(smoothstep(0.21, 0.4, max(inside.x, inside.y)));
        const glints = mix(float(0.035), aperture.mul(winLit), resolved)
            .mul(oneMinus(smoothstep(110, 260, dist)));
        const wallR = wallSigns.mul(streaks.mul(1.18).add(0.23))
            .add(vec3(1.0, 0.54, 0.21).mul(glints).mul(0.26));
        // Rain rings in the puddles while it falls.
        const ringCell = floor(vec2(x, z).div(2.6));
        const ringRnd = hash21(ringCell.add(vec2(11.0, 3.0)));
        const ringAge = fract(uTimeNode.mul(ringRnd.mul(0.5).add(0.7)).add(ringRnd.mul(9.0)));
        const ringR = length(fract(vec2(x, z).div(2.6)).sub(0.5));
        const ring = oneMinus(smoothstep(0.0, 0.035, abs(ringR.sub(ringAge.mul(0.42)))))
            .mul(oneMinus(ringAge)).mul(N.uRainDensity).mul(oneMinus(smoothstep(40.0, 150.0, dist)));
        const mirror = mix(wallR.add(glowSign.mul(streaks.mul(streaks).mul(0.9).add(0.04))), skyR, seeSky)
            .add(N.mistLow.mul(0.9))
            .add(sunRefl)
            .add(N.sky.burst.mul(puddle.mul(0.45).add(0.06)))
            .add(skyR.add(N.mistLow).mul(ring.mul(0.5)))
            .mul(S.reflectGain);
        // Retroreflective paint and amber studs remain legible under
        // the sign reflections. Keep both in the road's perspective.
        const stud = stripe(0.70, 0.108).mul(spireBandCoverage(z.div(6), float(0), float(0.047)));
        const paint = vec3(0.17, 0.19, 0.25).mul(white)
            .add(vec3(0.29, 0.12, 0.016).mul(amber)).add(vec3(1.0, 0.38, 0.034).mul(stud));
        const footlight = stripe(S.roadHalf + 0.16, 0.17).mul(oneMinus(smoothstep(0.3, 0.85, fx)));
        const col = albedo.mul(light).mul(mix(float(1.0), float(0.5), puddle))
            .add(mirror.mul(fresEff).mul(gloss))
            .add(paint.mul(streaks.mul(0.48).add(0.38)))
            .mul(oneMinus(clamp(contact, 0, 1).mul(0.78)))
            .add(lampLight.mul(footlight))
            .add(ledCol.mul(led).mul(1.5))
            .add(ledCol.mul(spill))
            .add(vec3(0.14, 0.20, 0.31).mul(wheels).mul(N.uRainDensity).mul(oneMinus(smoothstep(90, 165, dist))))
            .add(vec3(0.63, 0.083, 0.31).mul(ign.front).mul(puddle).mul(streaks)
                .mul(road))
            .add(cars.mul(road))
            .add(carStreaks.mul(gloss).mul(road).mul(streaks.mul(0.84).add(puddle.mul(0.44)).add(0.55)))
            // ...and each lamp's own gleam on the wet ground under it.
            .add(lampLight.mul(lampPool).mul(lampPool).mul(gloss).mul(0.16))
            .toVar();
        return neonAtmosphere(N, col, pc, glowLow);
    })();

    const uOpacity = uniform(1); // ecotone crossfade (backlog #4)
    const material = new THREE.MeshBasicNodeMaterial();
    material.colorNode = colorNode;
    material.opacityNode = neonPortalOpacity(N, uOpacity, pcVarying);
    material.uniforms = { uOpacity }; // ecotone crossfade bridge
    material.transparent = true;
    material.depthWrite = false;
    material.blending = THREE.NormalBlending;
    // FRONT face only (seamless pass): the road is only ever seen from above (the eye rides
    // 60-80 u over it), and a transparent DoubleSide material is split into a back pass and a
    // front pass — a whole extra draw of a 720 x 1400 plane that could never rasterise.
    material.side = THREE.FrontSide;

    // Lay the road flat under the whole corridor (local -Z forward, so length runs along z).
    const geometry = new THREE.PlaneGeometry(S.width, S.length, 1, 1);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'wet-neon-reflection-plane-tsl';
    mesh.position.set(0, STREET_Y, -520);
    mesh.rotation.x = -Math.PI * 0.5; // perfectly flat road
    mesh.renderOrder = -80;
    return { mesh, material, geometry };
}

// ── Ground neon haze / light pool (FBM fog + radial falloff; NO bloom) ────────────

function createHazeMaterial(uTime, uEnergy) {
    const vUv = uv();
    const c = vUv.sub(0.5);
    const fog = latticeFbm2(vUv.mul(5.0).add(vec2(uTime.mul(0.05), 0.0)), 3); // 5->3 oct (perf): 9 radial-masked ground-haze pools
    const radial = smoothstep(0.55, 0.0, length(c));
    const color = mix(vec3(0.0, 0.34, 0.48), vec3(0.48, 0.08, 0.34), vUv.x);
    // Halved 2026-10: over the new dark wet street these pools are mist, not a floor wash.
    const a = radial.mul(fog.mul(0.07).add(0.05)).mul(uEnergy.mul(0.34).add(0.48));

    const uOpacity = uniform(1); // ecotone crossfade (backlog #4)
    const material = new THREE.MeshBasicNodeMaterial();
    material.colorNode = color;
    material.opacityNode = a.mul(uOpacity);
    material.uniforms = { uOpacity }; // ecotone crossfade bridge
    material.transparent = true;
    material.depthWrite = false;
    material.blending = THREE.AdditiveBlending;
    material.side = THREE.DoubleSide;
    // Additive + no depth write: the DoubleSide back/front split buys nothing (seamless pass).
    material.forceSinglePass = true;
    return material;
}

export function createGroundHazeTSL(uTime, uEnergy) {
    const uTimeNode = uTime ?? uniform(0);
    const uEnergyNode = uEnergy ?? uniform(0.45);

    const group = new THREE.Group();
    group.name = 'ground-neon-haze-tsl';
    const geometries = [];
    const materials = [];

    // March light-pool haze the WHOLE corridor (near → finale), one pool under each tower
    // gap, so the road glows with neon mist along the entire climb instead of clustering at
    // the finale. Alternating lateral bias so the pools weave between the canyon banks.
    const COUNT = 9;
    const nearZ = 40;
    const farZ = -1080;
    // ONE InstancedMesh + ONE shared haze material for all 9 pools (~9 draws + ~9 pipelines
    // → ~1 + ~1). The pools were already byte-identical PlaneGeometry meshes that share this
    // single material and differ ONLY by a flat (rotation.x = -π/2) transform and a per-pool
    // lateral/z position — pure transform variation, so collapsing them into one instanced
    // draw is zero-visual. The shared material has no custom positionNode (standard plane
    // verts), and update() never touches the pools (the group is added but never stored in
    // userData), so per-instance instanceMatrix is the only state. A unit-scale PlaneGeometry
    // (260×170, identical to the former per-pool geometry) is shared and the old per-mesh
    // position+rotation is composed verbatim into instanceMatrix, preserving placement exactly.
    const sharedMaterial = createHazeMaterial(uTimeNode, uEnergyNode);
    materials.push(sharedMaterial);

    const sharedPlane = new THREE.PlaneGeometry(260, 170);
    const pools = new THREE.InstancedMesh(sharedPlane, sharedMaterial, COUNT);
    pools.name = 'ground-neon-haze-instances-tsl';
    // Static layout — never re-uploaded after build (drift lives in the shader via uTime).
    pools.instanceMatrix.setUsage(THREE.StaticDrawUsage);

    const scratchMatrix = new THREE.Matrix4();
    const scratchPos = new THREE.Vector3();
    const scratchQuat = new THREE.Quaternion();
    const scratchScale = new THREE.Vector3(1, 1, 1); // unit scale = the shared 260×170 plane
    // Identical to the former per-mesh `haze.rotation.x = -Math.PI * 0.5` (Euler XYZ → quat).
    scratchQuat.setFromEuler(new THREE.Euler(-Math.PI * 0.5, 0, 0));

    for (let index = 0; index < COUNT; index += 1) {
        const t = index / (COUNT - 1);
        const lateral = ((index % 3) - 1) * 64;
        // Byte-identical to the old per-pool `haze.position.set(...)`.
        scratchPos.set(lateral, STREET_Y + 14, nearZ + (farZ - nearZ) * t);
        scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
        pools.setMatrixAt(index, scratchMatrix);
    }
    pools.instanceMatrix.needsUpdate = true;

    group.add(pools);
    geometries.push(sharedPlane);

    return {
        group, geometries, materials, material: materials[0],
    };
}

// ── Volumetric neon haze stack (vertical camera-facing curtains; additive, capped) ─

/**
 * A corridor-length stack of large vertical haze billboards that fill the LANE AIR with
 * volumetric neon fog — cyan low, magenta high. Built as ONE instanced billboard mesh
 * (no per-frame allocation) using the yaw-locked `billboardVerticalWorld` helper so the
 * curtains stand upright while facing the camera. Additive + soft-feathered + capped so
 * the air glows without blowing to white. The chapter update() ticks uTime/uEnergy.
 */
export function createNeonHazeStackTSL(uTime, uEnergy) {
    const uTimeNode = uTime ?? uniform(0);
    const uEnergyNode = uEnergy ?? uniform(0.45);

    const COUNT = 7;
    const bases = new Float32Array(COUNT * 3);
    const sizes = new Float32Array(COUNT * 2);
    const seeds = new Float32Array(COUNT);
    const nearZ = 30;
    const farZ = -1060;
    for (let i = 0; i < COUNT; i += 1) {
        const t = i / (COUNT - 1);
        bases[i * 3] = ((i % 2) === 0 ? -1 : 1) * (18 + (i % 3) * 10); // weave across lane
        bases[i * 3 + 1] = STREET_Y + 70 + (i % 4) * 26; // mid-air column centres
        bases[i * 3 + 2] = nearZ + (farZ - nearZ) * t;
        sizes[i * 2] = 130 + (i % 3) * 26; // half-width across the lane
        sizes[i * 2 + 1] = 150 + (i % 4) * 30; // half-height (tall column)
        seeds[i] = i * 1.37;
    }

    const geometry = makeQuadInstancedGeometry(COUNT, {
        aBase: { array: bases, itemSize: 3 },
        aSize: { array: sizes, itemSize: 2 },
        aSeed: { array: seeds, itemSize: 1 },
    });

    const aBase = attribute('aBase', 'vec3');
    const aSize = attribute('aSize', 'vec2');
    const aSeed = attribute('aSeed', 'float');

    const positionNode = billboardStageVertical(aBase, aSize.mul(0.5));

    const vUv = uv();
    const c = vUv.sub(0.5);
    // Soft radial-ish falloff that reaches 0 well before the quad edge (feathered).
    const radial = smoothstep(0.5, 0.06, length(vec2(c.x.mul(1.3), c.y)));
    // Rolling fog texture so the curtain breathes rather than reading as a flat card.
    const fog = latticeFbm2(vec2(vUv.x.mul(3.0).add(aSeed), vUv.y.mul(2.0).add(uTimeNode.mul(0.08))), 3); // 5->3 oct (perf): 7 large additive haze curtains
    // Cyan low / magenta high vertical gradient — the chapter's two-tone air.
    const hazeColor = mix(vec3(0.0, 0.34, 0.52), vec3(0.50, 0.06, 0.36), vUv.y);
    const alpha = clamp(
        radial.mul(fog.mul(0.45).add(0.45)).mul(uEnergyNode.mul(0.36).add(0.28)).mul(0.09),
        0.0,
        0.14,
    );

    const uOpacity = uniform(1); // ecotone crossfade (backlog #4)
    const material = new THREE.MeshBasicNodeMaterial();
    material.positionNode = positionNode;
    material.colorNode = hazeColor;
    material.opacityNode = alpha.mul(uOpacity);
    material.uniforms = { uOpacity }; // ecotone crossfade bridge
    material.transparent = true;
    material.depthWrite = false;
    material.blending = THREE.AdditiveBlending;
    material.side = THREE.DoubleSide;
    // Additive + no depth write: the DoubleSide back/front split buys nothing (seamless pass).
    material.forceSinglePass = true;

    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'neon-haze-stack-tsl';
    mesh.frustumCulled = false;
    mesh.renderOrder = -70;
    return {
        mesh, material, geometry, uniforms: { uOpacity },
    };
}

/**
 * Assemble the converted Urban Dreams materials into one group + a shared uTime/uEnergy
 * uniform the caller ticks each frame. Mirrors createDeepOceanPilotTSL — used by the
 * standalone WebGPU pilot validation page. The rain Points, neon rails, sky traffic
 * tubes, and ambient lighting from the live chapter are NOT included here (they render
 * unchanged on WebGPURenderer and are not part of the GLSL→TSL conversion).
 */
export function createUrbanDreamsPilotTSL() {
    const uTime = uniform(0);
    const uEnergy = uniform(0.45);
    const group = new THREE.Group();
    group.name = 'urban-dreams-pilot-tsl';

    const sky = createSkyGradientTSL(uTime, uEnergy);
    const sun = createSynthwaveSunTSL(uTime, uEnergy);
    const curtain = createCurtainWallTSL(uTime, uEnergy);
    const city = createCityBlocksTSL(uTime, uEnergy);
    const spire = createNeonCitySpireTSL(uTime, uEnergy);
    const signs = createHologramSignsTSL(uTime, uEnergy);
    const reflection = createWetReflectionPlaneTSL(uTime, uEnergy);
    const haze = createGroundHazeTSL(uTime, uEnergy);
    const hazeStack = createNeonHazeStackTSL(uTime, uEnergy);

    group.add(
        sky.mesh,
        sun.mesh,
        curtain.group,
        city.group,
        spire.group,
        signs.group,
        reflection.mesh,
        haze.group,
        hazeStack.mesh,
    );

    const parts = [sky, sun, curtain, city, spire, signs, reflection, haze, hazeStack];

    return {
        group,
        uniforms: { uTime, uEnergy },
        dispose() {
            parts.forEach((part) => {
                part.geometry?.dispose?.();
                part.material?.dispose?.();
                part.geometries?.forEach?.((g) => g.dispose?.());
                part.materials?.forEach?.((mat) => mat.dispose?.());
            });
        },
    };
}

export default createUrbanDreamsPilotTSL;
