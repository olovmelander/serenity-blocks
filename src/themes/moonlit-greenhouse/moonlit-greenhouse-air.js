/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Moonlit Greenhouse — what moves in the air: the fireflies, the luna moths round the lanterns,
 * the dust and pollen that glitter in the moonbeams, and the dew a hard drop shakes from the glass.
 *
 * Nothing here is simulated. Every creature and every mote has its whole life as a closed form in
 * the world clock (U.time) and its own seeds, baked once on the CPU into one static interleaved
 * buffer a part, so a seek or a replay lands on exactly the same frame, and the CPU writes nothing
 * per frame. Every pool is always drawn: what is not out (a firefly the swarm has not called, a
 * drop of a curtain that has not fallen) collapses to a point of no size in the vertex stage, so
 * the first frame compiles every pipeline and the cost of what is dormant is its vertices alone.
 *
 *   FIREFLIES  camera-facing glows that wander on slow Lissajous paths round the beds, the bed
 *              fronts and low over the canal. Each blinks on its own rhythm, the fireflyFlash()
 *              of moonlit-greenhouse-core.js written once for both arithmetics (flashWith: the
 *              shader's and the tests' CPU twin), so a chain pulls them into step exactly as the
 *              world's own estimate of their light says: rolling waves of flashes down the house,
 *              then the whole swarm as one. A flash is the courtship stroke of Photinus: the
 *              firefly dips and hooks upward as its lantern burns, and on the richer tiers it
 *              leaves a dotted J of light hanging where it flashed, fading before the next.
 *   MOTHS      luna moths: two hinged wing quads each, pale mint with long trailing tails, a
 *              maroon leading edge and eye-spots with a clear window, cut out by a signed distance
 *              (alpha-tested, depth-writing). They circle the nearest lanterns on lazy loops, dart
 *              at the glass, and now and then sail out on a long loop through the open air; near
 *              the flame each banks its back toward it (the dorsal light response that makes moths
 *              circle a lamp), so the wings stand round the lantern like the petals of a flower.
 *              Lit as the house is lit (mgSurface), and by their own flame as the inverse square:
 *              the side that faces it warm, the other glowing through the membrane; silver where
 *              the moon shines through them.
 *   MOTES      dust and pollen in the nave, each a spark of a couple of pixels whose light is the
 *              moonlight that reaches it (mgMoonVis: the glazing's lattice, the blinds, the palms'
 *              fronds; the same function the post stack's beams are marched with) scattered
 *              forward toward the eye, so the beams glitter and the shadows between them are
 *              empty air. Flakes of dust turn and glint; pollen burns steadily.
 *   DEW        a hard drop's curtain: drops shaken from the purlins all over the vault and off the
 *              palms' fronds, the baskets and the vines over the beds fall under gravity and drag
 *              as short streaks stretched along their motion on screen, catching the moon and the
 *              lanterns as they pass through the beams, and burst into a spark where they meet the
 *              water or the stones. At rest a few drips gather on the glass,
 *              hang glinting, and fall now and then, each from its own place on its own beat.
 *
 * The twist's turn of the air (U.turn) wheels the fireflies, the moths and the motes about the
 * vertical axis through (turn.z, turn.w): an elliptical vortex stretched down the nave, strongest
 * at its heart; each thing goes round with it and slides home as it dies (turnOfTheAir).
 *
 * Four draw calls: the fireflies (and their trails), the moths' wings, the motes, the dew.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, abs, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, cos, dot, exp, float,
    fract, frontFacing, fwidth, length, log, max, min, mix, normalize, positionGeometry, select, sin,
    smoothstep, sqrt, varyingProperty, vec2, vec3, vec4,
} from 'three/tsl';
import {
    ARC, FLASH, FLOOR, HOUSE, lerp, mulberry32, smooth, vaultHeightAt,
} from './moonlit-greenhouse-core.js';
import {
    mgLanterns, mgMax3, mgMoonVis, mgSurface,
} from './moonlit-greenhouse-tsl.js';
import { LANTERN_FLAME_DROP } from './moonlit-greenhouse-plan.js';

const TAU = Math.PI * 2;

// ── Numbers ─────────────────────────────────────────────────────────────────────────────────

/**
 * The fireflies.
 *   peak         a flash's light at its hot core (scene-linear): well over the bloom's knee
 *   ember        the lantern between flashes, a share of the peak, breathing slowly (a drifting spark)
 *   glow         the glow's reach in metres at rest and added at the height of a flash
 *   core         the hot core's radius (metres); never finer than `coreLeast` pixels
 *   halo         the soft glow round the core, as a share of the core's light
 *   least        the glow is never drawn smaller than this many pixels in radius, nor wider than
 *                `widest` radians (a glow is the eye's own bloom: near the lens it stays a point)
 *   hook         the J of a flash: how far the firefly dips forward and climbs (metres)
 *   trail        dots of the J left hanging on the richer tiers, their light, size and fade
 *   floodGain    how much brighter every firefly burns when the moonlight floods (the Queen)
 */
export const FIREFLY = Object.freeze({
    peak: 5.0,
    ember: 0.16,
    glow: Object.freeze([0.085, 0.15]),
    core: 0.013,
    coreLeast: 0.85,
    halo: 0.3,
    least: 2.5,
    widest: 0.017,
    hook: Object.freeze([0.2, 0.28]),
    trailGain: 0.34,
    trailRadius: 0.026,
    trailFade: 0.5,
    floodGain: 0.6,
});

/**
 * The luna moths.
 *   span         half the wingspan (metres; twice life, so a moth reads beside the card at four metres)
 *   least        the half-span never shrinks under this many pixels
 *   orbit        radius of the loop round the lamp, least..most; `speed` its angular rate (rad/s)
 *   flap         wing beats a second, least..most
 *   roam         seconds between the long loops out into the open air, least..most
 *   picks        which lanterns (nearest first) the moths are given, in turn: the near ones most
 */
export const MOTH = Object.freeze({
    span: Object.freeze([0.12, 0.155]),
    least: 4.0,
    orbit: Object.freeze([0.36, 0.7]),
    speed: Object.freeze([1.2, 2.1]),
    flap: Object.freeze([5.0, 7.5]),
    roam: Object.freeze([20, 38]),
    picks: Object.freeze([0, 1, 0, 1, 2, 3, 0, 1, 2, 3, 4, 5, 0, 1, 2, 3]),
});

/**
 * The motes.
 *   box          the air they fill: |x|, y from..to, z near..far
 *   pixels       the spark's radius on screen, least..most
 *   gain         the light of a mote in a beam, looking at the moon through it
 *   forward      the forward-scattering lobe (Henyey–Greenstein g) of fine dust
 *   glinting     the share that are turning flakes (the rest are steady pollen)
 */
export const MOTE = Object.freeze({
    box: Object.freeze({
        x: 6.5, from: 0.3, to: 9.0, near: 3.0, far: -35.0,
    }),
    pixels: Object.freeze([0.85, 1.35]),
    gain: 9.0,
    forward: 0.62,
    glinting: 0.42,
});

/**
 * The dew.
 *   gravity      m/s²; drops fall against drag toward `terminal` (m/s, least..most), the shake
 *                giving each a start of `kick` m/s (least..most)
 *   glass        the curtain's share shaken from the vault's purlins (the rest from the palms'
 *                fronds, the baskets and the vines over the beds, lower down)
 *   shutter      seconds of motion a streak shows (a 1/60 shutter: short glints, not rain)
 *   least        a streak is never shorter than this many pixels, `width` (half-width) never
 *                thinner than `thin` pixels
 *   shake        seconds over which a hard drop shakes the drops loose, nearest the card first
 *   splash       seconds a drop's burst lasts where it lands
 *   drips        resting drips: their share of the curtain's pool (at least `fewest`) and the
 *                seconds between one drip's falls, least..most
 *   most         the most a curtain's strength (U.dew.y) can reach: past 1 every drop is out and
 *                each glitters brighter (rapid hard drops shake a heavier rain loose)
 */
