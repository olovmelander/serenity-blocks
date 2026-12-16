/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * @fileoverview Level-node (orb) materials — TSL/WebGPU.
 *
 * THE ORB IS A WORLD IN A GLASS MARBLE (2026-10-23 redesign; the bench is
 * src/playground/effects/odyssey-orb-design.effect.js, which draws these same builders).
 * The orb used to show its theme icon UV-wrapped round a wobbling sphere and re-graded to the
 * chapter hue, inside a faint shell, a faceted icosahedron halo, two flat rings and a cloud of
 * sparkles: at play size every orb read as the same beige or gold lump. Now:
 *
 *   1. glass   — the per-instance clear-glass marble (InstancedMesh): a fresnel rim in the
 *                chapter light (brightness by state), one sharp glint, light gathered in the
 *                lower rim, the selection ring. Transparent, no depth write; picked by raycast.
 *   2. window  — the level's world: its theme icon in the icon's own colours on a
 *                camera-facing disc inside the glass, seen through a ball lens, drifting and
 *                glinting (instanced quads). Locked, it sleeps behind frost with a padlock
 *                etched in it. Opaque and depth-writing: it hides the rail threaded through
 *                the orb. Levels without an icon keep the procedural magma core.
 *   3. halo    — a smooth corona hugging the glass (instanced quads, so no facets): none when
 *                locked, a whisper when open, warm when completed, breathing and widest on
 *                the current orb, beat-pulsed.
 *   4. stars   — vector stars (an SDF, crisp at any size) arced over a completed orb; a slot
 *                still to earn is a pale outline, not a dimmed gold star.
 *
 * State is told by BRIGHTNESS and SHAPE, never by hue — the hue belongs to the chapter:
 *   locked    frosted window with an etched padlock, dim rim, no halo
 *   unlocked  the world awake, a quiet rim and a whisper of halo
 *   current   light breathing at ~0.5 Hz, the brightest rim and the biggest halo
 *   completed a warm glow and the stars
 *   selected  a crisp ring (hover: a faint one)
 *
 * createFluidInnerTSL (the per-node sphere core) is kept for the `?odysseyCoreInstanced=0`
 * opt-out and the standalone pilot page.
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    abs,
    attribute,
    cameraPosition,
    cameraWorldMatrix,
    clamp,
    cos,
    cross,
    densityFogFactor,
    dot,
    exp,
    float,
    floor,
    fract,
    fwidth,
    length,
    max,
    min,
    mix,
    mod,
    normalize,
    normalView,
    normalLocal,
    oneMinus,
    positionLocal,
    positionView,
    pow,
    sign,
    sin,
    smoothstep,
    step,
    texture,
    uniform,
    uv,
    varying,
    vec2,
    vec3,
} from 'three/tsl';
import { hash21, snoise3 } from './chapter-environments/shared/odyssey-tsl-noise.js';
import { billboardWorld, makeQuadInstancedGeometry } from './chapter-environments/shared/odyssey-tsl-billboard.js';
import { roundOnScreen } from './odyssey-orb-round.tsl.js';

// Geometry constants mirror LevelNodeManager.js so the pilot reproduces orb sizes.
const GLASS_ORB_SCALE = 1.4;
const GLASS_INNER_RADIUS = 0.95 * GLASS_ORB_SCALE;
const GLASS_OUTER_RADIUS = 1.0 * GLASS_ORB_SCALE;
const INNER_FLOW_STRENGTH = 0.28;
const INNER_WOBBLE_STRENGTH = 0.028;

/**
 * The world window: a disc of this share of the glass radius, set ORB_WINDOW_DEPTH of the
 * radius toward the eye. It stays inside the sphere (√(0.92² + 0.35²) = 0.98), and the rail
 * threaded through the orb's centre passes behind it: the bead's string vanishes into the
 * marble and comes out the far side.
 */
export const ORB_WINDOW_SHARE = 0.92;
export const ORB_WINDOW_DEPTH = 0.35;
/** The halo quad's half-size in glass radii; the corona fades to nothing well inside it. */
export const ORB_HALO_SPAN = 2.1;
/**
 * The stars over a completed orb, in glass radii along camera-right / camera-up / toward the
 * eye: an arc resting on the marble's crown. ORB_STAR_SIZE is a star's width in glass radii.
 */
export const ORB_STAR_SLOTS = Object.freeze([
    Object.freeze({ right: -0.68, up: 1.01, toward: 0.65 }),
    Object.freeze({ right: 0.0, up: 1.24, toward: 0.7 }),
    Object.freeze({ right: 0.68, up: 1.01, toward: 0.65 }),
]);
export const ORB_STAR_SIZE = 0.42;

/**
 * Bring the award plane just clear of the ribbon on steep banks. Scale the
 * eye-to-star vector and its width together, preserving every projected tip.
 * Cap the shift on close passes and retain depth testing against other orbs.
 */
export function projectOrbAward(point, eye, radius) {
    const shift = Math.min(0.32, (1.55 * radius) / Math.max(0.001, point.distanceTo(eye)));
    point.lerp(eye, shift);
    return 1 - shift;
}
/**
 * A star's quad, in star widths: room round the star for its glow to fade to nothing. On a
 * quad the star's own size the glow was still ~0.1-0.14 alpha at the top and side edges and
 * was cut off there, so every earned star sat in a soft lit square (2026-10-28). Build the
 * star mesh on PlaneGeometry(ORB_STAR_QUAD, ORB_STAR_QUAD); the instance scale stays
 * ORB_STAR_SIZE x the glass radius and the star keeps its size.
 */
export const ORB_STAR_QUAD = 1.6;

const WARM_FILL = vec3(1.0, 0.78, 0.44);

/** 0..1 breathing at 0.5 Hz (one breath every two seconds). */
function breathe(uTime) {
    return sin(uTime.mul(Math.PI)).mul(0.5).add(0.5);
}

