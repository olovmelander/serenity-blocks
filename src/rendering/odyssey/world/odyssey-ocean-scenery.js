/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * THE REEF'S MATERIALS (Odyssey masterpiece pass, 2026-11-17): the island's underwater flank
 * (odyssey-ocean-reef.js) drawn in the world's own water.
 *
 * Two static meshes, two draws: the rock with its coral (flat-shaded, coloured per vertex) and
 * the kelp (ribbons that sway in the vertex stage). Both are shaded the way the sea's other
 * forms are: the surface is the only lamp, the water's own haze layers them into plates
 * (`haze`, the renderer's `applyAerial` with the 1->2 life fade), and the depth arc
 * (odyssey-ocean-depth.js) says what the light does at the eye's depth:
 *   - `caustics`: in the shallows the ripples' focused light crawls over every upward face;
 *   - `glow`: in the dark the rock carries small living lights (cold spots that breathe), which
 *     fade out as the climb reaches daylight.
 * Where the light reaches, the rock's upward faces wear a crust (coralline pink, algae green);
 * a frond seen from below glows, because the light comes through it.
 *
 * The meshes are only submitted while the eye is in the water (the sea is opaque from above).
 */
import * as THREE from 'three/webgpu';
import {
    abs, attribute, cameraPosition, clamp, cos, cross, dot, exp, float, floor, length, max, min, mix, normalGeometry,
    normalize, positionLocal, positionWorld, select, sin, smoothstep, texture, uniform, uv, varying, vec2, vec3,
} from 'three/tsl';
import { hash21 } from '../chapter-environments/shared/odyssey-tsl-noise.js';
import { OCEAN_REEF, planOceanReef } from './odyssey-ocean-reef.js';
import {
    buildReefKelpGeometry, buildReefPoolGeometry, buildReefRockGeometry, reefKelpGeometry, reefRockGeometry,
} from './odyssey-ocean-reef-geometry.js';
import { reefDataFits } from './odyssey-world-bake-reef.js';
import { OCEAN_EXTINCTION, OCEAN_SHAFT_EXTINCTION } from './odyssey-ocean-depth.js';

export const OCEAN_SCENERY_LOOK = Object.freeze({
    /**
     * THE LIGHT COMES DOWN, AND FROM ONE SIDE (2026-11-25). The reef was lit by height alone (an
     * upward face 1.1, a downward one 0.3, the deep dimming both by half): every stack the same
     * grey on every side, at the water's own value, so a frame of them was dim and had no subject.
     * Now two lights, both falling off with the depth of the rock itself (`lightDepth`, the same
     * law the bed takes: OCEAN_BED_LIGHT):
     *   key   the sun, refracted (it stands ~46 degrees off the vertical under water): faces
     *         turned to it are lit (turquoise in the deep, warm white under the surface), faces
     *         turned away fall to the fill. One side of every stack, the same side: form.
     *   fill  the sea's own blue from above (`over`) and almost nothing from below (`under`).
     * `fillFloor` is what is left of the fill in the abyss, so a form is never a black hole.
     */
    under: 0.20,
    over: 0.72,
    fillColour: Object.freeze([0.56, 0.78, 1.0]),
    fillFloor: 0.24,
    keyGain: 2.7,
    keyWrap: 0.36,
    keyDeep: Object.freeze([0.50, 0.98, 0.94]),
    keyShallow: Object.freeze([1.0, 0.95, 0.80]),
    lightDepth: 100,
    /**
     * In the dark a living thing is read by its own light (its tips, rims and ridges), not by the
     * surface's: its body takes this share of the fill and the key there. At full share a brain
     * coral's dome in the deep garden was a lump of bright blue clay on a dark bed.
     */
    deepBody: 0.42,
    /** What a shaft that finds a place lays on it (aLight.w): the light's colour and its strength. */
    spotColour: Object.freeze([0.62, 1.0, 0.92]),
    spotGain: 1.9,
    /** The gardens' baked light on what stands round them (aLight), and on the sand (the pools). */
    gardenLight: 0.8,
    poolGain: 0.22,
    /** The crust on upward rock in the light (linear). */
    coralline: Object.freeze([0.46, 0.20, 0.36]),
    algae: Object.freeze([0.14, 0.34, 0.15]),
    crust: 0.6,
    /** The caustic light on upward faces (the renderer's seabed web, at the reef's scale). */
    causticColour: Object.freeze([0.62, 0.92, 0.90]),
    causticGain: 0.75,
    /**
     * The living lights in the dark: one spot at most per cell of the rock's face (u), on this share
     * of the cells, round (a disc on whichever plane the face is nearest), gone past `spotFar` (u).
     */
    spotCell: 3.6,
    spotShare: 0.46,
    /** ...and the rock's own outline in the dark: a cold light along its edges turned from the eye. */
    rockRim: Object.freeze([0.05, 0.20, 0.26]),
    spotFar: Object.freeze([150, 240]),
    spotNear: Object.freeze([55, 125]),
    spotNearKeep: 0.22,
    glowA: Object.freeze([0.10, 0.95, 0.85]),
    glowB: Object.freeze([0.46, 0.30, 1.0]),
    glowGain: 1.5,
    /** How much of its own colour a coral in the dark gives off. */
    coralGlow: 1.5,
    /** ...and along its edges, turned away from the eye. */
    coralEdge: 0.28,
    /** The light through a frond seen from below. */
    frondBack: Object.freeze([0.42, 0.46, 0.10]),
});

/**
 * THE SUN'S SHAFTS IN THE UPPER WATER — light that sweeps.
 *
 * The deep keeps its nine great cones (the renderer's). Up where the light is strong the water
 * is full of thinner shafts: each a long soft blade of light let down from the surface along the
 * sun's refracted lean, turned about its own axis to face the eye (so it has no edge to show),
 * brightest under the surface and gone by its foot. They are alive on the clock: every shaft
 * waxes and wanes on its own beat as the ripples over it focus and scatter, a slow shimmer runs
 * down it, its head wanders with the swell, and the whole fan leans a few degrees back and forth
 * as the sea's face tilts (`sweep`), so the light is never where it was.
 */
export const OCEAN_SHAFTS = Object.freeze({
    count: 34,
    lowCount: 18,
    /** Their heads lie in a disc this wide round `centre` (world xz), on the surface. */
    centre: Object.freeze([-14, -22]),
    radius: 118,
    length: Object.freeze([46, 104]),
    width: Object.freeze([5.0, 16.0]),
    /** The lean from the vertical (rad), away from the sun, and how far it sweeps. */
    lean: 0.50,
    sweep: 0.085,
    sweepS: 83,
    turn: 0.16,
    turnS: 131,
    wander: 4.5,
    // (0.36 -> 0.48, 2026-11-21: the water's extinction now takes them along the view ray.)
    gain: 0.48,
});

/** The shafts that find a place (`plan.spots`, odyssey-ocean-reef.js): their strength. */
export const OCEAN_HERO_SHAFT = Object.freeze({ gain: 0.46 });

/**
 * The direction the shafts run (down, away from the sun) at time `t`: the CPU twin of the vertex
 * stage, for tests. Unit vector.
 * @param {number[]} sun the world's sun direction (toward the sun)
 * @param {number} t seconds
 */
export function oceanShaftDirection(sun, t, spec = OCEAN_SHAFTS, out = [0, 0, 0]) {
    const az = Math.atan2(-sun[2], -sun[0]) + (spec.turn * Math.sin((t * Math.PI * 2) / spec.turnS));
    const lean = spec.lean + (spec.sweep * Math.sin((t * Math.PI * 2) / spec.sweepS));
    out[0] = Math.cos(az) * Math.sin(lean);
    out[1] = -Math.cos(lean);
    out[2] = Math.sin(az) * Math.sin(lean);
    return out;
}

/**
 * Up the shafts at rest, toward the light: the direction the reef's baked light is lit along
 * (`aLight.w`) and the found places' shafts stand on. Unit vector.
 * @param {number[]} sun the world's sun direction (toward the sun)
 */
export function oceanShaftUp(sun) {
    return oceanShaftDirection(sun, 0).map((v) => -v);
}

/**
 * The direction to the sun as the water lets it in: its horizontal part shortened by Snell's law
 * (n = 1.333), so a sun on the horizon still stands ~49 degrees off the vertical under water.
 * @param {number[]} sun the world's sun direction (toward the sun, unit)
 * @returns {number[]} unit vector, toward the light
 */
export function sunUnderWater(sun, out = [0, 1, 0]) {
    const flat = Math.hypot(sun[0], sun[2]);
    if (!(flat > 1e-6)) { out[0] = 0; out[1] = 1; out[2] = 0; return out; }
    const sinW = Math.min(flat, 1) / 1.333;
    out[0] = (sun[0] / flat) * sinW;
    out[1] = Math.sqrt(1 - (sinW * sinW));
    out[2] = (sun[2] / flat) * sinW;
    return out;
}

/**
 * @param {object} o
 * @param {(x: number, z: number) => number} o.heightAt the drawn bed's CPU mirror
 * @param {{x:number,y:number,z:number}[]} o.rail the open-water rail points
 * @param {number} o.seaLevel
 * @param {string} [o.quality] 'high' | 'low'
 * @param {*} o.uTime float uniform
 * @param {*} o.noiseTex the world's tiling detail texture (b = value noise, a = stretched field)
 * @param {(colour: *, worldPosition: *) => *} o.haze the world's water haze
 * @param {(colour: *) => *} o.grade the world's output grade
 * @param {(worldPosition: *) => *} [o.depthNode] the 1->2 steam's depth rule
 * @param {(colour: *) => *} o.gradeLight the grade for light that adds (no world fade toward dark)
 * @param {number[]} o.sun the world's sun direction (toward the sun)
 * @param {*} o.sunColour vec3 uniform
 * @param {*} o.uLife float uniform, the sea's life through the 1->2 carry
 * @param {*} [o.bakedReef] the reef as the world's bake made it (odyssey-world-bake-reef.js), if any
 */
export function createOdysseyOceanScenery({
    heightAt, rail, seaLevel, quality = 'high', uTime, noiseTex, haze, grade, depthNode = null,
    gradeLight, sun, sunColour, uLife, bakedReef = null,
}) {
    const shaftUp = oceanShaftUp(sun);
    // THE REEF MAY COME WITH THE WORLD'S BAKE (2026-12-11): planting it and computing its meshes'
    // arrays held this thread 0.07 s at every launch. A baked reef is used only when it was made
    // for exactly these points, this sea level, this lane and this light; otherwise it is
    // planted here, as it always was. The numbers are the same either way.
    const kept = reefDataFits(bakedReef, {
        rail, seaLevel, quality, toLight: shaftUp,
    }) ? bakedReef : null;
    const plan = kept?.plan ?? planOceanReef({
        heightAt, rail, seaLevel, quality,
    });
    const L = OCEAN_SCENERY_LOOK;
    const lowTier = quality === 'low';
    const sunUnder = sunUnderWater(sun);
    const group = new THREE.Group();
    group.name = 'odyssey-ocean-scenery';
    const uCaustics = uniform(0);
    const uGlow = uniform(0);
    // The found places' shafts: the depth arc's `shafts` (the great rays' strength at the eye).
    const uSpot = uniform(0);

    const wp = positionWorld;
    const depthU = float(seaLevel).sub(wp.y);
    // How much of the surface's light reaches this depth (what grows, what the caustics lie on).
    const sunny = float(1).sub(smoothstep(float(12), float(95), depthU));
    const eyeDist = length(wp.sub(cameraPosition));
    // The seabed's caustic web (two channels of the tile crossing), drifting.
    const causticAt = (scale) => {
        // Project obliquely down the walls. The two swell trains pass
        // through each other, concentrating light where their ridges meet.
        const loc = wp.xz.add(wp.y.mul(vec2(0.37, -0.49))).mul(scale);
        const t = texture(noiseTex, loc.add(vec2(uTime.mul(0.0052), uTime.mul(-0.0039))));
        const crossWave = lowTier ? t.a
            : texture(noiseTex, vec2(loc.y, loc.x.negate()).mul(0.71)
                .add(vec2(uTime.mul(-0.0061), uTime.mul(0.0044)))).a;
        const web = min(t.b, clamp(crossWave.sub(0.42).mul(3.57), 0, 1));
        return smoothstep(sin(uTime.mul(0.7)).mul(0.04).add(0.46), float(0.75), web);
    };

    // ── rock and coral ──
    const rockMat = new THREE.MeshBasicNodeMaterial();
    {
        const base = attribute('color', 'vec3');
        // aLife = (its own light, how far it may sway, 1 on living things): odyssey-ocean-coral.js.
        const life = attribute('aLife', 'vec3');
        const isRock = float(1).sub(life.z);
        // The soft ones sway (anemones, sea pens): by their height above their own foot, each on
        // its own phase (its place in the world), so a colony stirs and never marches.
        const swayAmp = life.y.mul(0.075);
        const swayPh = positionLocal.x.mul(0.31).add(positionLocal.z.mul(0.23));
        rockMat.positionNode = positionLocal.add(vec3(
            sin(uTime.mul(0.9).add(swayPh)).mul(swayAmp),
            float(0),
            sin(uTime.mul(0.63).add(swayPh.mul(1.7))).mul(swayAmp.mul(0.7)),
        ));
        const smooth = normalize(normalGeometry);

        const grain = texture(noiseTex, vec2(wp.x.add(wp.y.mul(0.37)), wp.z.add(wp.y.mul(0.61))).mul(0.041));
        // Eroded shelves cut across the faces. Keep the bands fixed to
        // the stone and use the same cuts for the normals and the colour.
        const grit = lowTier ? grain : texture(noiseTex, vec2(wp.x.sub(wp.z.mul(0.66)), wp.y.add(wp.z.mul(0.47))).mul(0.163));
        const cut = grain.b.mul(0.57).add(grit.b.mul(0.33)).add(grain.a.mul(0.34))
            .add(grit.r.mul(1.6))
            .sub(grit.g.mul(2.1));
        const ledges = smoothstep(0.51, 0.76, cut);
        const relief = clamp(vec3(grit.g.mul(13), ledges.sub(0.54), grit.r.mul(13)), -0.5, 0.5);
        const nrm = normalize(smooth.add(relief.mul(isRock.mul(0.64))));
        const up = clamp(nrm.y.mul(0.5).add(0.5), 0, 1);
        const crustAmt = smoothstep(float(0.36), float(0.66), grain.b).mul(up).mul(sunny).mul(isRock)
            .mul(L.crust);
        const crustCol = mix(vec3(...L.coralline), vec3(...L.algae), smoothstep(float(0.42), float(0.60), grain.a));
        // (+ a broad mottle, 2026-11-25: with one fine grain a wall 70 u off was one flat tone.)
        const mottle = texture(noiseTex, vec2(wp.x.add(wp.y.mul(0.53)), wp.z.sub(wp.y.mul(0.31))).mul(0.0113)).b;
        const rockPatch = smoothstep(0.27, 0.73, mottle.add(grain.b.sub(0.5).mul(0.6)));
        const albedo = mix(base, crustCol, crustAmt).mul(grain.b.mul(0.57).add(0.70))
            .mul(mix(float(1), rockPatch.mul(1.13).add(0.38), isRock))
            .mul(mix(float(1), ledges.mul(0.56).add(0.76), isRock));
        // The surface's light left at this rock's own depth, the fill from above and the key from the
        // refracted sun (see OCEAN_SCENERY_LOOK).
        const lightLeft = exp(max(depthU, float(0)).div(-L.lightDepth)).toVar();
        const fill = vec3(...L.fillColour)
            .mul(mix(float(L.under), float(L.over), up.pow(1.3)))
            .mul(lightLeft.mul(1 - L.fillFloor).add(L.fillFloor));
        const keyTurn = clamp(dot(nrm, vec3(...sunUnder)).mul(1 - L.keyWrap).add(L.keyWrap), 0, 1);
        const key = mix(vec3(...L.keyDeep), vec3(...L.keyShallow), smoothstep(float(70), float(8), depthU))
            .mul(keyTurn.mul(keyTurn))
            .mul(lightLeft)
            .mul(L.keyGain);
        const caustic = causticAt(0.047).mul(smoothstep(float(0.45), float(0.85), up)).mul(sunny).mul(uCaustics);
        // ...and where a shaft finds a place (the needle's crown), its own patch of light.
        const baked = attribute('aLight', 'vec4');
        const spot = vec3(...L.spotColour).mul(baked.a).mul(uSpot).mul(L.spotGain);
        const bodyShare = mix(float(1), float(L.deepBody), life.z.mul(smoothstep(float(58), float(112), depthU)));
        const lit = albedo.mul(fill.add(key).mul(bodyShare).add(spot))
            .add(vec3(...L.causticColour).mul(caustic).mul(L.causticGain).mul(albedo.add(0.25)));
        // The living lights: small cold spots on the rock, each breathing on its own clock.
        // (Tier gate, in JavaScript: the low tier does not build the spots' fetch; its dark keeps
        // the deep garden's own light.)
        const deepMask = smoothstep(float(58), float(112), depthU);
        // (2026-11-25: the spots were a threshold of the noise on a plane that sheared up the walls, so
        // a stack's face carried a field of streaks, "flecks" to every eye. Now each is a disc in a
        // cell of the face's nearest plane, a few to a stack's side, each on its own clock.)
        const face = select(abs(nrm.x).greaterThan(abs(nrm.z)), wp.zy, wp.xy);
        const q = select(abs(nrm.y).greaterThan(0.62), wp.xz, face).div(L.spotCell).add(4096).toVar();
        const cell = floor(q);
        const own = hash21(cell);
        const at = cell.add(0.5).add(vec2(hash21(cell.add(vec2(17, 0))), hash21(cell.add(vec2(0, 23)))).sub(0.5).mul(0.36));
        const lit01 = clamp(own.sub(1 - L.spotShare).div(L.spotShare), 0, 1);
        const disc = float(1).sub(smoothstep(float(0.03), mix(float(0.07), float(0.14), lit01), length(q.sub(at))))
            .mul(smoothstep(float(1 - L.spotShare), float(1.01 - L.spotShare), own))
            .mul(smoothstep(float(L.spotFar[1]), float(L.spotFar[0]), eyeDist))
            // (...and thinned on rock near the eye: on the needle, 70 u off, the tower's share of
            // spots was a pattern of dots.)
            .mul(smoothstep(float(L.spotNear[0]), float(L.spotNear[1]), eyeDist)
                .mul(1 - L.spotNearKeep).add(L.spotNearKeep));
        const breathe = sin(uTime.mul(0.55).add(lowTier ? grain.b.mul(31) : own.mul(31))).mul(0.4).add(0.6);
        const spots = lowTier ? float(0) : disc.mul(isRock);
        // ...and the deep garden carries its own light where its forms say so: at the tips, the
        // rims and the ridges, with a faint light along every edge turned away from the eye, so a
        // form is read in the dark by its outline.
        const eyeDir = normalize(cameraPosition.sub(wp));
        const edge = float(1).sub(clamp(abs(dot(nrm, eyeDir)), 0, 1));
        // A blue tide travels from colony to colony, then ebbs on the rock.
        // Sample it at the vertices in the garden's own frame so it keeps
        // moving when the camera stops over the arch.
        const tide = lowTier ? float(0) : varying(sin(positionLocal.x.mul(0.053)
            .add(positionLocal.z.mul(0.042)).add(positionLocal.y.mul(0.084))
            .sub(uTime.mul(0.38))).mul(0.5).add(0.5));
        const crest = smoothstep(0.73, 1, tide);
        const ownLight = life.x.mul(L.coralGlow).add(life.z.mul(0.085)).add(edge.mul(edge).mul(life.z).mul(L.coralEdge));
        const glow = mix(vec3(...L.glowA), vec3(...L.glowB), lowTier
            ? smoothstep(float(0.35), float(0.65), grain.a)
            : smoothstep(float(0.4), float(0.6), hash21(cell.add(vec2(31, 7)))))
            .mul(spots)
            .mul(L.glowGain)
            .add(base.add(vec3(0.045, 0.26, 0.48).mul(crest)).mul(ownLight).mul(crest.mul(0.85).add(1)))
            .mul(deepMask)
            .mul(breathe)
            .mul(uGlow)
            .mul(exp(eyeDist.mul(-0.009)));
        // (The flecks were the deep rock's only surface; without them a stack in the dark read as a
        // cut-out. Its edges carry the water's cold light now, so the form turns.)
        const rim = vec3(...L.rockRim)
            .mul(edge.mul(edge).mul(edge))
            .mul(isRock)
            .mul(deepMask)
            .mul(uGlow);
        // What the gardens of the deep throw on the rock and the growth round them (baked per
        // vertex, `aLight`), breathing with them.
        // (Added after the water's filter, as the glow is: it is light of its own colour from a
        // few units off, and under the filter an amber garden lit its arch grey-green.)
        const garden = baked.rgb
            .mul(albedo.add(0.10))
            .mul(deepMask)
            .mul(uGlow)
            .mul(breathe.mul(0.5).add(0.5))
            .mul(exp(eyeDist.mul(-0.009)))
            .mul(L.gardenLight)
            .mul(tide.mul(0.72).add(1));
        // In the shallows a little coral fluorescence survives the long blue
        // water path. Tie its colour to the colony, its brightness to the sky.
        const nearSun = smoothstep(100, 8, depthU).mul(uLife).mul(smoothstep(208, 65, eyeDist));
        const sparkle = life.x.mul(1.05).add(up.mul(0.48)).mul(life.z);
        const pigment = base.mul(vec3(1.12, 0.18, 0.09)).mul(nearSun).mul(sparkle);
        const ledge = smoothstep(108, 32, depthU).mul(uLife).mul(smoothstep(210, 105, eyeDist))
            .mul(isRock)
            .mul(float(1).sub(up.mul(0.72)))
            .mul(float(1).sub(rockPatch.mul(0.40)));
        // The small bands of light under the canopy fracture with the
        // web on the rock. Use the same moving caustic sample on its rim.
        const glints = vec3(0.47, 0.78, 0.61).mul(nearSun).mul(caustic).mul(isRock);
        const water = haze(lit.add(rim), wp).add(glints).mul(vec3(1).sub(vec3(0.74, 0.85, 0.48).mul(ledge)));
        // In the blue twilight the lamps above and the lights below
        // overlap. Pigment and grazing light survive along the ledges.
        const close = uLife.mul(smoothstep(165, 53, eyeDist));
        const mottling = smoothstep(0.23, 0.74, grit.b.mul(0.58).add(grain.a.mul(0.42)));
        const shelf = isRock.mul(ledges).mul(mottling).mul(up).mul(0.126);
        const stone = mix(vec3(0.034, 0.31, 0.51), vec3(0.43, 0.096, 0.23), rockPatch)
            .mul(shelf).mul(crest.mul(0.85).add(1));
        const mantle = base.mul(vec3(0.46, 0.27, 0.21)).mul(life.z)
            .mul(life.x.mul(0.86).add(0.14)).mul(mottling.mul(0.85).add(0.7));
        const pool = stone.add(mantle).mul(close).mul(smoothstep(32, 90, depthU));
        rockMat.colorNode = grade(water.add(pigment).add(glow).add(garden).add(pool));
        if (depthNode) rockMat.depthNode = depthNode(wp);
        rockMat.side = THREE.DoubleSide;
        rockMat.fog = false;
    }
    const rockMesh = new THREE.Mesh(kept ? reefRockGeometry(kept.rock) : buildReefRockGeometry(plan, shaftUp), rockMat);
    rockMesh.name = 'odyssey-ocean-reef';
    rockMesh.matrixAutoUpdate = false;
    group.add(rockMesh);

    // ── the gardens' light on the sand ──
    // One additive disc per garden, laid on the bed: its colour where it is strongest under the
    // garden, nothing at its rim. Taken by the water like everything at its range, and only in the
    // dark (the depth arc's `glow`).
    const poolGeo = buildReefPoolGeometry(plan, heightAt);
    let poolMesh = null;
    let poolMat = null;
    if (poolGeo.attributes.position.count > 0) {
        poolMat = new THREE.MeshBasicNodeMaterial();
        const pool = attribute('aPool', 'vec3');
        const out = clamp(pool.x, 0, 1);
        const body = float(1).sub(out.mul(out));
        const poolDist = length(wp.sub(cameraPosition));
        const seen = exp(poolDist.mul(vec3(...OCEAN_EXTINCTION).negate()));
        // Break the reflected light up over the grain of the bed.
        const grit = lowTier ? float(0.5) : texture(noiseTex, wp.xz.mul(0.058)).b;
        const patches = smoothstep(0.27, 0.69, grit).mul(1.48).add(0.34);
        poolMat.colorNode = gradeLight(attribute('color', 'vec3').mul(seen).mul(patches));
        poolMat.opacityNode = body.mul(body).mul(body)
            .mul(pool.y)
            .mul(sin(uTime.mul(0.41).add(pool.z)).mul(0.14).add(0.86))
            .mul(smoothstep(float(58), float(112), depthU))
            .mul(uGlow)
            .mul(uLife)
            .mul(L.poolGain);
        if (depthNode) poolMat.depthNode = depthNode(wp);
        poolMat.transparent = true;
        poolMat.blending = THREE.AdditiveBlending;
        poolMat.depthWrite = false;
        poolMat.polygonOffset = true;
        poolMat.polygonOffsetFactor = -2;
        poolMat.polygonOffsetUnits = -4;
        poolMat.fog = false;
        poolMesh = new THREE.Mesh(poolGeo, poolMat);
        poolMesh.name = 'odyssey-ocean-garden-pools';
        poolMesh.renderOrder = 2;
        poolMesh.matrixAutoUpdate = false;
        group.add(poolMesh);
    } else {
        poolGeo.dispose();
    }

    // ── kelp ──
    const kelpMat = new THREE.MeshBasicNodeMaterial();
    {
        const k = attribute('aKelp', 'vec4');
        const s = k.x;
        const phase = k.y;
        const blade = k.z;
        // The stalk bends more the further from its foot; two slow waves so a stand never sways in
        // step, and the current's own surge leans the whole forest together.
        const amp = s.pow(1.25).mul(0.030);
        const swayX = sin(uTime.mul(0.50).add(phase).add(s.mul(0.085))).mul(amp);
        const swayZ = sin(uTime.mul(0.37).add(phase.mul(1.7)).add(s.mul(0.066))).mul(amp.mul(0.7));
        // A swell runs across the bed. The bend travels up each stipe and
        // turns each trailing blade a little later than the previous one.
        const wave = sin(positionLocal.x.mul(0.083).add(positionLocal.z.mul(0.056))
            .sub(s.mul(0.062)).add(uTime.mul(0.33)));
        const surge = wave.mul(amp.mul(1.12));
        const flutter = sin(uTime.mul(1.4).add(phase.mul(3.1)).add(s.mul(0.6))).mul(blade.mul(0.10));
        kelpMat.positionNode = positionLocal.add(vec3(
            swayX.add(surge.mul(OCEAN_REEF.current[0])).add(flutter.mul(0.5)),
            flutter.mul(0.6).sub(amp.mul(0.12)),
            swayZ.add(surge.mul(OCEAN_REEF.current[1])).add(flutter.mul(0.35)),
        ));
        const base = attribute('color', 'vec3');
        const eye = normalize(cameraPosition.sub(wp));
        // Seen from below a frond glows: the surface's light comes through the blade.
        const back = smoothstep(float(0.05), float(0.75), eye.y.negate());
        const lamp = mix(float(1.15), float(0.42), smoothstep(float(0), float(120), depthU));
        const open = varying(smoothstep(0.12, 0.95, wave).mul(smoothstep(0.25, 4.2, blade)));
        const backlit = base.mul(lamp).mul(open.mul(0.92).add(0.78))
            .add(vec3(...L.frondBack).mul(back).mul(sunny.mul(0.8).add(0.2)).mul(blade.mul(0.12).add(0.55)));
        // (The caustic flicker on the fronds is the High tier's: one fetch the low tier does not build.)
        const lit = lowTier
            ? backlit
            : backlit.add(vec3(...L.causticColour).mul(causticAt(0.061).mul(sunny).mul(uCaustics)).mul(0.22));
        const turn = varying(sin(s.mul(0.34).add(phase).add(wave.mul(1.6)))
            .mul(0.5).add(0.5).mul(smoothstep(0.5, 2.4, blade)));
        const sunEdge = open.mul(sunny).mul(uLife).mul(smoothstep(184, 70, eyeDist));
        const canopy = vec3(0.44, 0.24, 0.013).mul(turn.mul(1.16).add(0.69)).mul(sunEdge);
        kelpMat.colorNode = grade(haze(lit.mul(turn.mul(0.68).add(0.74)), wp).add(canopy));
        if (depthNode) kelpMat.depthNode = depthNode(wp);
        kelpMat.side = THREE.DoubleSide;
        kelpMat.fog = false;
    }
    const kelpMesh = new THREE.Mesh(kept ? reefKelpGeometry(kept.kelp) : buildReefKelpGeometry(plan), kelpMat);
    kelpMesh.name = 'odyssey-ocean-kelp-forest';
    kelpMesh.matrixAutoUpdate = false;
    group.add(kelpMesh);

    // ── the sun's shafts in the upper water ──
    const SH = OCEAN_SHAFTS;
    const shaftCount = quality === 'low' ? SH.lowCount : SH.count;
    const uShafts = uniform(0);
    const shaftGeo = new THREE.InstancedBufferGeometry();
    {
        const quadGeo = new THREE.PlaneGeometry(1, 1, 1, 1);
        shaftGeo.setIndex(quadGeo.index);
        shaftGeo.setAttribute('position', quadGeo.attributes.position);
        shaftGeo.setAttribute('uv', quadGeo.attributes.uv);
        const head = new Float32Array(shaftCount * 4);
        const hash = (n) => {
            let h = Math.imul(n ^ 0x2545f491, 2654435761);
            h = Math.imul(h ^ (h >>> 13), 1274126177);
            return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
        };
        for (let i = 0; i < shaftCount; i += 1) {
            const a = hash((i * 4) + 1) * Math.PI * 2;
            const r = Math.sqrt(hash((i * 4) + 2)) * SH.radius;
            head[i * 4] = SH.centre[0] + (Math.cos(a) * r);
            head[(i * 4) + 1] = SH.centre[1] + (Math.sin(a) * r);
            head[(i * 4) + 2] = hash((i * 4) + 3);
            head[(i * 4) + 3] = hash((i * 4) + 4);
        }
        // A broad opening and smaller streaks on either side of the crown.
        // Reuse the fan's blades. The sun and the current still steer them.
        const crown = plan.tower;
        if (crown) {
            const gaps = [
                [-37, 12, 0.94, 0.92], [-29, 15, 0.18, 0.65], [7, 5, 0.88, 0.76],
                [-46, 10, 0.63, 0.52], [-23, 8, 0.35, 0.80], [14, 14, 0.45, 0.61],
            ];
            gaps.slice(0, lowTier ? 3 : gaps.length).forEach(([x, z, width, reach], i) => {
                head.set([crown.x + x, crown.z + z, width, reach], 4 * i);
            });
        }
        shaftGeo.setAttribute('aShaft', new THREE.InstancedBufferAttribute(head, 4));
        shaftGeo.instanceCount = shaftCount;
        quadGeo.dispose();
    }
    const shaftMat = new THREE.MeshBasicNodeMaterial();
    {
        const sh = attribute('aShaft', 'vec4');
        const seed = sh.z;
        const seed2 = sh.w;
        // The shared lean (see `oceanShaftDirection`), swept on the clock.
        const az = float(Math.atan2(-sun[2], -sun[0])).add(sin(uTime.mul((Math.PI * 2) / SH.turnS)).mul(SH.turn));
        const lean = float(SH.lean).add(sin(uTime.mul((Math.PI * 2) / SH.sweepS)).mul(SH.sweep));
        const dir = vec3(cos(az).mul(sin(lean)), cos(lean).negate(), sin(az).mul(sin(lean)));
        const len = mix(float(SH.length[0]), float(SH.length[1]), seed2);
        const wide = mix(float(SH.width[0]), float(SH.width[1]), seed.mul(seed));
        // Its head wanders with the swell.
        const headAt = vec3(
            sh.x.add(sin(uTime.mul(0.052).add(seed.mul(41))).mul(SH.wander)),
            float(seaLevel + 0.6),
            sh.y.add(cos(uTime.mul(0.043).add(seed2.mul(29))).mul(SH.wander)),
        );
        const along = float(0.5).sub(positionLocal.y);
        const axisAt = headAt.add(dir.mul(along.mul(len)));
        const toEye = cameraPosition.sub(axisAt);
        const side = cross(dir, toEye);
        const sideLen = length(side);
        // Turned about its own axis to face the eye; seen straight down its length it has no
        // breadth to show, so it fades there (and the normalize never sees a zero vector).
        const sideDir = side.div(max(sideLen, float(1e-3)));
        shaftMat.positionNode = axisAt.add(sideDir.mul(positionLocal.x.mul(wide)));
        const vAxisOn = varying(sideLen.div(max(length(toEye), float(1e-3))), 'vShaftAxisOn');
        const crownLight = varying(smoothstep(56, 22, length(sh.xy.sub(vec2(OCEAN_REEF.tower.x, OCEAN_REEF.tower.z))))
            .mul(smoothstep(72, 22, float(seaLevel).sub(cameraPosition.y))));
        // THE HEAD DISSOLVES (2026-11-21 sea audit, item 6): a 3-7 u feather at the head of a blade
        // 5-16 u wide rounded into a cap, a bar ending in open water. Over one or two widths
        // (at most a third of its length) the light melts in from the surface instead.
        const vHeadIn = varying(min(wide.mul(2.0), len.mul(0.35)).div(len), 'vShaftHeadIn');
        const vBeat = varying(
            sin(uTime.mul(seed.mul(0.31).add(0.17)).add(seed2.mul(40))).mul(0.5).add(0.5)
                .mul(sin(uTime.mul(seed2.mul(0.23).add(0.09)).add(seed.mul(23))).mul(0.3).add(0.7)),
            'vShaftBeat',
        );
        const sUv = uv();
        const across = sin(clamp(sUv.x, 0, 1).mul(Math.PI));
        const down = clamp(float(1).sub(sUv.y), 0, 1);
        const body = across.mul(across)
            .mul(smoothstep(float(0.0), vHeadIn, down))
            .mul(float(1).sub(down).pow(1.6));
        // The shimmer that runs down it: the ripples' focus, drawn out along the shaft.
        const shimmer = texture(noiseTex, vec2(
            seed.mul(7.31).add(sUv.x.mul(crownLight.mul(0.53).add(0.11))),
            down.mul(0.55).sub(uTime.mul(0.027)),
        )).b;
        const shaftDist = length(positionWorld.sub(cameraPosition)).toVar();
        const near = smoothstep(float(5), float(34), shaftDist);
        const underSea = smoothstep(float(seaLevel + 0.4), float(seaLevel - 2.5), positionWorld.y);
        // The water's extinction along the view ray (OCEAN_SHAFT_EXTINCTION), split so no factor
        // exceeds 1: the blue share in the opacity (so alphaTest drops the faintest far ones), the
        // rest in the hue.
        const xK = OCEAN_SHAFT_EXTINCTION;
        const xB = OCEAN_EXTINCTION[2];
        const shaftSeen = exp(shaftDist.mul(-xK * xB));
        const shaftHue = exp(shaftDist.mul(vec3(OCEAN_EXTINCTION[0] - xB, OCEAN_EXTINCTION[1] - xB, 0).mul(-xK)));
        shaftMat.colorNode = gradeLight(mix(sunColour, vec3(0.62, 0.96, 1.0), 0.6).mul(shaftHue));
        shaftMat.opacityNode = body
            .mul(shimmer.mul(1.1).add(0.25))
            .mul(vBeat.mul(0.85).add(0.15).add(crownLight.mul(0.55)))
            .mul(float(1).add(crownLight.mul(smoothstep(0.36, 0.65, shimmer)).mul(1.65)))
            .mul(smoothstep(float(0.10), float(0.42), vAxisOn))
            .mul(near)
            .mul(shaftSeen)
            .mul(underSea)
            .mul(uShafts)
            .mul(uLife)
            .mul(SH.gain);
        shaftMat.alphaTest = 0.004;
        shaftMat.transparent = true;
        shaftMat.blending = THREE.AdditiveBlending;
        shaftMat.depthWrite = false;
        shaftMat.side = THREE.DoubleSide;
        shaftMat.fog = false;
    }
    // ── the shafts that find a place ──
    // One soft, still shaft per `plan.spots`, from the surface down the shafts' own lean to the
    // place it lights (its patch on the rock is baked: aLight.w). A blade turned about its axis
    // to face the eye, like the sweeping ones, but it stays: a place keeps its light.
    let heroMesh = null;
    let heroMat = null;
    if (plan.spots.length > 0) {
        const heroGeo = new THREE.InstancedBufferGeometry();
        const quadGeo = new THREE.PlaneGeometry(1, 1, 1, 6);
        heroGeo.setIndex(quadGeo.index);
        heroGeo.setAttribute('position', quadGeo.attributes.position);
        heroGeo.setAttribute('uv', quadGeo.attributes.uv);
        const foot = new Float32Array(plan.spots.length * 4);
        plan.spots.forEach((S, i) => {
            foot[i * 4] = S.x;
            foot[(i * 4) + 1] = S.y;
            foot[(i * 4) + 2] = S.z;
            foot[(i * 4) + 3] = S.width;
        });
        heroGeo.setAttribute('aSpot', new THREE.InstancedBufferAttribute(foot, 4));
        heroGeo.instanceCount = plan.spots.length;
        quadGeo.dispose();
        heroMat = new THREE.MeshBasicNodeMaterial();
        const sp = attribute('aSpot', 'vec4');
        const up = vec3(...shaftUp);
        // From a little under its place up to the surface along the lean.
        const reach = float(seaLevel + 1).sub(sp.y).div(shaftUp[1]);
        const under = sp.w.mul(0.9);
        const t = float(0.5).sub(positionLocal.y);
        const axisAt = sp.xyz.add(up.mul(mix(reach, under.negate(), t)));
        const toEye = cameraPosition.sub(axisAt);
        const side = cross(up, toEye);
        const sideLen = length(side);
        heroMat.positionNode = axisAt.add(side.div(max(sideLen, float(1e-3))).mul(positionLocal.x.mul(sp.w)));
        const vAxisOn = varying(sideLen.div(max(length(toEye), float(1e-3))), 'vHeroAxisOn');
        const hUv = uv();
        const across = sin(clamp(hUv.x, 0, 1).mul(Math.PI));
        const down = clamp(float(1).sub(hUv.y), 0, 1);
        // Melting in under the surface, holding down to its place, gone a little under it.
        const body = across.mul(across)
            .mul(smoothstep(float(0.0), float(0.22), down))
            .mul(float(1).sub(smoothstep(float(0.80), float(1.0), down)))
            .mul(down.mul(0.35).add(0.65));
        // (Striated along its length: the light a rippled surface lets down is streaks, not a beam.)
        const causticDrift = uTime.mul(0.012).add(down.mul(0.034));
        const focus = texture(noiseTex, vec2(hUv.x.mul(0.38).add(causticDrift), down.mul(0.10).sub(uTime.mul(0.008))));
        const shimmer = smoothstep(0.21, 0.81, focus.b).mul(focus.a.add(0.42));
        const heroDist = length(positionWorld.sub(cameraPosition)).toVar();
        const xK = OCEAN_SHAFT_EXTINCTION;
        const xB = OCEAN_EXTINCTION[2];
        heroMat.colorNode = gradeLight(mix(sunColour, vec3(0.62, 0.96, 1.0), 0.6)
            .mul(exp(heroDist.mul(vec3(OCEAN_EXTINCTION[0] - xB, OCEAN_EXTINCTION[1] - xB, 0).mul(-xK)))));
        heroMat.opacityNode = body
            .mul(shimmer.mul(1.1).add(0.28))
            .mul(sin(uTime.mul(0.13)).mul(0.10).add(0.90))
            .mul(smoothstep(float(0.10), float(0.42), vAxisOn))
            .mul(smoothstep(float(6), float(40), heroDist))
            .mul(exp(heroDist.mul(-xK * xB)))
            .mul(smoothstep(float(seaLevel + 0.4), float(seaLevel - 2.5), positionWorld.y))
            .mul(uSpot)
            .mul(uLife)
            .mul(OCEAN_HERO_SHAFT.gain);
        heroMat.alphaTest = 0.004;
        heroMat.transparent = true;
        heroMat.blending = THREE.AdditiveBlending;
        heroMat.depthWrite = false;
        heroMat.side = THREE.DoubleSide;
        heroMat.fog = false;
        heroMesh = new THREE.Mesh(heroGeo, heroMat);
        heroMesh.name = 'odyssey-ocean-found-shafts';
        heroMesh.frustumCulled = false;
        heroMesh.renderOrder = 3;
        heroMesh.matrixAutoUpdate = false;
        group.add(heroMesh);
    }

    const shaftMesh = new THREE.Mesh(shaftGeo, shaftMat);
    shaftMesh.name = 'odyssey-ocean-shafts';
    shaftMesh.frustumCulled = false;
    shaftMesh.renderOrder = 3;
    shaftMesh.matrixAutoUpdate = false;
    group.add(shaftMesh);

    return {
        group,
        plan,
        /** Whether the reef came with the world's bake (false: planted here). */
        fromBake: !!kept,
        meshes: [rockMesh, kelpMesh, shaftMesh, ...(poolMesh ? [poolMesh] : []), ...(heroMesh ? [heroMesh] : [])],
        /**
         * @param {{ caustics: number, glow: number, beams: number }} look the depth arc at the eye
         * @param {boolean} inWater whether the eye is in the water (and the sea's life is here)
         */
        update(look, inWater) {
            uCaustics.value = look.caustics;
            uGlow.value = look.glow;
            uShafts.value = look.beams;
            uSpot.value = look.shafts;
            if (heroMesh) {
                heroMesh.visible = inWater && look.shafts > 0.004 && heroMesh.userData.filterVisible !== false;
            }
            shaftMesh.visible = inWater && look.beams > 0.004 && shaftMesh.userData.filterVisible !== false;
            rockMesh.visible = inWater && rockMesh.userData.filterVisible !== false;
            // (The pools are the dark's: not submitted where the depth arc gives them nothing.)
            if (poolMesh) poolMesh.visible = inWater && look.glow > 0.004 && poolMesh.userData.filterVisible !== false;
            kelpMesh.visible = inWater && kelpMesh.userData.filterVisible !== false;
        },
        dispose() {
            rockMat.dispose();
            if (poolMat) poolMat.dispose();
            if (heroMat) heroMat.dispose();
            kelpMat.dispose();
            shaftMat.dispose();
        },
    };
}