export const DEW = Object.freeze({
    gravity: 9.81,
    terminal: Object.freeze([7.5, 11.0]),
    kick: Object.freeze([0.4, 2.2]),
    glass: 0.45,
    shutter: 0.016,
    least: 1.6,
    width: 0.0016,
    thin: 0.8,
    shake: 0.3,
    splash: 0.16,
    drips: 0.06,
    fewest: 10,
    dripEvery: Object.freeze([6.5, 15.0]),
    most: 1.8,
    moonLight: 0.35,
    moonGlint: 4.0,
    lanternGlint: 2.0,
});

/**
 * The twist's turn of the air: an elliptical vortex about the vertical axis through
 * (turn.z, turn.w), `reach` metres across and down the nave, strongest at its heart (falloff),
 * lifting what it carries a little.
 */
export const TURN = Object.freeze({
    reachX: 6.5,
    reachZ: 14.0,
    falloff: 1.5,
    lift: 0.45,
    wall: 6.7,
});

// ── The flash: one formula, two arithmetics ─────────────────────────────────────────────────

/** Plain numbers: the CPU twin the tests hold against fireflyFlash(). */
export const JS_MATH = Object.freeze({
    add: (a, b) => a + b,
    sub: (a, b) => a - b,
    mul: (a, b) => a * b,
    div: (a, b) => a / b,
    max: (a, b) => Math.max(a, b),
    fract: (x) => x - Math.floor(x),
    sin: Math.sin,
    smooth: (e0, e1, x) => smooth(e0, e1, x),
    below: (x, edge, a, b) => (x < edge ? a : b),
    mix: (a, b, w) => lerp(a, b, w),
});

const node = (v) => (typeof v === 'number' ? float(v) : v);

/** TSL nodes: the shader's arithmetic, the same formula. */
export const TSL_MATH = Object.freeze({
    add: (a, b) => node(a).add(b),
    sub: (a, b) => node(a).sub(b),
    mul: (a, b) => node(a).mul(b),
    div: (a, b) => node(a).div(b),
    max: (a, b) => max(node(a), node(b)),
    fract: (x) => fract(node(x)),
    sin: (x) => sin(node(x)),
    smooth: (e0, e1, x) => smoothstep(e0, e1, node(x)),
    below: (x, edge, a, b) => select(node(x).lessThan(edge), node(a), node(b)),
    mix: (a, b, w) => mix(node(a), node(b), node(w)),
});

/** One flash: sin² over the first FLASH.width of the period, dark for the rest. */
function pulseWith(m, f) {
    const x = m.div(f, FLASH.width);
    const s = m.sin(m.mul(x, Math.PI));
    return m.below(x, 1, m.mul(s, s), 0);
}

/**
 * fireflyFlash() (moonlit-greenhouse-core.js) in the arithmetic `m`: a firefly's light at `t`
 * (0..1) for its rhythm `seed`, at `z` down the house, with the swarm in step by `sync`. Also
 * hands back what the flight is drawn from: each rhythm's phase (0..1 through its period), the
 * firefly's own period, and the weight of the shared beat.
 */
export function flashWith(m, t, seed, z, sync) {
    const own = m.add(1.4, m.mul(seed, 1.6));
    const fOwn = m.fract(m.add(m.div(t, own), m.mul(seed, 7.13)));
    const lag = m.mul(m.mul(FLASH.lag, m.sub(1, m.smooth(0.7, 1, sync))), m.max(0, m.mul(z, -1)));
    const fSync = m.fract(m.div(m.sub(t, lag), FLASH.beat));
    const w = m.smooth(0.15, 0.85, sync);
    return {
        flash: m.mix(pulseWith(m, fOwn), pulseWith(m, fSync), w), fOwn, fSync, own, w,
    };
}

// ── Shared ──────────────────────────────────────────────────────────────────────────────────

/**
 * A quad (corners at ±1, wound to face +z) for `count` instances, its per-instance data in one
 * static interleaved buffer of vec4s exposed under `names` (WebGPU binds at most eight vertex
 * buffers; this is two).
 */
export function airQuads(count, data, names) {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([
        -1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0,
    ], 3));
    const stride = names.length * 4;
    const buffer = new THREE.InstancedInterleavedBuffer(data, stride, 1);
    names.forEach((name, k) => {
        geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, 4, k * 4));
    });
    geometry.instanceCount = count;
    return geometry;
}

/** An additive light: adds its rgb, leaves the target's alpha alone. */
function lightMaterial(name) {
    const material = new THREE.MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: THREE.AdditiveBlending,
        premultipliedAlpha: true,
        side: THREE.DoubleSide,
        // One pass with no culling: a double-sided transparent material is otherwise drawn
        // twice (back faces, then front), and these quads face the eye anyway.
        forceSinglePass: true,
        fog: false,
    });
    material.name = name;
    material.colorNode = vec4(0.0, 0.0, 0.0, 1.0);
    return material;
}

function airPart(mesh, extra = {}) {
    return {
        mesh,
        ...extra,
        dispose() {
            mesh.removeFromParent();
            mesh.geometry.dispose();
            mesh.material.dispose();
        },
    };
}

function airMesh(geometry, material, name, order) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    return mesh;
}

/**
 * The twist's turn of the air at a point: the vortex about the vertical axis through
 * (turn.z, turn.w), measured in an ellipse stretched down the nave so what it carries keeps
 * inside the house. A point goes round by turn.x (the turn's angle so far) as far as the vortex
 * holds it (its strength turn.y, falling off from the heart), so mid-turn the air wheels and as
 * the turn dies everything slides back home; it rises a little while it is carried.
 */
function turnOfTheAir(p, U) {
    const reach = vec2(TURN.reachX, TURN.reachZ);
    const rel = p.xz.sub(U.turn.zw).div(reach);
    const held = exp(dot(rel, rel).mul(-TURN.falloff)).mul(U.turn.y);
    const c = cos(U.turn.x);
    const s = sin(U.turn.x);
    const turned = vec2(rel.x.mul(c).sub(rel.y.mul(s)), rel.x.mul(s).add(rel.y.mul(c)));
    const xz = mix(rel, turned, held).mul(reach).add(U.turn.zw);
    return vec3(clamp(xz.x, -TURN.wall, TURN.wall), p.y.add(held.mul(TURN.lift)), xz.y);
}

/**
 * turnOfTheAir's twin on the CPU, for what the world moves itself (the pollen, the cleared rows'
 * fireflies): (x, y, z) carried by the turn (U.turn's value), written into `out`.
 */
export function turnOfTheAirAt(x, y, z, turn, out) {
    const rx = (x - turn.z) / TURN.reachX;
    const rz = (z - turn.w) / TURN.reachZ;
    const held = Math.exp(-(rx * rx + rz * rz) * TURN.falloff) * turn.y;
    const c = Math.cos(turn.x);
    const s = Math.sin(turn.x);
    const tx = rx * c - rz * s;
    const tz = rx * s + rz * c;
    out.x = Math.min(TURN.wall, Math.max(-TURN.wall, (rx + (tx - rx) * held) * TURN.reachX + turn.z));
    out.y = y + held * TURN.lift;
    out.z = (rz + (tz - rz) * held) * TURN.reachZ + turn.w;
    return out;
}

/** Where a falling drop meets the garden: the canal's water, the path, or a bed's soil (groundAt). */
function groundUnder(x, z) {
    const ax = abs(x);
    const canal = ax.lessThan(FLOOR.canal.half).and(z.lessThan(FLOOR.canal.head)).and(z.greaterThan(FLOOR.canal.end));
    const dry = select(ax.lessThan(FLOOR.path.outer), float(0.0), float(FLOOR.bed.soil));
    return select(canal, float(FLOOR.canal.water), dry);
}