// ── The glass marble ───────────────────────────────────────────────────────────

/**
 * Per-instance clear-glass shell: a rim light in the chapter's light (brightness by state), a
 * soft window highlight with a sharp glint up and to the left, the light gathered in the
 * lower rim, and the selection ring. A perfect sphere: the per-world shell displacements it
 * used to carry (ribs, steps, ripples) broke the marble's outline round the round window.
 * @param {*} [uTime] shared time uniform
 * @param {{ roundOnScreen?: boolean }} [options] squeeze each shell so it draws round on screen
 *   (odyssey-orb-round.tsl.js); the geometry then needs an instanced `aCentre` (vec3, world)
 */
export function createGlassShellTSL(uTime = uniform(0), { roundOnScreen: round = false } = {}) {
    const aState = attribute('aState', 'vec4'); // x:locked y:completed z:hovered+2*current w:selected
    const aNodeColor = attribute('aNodeColor', 'vec3');
    const aNodeAccentColor = attribute('aNodeAccentColor', 'vec3');

    const vViewPosition = varying(positionView.negate());
    const uLocked = aState.x;
    const uCompleted = aState.y;
    const uCurrent = step(1.5, aState.z);
    const uHovered = aState.z.sub(uCurrent.mul(2.0));
    const uSelected = aState.w;

    // Pure expressions, rebuilt per slot: colour and opacity must be STANDALONE graphs. A
    // single Fn feeding both slots (rgb / a of one vec4) left the opacity reading a var the
    // colour build had assigned — the shell rendered fully transparent.
    const glassTerms = () => {
        const n = normalize(normalView).toVar();
        const view = normalize(vViewPosition).toVar();
        const ndv = clamp(abs(dot(n, view)), 0, 1).toVar();
        const edge = oneMinus(ndv);
        const fresnel = edge.mul(edge).mul(edge);
        const far = smoothstep(18.0, 65.0, length(vViewPosition)).mul(oneMinus(max(uSelected, uCurrent)));
        const near = oneMinus(far);
        const clear = oneMinus(uLocked);
        const pulse = breathe(uTime);
        const strength = mix(mix(float(0.73), pulse.mul(0.19).add(0.87), uCurrent), float(0.43), uLocked);
        const rimTint = mix(mix(aNodeColor, vec3(1), 0.18), WARM_FILL, uCompleted.mul(0.72));

        // Reflect the sky hemisphere in world space. As the eye banks and looks
        // up or down the horizon travels over the ball, independent of the icon.
        const reflected = n.mul(ndv.mul(2)).sub(view);
        const worldY = dot(reflected, vec3(cameraWorldMatrix.element(0).y, cameraWorldMatrix.element(1).y, cameraWorldMatrix.element(2).y));
        const sky = smoothstep(-0.2, 0.78, worldY);
        const horizon = oneMinus(smoothstep(0.01, 0.23, abs(worldY.sub(0.09))));
        const reflectedLight = mix(aNodeColor, aNodeAccentColor, sky);
        const reflection = horizon.mul(0.17).add(sky.mul(0.12)).add(0.03)
            .mul(smoothstep(0.06, 0.52, edge))
            .mul(near)
            .mul(strength);

        // A broad curved reflection across the crown, separate from the
        // smaller, sharper image of the light source.
        const nl = clamp(dot(n, normalize(vec3(-0.38, 0.5, 0.78))), 0, 1);
        const crown = smoothstep(0.37, 0.87, n.y.sub(n.x.mul(0.43)));
        const band = abs(ndv.add(n.x.mul(0.095)).sub(0.54));
        const silk = oneMinus(smoothstep(0.024, 0.14, band)).mul(crown).mul(near);
        const shine = pow(nl, 285).mul(1.34).add(pow(nl, 34).mul(0.23))
            .add(silk.mul(0.46))
            .mul(mix(1, 0.56, uLocked))
            .mul(oneMinus(far.mul(0.84)));
        // Light gathered at the bottom of the ball. A narrow shadow between
        // the caustic and silhouette gives the clear shell some thickness.
        const arc = smoothstep(0.36, 0.93, n.x.mul(0.48).sub(n.y.mul(0.88)));
        const focus = abs(ndv.sub(n.x.mul(0.095)).sub(0.445));
        const caustic = oneMinus(smoothstep(0.008, 0.11, focus)).mul(arc)
            .mul(clear.mul(0.76).add(0.24)).mul(oneMinus(far.mul(0.75)));
        const shade = oneMinus(smoothstep(0.025, 0.135, abs(ndv.sub(0.35))))
            .mul(near.mul(0.49).add(0.19));
        const ring = oneMinus(smoothstep(0.017, 0.074, abs(ndv.sub(0.245))))
            .mul(max(uSelected, uHovered.mul(0.5)));
        const rim = fresnel.mul(strength).mul(oneMinus(far.mul(0.37)));
        const col = rimTint.mul(rim)
            .add(reflectedLight.mul(reflection))
            .add(vec3(shine))
            .add(aNodeAccentColor.mul(caustic).mul(0.9))
            .add(mix(aNodeAccentColor, vec3(1), 0.2).mul(ring).mul(0.73));
        const alpha = clamp(
            fresnel.mul(1.24).add(shine).add(shade).add(reflection)
                .add(caustic.mul(0.74))
                .add(ring.mul(0.81))
                .add(0.016),
            0,
            1,
        );
        return { col: min(col, vec3(1)), alpha };
    };

    const material = new THREE.MeshBasicNodeMaterial();
    // ROUND ON SCREEN: the instance matrices are applied before positionNode, so positionLocal is
    // the shell's world position here (the mesh sits at the scene's root).
    if (round) material.positionNode = roundOnScreen(positionLocal, attribute('aCentre', 'vec3'));
    material.colorNode = Fn(() => glassTerms().col)();
    material.opacityNode = Fn(() => glassTerms().alpha)();
    material.transparent = true;
    material.depthWrite = false;

    const geometry = new THREE.SphereGeometry(GLASS_OUTER_RADIUS, 32, 32);
    return { material, geometry, uniforms: { uTime } };
}