/** The vault's inner height over x (vaultHeightAt). */
function vaultOver(x) {
    const dx = min(abs(x), HOUSE.halfSpan).add(ARC.offset);
    return sqrt(max(float(ARC.radius * ARC.radius).sub(dx.mul(dx)), 0.0)).add(HOUSE.spring);
}

// ── Fireflies ───────────────────────────────────────────────────────────────────────────────

/** Dots of a flash's J left hanging per firefly (0: no trails on this tier). */
export function trailDotsFor(tier) {
    if (tier.fireflies >= 300) return 6;
    if (tier.fireflies >= 200) return 5;
    return 0;
}

/**
 * The swarm, as instance data (12 floats an instance: aFlyA, aFlyB, aFlyC):
 *   aFlyA  home (x, y, z) and the share of the swarm it belongs to (out while swarm > it)
 *   aFlyB  rhythm seed, phase seed, glow size (×FIREFLY.glow), trail dot (0 the firefly itself, 1..dots)
 *   aFlyC  wander rates across, along and up the house (rad/s), and its reach (metres)
 * Homes: round the beds, along the bed fronts and the paths' edges, low over the canal and up
 * among the crowns; denser near the eye (what is far is mostly behind the card, and the canal
 * shows only near the landing, under it).
 */
export function fireflyPlan(tier, seed = 1861) {
    const rand = mulberry32((seed * 7919) ^ 0xf1ef1e);
    const count = Math.max(1, tier.fireflies | 0);
    const dots = trailDotsFor(tier);
    const homes = [];
    for (let i = 0; i < count; i += 1) {
        const side = rand() < 0.5 ? -1 : 1;
        const reach = lerp(0.35, 1.0, rand());
        const pick = rand();
        let x;
        let y;
        let z;
        if (pick < 0.4) {
            // Over the beds, among the ferns and the bananas.
            x = side * Math.min(lerp(3.9, 6.3, rand()), 6.45 - reach);
            y = lerp(0.8, 2.7, rand() ** 1.3);
            z = lerp(1.8, -32, rand() ** 1.9);
        } else if (pick < 0.6) {
            // Along the bed fronts and the paths' edges.
            x = side * lerp(2.7, 4.1, rand());
            y = lerp(0.6, 2.2, rand());
            z = lerp(2.0, -26, rand() ** 1.8);
        } else if (pick < 0.76) {
            // Low over the canal, among the reeds and the lilies, most near the landing.
            x = lerp(-2.1, 2.1, rand());
            y = lerp(0.48, 1.0, rand());
            z = lerp(1.5, -16, rand() ** 1.6);
        } else if (pick < 0.86) {
            // Round the landing and the urns at the canal's head: under the card, and on an upright
            // phone the lights of the water's near edge.
            x = lerp(-2.7, 2.7, rand());
            y = lerp(0.45, 1.1, rand());
            z = lerp(2.0, -1.5, rand());
        } else {
            // Up among the crowns and the baskets.
            x = side * Math.min(lerp(2.8, 6.2, rand()), 6.45 - reach);
            y = lerp(2.6, 3.7, rand());
            z = lerp(1.5, -30, rand() ** 1.6);
        }
        homes.push({
            x,
            y,
            z,
            rhythm: rand(),
            phase: rand(),
            size: lerp(0.8, 1.2, rand()),
            wx: lerp(0.12, 0.34, rand()),
            wz: lerp(0.1, 0.3, rand()),
            wy: lerp(0.25, 0.6, rand()),
            reach,
        });
    }
    // The swarm calls them out in turn (a firefly is out while U.swarm is over its share): those
    // the eye sees first, near and beside the card, so a quiet house still has its sparks, and a
    // chain brings out the rest, deep down the house and behind the card, where its wave rolls.
    const seen = (h) => {
        const near = 0.35 + 0.65 * smooth(-30, -4, h.z);
        const aside = Math.abs(h.x) > 2.6 || h.z > 0.5 ? 1 : 0.35;
        return near * aside * lerp(0.55, 1.45, rand());
    };
    homes.map((h) => ({ h, score: seen(h) }))
        .sort((a, b) => b.score - a.score)
        .forEach(({ h }, rank) => {
            h.out = (rank + rand()) / count;
        });
    const instances = count * (1 + dots);
    const data = new Float32Array(instances * 12);
    let at = 0;
    for (let j = 0; j <= dots; j += 1) {
        for (let i = 0; i < count; i += 1) {
            const h = homes[i];
            data.set([h.x, h.y, h.z, h.out, h.rhythm, h.phase, h.size, j, h.wx, h.wz, h.wy, h.reach], at);
            at += 12;
        }
    }
    return {
        count, dots, instances, data, homes,
    };
}

/** The fireflies part. ctx = { tier, U, seed }. */
export function createFireflies({ tier, U, seed = 1861 }) {
    const plan = fireflyPlan(tier, seed);
    const geometry = airQuads(plan.instances, plan.data, ['aFlyA', 'aFlyB', 'aFlyC']);
    const material = lightMaterial('moonlit-greenhouse-fireflies');
    const A = attribute('aFlyA', 'vec4');
    const B = attribute('aFlyB', 'vec4');
    const C = attribute('aFlyC', 'vec4');
    const { night } = U;
    const vLight = varyingProperty('vec3', 'mgFlyLight');
    const vShape = varyingProperty('vec3', 'mgFlyShape');
    const { dots } = plan;

    material.vertexNode = Fn(() => {
        const t = U.time;
        const ph = B.y.mul(TAU).toVar();
        const reach = C.w;
        // The slow wander: two incommensurate waves across and along the house, one up, and the
        // quick small bob of a beetle's flight.
        const wander = (tau) => {
            const x = A.x.add(reach.mul(
                sin(tau.mul(C.x).add(ph)).mul(0.7).add(sin(tau.mul(C.x.mul(2.3)).add(ph.mul(2.7))).mul(0.3)),
            ));
            const z = A.z.add(reach.mul(1.4).mul(
                sin(tau.mul(C.y).add(ph.mul(1.9))).mul(0.7).add(sin(tau.mul(C.y.mul(1.7)).add(ph.mul(3.3))).mul(0.3)),
            ));
            const y = A.y.add(reach.mul(0.3).mul(sin(tau.mul(C.z).add(ph.mul(4.1)))))
                .add(sin(tau.mul(6.3).add(ph.mul(5.0))).mul(0.022));
            return vec3(clamp(x, -6.45, 6.45), max(y, 0.32), z);
        };
        // The J of a flash: forward and a touch down as the lantern lights, hooking up as it burns;
        // after it the firefly drifts back down to its wander over the dark rest of the period.
        const hook = (f) => {
            const s = clamp(f.div(FLASH.width * 1.15), 0.0, 1.0);
            const a = s.mul(Math.PI / 2);
            const settle = float(1.0).sub(smoothstep(FLASH.width * 1.15, 1.0, f));
            return vec2(sin(a), float(1.0).sub(cos(a)).sub(sin(a.mul(2.0)).mul(0.15))).mul(settle);
        };
        const heading = vec2(cos(ph.mul(3.7)), sin(ph.mul(3.7)));
        const flight = (tau) => {
            const home = wander(tau).toVar();
            const fl = flashWith(TSL_MATH, tau, B.x, home.z, U.sync);
            const j = mix(hook(fl.fOwn), hook(fl.fSync), fl.w);
            const along = heading.mul(j.x.mul(FIREFLY.hook[0]));
            return { p: home.add(vec3(along.x, j.y.mul(FIREFLY.hook[1]), along.y)), flash: fl.flash, fl };
        };

        const now = flight(t);
        const out = smoothstep(0.0, 0.04, U.swarm.sub(A.w));
        const live = out.mul(float(1.0).sub(U.hush)).toVar();
        // The firefly itself: an ember breathing between flashes, the flash (or the flood, when
        // every one burns at once), its glow swelling with it.
        const glowNow = max(now.flash.mul(U.cueLight), U.flood);
        const breathe = sin(t.mul(0.7).add(ph.mul(5.0))).mul(0.35).add(0.65);
        const flyLevel = breathe.mul(FIREFLY.ember).add(glowNow).mul(FIREFLY.peak)
            .mul(U.flood.mul(FIREFLY.floodGain).add(1.0));
        const flyReach = B.z.mul(glowNow.mul(FIREFLY.glow[1]).add(FIREFLY.glow[0]));
        const level = flyLevel.toVar();
        const reachW = flyReach.toVar();
        const halo = float(FIREFLY.halo).toVar();
        const where = now.p.toVar();
        if (dots > 0) {
            // A trail's dot: the firefly where it was at a moment of its latest flash (of the rhythm
            // it mostly keeps), lit as it was then, fading as time goes on and gone before the next.
            const dotIndex = B.w;
            const useBeat = now.fl.w.greaterThan(0.5);
            const period = select(useBeat, float(FLASH.beat), now.fl.own);
            const phase = select(useBeat, now.fl.fSync, now.fl.fOwn);
            const began = t.sub(phase.mul(period));
            const tau = began.add(dotIndex.sub(0.5).div(dots).mul(FLASH.width).mul(period));
            const then = flight(tau);
            const since = t.sub(tau);
            const kept = select(since.greaterThan(0.0), float(1.0), float(0.0))
                .mul(exp(max(since, 0.0).mul(-1.0 / FIREFLY.trailFade)))
                .mul(float(1.0).sub(smoothstep(0.72, 0.97, phase)));
            const dotLevel = then.flash.mul(kept).mul(U.cueLight).mul(FIREFLY.peak * FIREFLY.trailGain).toVar();
            const isDot = dotIndex.greaterThan(0.5);
            level.assign(select(isDot, dotLevel, flyLevel));
            reachW.assign(select(isDot, float(FIREFLY.trailRadius), flyReach));
            halo.assign(select(isDot, float(0.0), float(FIREFLY.halo)));
            where.assign(select(isDot, then.p, now.p));
        }
        const p = turnOfTheAir(where, U);
        const view = cameraViewMatrix.mul(vec4(p, 1.0)).toVar();
        const depth = max(view.z.negate(), 0.05);
        const perPixel = depth.mul(U.pixelAngle);
        // Never under a couple of pixels, the core never under one; what a floor spreads over more
        // pixels is paid back in light.
        const lit = level.mul(live).mul(U.swarmGain);
        const shown = lit.greaterThan(0.002);
        const px = min(reachW, depth.mul(FIREFLY.widest)).div(perPixel);
        const pxDrawn = select(shown, max(px, FIREFLY.least), float(0.0));
        const spread = px.div(max(pxDrawn, 1e-3));
        const corePx = float(FIREFLY.core).div(perPixel);
        const coreDrawn = max(corePx, FIREFLY.coreLeast);
        const coreQ = coreDrawn.div(max(pxDrawn, 1e-3));
        const corePaid = clamp(corePx.div(coreDrawn), 0.5, 1.0);
        // Cool fen sparks close to the water, honey-gold as they rise among the lamps.
        const gold = smoothstep(1.4, 4.1, where.y).mul(0.68);
        const nearWater = float(1).sub(smoothstep(0.45, 1.55, where.y));
        const reflection = mix(night.firefly, night.glow, nearWater.mul(0.39));
        vLight.assign(mix(reflection, night.lantern, gold).mul(lit));
        vShape.assign(vec3(
            float(1.0).div(max(coreQ.mul(coreQ), 1e-3)),
            halo.mul(clamp(spread.mul(spread), 0.3, 1.0)),
            corePaid.mul(corePaid),
        ));
        const at = view.xy.add(positionGeometry.xy.mul(pxDrawn.mul(perPixel)));
        return cameraProjectionMatrix.mul(vec4(at, view.z, 1.0));
    })();

    material.outputNode = Fn(() => {
        const q = positionGeometry.xy;
        const r2 = dot(q, q);
        const core = exp(r2.mul(vShape.x).negate()).mul(vShape.z);
        const glow = exp(r2.mul(-4.5)).mul(0.45).add(exp(r2.mul(-14.0)).mul(0.55)).mul(vShape.y);
        const edge = float(1.0).sub(smoothstep(0.6, 1.0, r2));
        // The core burns whiter than the glow (a hot point in a green-gold bloom).
        const hot = mix(vLight, vec3(mgMax3(vLight)).mul(vec3(1.0, 1.0, 0.82)), 0.45);
        return vec4(hot.mul(core).add(vLight.mul(glow)).mul(edge), 0.0);
    })();

    const mesh = airMesh(geometry, material, 'moonlit-greenhouse-fireflies', 64);
    return airPart(mesh, { count: plan.count, dots: plan.dots, instances: plan.instances });
}

// ── Moths ───────────────────────────────────────────────────────────────────────────────────

/**
 * The moths, as instance data (two instances a moth, one a wing; 12 floats: aMothA, aMothB, aMothC):
 *   aMothA  the flame of its lantern (x, y, z) and the wing's side (−1 left, +1 right)
 *   aMothB  orbit radius, angular rate (signed), phase seed, half-span
 *   aMothC  wing beats a second, seconds between roams, roam phase, a tint seed
 * Lanterns are taken nearest first (the plan's lanterns sorted by z descending), the near pair
 * most often: those are the moths the eye sees beside the card.
 */
export function mothPlan(tier, plan, seed = 1861) {
    const rand = mulberry32((seed * 104729) ^ 0x10a3);
    const count = Math.max(1, tier.moths | 0);
    const lamps = [...(plan?.lanterns || [])].sort((a, b) => b.z - a.z);
    if (!lamps.length) lamps.push({ x: -3.15, y: 3.7, z: -0.05 });
    const data = new Float32Array(count * 2 * 12);
    const moths = [];
    for (let i = 0; i < count; i += 1) {
        const lamp = lamps[MOTH.picks[i % MOTH.picks.length] % lamps.length];
        // The world lights the house from the flame, under the lantern's plan point.
        const flame = [lamp.x, lamp.y - LANTERN_FLAME_DROP, lamp.z];
        const moth = {
            flame,
            orbit: lerp(MOTH.orbit[0], MOTH.orbit[1], rand()),
            rate: lerp(MOTH.speed[0], MOTH.speed[1], rand()) * (rand() < 0.5 ? -1 : 1),
            phase: rand(),
            span: lerp(MOTH.span[0], MOTH.span[1], rand()),
            flap: lerp(MOTH.flap[0], MOTH.flap[1], rand()),
            roam: lerp(MOTH.roam[0], MOTH.roam[1], rand()),
            roamPhase: rand(),
            tint: rand(),
        };
        moths.push(moth);
        [-1, 1].forEach((side, k) => {
            data.set([
                ...flame, side, moth.orbit, moth.rate, moth.phase, moth.span,
                moth.flap, moth.roam, moth.roamPhase, moth.tint,
            ], (i * 2 + k) * 12);
        });
    }
    return {
        count, instances: count * 2, data, moths,
    };
}

/** A smooth union of two distances (k metres of blend, in wing units). */
const smin = (a, b, k) => {
    const h = clamp(float(0.5).add(b.sub(a).mul(0.5 / k)), 0.0, 1.0);
    return mix(b, a, h).sub(h.mul(float(1.0).sub(h)).mul(k));
};

/** Distance (roughly, in units of the half-span) to an ellipse at `c`, semi-axes `r`, turned `turn` rad. */
function ellipse(q, c, r, turn) {
    const d = q.sub(vec2(...c));
    const cs = Math.cos(turn);
    const sn = Math.sin(turn);
    const e = vec2(d.x.mul(cs).add(d.y.mul(sn)), d.y.mul(cs).sub(d.x.mul(sn))).div(vec2(...r));
    return { d: length(e).sub(1.0).mul(Math.min(r[0], r[1])), e };
}