// ── The halo ───────────────────────────────────────────────────────────────────

/**
 * The orb's halo as instanced camera-facing quads (a smooth corona; the icosahedron shell it
 * replaces showed its facets). Per instance: aHalo (xyz the orb's centre in world space, w its
 * glass radius in world units; 0 hides it), aColor (the chapter light), aState (locked,
 * hovered + 2*selected, current plus its momentary swell, completed). Draw with makeQuadInstancedGeometry + a Mesh.
 * @param {*} [uTime] shared time uniform
 * @param {*} [uBeatPulse] director beat pulse (the current orb's halo)
 * @param {*} [uApproach] direction of the incoming path from the current orb
 */
export function createOrbHaloTSL(uTime = uniform(0), uBeatPulse = uniform(0), uApproach = uniform(new THREE.Vector3())) {
    const aHalo = attribute('aHalo', 'vec4');
    const vColor = varying(attribute('aColor', 'vec3'));
    const vState = varying(attribute('aState', 'vec4'));
    // Project the incoming tangent into the billboard's basis. Looking
    // axially down the tube, let the contact soften away before its
    // direction becomes undefined or flips over to the opposite side.
    const arrival = varying(Fn(() => {
        const ray = cameraPosition.sub(aHalo.xyz);
        const eye = ray.div(max(length(ray), 0.0001));
        const axis = cross(cameraWorldMatrix.element(1).xyz, eye);
        const right = axis.div(max(length(axis), 0.0001));
        const approach = vec2(dot(right, uApproach), dot(cross(eye, right), uApproach));
        const size = length(approach);
        return vec3(approach.div(max(size, 0.0001)), smoothstep(0.055, 0.35, size));
    })());
    // The scene's FogExp2 density, read at draw time: the board rewrites scene.fog every frame
    // and a chapter change can swap the object, so a reference bound at build time could go stale.
    const uFogDensity = uniform(0).onObjectUpdate(({ scene }) => (scene?.fog?.isFogExp2 ? scene.fog.density : 0));

    const material = new THREE.MeshBasicNodeMaterial();
    // ROUND ON SCREEN (odyssey-orb-round.tsl.js): the corona draws round wherever the orb is.
    material.positionNode = roundOnScreen(billboardWorld(aHalo.xyz, aHalo.w.mul(ORB_HALO_SPAN * 2), cameraWorldMatrix.element(1).xyz), aHalo.xyz);
    material.colorNode = Fn(() => {
        const locked = vState.x;
        const selected = step(1.5, vState.y);
        const hovered = vState.y.sub(selected.mul(2.0));
        const current = min(vState.z, 1);
        const wake = clamp(vState.z.sub(1).mul(8), 0, 1);
        const completed = vState.w;
        const p = uv().mul(2).sub(1).mul(ORB_HALO_SPAN);
        const r = length(p);
        const distance = varying(length(cameraPosition.sub(aHalo.xyz)));
        const far = smoothstep(18, 65, distance).mul(oneMinus(max(selected, current)));
        const reach = mix(float(7.7), float(5.6), current).add(far.mul(2.4));
        const corona = exp(max(r.sub(1), 0).mul(reach).negate())
            .mul(smoothstep(0.98, 1.035, r))
            .mul(oneMinus(smoothstep(ORB_HALO_SPAN * 0.72, ORB_HALO_SPAN, r)));
        const pulse = breathe(uTime);
        const strength = mix(
            mix(float(0.16), float(0.18), completed),
            pulse.mul(0.115).add(0.235).add(uBeatPulse.mul(0.115)),
            current,
        ).add(hovered.mul(0.08)).add(selected.mul(0.045));
        const tint = min(mix(vColor, WARM_FILL, completed.mul(0.8)), vec3(1));
        // Two fine arcs mark the playable orb even on sky or white snow.
        // Leave the poles open for the rail and the award above the crown.
        const pixel = clamp(fwidth(r), 0.003, 0.12);
        const side = smoothstep(0.56, 1.05, abs(p.x.add(p.y.mul(0.18))));
        const line = abs(r.sub(pulse.mul(0.027).add(1.12)));
        const resolved = oneMinus(smoothstep(0.032, 0.09, pixel)).mul(current).mul(oneMinus(completed));
        // At the arrival of the pulse a little light fans out from the
        // contact along both arcs. Keep the centre clear of the picture.
        const along = dot(p, arrival.xy).div(max(r, 0.001));
        const spread = sin(uTime.mul(Math.PI).sub(oneMinus(along).mul(2.15))).mul(0.5).add(0.5);
        const inlet = smoothstep(0.74, 0.996, along).mul(arrival.z);
        const arc = oneMinus(smoothstep(0.003, pixel.mul(0.8).add(0.012), line))
            .mul(resolved).mul(max(side, inlet.mul(0.72)));
        const point = p.sub(arrival.xy.mul(1.088));
        const spark = oneMinus(smoothstep(0.008, 0.073, length(point)))
            .mul(pulse.mul(0.84).add(0.16)).mul(resolved).mul(arrival.z);
        // A second reflection opens out from the incoming tangent during
        // the swell. No extra quad, and the world in the glass stays clear.
        const wave = abs(r.sub(wake.mul(0.39).add(1.13)).add(along.mul(0.08)));
        const echo = oneMinus(smoothstep(0.008, pixel.add(0.056), wave))
            .mul(resolved).mul(wake).mul(along.mul(0.28).add(0.65));
        const light = tint.mul(corona).mul(strength.add(inlet.mul(resolved).mul(pulse).mul(0.44)))
            .add(mix(tint, vec3(1, 0.91, 0.62), 0.36).mul(echo))
            .add(mix(tint, vec3(1), 0.4).mul(arc).mul(spread.mul(0.55).add(0.44)))
            .add(vec3(1, 0.94, 0.84).mul(spark));
        return light.mul(oneMinus(locked)).mul(oneMinus(far.mul(0.66)))
            .mul(oneMinus(densityFogFactor(uFogDensity)));
    })();
    material.transparent = true;
    material.depthWrite = false;
    material.blending = THREE.AdditiveBlending;
    // NO SCENE FOG (2026-10-28). three's fog is mix(colour, fogColour, f) with alpha kept, so on
    // an additive quad it ADDED fogColour x f over the whole 2 x ORB_HALO_SPAN square, where the
    // corona is black: a lit square round every orb, plainest on the map looking down through
    // thick fog. The halo dims by the fog factor above instead, so the corona looks as before.
    material.fog = false;
    // A camera-facing quad: one side, one pass (see the stars' note).
    material.forceSinglePass = true;
    return { material, uniforms: { uTime, uBeatPulse } };
}