/** Distance to a tapering capsule from a to b (radii ra, rb), and how far along it the nearest point is. */
function taper(q, a, b, ra, rb) {
    const pa = q.sub(vec2(...a));
    const ba = vec2(b[0] - a[0], b[1] - a[1]);
    const h = clamp(dot(pa, ba).div(ba[0] * ba[0] + ba[1] * ba[1] || 1), 0.0, 1.0);
    return { d: length(pa.sub(ba.mul(h))).sub(mix(float(ra), float(rb), h)), h };
}

/** The moths part. ctx = { tier, U, plan, seed }. */
export function createMoths({
    tier, U, plan, seed = 1861,
}) {
    const mp = mothPlan(tier, plan, seed);
    const geometry = airQuads(mp.instances, mp.data, ['aMothA', 'aMothB', 'aMothC']);
    const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false });
    material.name = 'moonlit-greenhouse-moths';
    material.alphaTest = 0.5;
    const A = attribute('aMothA', 'vec4');
    const B = attribute('aMothB', 'vec4');
    const C = attribute('aMothC', 'vec4');
    const { night } = U;
    const vP = varyingProperty('vec3', 'mgMothP');
    const vN = varyingProperty('vec3', 'mgMothN');
    const vWing = varyingProperty('vec2', 'mgMothWing');

    material.vertexNode = Fn(() => {
        const t = U.time;
        const ph = B.z.mul(TAU).toVar();
        const lamp = A.xyz;
        const awaySide = select(A.x.lessThan(0.0), float(1.0), float(-1.0));
        // The lazy loop round the lamp, its radius breathing, now and then a dart at the glass;
        // the flutter of a big soft moth; every so often a long loop out over the bed and back.
        const path = (tau) => {
            const angle = tau.mul(B.y).add(ph);
            const dart = smoothstep(0.86, 1.0, sin(tau.mul(0.23).add(ph.mul(1.7))));
            const breath = sin(tau.mul(0.41).add(ph.mul(2.3))).mul(0.22).add(1.0);
            const r = B.x.mul(breath).mul(float(1.0).sub(dart.mul(0.5)));
            const orbit = vec3(
                cos(angle).mul(r),
                sin(tau.mul(1.1).add(ph.mul(3.1))).mul(0.16).add(sin(tau.mul(2.7).add(ph)).mul(0.07)).sub(0.02),
                sin(angle).mul(r).mul(0.85),
            );
            const flutter = vec3(
                sin(tau.mul(5.3).add(ph.mul(4.0))),
                sin(tau.mul(6.1).add(ph.mul(5.0))).mul(0.8),
                sin(tau.mul(4.7).add(ph.mul(6.0))),
            ).mul(0.032);
            const u = fract(tau.div(C.y).add(C.z));
            const v = smoothstep(0.0, 1.0, clamp(u.div(0.3), 0.0, 1.0));
            const lobe = sin(v.mul(Math.PI));
            const roam = vec3(
                awaySide.mul(lobe.mul(lobe).mul(U.weather.w.mul(0.75).add(0.55))),
                lobe.mul(lobe).mul(1.1).add(sin(v.mul(TAU)).mul(0.35)),
                sin(v.mul(TAU)).mul(-3.2),
            );
            // The new light at a level change draws moths out from under the eaves.
            // Each visits the aisle at a different moment, then banks back to its flame.
            const visit = clamp(tau.sub(U.aisleCues.w).sub(B.z.mul(1.8)).div(5.8), 0, 1);
            const visitLift = sin(visit.mul(Math.PI)).pow2().mul(U.weather.w.mul(0.65).add(0.35));
            const sortie = vec3(awaySide.mul(1.46), 0.72, sin(visit.mul(TAU)).mul(1.62)).mul(visitLift);
            return lamp.add(orbit).add(flutter).add(roam).add(sortie);
        };
        const body = turnOfTheAir(path(t), U).toVar();
        const ahead = turnOfTheAir(path(t.add(0.035)), U);
        const behind = turnOfTheAir(path(t.sub(0.035)), U);
        const run = ahead.sub(behind);
        const level = vec3(run.x, run.y.mul(0.5), run.z);
        // The body points where it flies, nose a little up as a moth flies.
        const forward = normalize(select(length(level).greaterThan(1e-5), level, vec3(0.0, 0.0, -1.0))
            .add(vec3(0.0, length(level).mul(0.3), 0.0))).toVar();
        // The dorsal light response: a moth keeps its back to the brightest light it sees, which
        // near a lamp tilts it over toward the flame (and is why it circles); out in the open air
        // it flies level under the sky.
        const toLamp = lamp.sub(body);
        const bank = float(1.0).sub(smoothstep(0.6, 2.2, length(toLamp))).mul(0.8);
        const wantUp = normalize(mix(vec3(0.0, 1.0, 0.0), toLamp.div(max(length(toLamp), 1e-3)), bank));
        const side = normalize(forward.cross(wantUp).add(vec3(1e-5, 0.0, 1e-5))).toVar();
        const up = normalize(side.cross(forward)).toVar();
        // The beat: an upstroke to near upright and down past level; now and then a glide on
        // wings held open.
        const glide = smoothstep(-0.35, 0.35, sin(t.mul(0.7).add(ph.mul(2.0))));
        const beat = sin(t.mul(C.x.mul(TAU)).add(ph.mul(9.0)));
        const lift = beat.mul(glide.mul(0.62).add(0.12)).add(0.38);
        const wing = side.mul(A.w).mul(cos(lift)).add(up.mul(sin(lift))).toVar();
        const view = cameraViewMatrix.mul(vec4(body, 1.0));
        const depth = max(view.z.negate(), 0.05);
        const span = max(B.w, depth.mul(U.pixelAngle).mul(MOTH.least));
        const g = positionGeometry.xy;
        const a = mix(float(-0.07), float(1.0), g.x.mul(0.5).add(0.5));
        const b = mix(float(-0.98), float(0.36), g.y.mul(0.5).add(0.5));
        const p = body.add(forward.mul(b.mul(span))).add(wing.mul(a.mul(span)));
        vP.assign(p);
        // The quad's own facing (its corners wind about wing × forward); the fragment turns it to the eye.
        vN.assign(normalize(wing.cross(forward)));
        vWing.assign(vec2(a, b));
        return cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(p, 1.0)));
    })();

    material.colorNode = Fn(() => {
        const q = vWing;
        // ── The wing's outline: the forewing, the round hindwing and its long tail, the body.
        const fore = ellipse(q, [0.47, 0.07], [0.52, 0.19], 0.12);
        const hind = ellipse(q, [0.29, -0.21], [0.31, 0.22], -0.35);
        const tailA = taper(q, [0.3, -0.33], [0.37, -0.66], 0.075, 0.042);
        const tailB = taper(q, [0.37, -0.66], [0.47, -0.95], 0.042, 0.03);
        const spoon = length(q.sub(vec2(0.465, -0.93))).sub(0.042);
        const bodyE = ellipse(q, [0.0, -0.1], [0.055, 0.3], 0.0);
        const tail = min(min(tailA.d, tailB.d), spoon);
        const wingD = smin(smin(fore.d, hind.d, 0.05), tail, 0.035);
        const d = min(wingD, bodyE.d);
        const aa = max(fwidth(d), 1e-4);
        const alpha = float(1.0).sub(smoothstep(aa.negate(), aa, d));
        // ── The colouring: a pale lime-mint, paler and furred at the base, a maroon leading edge,
        // a yellow-pink outer margin, eye-spots ringed dark round an ochre with a clear window.
        const pale = vec3(0.62, 0.76, 0.6);
        const green = mix(vec3(0.34, 0.7, 0.44), vec3(0.42, 0.72, 0.36), C.w);
        const base = mix(pale, green, smoothstep(0.05, 0.45, length(q.sub(vec2(0.0, -0.08)))));
        const costa = smoothstep(0.66, 0.8, fore.e.y).mul(float(1.0).sub(smoothstep(0.82, 0.98, fore.e.x)))
            .mul(float(1.0).sub(smoothstep(-0.01, 0.01, fore.d)));
        const margin = smoothstep(-0.035, -0.012, wingD).mul(smoothstep(0.25, 0.45, q.x));
        const spotAt = (c, r) => {
            const s = length(q.sub(vec2(...c)).div(vec2(1.0, 1.25)));
            const rim = float(1.0).sub(smoothstep(0.006, 0.012, abs(s.sub(r))));
            const inner = float(1.0).sub(smoothstep(r - 0.014, r - 0.006, s));
            const pane = length(q.sub(vec2(c[0] + 0.012, c[1] + 0.012)));
            const window = float(1.0).sub(smoothstep(r * 0.32, r * 0.42, pane));
            return { rim, inner, window };
        };
        const s1 = spotAt([0.42, 0.09], 0.048);
        const s2 = spotAt([0.3, -0.25], 0.054);
        const rim = max(s1.rim, s2.rim);
        const inner = max(s1.inner, s2.inner);
        const window = max(s1.window, s2.window);
        const isBody = float(1.0).sub(smoothstep(-0.004, 0.004, bodyE.d));
        const albedo = base.toVar();
        albedo.assign(mix(albedo, vec3(0.66, 0.5, 0.26), margin.mul(0.7)));
        albedo.assign(mix(albedo, vec3(0.24, 0.07, 0.11), costa));
        albedo.assign(mix(albedo, vec3(0.62, 0.5, 0.16), inner));
        albedo.assign(mix(albedo, vec3(0.8, 0.78, 0.6), window.mul(0.6)));
        albedo.assign(mix(albedo, vec3(0.13, 0.03, 0.05), rim));
        albedo.assign(mix(albedo, vec3(0.78, 0.8, 0.72), isBody));
        // How much light passes through: the thin membrane, the eye-spot's clear window, little
        // through the scaled edges and the body.
        const transmit = mix(float(0.7), float(0.15), max(max(costa, rim), isBody)).add(window.mul(0.45));
        // ── Light: the house's own (the moon through the glazing, the lanterns, the blooms), the
        // moth's lamp glowing through its wings when the lamp is behind them, the moon too.
        const p = vP;
        const v = normalize(p.sub(cameraPosition)).toVar();
        const nG = normalize(vN);
        const n = select(frontFacing, nG, nG.negate());
        const foot = max(fwidth(p.x), max(fwidth(p.y), fwidth(p.z))).add(0.002);
        const vis = mgMoonVis(p, U, foot).toVar();
        const lit = mgSurface(p, n, albedo, U, { soft: foot, vis, view: v });
        // The moth's own flame, near enough that its light falls off as the inverse square: the
        // side that faces it is lit, the other glows through the membrane in the wing's colour.
        const toLamp = A.xyz.sub(p);
        const near = length(toLamp);
        const nl = dot(n, toLamp.div(max(near, 1e-3)));
        const flame = night.lantern.mul(U.lanternGain).mul(float(0.08).div(near.mul(near).add(0.015)));
        const lamp = flame.mul(albedo.mul(max(nl, 0.0)).mul(0.8)
            .add(mix(albedo.mul(1.6), vec3(0.9), 0.2).mul(transmit).mul(max(nl.negate(), 0.0)).mul(0.55)));
        const through = clamp(dot(v, U.moon), 0.0, 1.0);
        const glowMoon = night.moonlight.mul(U.moonLight).mul(vis).mul(through.mul(through)).mul(0.36)
            .mul(transmit)
            .mul(albedo);
        const velvet = mix(vec3(0.23, 0.38, 0.30), vec3(0.47, 0.27, 0.40), C.w);
        return vec4(lit.add(lamp).add(glowMoon).add(velvet.mul(transmit).mul(0.12)), alpha);
    })();

    const mesh = airMesh(geometry, material, 'moonlit-greenhouse-moths', 7);
    return airPart(mesh, { count: mp.count, instances: mp.instances });
}

// ── Motes ───────────────────────────────────────────────────────────────────────────────────

/**
 * The motes, as instance data (8 floats: aMoteA, aMoteB):
 *   aMoteA  where it starts (x, y, z) and a phase seed
 *   aMoteB  its slow rise (m/s; most sink), its wander's reach, its size (pixels), 1 a glinting flake
 */
export function motePlan(tier, seed = 1861) {
    const rand = mulberry32((seed * 15485863) ^ 0xd057);
    const count = Math.max(1, tier.motes | 0);
    const { box } = MOTE;
    const data = new Float32Array(count * 8);
    for (let i = 0; i < count; i += 1) {
        data.set([
            lerp(-box.x, box.x, rand()),
            lerp(box.from, box.to, rand()),
            lerp(box.near, box.far, rand() ** 1.2),
            rand(),
            lerp(-0.035, 0.018, rand()),
            lerp(0.2, 0.7, rand()),
            lerp(MOTE.pixels[0], MOTE.pixels[1], rand()),
            rand() < MOTE.glinting ? 1 : 0,
        ], i * 8);
    }
    return { count, data };
}

/** The motes part. ctx = { tier, U, seed }. */
export function createMotes({ tier, U, seed = 1861 }) {
    const mp = motePlan(tier, seed);
    const geometry = airQuads(mp.count, mp.data, ['aMoteA', 'aMoteB']);
    const material = lightMaterial('moonlit-greenhouse-motes');
    const A = attribute('aMoteA', 'vec4');
    const B = attribute('aMoteB', 'vec4');
    const { night } = U;
    const { box } = MOTE;
    const vLight = varyingProperty('vec3', 'mgMoteLight');

    material.vertexNode = Fn(() => {
        const t = U.time;
        const ph = A.w.mul(TAU).toVar();
        const height = box.to - box.from;
        // The slow fall (or rise) through the nave, wrapping: it thins out at the ends of its run.
        const run = fract(A.y.sub(box.from).div(height).add(t.mul(B.x).div(height)));
        const fade = smoothstep(0.0, 0.05, run).mul(float(1.0).sub(smoothstep(0.95, 1.0, run)));
        const reach = B.y;
        const drift = vec3(
            sin(t.mul(0.11).add(ph)).mul(0.6).add(sin(t.mul(0.27).add(ph.mul(2.3))).mul(0.4)),
            sin(t.mul(0.19).add(ph.mul(4.3))).mul(0.4),
            sin(t.mul(0.09).add(ph.mul(1.7))).mul(0.6).add(sin(t.mul(0.23).add(ph.mul(3.1))).mul(0.4)),
        ).mul(reach);
        const rest = vec3(A.x, run.mul(height).add(box.from), A.z).add(drift);
        const p = turnOfTheAir(rest, U).toVar();
        // Its light: the moonlight that reaches it, scattered forward toward the eye.
        const vis = mgMoonVis(p, U, float(0.03));
        const toMote = p.sub(cameraPosition);
        const far = length(toMote);
        const c = dot(toMote.div(max(far, 1e-3)), U.moon);
        const g = MOTE.forward;
        const denom = max(float(1 + g * g).sub(c.mul(2 * g)), 1e-3);
        const phase = float(1 - g * g).div(denom.mul(sqrt(denom)));
        // A flake flashes as it turns a face to the moon; pollen burns steadily.
        const turn = sin(t.mul(A.w.mul(2.2).add(0.9)).add(ph.mul(7.0))).mul(0.5).add(0.5);
        const t2 = turn.mul(turn);
        const glint = select(B.w.greaterThan(0.5), t2.mul(t2).mul(t2).mul(2.6).add(0.12), float(0.62));
        const pollen = select(B.w.greaterThan(0.5), vec3(1.0), vec3(1.0, 0.92, 0.74));
        const near = float(1.0).div(far.mul(far).div(140.0).add(1.0));
        const light = night.moonlight.mul(pollen).mul(U.moonLight).mul(vis)
            .mul(phase.mul(0.11).add(0.012))
            .mul(glint)
            .mul(fade)
            .mul(near)
            .mul(MOTE.gain)
            .toVar();
        // A mote in shadow is not drawn at all (most of them, most of the time).
        const shown = mgMax3(light).greaterThan(0.003);
        const view = cameraViewMatrix.mul(vec4(p, 1.0)).toVar();
        const depth = max(view.z.negate(), 0.05);
        const size = select(shown, B.z.mul(depth).mul(U.pixelAngle), float(0.0));
        vLight.assign(light);
        const at = view.xy.add(positionGeometry.xy.mul(size));
        return cameraProjectionMatrix.mul(vec4(at, view.z, 1.0));
    })();

    material.outputNode = Fn(() => {
        const q = positionGeometry.xy;
        const r2 = dot(q, q);
        const spark = exp(r2.mul(-3.2)).mul(float(1.0).sub(smoothstep(0.7, 1.0, r2)));
        return vec4(vLight.mul(spark), 0.0);
    })();

    const mesh = airMesh(geometry, material, 'moonlit-greenhouse-motes', 63);
    return airPart(mesh, { count: mp.count });
}