// ── The world window ───────────────────────────────────────────────────────────

/** Rounded-box SDF (half extents `b`, corner radius `r`). */
function sdRoundBox(p, b, r) {
    const q = abs(p).sub(b).add(r);
    return length(max(q, 0.0)).add(min(max(q.x, q.y), 0.0)).sub(r);
}

/**
 * A locked orb seen close (see the window's "Locked" block): how much of the world's own colour
 * and light comes through the frost, how much frost is left, and the padlock as a seal (its scale
 * against the far padlock's 1.12, and where its middle sits under the window's, in disc radii).
 * State is still told by brightness, stillness and shape: an open orb is half again as bright,
 * drifts and glints, and has a halo.
 */
export const ORB_LOCKED_NEAR = Object.freeze({
    colour: 0.7, light: 0.56, frost: 0.4, seal: 0.52, sealY: -0.5,
});

/**
 * The padlock etched into a locked window, as one SDF in window units (the disc's radius is
 * 1): a rounded body, a shackle arch over it, the keyhole cut through.
 */
function sdPadlock(p) {
    const body = sdRoundBox(p.sub(vec2(0.0, -0.17)), vec2(0.3, 0.22), 0.07);
    const arc = p.sub(vec2(0.0, 0.05));
    const shackleArc = abs(length(arc).sub(0.19)).sub(0.06);
    const shackleLegs = max(abs(abs(arc.x).sub(0.19)).sub(0.06), arc.y.negate().sub(0.12));
    const shackle = mix(shackleLegs, shackleArc, step(0.0, arc.y));
    const keyhole = min(
        length(p.sub(vec2(0.0, -0.12))).sub(0.055),
        sdRoundBox(p.sub(vec2(0.0, -0.21)), vec2(0.025, 0.07), 0.02),
    );
    return max(min(body, shackle), keyhole.negate());
}

/**
 * The level's world on a camera-facing disc inside the glass (instanced quads). Per instance:
 * aWindow (xyz the orb's centre in world space, w its glass radius in world units; 0 hides
 * it) and the packed aCore:
 *   aCore.x = layer + 0.5 (icon) or -1 (no icon: the procedural magma core)
 *   aCore.y = per-level seed
 *   aCore.z = state bits: locked | completed<<1 | hovered<<2 | selected<<3 | current<<4
 *   aCore.w = 5-5-5 packed chapter light (the magma fallback and the padlock's tint)
 * The icon keeps its own palette — it is the theme's painted art, and a pink world in the lava
 * chapter is the point, not a clash. Draw with makeQuadInstancedGeometry + a Mesh.
 * @param {THREE.DataArrayTexture|null} arrayTexture the theme-icon atlas (one icon per layer)
 * @param {*} [uTime] shared time uniform
 */
export function createOrbWindowTSL(arrayTexture, uTime = uniform(0)) {
    const hasAtlas = arrayTexture?.isTexture === true;
    const aWindow = attribute('aWindow', 'vec4');
    const aCore = attribute('aCore', 'vec4');

    // DECODE IN THE VERTEX STAGE, FROM ROUNDED INTEGERS. An instance constant arrives as
    // 9.9999 on some pixels and 10.0001 on others: floor/fract per fragment flipped a bit
    // (the locked bit speckled a selected core with dark frost). Round first, per vertex.
    const bit = (zi, k) => mod(floor(zi.div(2 ** k)), 2.0);
    const stateZ = floor(aCore.z.add(0.5));
    const seed = varying(aCore.y);
    const layer = varying(floor(aCore.x)); // valid only when x >= 0 (x = layer + 0.5)
    const useTexture = varying(step(float(0.0), aCore.x));
    const locked = varying(bit(stateZ, 0));
    const completed = varying(bit(stateZ, 1));
    const hovered = varying(bit(stateZ, 2));
    const selected = varying(bit(stateZ, 3));
    const current = varying(bit(stateZ, 4));
    const fw = floor(aCore.w.add(0.5));
    const fbR = floor(fw.div(1024.0));
    const fbG = floor(fw.div(32.0)).sub(fbR.mul(32.0));
    const fbB = fw.sub(floor(fw.div(32.0)).mul(32.0));
    const tint = varying(vec3(fbR, fbG, fbB).div(31.0));
    // Angular size, independent of resolution. Where several distant locks
    // line up, give the nearest one priority. Keep the seal and every seat.
    const apparent = varying(aWindow.w.div(max(length(cameraPosition.sub(aWindow.xyz)), 0.001)));

    const material = new THREE.MeshBasicNodeMaterial();
    const toEye = normalize(cameraPosition.sub(aWindow.xyz));
    // ROUND ON SCREEN (odyssey-orb-round.tsl.js), about the orb's centre like the glass round it.
    material.positionNode = roundOnScreen(billboardWorld(
        aWindow.xyz.add(toEye.mul(aWindow.w.mul(ORB_WINDOW_DEPTH))),
        aWindow.w.mul(ORB_WINDOW_SHARE * 2),
        // The padlock stays at the foot of the window as the camera
        // banks in the fold and rolls onto the city's tilted horizon.
        cameraWorldMatrix.element(1).xyz,
    ), aWindow.xyz);
    material.colorNode = Fn(() => {
        const p = uv().mul(2.0).sub(1.0); // the disc, radius 1, y up
        const r = length(p);
        const life = oneMinus(locked);
        // Detail that would shimmer below a few pixels (the glints, the frost grain) fades
        // out as the orb gets small on screen: disc units per pixel.
        const fine = smoothstep(0.03, 0.012, fwidth(p.x));

        // The ball lens: the middle of the world magnified, its edge drawn in toward the rim,
        // and a slow drift as if the world turned inside (still when locked: it sleeps).
        const lens = mix(float(0.74), float(1.0), r.mul(r));
        const drift = vec2(sin(uTime.mul(0.11).add(seed)), sin(uTime.mul(0.083).add(seed.mul(1.7))))
            .mul(0.025).mul(life);
        const src = p.mul(lens).mul(0.96).add(drift).mul(0.5)
            .add(0.5);
        // The atlas rows run top-down (canvas order), the quad's v runs up.
        const iconUv = clamp(vec2(src.x, oneMinus(src.y)), vec2(0.002), vec2(0.998));
        // ROUND, never truncate: the layer arrives interpolated as 4.9999 on some pixels, and
        // toInt() truncating it drew those pixels from the NEIGHBOURING icon — two worlds
        // speckled together in one orb. (The shipped core sampled with layerF.toInt().)
        const icon = hasAtlas
            ? texture(arrayTexture, iconUv).depth(layer.add(0.5).toInt()).rgb
            : vec3(0.5);
        const magma = mix(
            tint.mul(0.36),
            vec3(0.92, 0.24, 0.045),
            smoothstep(0.24, 0.86, snoise3(vec3(p.mul(1.7), uTime.mul(0.12)).add(seed)).mul(0.5).add(0.5))
                .mul(0.58),
        );
        const world = mix(magma, icon, useTexture).toVar();
        const luma = dot(world, vec3(0.2126, 0.7152, 0.0722));

        // Caustic glints drifting through the glass (an awake world only).
        const g = vec2(p.x.mul(5.0).add(uTime.mul(0.21)), p.y.mul(5.0).sub(uTime.mul(0.17)).add(seed));
        const glint = smoothstep(0.08, 0.0, length(fract(g).sub(0.5))).mul(step(0.86, hash21(floor(g))));
        world.addAssign(vec3(1.0, 0.97, 0.9).mul(glint).mul(0.55).mul(life)
            .mul(fine));
        // The last part of the window turns away from the eye. A dark inner
        // edge keeps a bright icon separated from its own reflected light.
        const turn = smoothstep(0.64, 1, r);
        const foot = smoothstep(0.36, 0.88, p.x.mul(0.46).sub(p.y.mul(0.89)));
        world.mulAssign(mix(vec3(1), vec3(0.26, 0.32, 0.46), turn));
        world.addAssign(tint.mul(foot).mul(turn).mul(oneMinus(smoothstep(0.86, 1, r)))
            .mul(0.2)
            .mul(life)
            .mul(fine));

        // Awake: open a little quieter, current breathing light from inside, completed warm-lit.
        const awake = world.mul(mix(float(0.86), breathe(uTime).mul(0.14).add(1.0), current));
        const lit = mix(awake, awake.mul(vec3(1.08, 1.0, 0.86)).add(vec3(0.05, 0.035, 0.0)), completed);

        // Locked: asleep behind frost (a soft cool cloud and the finest grain), with a padlock
        // etched into the frost in the chapter light. Far along the path the frost is thick, the
        // world a faint silhouette and the padlock fills the window, so a small orb reads as
        // locked. Close to (`fine`: the orb is tens of pixels wide) the frost thins to a breath on
        // the glass, the world shows through in its own colours, dim and still, and the padlock
        // draws down to a seal at the window's foot: a new player sees fifty-nine locked orbs,
        // and every close-up used to be the same grey ball under one big padlock (2026-11-25).
        const cloud = snoise3(vec3(p.mul(2.6), seed)).mul(0.5).add(0.5);
        const grain = hash21(floor(p.mul(140.0)).add(seed)).mul(0.025).mul(fine);
        const frost = vec3(mix(float(0.05), float(0.16), cloud).add(grain)).mul(vec3(0.82, 0.9, 1.0))
            .mul(mix(float(1.0), float(ORB_LOCKED_NEAR.frost), fine));
        const asleep = mix(vec3(luma), world, mix(float(0.15), float(ORB_LOCKED_NEAR.colour), fine))
            .mul(mix(float(0.3), float(ORB_LOCKED_NEAR.light), fine))
            .add(frost)
            .toVar();
        const lockP = p.sub(vec2(0.0, ORB_LOCKED_NEAR.sealY).mul(fine))
            .div(mix(float(1.12), float(ORB_LOCKED_NEAR.seal), fine));
        const lockD = sdPadlock(lockP);
        const close = max(smoothstep(0.013, 0.052, apparent), max(selected, hovered));
        const aa = clamp(fwidth(lockD).mul(0.74), 0.004, 0.08);
        // The etch's shadow first (offset down-right), then the glyph.
        asleep.mulAssign(oneMinus(smoothstep(aa, aa.negate(), sdPadlock(lockP.sub(vec2(0.018, -0.026)))).mul(0.45)));
        // Keep a dark cut around the lock even over a bright preview.
        const etch = oneMinus(smoothstep(0, aa.add(0.068), lockD));
        asleep.mulAssign(oneMinus(etch.mul(0.81)));
        const bevel = smoothstep(-0.3, 0.21, lockP.y.sub(lockP.x.mul(0.45)));
        const glyph = mix(vec3(0.9, 0.94, 1), tint, 0.29).mul(bevel.mul(0.37).add(0.59));
        asleep.assign(mix(asleep, glyph, oneMinus(smoothstep(aa.negate(), aa, lockD)).mul(0.96)));
        asleep.mulAssign(close.mul(0.77).add(0.23));

        const color = mix(lit, asleep, locked);
        return color.mul(hovered.mul(0.1).add(selected.mul(0.06)).add(1.0));
    })();
    // Cut to its circle: opaque and depth-writing (one pipeline, no blending).
    material.opacityNode = step(length(uv().mul(2.0).sub(1.0)), float(1.0));
    material.alphaTest = 0.5;
    return { material, uniforms: { uTime } };
}