// ── Dew ─────────────────────────────────────────────────────────────────────────────────────

/** Resting drips the tier keeps beside the curtain's pool. */
export function dripsFor(tier) {
    return Math.max(DEW.fewest, Math.round((tier.dew | 0) * DEW.drips));
}

/**
 * A drop let go at `top` with a downward start of `kick` m/s, falling to `ground` against drag
 * toward its terminal speed `vt`: its height and speed `age` seconds on, and the moment it lands.
 * With s = k·age + a (k = g / vt, a = atanh(kick / vt)): y = top − vt²/g · (ln cosh s − ln cosh a),
 * v = vt · tanh s. The CPU twin of the dew's vertex stage; with DEW.terminal a curtain's drops
 * from the glass reach the floor TIMING.dewFall or so after they are shaken loose (the tests hold
 * it to that).
 */
export function dropFall(top, ground, vt, age = 0, kick = 0) {
    const g = DEW.gravity;
    const k = g / vt;
    const a = Math.atanh(Math.min(kick / vt, 0.95));
    const lnCosh = (x) => x + Math.log1p(Math.exp(-2 * x)) - Math.LN2;
    const lands = (Math.acosh(Math.exp((Math.max(top - ground, 0.05) * k) / vt) * Math.cosh(a)) - a) / k;
    const s = Math.min(k * Math.max(age, 0) + a, 30);
    return { y: top - ((vt * vt) / g) * (lnCosh(s) - lnCosh(a)), speed: vt * Math.tanh(s), lands };
}

/**
 * The dew, as instance data (8 floats: aDewA, aDewB). The curtain first, then the drips:
 *   curtain  aDewA (across 0..1, along 0..1, its share of a curtain, where it hangs: under
 *            DEW.glass a purlin of the vault, over it a frond or a basket over the beds),
 *            aDewB (0, release delay, terminal speed, the shake's kick)
 *   drip     aDewA (x, z, 0, how far below the glass), aDewB (1, seconds between falls, terminal
 *            speed, phase)
 * Each curtain moves its drops by its birth (a hash of it), so no two hard drops shake the same
 * drops; the drips keep their places on the glass.
 */
export function dewPlan(tier, seed = 1861) {
    const rand = mulberry32((seed * 32452843) ^ 0xde3);
    const curtain = Math.max(1, tier.dew | 0);
    const drips = dripsFor(tier);
    const data = new Float32Array((curtain + drips) * 8);
    // Shares of the curtain, stratified then shuffled: a weaker shake looses an even scatter.
    const shares = Array.from({ length: curtain }, (_, i) => (i + rand()) / curtain);
    for (let i = shares.length - 1; i > 0; i -= 1) {
        const j = Math.floor(rand() * (i + 1));
        [shares[i], shares[j]] = [shares[j], shares[i]];
    }
    for (let i = 0; i < curtain; i += 1) {
        data.set([
            rand(), rand(), shares[i], rand(),
            0, rand() * DEW.shake, lerp(DEW.terminal[0], DEW.terminal[1], rand()),
            lerp(DEW.kick[0], DEW.kick[1], rand()),
        ], i * 8);
    }
    const spots = [];
    for (let i = 0; i < drips; i += 1) {
        const side = i % 2 === 0 ? -1 : 1;
        const x = side * lerp(1.4, 6.3, rand());
        const z = lerp(1.5, -18, rand() ** 1.3);
        spots.push({ x, z, top: vaultHeightAt(x) });
        data.set([
            x, z, 0, rand() * 0.15,
            1, lerp(DEW.dripEvery[0], DEW.dripEvery[1], rand()), lerp(DEW.terminal[0], DEW.terminal[1], rand()), rand(),
        ], (curtain + i) * 8);
    }
    return {
        curtain, drips, instances: curtain + drips, data, spots,
    };
}

/**
 * Where a curtain's drop hangs before the shake, for its seeds (u, v, source) and the curtain's
 * hash `hb`: a purlin of the vault over the whole nave, seen above and beside the card down the
 * house; or a frond, a basket or a vine over the beds either side, nearer. Returns
 * { x, z, top, glass }. The CPU twin of the vertex stage's (the tests check every drop starts
 * inside the house and under the glass).
 */
export function curtainDrop(u, v, source, hb) {
    const fu = (u + hb) % 1;
    const fv = (v + hb * 1.73) % 1;
    const glass = source < DEW.glass;
    if (glass) {
        const x = lerp(-6.4, 6.4, fu);
        return {
            x, z: lerp(-4, -24, fv), top: vaultHeightAt(x) - 0.2 - (source / DEW.glass) * 0.5, glass,
        };
    }
    const across = lerp(-1, 1, fu);
    const x = Math.sign(across || 1) * (3.3 + Math.abs(across) * 3.0);
    const lift = (source - DEW.glass) / (1 - DEW.glass);
    return {
        x, z: lerp(1.5, -16, fv), top: Math.min(lerp(2.6, 7.6, lift), vaultHeightAt(x) - 0.3), glass,
    };
}