// ── The stars ──────────────────────────────────────────────────────────────────

/** Inigo Quilez's five-point star SDF: outer radius `r`, inner radius factor `rf`. */
function sdStar5(p, r, rf) {
    const k1 = vec2(0.809016994375, -0.587785252292);
    const k2 = vec2(-0.809016994375, -0.587785252292);
    const q = vec2(abs(p.x), p.y).toVar();
    q.subAssign(k1.mul(max(dot(k1, q), 0.0).mul(2.0)));
    q.subAssign(k2.mul(max(dot(k2, q), 0.0).mul(2.0)));
    q.assign(vec2(abs(q.x), q.y.sub(r)));
    const ba = vec2(k1.y.negate(), k1.x).mul(rf).sub(vec2(0.0, 1.0));
    const h = clamp(dot(q, ba).div(dot(ba, ba)), 0.0, r);
    return length(q.sub(ba.mul(h))).mul(sign(q.y.mul(ba.x).sub(q.x.mul(ba.y))));
}

/**
 * The stars over a completed orb (an InstancedMesh of camera-facing planes). Per instance
 * aStar: 1 plus the glint during touchdown for a gold star, 0 for a slot still to
 * earn: a pale outline round dark glass. Vector-drawn, so it stays crisp at any size. Draw it
 * on PlaneGeometry(ORB_STAR_QUAD, ORB_STAR_QUAD): the star fills the middle and the glow fades
 * out in a circle inside the quad, so no edge of the quad ever shows.
 */
export function createOrbStarsTSL() {
    const award = varying(attribute('aStar', 'float'));
    const earned = min(award, 1);
    const gleam = clamp(award.sub(1).mul(3.3), 0, 1);
    const starTerms = () => {
        // Star units: the star's tips at ~0.9, the quad's edges at ±ORB_STAR_QUAD.
        const p = uv().mul(2.0).sub(1.0).mul(ORB_STAR_QUAD);
        const d = sdStar5(p, 0.84, 0.46).sub(0.06);
        const aa = clamp(fwidth(d).mul(0.75), 0.004, 0.2);
        const cover = oneMinus(smoothstep(aa.negate(), aa, d));
        // A broad gold face, polished shoulder and darker lower bevel.
        // Gold has to start quite deep to keep its colour after ACES.
        const slope = p.y.sub(p.x.mul(0.4));
        const gold = mix(vec3(0.65, 0.18, 0.016), vec3(1.0, 0.72, 0.15), smoothstep(-0.55, 0.58, slope));
        const rim = smoothstep(-0.21, -0.07, d);
        const facet = mix(vec3(0.98, 0.46, 0.05), vec3(1, 0.98, 0.82), smoothstep(-0.63, 0.18, slope));
        const won = mix(gold, facet, rim).add(vec3(0.74, 0.5, 0.22).mul(gleam));
        // Round and gone before the quad's edge (r 1.2 -> ORB_STAR_QUAD): no square.
        const glow = exp(max(d, 0.0).mul(-9.0)).mul(oneMinus(cover)).mul(gleam.mul(0.72).add(0.26))
            .mul(oneMinus(smoothstep(ORB_STAR_QUAD * 0.75, ORB_STAR_QUAD, length(p))));
        // To earn: an outline of pale light round a dark glass slot.
        const outline = cover.mul(smoothstep(-0.2, -0.1, d));
        const slot = mix(vec3(0.024, 0.037, 0.082), vec3(0.78, 0.83, 0.96), outline);
        // A narrow keyline separates the points from clouds and snow.
        const border = oneMinus(smoothstep(0.0, aa.add(0.16), d)).mul(oneMinus(cover));
        const face = mix(slot, mix(vec3(1.0, 0.8, 0.4), won, cover), earned);
        const col = mix(face, vec3(0.04, 0.025, 0.065), border);
        const alpha = mix(cover.mul(0.71).add(outline.mul(0.28)), cover.add(glow), earned).add(border.mul(0.9));
        return { col, alpha: clamp(alpha, 0.0, 1.0) };
    };
    const material = new THREE.MeshBasicNodeMaterial();
    material.colorNode = Fn(() => starTerms().col)();
    material.opacityNode = Fn(() => starTerms().alpha)();
    material.transparent = true;
    material.depthWrite = false;
    material.side = THREE.DoubleSide;
    // FLAT SURFACE, ONE PASS (plan item: forceSinglePass audit, 2026-08-22). `transparent +
    // DoubleSide` makes three draw the object TWICE — BackSide then FrontSide — which exists so
    // a CLOSED transparent shell sorts against itself; a plane only re-shades the same pixels
    // and compiles a second pipeline.
    material.forceSinglePass = true;
    return { material };
}