/** The dew part. ctx = { tier, U, seed }. */
export function createDew({ tier, U, seed = 1861 }) {
    const dp = dewPlan(tier, seed);
    const geometry = airQuads(dp.instances, dp.data, ['aDewA', 'aDewB']);
    const material = lightMaterial('moonlit-greenhouse-dew');
    const A = attribute('aDewA', 'vec4');
    const B = attribute('aDewB', 'vec4');
    const { night } = U;
    const vLight = varyingProperty('vec3', 'mgDewLight');
    const vShape = varyingProperty('vec2', 'mgDewShape');
    const g = DEW.gravity;

    material.vertexNode = Fn(() => {
        const t = U.time;
        const isDrip = B.x.greaterThan(0.5);
        // ── The curtain: the hard drop's birth moves the drops (no two curtains alike); the shake
        // looses those nearest the card first. Twin: curtainDrop().
        const birth = U.dew.x;
        const hb = fract(birth.mul(0.6180339).add(0.37));
        const fu = fract(A.x.add(hb));
        const fv = fract(A.y.add(hb.mul(1.73)));
        const fromGlass = A.w.lessThan(DEW.glass);
        const spread = fu.mul(2.0).sub(1.0);
        const bedX = select(spread.lessThan(0.0), float(-1.0), float(1.0)).mul(abs(spread).mul(3.0).add(3.3));
        const cx = select(fromGlass, fu.mul(12.8).sub(6.4), bedX).toVar();
        const cz = select(fromGlass, fv.mul(-20.0).sub(4.0), fv.mul(-17.5).add(1.5));
        const lift = A.w.sub(DEW.glass).div(1 - DEW.glass);
        const glassTop = vaultOver(cx).sub(0.2).sub(A.w.div(DEW.glass).mul(0.5));
        const leafTop = min(lift.mul(5.0).add(2.6), vaultOver(cx).sub(0.3));
        const cTop = select(fromGlass, glassTop, leafTop);
        const cAge = t.sub(birth).sub(B.y).sub(abs(cx).mul(0.02));
        const cOn = A.z.lessThan(U.dew.y);
        // ── A drip: hangs gathering on the glass, falls on its own beat from its own place.
        const period = B.y;
        const local = fract(t.div(period).add(B.w)).mul(period);
        const x = select(isDrip, A.x, cx).toVar();
        const z = select(isDrip, A.y, cz).toVar();
        const top = select(isDrip, vaultOver(A.x).sub(0.2).sub(A.w), cTop).toVar();
        const ground = groundUnder(x, z);
        const vt = B.z;
        const k = float(g).div(vt);
        // Fall against drag from the shake's kick (dropFall): with s = k·age + a, a = atanh(kick / vt),
        // y = top − vt²/g · (ln cosh s − ln cosh a) and v = vt · tanh s. It lands when ln cosh s
        // reaches the drop's height in those units.
        const kick = select(isDrip, float(0.0), min(B.w.div(vt), 0.95));
        const a = log(kick.add(1.0).div(float(1.0).sub(kick))).mul(0.5);
        const lnCosh = (x0) => x0.add(log(exp(x0.mul(-2.0)).add(1.0))).sub(Math.LN2);
        const coshA = exp(a).add(exp(a.negate())).mul(0.5);
        const height = max(top.sub(ground), 0.05);
        const u = exp(height.mul(k).div(vt)).mul(coshA);
        const lands = log(u.add(sqrt(max(u.mul(u).sub(1.0), 0.0)))).sub(a).div(k);
        const cycle = lands.add(DEW.splash + 0.08);
        const dAge = local.sub(max(period.sub(cycle), 0.0));
        const age = select(isDrip, dAge, cAge).toVar();
        const falling = max(age, 0.0);
        const sArg = min(k.mul(falling).add(a), 30.0);
        const speed = vt.mul(float(1.0).sub(float(2.0).div(exp(sArg.mul(2.0)).add(1.0))));
        const landed = age.greaterThan(lands);
        const since = age.sub(lands);
        const fallY = top.sub(vt.mul(vt).div(g).mul(lnCosh(sArg).sub(lnCosh(a))));
        const head = vec3(x, select(landed, ground.add(0.03), fallY), z).toVar();
        const vel = select(landed, vec3(0.0), vec3(0.0, speed.negate(), 0.0));
        // ── Alive: a curtain's drop from its release until its burst is over; a drip always (it
        // hangs between falls), its burst over just before it gathers again.
        const curtainAlive = cOn.and(age.greaterThanEqual(0.0)).and(since.lessThan(DEW.splash));
        const dripAlive = since.lessThan(DEW.splash);
        const alive = select(isDrip, dripAlive, curtainAlive);
        // ── Its light: the moon through the glazing, refracted forward toward the eye most, and
        // the lanterns it passes; a burst where it lands; a drip gathering glints faintly.
        const toDrop = head.sub(cameraPosition);
        const far = length(toDrop);
        const view = toDrop.div(max(far, 1e-3)).toVar();
        const vis = mgMoonVis(head, U, float(0.02));
        const fw = clamp(dot(view, U.moon), 0.0, 1.0);
        const fw2 = fw.mul(fw);
        const glint = fw2.mul(fw2).mul(fw2).mul(DEW.moonGlint).add(DEW.moonLight);
        const moon = night.moonlight.mul(U.moonLight).mul(vis).mul(glint);
        const lamps = mgLanterns(head, view.negate(), U).mul(DEW.lanternGlint);
        const burst = select(landed, exp(max(since, 0.0).mul(-1.0 / 0.05)).mul(2.4).add(0.3), float(1.0));
        const gather = select(age.lessThan(0.0), smoothstep(-2.5, 0.0, age).mul(0.3), float(1.0));
        // (A curtain's strength runs past 1 when rapid hard drops shake a heavier rain loose: every
        // drop is out, each glitters brighter.)
        const strength = select(isDrip, float(0.75), clamp(U.dew.y, 0.0, DEW.most));
        // Each drop a lens of its own size and wobble: a few flare as they pass, most only gleam.
        const own = fract(A.x.mul(7.31).add(A.y.mul(3.17)));
        const wobble = sin(falling.mul(own.mul(9.0).add(14.0)).add(own.mul(40.0))).mul(0.5).add(0.5);
        const w2 = wobble.mul(wobble);
        const flare = own.mul(own).mul(1.1).add(0.35).add(w2.mul(w2).mul(0.9));
        const light = moon.add(lamps).mul(burst).mul(gather)
            .mul(strength)
            .mul(flare)
            .toVar();
        // ── The streak: the drop's path over the shutter, on screen, at the drop's own depth.
        const hv = cameraViewMatrix.mul(vec4(head, 1.0)).xyz.toVar();
        const tv = cameraViewMatrix.mul(vec4(head.sub(vel.mul(DEW.shutter)), 1.0)).xyz;
        const depth = max(hv.z.negate(), 0.05);
        const sh = hv.xy.div(depth);
        const st = tv.xy.div(max(tv.z.negate(), 0.05));
        const seg = sh.sub(st);
        const segLength = length(seg);
        const dir = select(segLength.greaterThan(1e-7), seg.div(max(segLength, 1e-7)), vec2(0.0, 1.0));
        // Across the streak, turned so (across, along) keeps the quad's winding (it faces the eye).
        const across = vec2(dir.y, dir.x.negate());
        const pa = U.pixelAngle;
        const len = max(segLength, pa.mul(DEW.least));
        const half = select(alive, max(float(DEW.width).div(depth), pa.mul(DEW.thin)), float(0.0));
        const lenDrawn = select(alive, len, float(0.0));
        // Spread over a longer streak, the same light is fainter in each pixel.
        vLight.assign(light.div(len.div(half.mul(10.0).add(1e-6)).add(1.0)));
        vShape.assign(vec2(lenDrawn.div(pa), half.div(pa)));
        const corner = positionGeometry.xy;
        const mid = sh.sub(dir.mul(len.mul(0.5)));
        const s = mid.add(dir.mul(corner.y.mul(lenDrawn.mul(0.5).add(half)))).add(across.mul(corner.x.mul(half)));
        return cameraProjectionMatrix.mul(vec4(s.mul(depth), depth.negate(), 1.0));
    })();

    material.outputNode = Fn(() => {
        const corner = positionGeometry.xy;
        const lenPx = vShape.x;
        const halfPx = max(vShape.y, 1e-3);
        const along = corner.y.mul(lenPx.mul(0.5).add(halfPx));
        const acrossPx = corner.x.mul(halfPx);
        const outside = max(abs(along).sub(lenPx.mul(0.5)), 0.0);
        const d = length(vec2(outside, acrossPx)).div(halfPx);
        const body = exp(d.mul(d).mul(-1.6)).mul(float(1.0).sub(smoothstep(0.75, 1.0, d)));
        // Brightest at the drop itself, the streak fading behind it.
        const toward = clamp(along.div(max(lenPx.mul(0.5), 1e-3)).mul(0.5).add(0.5), 0.0, 1.0);
        return vec4(vLight.mul(body).mul(toward.mul(toward).mul(0.8).add(0.3)), 0.0);
    })();

    const mesh = airMesh(geometry, material, 'moonlit-greenhouse-dew', 65);
    return airPart(mesh, { count: dp.curtain, drips: dp.drips, instances: dp.instances });
}