// ── Core grading ───────────────────────────────────────────────────────────────

/**
 * The level's theme icon, re-graded into the chapter: its structure (luminance) survives,
 * its hue becomes the chapter's. A pink theme icon no longer fights the lava world — it
 * reads as ember-lit glass in ch1, plankton-lit in ch2, and so on.
 */
function gradeIconToChapter(icon, tint) {
    const lum = dot(icon, vec3(0.299, 0.587, 0.114));
    const graded = tint.mul(lum.mul(0.8).add(0.38));
    return mix(icon, graded, 0.8);
}

/**
 * Shared core state response (brightness, never hue): locked dims to ~35 % and frosts,
 * the current node breathes an inner light at 0.5 Hz, completed carries a warm fill.
 */
function applyCoreState(color, {
    locked, completed, hovered, selected, current, tint, uTime,
}) {
    const luma = dot(color, vec3(0.299, 0.587, 0.114));
    // Frost: desaturate toward a cool milky luminance.
    color.assign(mix(color, vec3(luma).mul(vec3(0.92, 0.96, 1.0)).add(tint.mul(0.05)), locked.mul(0.8)));
    color.mulAssign(mix(1.0, 0.35, locked));
    color.addAssign(WARM_FILL.mul(completed).mul(0.16));
    color.mulAssign(current.mul(breathe(uTime).mul(0.45).add(0.1)).add(1.0));
    color.mulAssign(hovered.mul(0.10).add(selected.mul(0.06)).add(1.0));
}

// ── Inner fluid theme-icon core (opaque; NOT bloom-eligible) ─────────────────────

/**
 * The per-node inner core. Vertex wobble along the normal; the fragment swirls UVs and
 * either samples the theme-icon texture (uUseTexture > 0.5) or uses the flat fallback
 * colour. `map` may be null for the standalone harness — then the procedural fallback
 * path is used unconditionally (no texture node is created without a real texture).
 * Port of createFluidInnerMaterial.
 *
 * @param {THREE.Texture|null} map per-node icon texture (or null → fallback only)
 * @param {THREE.Color} [chapterColor] fallback colour
 * @param {number} [levelId] level id (drives the deterministic uSeed)
 * @param {object} [uTime] shared time uniform
 */
export function createFluidInnerTSL(
    map = null,
    chapterColor = new THREE.Color(0xffffff),
    levelId = 1,
    uTime = uniform(0),
) {
    const hasTexture = Boolean(map);
    const seed = ((levelId || 1) * 0.61803398875) % 1000;

    const uUseTexture = uniform(hasTexture ? 1.0 : 0.0);
    const uFallbackColor = uniform(chapterColor.clone());
    const uSeed = uniform(seed);
    const uFlowStrength = uniform(INNER_FLOW_STRENGTH);
    const uWobbleStrength = uniform(INNER_WOBBLE_STRENGTH);
    const uLocked = uniform(0.0);
    const uCompleted = uniform(0.0);
    const uHovered = uniform(0.0);
    const uSelected = uniform(0.0);

    // ── Vertex: wobble along the normal ──
    const vertexSpeed = mix(0.22, 1.25, oneMinus(uLocked));
    const vPhase = uTime.mul(vertexSpeed).add(uSeed);
    const waveA = sin(vPhase.add(positionLocal.y.mul(7.0)).add(positionLocal.x.mul(5.0)));
    const waveB = cos(vPhase.mul(0.8).add(positionLocal.z.mul(6.0)).sub(positionLocal.y.mul(4.0)));
    const wobble = waveA.add(waveB.mul(0.65)).mul(uWobbleStrength);
    const positionNode = positionLocal.add(normalLocal.mul(wobble));

    const vViewNormal = normalView;

    // ── Fragment: swirl UVs, then texture-or-fallback colour grading ──
    const colorNode = Fn(() => {
        const baseUv = uv();
        const fragSpeed = mix(0.28, 1.25, oneMinus(uLocked));
        const t = uTime.mul(fragSpeed).add(uSeed);

        const centered = baseUv.sub(0.5);
        const radius = length(centered);

        const flow = vec2(
            sin(baseUv.y.add(t.mul(0.42)).mul(10.0)).add(cos(baseUv.y.mul(1.7).sub(t.mul(0.31)).mul(5.0))),
            cos(baseUv.x.sub(t.mul(0.37)).mul(10.0)).add(sin(baseUv.x.mul(1.4).add(t.mul(0.33)).mul(5.0))),
        );

        const swirlEnvelope = smoothstep(0.75, 0.0, radius);
        const swirlDir = vec2(centered.y.negate(), centered.x);

        const swirledUv = baseUv
            .add(flow.mul(uFlowStrength.mul(0.010)))
            .add(swirlDir.mul(sin(t.mul(1.2).add(radius.mul(11.0))).mul(uFlowStrength).mul(0.05).mul(swirlEnvelope)));
        const clampedUv = clamp(swirledUv, vec2(0.01), vec2(0.99));

        // Texture-or-fallback branch. With no real texture we use a smooth procedural
        // molten core so Chapter 1 keeps round magma balls instead of texture-wrapped
        // cracked theme icons.
        const sampled = hasTexture ? texture(map, clampedUv).rgb : uFallbackColor;
        const fallbackMagma = mix(
            uFallbackColor.mul(0.36),
            vec3(0.92, 0.24, 0.045),
            smoothstep(
                0.24,
                0.86,
                snoise3(vec3(baseUv.mul(3.4), t.mul(0.12)).add(uSeed)).mul(0.5).add(0.5),
            ).mul(0.58),
        );
        const color = mix(fallbackMagma, gradeIconToChapter(sampled, uFallbackColor), step(0.5, uUseTexture))
            .toVar();
        applyCoreState(color, {
            locked: uLocked,
            completed: uCompleted,
            hovered: uHovered,
            selected: uSelected,
            current: float(0.0),
            tint: uFallbackColor,
            uTime,
        });
        // Clamped: a dot of unit vectors can round past 1, and pow of a negative base is NaN, which
        // bloom spreads into a black block (as it once did on the old water surface's caustics).
        const rim = pow(clamp(oneMinus(abs(dot(normalize(vViewNormal), vec3(0.0, 0.0, 1.0)))), 0.0, 1.0), 2.2);
        color.addAssign(rim.mul(0.08));
        return color;
    })();

    const material = new THREE.MeshBasicNodeMaterial();
    material.positionNode = positionNode;
    material.colorNode = colorNode;
    material.side = THREE.FrontSide;
    material.transparent = false;
    material.toneMapped = true;

    const geometry = new THREE.SphereGeometry(GLASS_INNER_RADIUS, 32, 32);
    return {
        mesh: null,
        material,
        geometry,
        uniforms: {
            uTime,
            uUseTexture,
            uFallbackColor,
            uSeed,
            uFlowStrength,
            uWobbleStrength,
            uLocked,
            uCompleted,
            uHovered,
            uSelected,
        },
    };
}

// ── Standalone pilot assembler ───────────────────────────────────────────────────

/**
 * Build a small row of orbs — instanced glass, the halo quads and one procedural inner core
 * per orb — into a Group sharing one uTime uniform, for the graph-construct smoke test and the
 * standalone WebGPU pilot validation page. (The world window needs the theme-icon atlas, which
 * only the manager builds; the pilot keeps the atlas-free magma cores.) Mirrors
 * createDeepOceanPilotTSL.
 *
 * @param {object} [opts]
 * @param {number} [opts.instanceCount] number of orb instances to build
 */
export function createLevelNodesPilotTSL({ instanceCount = 6 } = {}) {
    const uTime = uniform(0);
    const uBeatPulse = uniform(0);

    const group = new THREE.Group();
    group.name = 'level-nodes-pilot-tsl';

    const palette = [
        new THREE.Color(0xff6644),
        new THREE.Color(0x44aaff),
        new THREE.Color(0x66ff99),
        new THREE.Color(0xffcc33),
        new THREE.Color(0xcc66ff),
        new THREE.Color(0xff4488),
    ];
    const x = (i) => (i - (instanceCount - 1) / 2) * 3.2;

    // ── Glass marbles (InstancedMesh with per-instance attributes) ──
    const glass = createGlassShellTSL(uTime);
    const glassMesh = new THREE.InstancedMesh(glass.geometry, glass.material, instanceCount);
    const stateArray = new Float32Array(instanceCount * 4);
    const colorArray = new Float32Array(instanceCount * 3);
    const accentArray = new Float32Array(instanceCount * 3);

    // ── Halo quads ──
    const halo = createOrbHaloTSL(uTime, uBeatPulse);
    const haloArray = new Float32Array(instanceCount * 4);
    const haloStateArray = new Float32Array(instanceCount * 4);

    const matrix = new THREE.Matrix4();
    for (let i = 0; i < instanceCount; i += 1) {
        glassMesh.setMatrixAt(i, matrix.makeTranslation(x(i), 0, 0));
        const c = palette[i % palette.length];
        const a = palette[(i + 1) % palette.length];
        // glass aState: locked / completed / hovered + 2*current / selected
        stateArray.set([0, i % 2, i === 0 ? 2 : 0, i === 1 ? 1 : 0], i * 4);
        colorArray.set([c.r, c.g, c.b], i * 3);
        accentArray.set([a.r, a.g, a.b], i * 3);
        // halo aState: locked / hovered + 2*selected / current / completed
        haloArray.set([x(i), 0, 0, GLASS_OUTER_RADIUS], i * 4);
        haloStateArray.set([0, i === 1 ? 2 : 0, i === 0 ? 1 : 0, i % 2], i * 4);
    }
    glass.geometry.setAttribute('aState', new THREE.InstancedBufferAttribute(stateArray, 4));
    glass.geometry.setAttribute('aNodeColor', new THREE.InstancedBufferAttribute(colorArray, 3));
    glass.geometry.setAttribute('aNodeAccentColor', new THREE.InstancedBufferAttribute(accentArray, 3));
    glassMesh.instanceMatrix.needsUpdate = true;

    const haloGeometry = makeQuadInstancedGeometry(instanceCount, {
        aHalo: { array: haloArray, itemSize: 4 },
        aColor: { array: colorArray, itemSize: 3 },
        aState: { array: haloStateArray, itemSize: 4 },
    });
    const haloMesh = new THREE.Mesh(haloGeometry, halo.material);
    haloMesh.frustumCulled = false;
    group.add(glassMesh, haloMesh);

    // ── Inner fluid cores (one per orb; procedural fallback — no texture) ──
    const innerParts = [];
    for (let i = 0; i < instanceCount; i += 1) {
        const inner = createFluidInnerTSL(null, palette[i % palette.length], i + 1, uTime);
        const innerMesh = new THREE.Mesh(inner.geometry, inner.material);
        innerMesh.position.set(x(i), 0, 0);
        innerMesh.scale.setScalar(ORB_WINDOW_SHARE);
        group.add(innerMesh);
        innerParts.push(inner);
    }

    return {
        group,
        uniforms: { uTime, uBeatPulse },
        dispose() {
            glass.geometry.dispose();
            glass.material.dispose();
            haloGeometry.dispose();
            halo.material.dispose();
            innerParts.forEach((part) => {
                part.geometry?.dispose?.();
                part.material?.dispose?.();
            });
        },
    };
}

export default createLevelNodesPilotTSL;
