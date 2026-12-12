/**
 * Pyrestorm — incandescent matter in flight.
 *
 *  - The jets: the crater's fountain (spatter climbing hundreds of metres and falling back on the
 *    cone) and the fissure's curtain (a line of low fountains), in closed form: every particle
 *    loops its own arc on the clock, so nothing is spawned. The fountain's height is a uniform
 *    that scales each arc's rise (never its period: a chain can raise the fountain without
 *    jolting a single particle's phase).
 *  - The bombs: what events throw (a lock's Strombolian burst, the blast's ring, sparks, the
 *    splashes where bombs land), written once into a ring buffer when thrown and flown on the GPU.
 *  - The motes: embers drifting up from the valley past the eye and ash falling out of the plume.
 *
 * All additive, drawn as streaks along their motion (a 1/30 s exposure) at least a pixel wide,
 * cooling from yellow-white to a dull red as they fly.
 */
import * as THREE from 'three/webgpu';
import {
    Fn,
    attribute,
    cameraProjectionMatrix,
    cameraViewMatrix,
    clamp,
    cos,
    exp,
    float,
    floor,
    fract,
    length,
    max,
    mix,
    normalize,
    positionGeometry,
    sin,
    smoothstep,
    vec2,
    vec3,
    vec4,
    varying,
} from 'three/tsl';
import {
    CRATER, EYE, FISSURE, TAU, mulberry32,
} from './pyrestorm-core.js';
import {
    BLUE_FIRE, noise3, pyBlackbody, pyHash21,
} from './pyrestorm-tsl.js';

const G = 9.81;
/** The crater fountain's ordinary height (m) and the fissure's. */
export const FOUNTAIN_HEIGHT = 860;
export const FISSURE_HEIGHT = 306;
/**
 * The fountains' time-lapsed gravity (m/s²): under the real one a 640 m fountain takes 23 s to
 * rise and fall and its spatter crawls a few pixels a second at fifteen kilometres.
 */
export const JET_G = 52;

/**
 * The fissure's vents along its line (0..1): four of them, no two alike in place, width or
 * strength, over a low curtain that runs the whole line. Static: a particle's time aloft follows it.
 */
const fissureVents = (x) => {
    const at = (centre, wide, gain) => exp(x.sub(centre).div(wide).mul(x.sub(centre).div(wide)).negate()).mul(gain);
    return max(max(at(0.2, 0.06, 0.78), at(0.52, 0.1, 1.0)), max(at(0.84, 0.05, 0.6), at(0.36, 0.035, 0.42))).mul(0.84).add(0.16);
};
/** A slow swell running along the fissure, so its vents rise and sink out of step (it scales the rise only). */
const fissureSwell = (u, x) => {
    const beat = sin(u.time.mul(0.83).add(x.mul(9.0))).mul(0.24)
        .add(sin(u.time.mul(0.34).sub(x.mul(16.0))).mul(0.19)).add(0.87);
    // On a triple, pressure races along the crack from one vent to the next.
    const offset = x.sub(u.rift.x);
    return beat.add(exp(offset.mul(offset).mul(-39.0)).mul(u.rift.y));
};

/**
 * A streak's clip position: a quad from `p` back along the screen motion of `v` (m/s) over the
 * exposure, `px` pixels wide (and at least that long). `lift` (0..1) draws it a few of its own
 * widths nearer the eye, so a spot lying on a slope is not half buried in the ground it lies on.
 */
function streakVertex(u, p, v, px, exposure, lift = null) {
    return streakParts(u, p, v, px, exposure, lift).clip;
}

/** streakVertex's clip position and how many widths long the streak is (`stretch`). */
function streakParts(u, p, v, px, exposure, lift = null) {
    const viewP0 = cameraViewMatrix.mul(vec4(p, 1.0));
    const depth = viewP0.z.negate().max(1.0);
    const pixel = u.pixelAngle.mul(depth);
    const viewP = lift ? viewP0.add(vec4(0.0, 0.0, pixel.mul(px).mul(6.0).mul(lift), 0.0)) : viewP0;
    const viewV = cameraViewMatrix.mul(vec4(v, 0.0)).xyz;
    // Screen-plane motion over the exposure (metres in view space).
    const move = viewV.xy.mul(exposure);
    const len = length(move);
    const dir = len.greaterThan(1e-4).select(move.div(max(len, 1e-4)), vec2(0.0, 1.0));
    const side = vec2(dir.y.negate(), dir.x);
    const corner = positionGeometry.xy;
    const width = pixel.mul(px);
    const along = len.add(width).mul(corner.y.add(0.5)).sub(width.mul(0.5));
    const offset = dir.mul(along.negate()).add(side.mul(corner.x.mul(width)));
    return { clip: cameraProjectionMatrix.mul(viewP.add(vec4(offset, 0.0, 0.0))), stretch: len.div(width.max(1e-4)) };
}

/** The streak's profile across and along (soft round ends). */
function streakProfile() {
    const c = varying(positionGeometry.xy, 'vPyStreak');
    const across = exp(c.x.mul(c.x).mul(-14.0));
    const along = smoothstep(-0.5, -0.3, c.y).mul(float(1.0).sub(smoothstep(0.35, 0.5, c.y).mul(0.5)));
    return across.mul(along);
}

function additive(name) {
    const m = new THREE.MeshBasicNodeMaterial();
    m.name = name;
    m.transparent = true;
    m.depthWrite = false;
    m.blending = THREE.AdditiveBlending;
    // vec4(rgb, 0) adds rgb only with premultiplied alpha (else the blend multiplies by alpha 0).
    m.premultipliedAlpha = true;
    // A streak's quad faces whichever way its motion turns it on screen: both faces draw.
    m.side = THREE.DoubleSide;
    m.fog = false;
    m.colorNode = vec4(0.0, 0.0, 0.0, 1.0);
    return m;
}

function quad() {
    const q = new THREE.PlaneGeometry(1, 1);
    q.deleteAttribute('normal');
    q.deleteAttribute('uv');
    return q;
}

// ── The jets ──────────────────────────────────────────────────────────────────────

export function createJets(u, tier, t) {
    const crater = tier.jets;
    const fissure = tier.fissureJets;
    const count = crater + fissure;
    const random = mulberry32(0x7e75);
    // Per particle: (seed, emitter: 0 crater / 1 fissure, place along the fissure, speed share).
    // Two crowds in each fountain: the jet (most of the spatter, near upright, the tallest) and
    // the arcs thrown wide that fall out down the cone; an arc's speed share is stored negative.
    const data = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
        const arc = random() < 0.52;
        data[i * 4] = random();
        data[i * 4 + 1] = i < crater ? 0 : 1;
        data[i * 4 + 2] = random();
        const share = arc ? 0.43 + 0.52 * random() : 0.49 + 0.55 * random();
        data[i * 4 + 3] = arc ? -share : share;
    }
    const geometry = quad();
    const attr = new THREE.InstancedBufferAttribute(data, 4);
    geometry.setAttribute('aJet', attr);
    const material = additive('PyrestormJets');
    const jet = attribute('aJet', 'vec4');
    const fa = new THREE.Vector3(FISSURE.a[0], 0, FISSURE.a[1]);
    const fb = new THREE.Vector3(FISSURE.b[0], 0, FISSURE.b[1]);
    // Ground under the fissure's ends (its rampart's crest).
    const fissureY = 60;

    const state = () => {
        const seed = jet.x;
        const isF = jet.y;
        // Rise: the fountain's height × this particle's share; time aloft follows the ordinary
        // height only (constant per particle), so a taller fountain never jumps a phase.
        // The fissure's line feeds four vents (taller), tapering to nothing at its ends.
        const along0 = jet.z;
        const vents = fissureVents(along0)
            .mul(smoothstep(0.0, 0.1, along0))
            .mul(float(1.0).sub(smoothstep(0.9, 1.0, along0)));
        const isArc = jet.w.lessThan(0.0).select(float(1.0), float(0.0));
        const share = jet.w.abs();
        const h0 = mix(float(FOUNTAIN_HEIGHT), float(FISSURE_HEIGHT).mul(vents), isF).mul(share.mul(share));
        const vy0 = h0.mul(2.0 * JET_G).sqrt();
        // Up, and down past the vent: the jet falls back into the crater, an arc out down the cone.
        const fall = mix(mix(float(60.0), float(380.0), isArc), mix(float(4.0), float(30.0), isArc), isF);
        const period = vy0.div(JET_G).add(h0.add(fall).mul(2.0 / JET_G).sqrt()).add(mix(float(0.25), float(0.12), isF));
        const clock = u.time.add(seed.mul(period));
        const cycle = floor(clock.div(period));
        const age = clock.sub(cycle.mul(period));
        const h1 = pyHash21(vec2(seed.mul(91.7), cycle));
        const h2 = pyHash21(vec2(cycle, seed.mul(53.3)));
        // Where it leaves: the crater's mouth, or a point along the fissure.
        const along = jet.z;
        const vent = mix(
            vec3(CRATER.x, CRATER.y, CRATER.z).add(vec3(h1.sub(0.5).mul(90.0), 0.0, h2.sub(0.5).mul(90.0))),
            vec3(fa.x, fissureY, fa.z).add(vec3(fb.x - fa.x, 0.0, fb.z - fa.z).mul(along)).add(vec3(h2.sub(0.5).mul(30.0), 0.0, h1.sub(0.5).mul(30.0))),
            isF,
        );
        // Sideways: the jet stands near upright, the arcs are thrown wide (the fissure's curtain
        // leans less).
        const a = h1.mul(TAU);
        const spread = mix(mix(float(0.145), float(0.68), isArc), mix(float(0.12), float(0.4), isArc), isF)
            .mul(h2.mul(0.71).add(0.29));
        const vh = vy0.mul(spread);
        // The cohort carries the wind at launch through its entire flight.
        const birth = u.time.sub(age);
        const gust = sin(birth.mul(0.71)).add(sin(birth.mul(1.37)).mul(0.52)).mul(0.093);
        const v0 = vec3(cos(a).mul(vh).add(vy0.mul(gust)), vy0, sin(a).mul(vh));
        // The fountain uniform scales the arc's rise; activity shrinks everything at game over.
        const lift = mix(u.fountain.mul(u.weather.z), u.fissure.mul(fissureSwell(u, along0)), isF)
            .mul(u.activity.mul(0.6).add(0.4));
        const p = vec3(
            vent.x.add(v0.x.mul(age)),
            vent.y.add(v0.y.mul(age).sub(age.mul(age).mul(0.5 * JET_G)).mul(lift)),
            vent.z.add(v0.z.mul(age)),
        );
        const v = vec3(v0.x, v0.y.sub(age.mul(JET_G)).mul(lift), v0.z);
        const life = age.div(period);
        return {
            p, v, life, isF, isArc,
        };
    };
    // A long exposure (the spatter draws its arcs), its light spread along the streak it draws.
    const vJet = varying(vec4(0.0), 'vPyJet');
    material.vertexNode = Fn(() => {
        const s = state();
        const px = mix(float(1.84), float(1.64), s.isF).mul(jet.x.mul(0.74).add(0.62));
        const streak = streakParts(u, s.p, s.v, px, mix(float(0.125), float(0.087), s.isF));
        vJet.assign(vec4(s.life, s.isArc, s.isF, streak.stretch));
        return streak.clip;
    })();
    material.outputNode = Fn(() => {
        const life = vJet.x.clamp(0, 1);
        const temp = float(0.96).sub(life.mul(mix(float(0.54), float(0.73), vJet.y)));
        const fade = smoothstep(0.0, 0.09, life).mul(float(1.0).sub(smoothstep(0.8, 1.0, life)));
        // Budget the additive light by count. The sparse outer clots keep their sparkle.
        const budget = mix(float((2000 / crater) ** 0.62 * 0.51), float((1200 / fissure) ** 0.5 * 0.92), vJet.z);
        const power = budget.mul(vJet.y.mul(1.75).add(1.0)).mul(u.activity)
            .div(vJet.w.max(0.0).mul(0.35).add(1.0).sqrt());
        return vec4(pyBlackbody(temp).mul(vec3(1, 0.76, 0.42)).mul(streakProfile()).mul(fade)
            .mul(power), 0.0);
    })();
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.name = 'PyrestormJets';
    mesh.frustumCulled = false;
    mesh.renderOrder = 28;
    const glow = createFireGlow(u, t);
    return {
        mesh,
        meshes: [mesh, ...glow.meshes],
        dispose() {
            geometry.dispose();
            material.dispose();
            mesh.dispose?.();
            glow.dispose();
        },
    };
}

/**
 * The fire's own body: the fountain over the vent (a camera-facing quad as tall as the fountain
 * stands) and the fissure's curtain (a strip along its line). Both are drawn as fire, not as a
 * soft blob: a jet that fans out as it climbs, torn into tongues by noise carried up it faster
 * than anything else in the frame moves, white-yellow in its throat and cooling through orange to
 * a ragged red crown where it breaks into the spatter the particles draw.
 */
function createFireGlow(u, t) {
    // The vent: one camera-facing quad.
    const ventGeo = quad();
    const vent = additive('PyrestormVentGlow');
    /** The fountain's height now (m), and the quad's half-size round its centre. */
    const fountainH = () => u.fountain.mul(u.weather.z).mul(u.activity.mul(0.6).add(0.4))
        .add(u.burst.mul(0.25)).mul(FOUNTAIN_HEIGHT);
    const halfOf = (h) => vec2(h.mul(0.5).add(110.0), h.mul(0.7).add(140.0));
    vent.vertexNode = Fn(() => {
        const h = fountainH();
        const centre = vec3(CRATER.x, CRATER.y, CRATER.z).add(vec3(0.0, h.mul(0.5), 0.0));
        const view = cameraViewMatrix.mul(vec4(centre, 1.0));
        return cameraProjectionMatrix.mul(view.add(vec4(positionGeometry.xy.mul(halfOf(h)).mul(2.0), 0.0, 0.0)));
    })();
    vent.outputNode = Fn(() => {
        const c = varying(positionGeometry.xy, 'vPyVent').mul(2.0).toVar();
        const h = fountainH().toVar();
        const half = halfOf(h);
        // In fountain heights: 0 at the vent, 1 where the jet tops out; across from its axis.
        const yn = c.y.mul(half.y).add(h.mul(0.5)).div(h).toVar();
        const xn = c.x.mul(half.x).div(h).toVar();
        // The jet fans out as it climbs.
        const w = clamp(yn, 0.0, 1.3).mul(0.17).add(0.05);
        const ax = xn.div(w).toVar();
        // Tongues: noise carried up the jet (two octaves), finer toward the crown.
        const q = vec3(ax.mul(0.85), yn.mul(3.0).sub(u.time.mul(2.1)), u.time.mul(0.21));
        const n1 = noise3(t.lattice, q);
        const n2 = noise3(t.lattice, q.mul(vec3(2.4, 2.1, 1.0)).add(vec3(4.7, 1.3, 2.9)));
        const rag = n1.x.mul(0.62).add(n2.y.mul(0.38)).toVar();
        // Whole at the throat, torn at the crown and the sides.
        const reach = float(1.0).sub(smoothstep(0.45, 1.0, yn.add(rag.sub(0.5).mul(0.7))));
        const side = exp(ax.mul(ax).mul(-1.25).mul(rag.mul(0.8).add(0.6)));
        const foot = smoothstep(-0.05, 0.03, yn);
        const body = side.mul(reach).mul(foot).mul(rag.mul(1.0).add(0.5)).toVar();
        // Bright filaments riding up inside it.
        const fil = smoothstep(0.52, 0.86, n2.x.mul(0.6).add(n1.y.mul(0.4)));
        // Faded to nothing at the quad's border (no box shows when the fountain is boosted).
        const win = float(1.0).sub(c.x.mul(c.x)).max(0.0).mul(float(1.0).sub(c.y.mul(c.y)).max(0.0))
            .toVar();
        const heat = u.fountain.mul(u.activity).toVar();
        const T = float(1.0).sub(yn.max(0.0).mul(0.36)).sub(ax.abs().min(2.0).mul(0.09)).add(fil.mul(0.07))
            .add(heat.sub(1.0).mul(0.03))
            .clamp(0.3, 0.95);
        const halo = exp(c.dot(c).mul(-2.6)).mul(0.2).mul(win.mul(win));
        // A burst swells the glow round the mouth (orange), not its white heart.
        const swell = u.burst.mul(0.5);
        const fire = pyBlackbody(T).mul(body).mul(fil.mul(0.5).add(0.5)).mul(win.sqrt())
            .mul(1.55);
        const air = pyBlackbody(float(0.6)).mul(halo.mul(float(0.7).add(swell)));
        // A back-to-back run: sulphur burns blue round the crater's mouth, low and wide.
        const qb = vec3(xn.mul(7.0), yn.mul(9.0).sub(u.time.mul(2.4)), u.time.mul(0.31).add(4.0));
        const nb = noise3(t.lattice, qb);
        const blueTop = nb.x.mul(0.2).add(0.06);
        const blueBody = float(1.0).sub(smoothstep(blueTop.mul(0.3), blueTop, yn)).mul(smoothstep(-0.06, 0.0, yn))
            .mul(exp(xn.mul(xn).mul(-3.2)))
            .mul(nb.y.mul(0.8).add(0.3));
        const blue = vec3(BLUE_FIRE[0], BLUE_FIRE[1], BLUE_FIRE[2]).mul(blueBody).mul(win.sqrt()).mul(u.blue)
            .mul(1.1);
        return vec4(fire.add(air).mul(heat.mul(0.55).add(0.25)).add(blue), 0.0);
    })();
    const ventMesh = new THREE.Mesh(ventGeo, vent);
    ventMesh.name = 'PyrestormVentGlow';
    ventMesh.frustumCulled = false;
    ventMesh.renderOrder = 27;

    // The fissure's curtain: a vertical strip along the line, facing the eye's side.
    const curtainGeo = new THREE.PlaneGeometry(1, 1, 48, 1);
    curtainGeo.deleteAttribute('normal');
    curtainGeo.deleteAttribute('uv');
    const curtain = additive('PyrestormCurtain');
    curtain.vertexNode = Fn(() => {
        const along = positionGeometry.x.add(0.5);
        const up = positionGeometry.y.add(0.5);
        const base = vec3(FISSURE.a[0], 58.0, FISSURE.a[1]).add(vec3(FISSURE.b[0] - FISSURE.a[0], 0.0, FISSURE.b[1] - FISSURE.a[1]).mul(along));
        const h = u.fissure.mul(u.activity.mul(0.6).add(0.4)).mul(FISSURE_HEIGHT * 1.35);
        return cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(base.add(vec3(0.0, up.mul(h), 0.0)), 1.0)));
    })();
    curtain.outputNode = Fn(() => {
        const g = varying(positionGeometry.xy, 'vPyCurtain');
        const x = g.x.add(0.5).toVar();
        const y = g.y.add(0.5).toVar();
        // Three vents stand out of the line, each a fan of fire; between them the curtain is low.
        const vents = fissureVents(x).mul(fissureSwell(u, x)).toVar();
        // Tongues climbing the curtain: noise carried up it, a strand per few metres of the line.
        const q = vec3(x.mul(34.0), y.mul(2.6).sub(u.time.mul(1.7)), u.time.mul(0.19));
        const n1 = noise3(t.lattice, q);
        const n2 = noise3(t.lattice, q.mul(vec3(2.6, 2.2, 1.0)).add(vec3(1.9, 6.3, 0.7)));
        const rag = n1.x.mul(0.6).add(n2.y.mul(0.4)).toVar();
        const top = vents.mul(rag.mul(0.87).add(0.31)).min(0.99);
        const body = float(1.0).sub(smoothstep(top.mul(0.35), top, y)).mul(rag.mul(1.19).add(0.39)).toVar();
        // (The line's own glow is patchy: lava wells up here and has crusted there.)
        const foot = exp(y.mul(-9.0)).mul(n1.y.mul(1.1).add(0.2));
        const ends = smoothstep(0.0, 0.06, x).mul(float(1.0).sub(smoothstep(0.94, 1.0, x)));
        const fil = smoothstep(0.55, 0.85, n2.x);
        const T = float(0.93).sub(y.div(top.max(0.05)).min(1.5).mul(0.26)).add(fil.mul(0.06)).clamp(0.3, 0.93);
        // A back-to-back run: low blue flames all along the line, between the vents too.
        const qb = vec3(x.mul(58.0), y.mul(5.0).sub(u.time.mul(2.2)), u.time.mul(0.27).add(3.0));
        const nb = noise3(t.lattice, qb);
        const blueTop = nb.x.mul(0.26).add(0.1);
        const blueBody = float(1.0).sub(smoothstep(blueTop.mul(0.3), blueTop, y)).mul(nb.y.mul(0.8).add(0.35));
        const blue = vec3(BLUE_FIRE[0], BLUE_FIRE[1], BLUE_FIRE[2]).mul(blueBody).mul(ends).mul(u.blue)
            .mul(0.75);
        return vec4(pyBlackbody(T).mul(body.mul(0.3).add(foot.mul(0.3))).mul(ends).mul(vents.mul(0.5).add(0.5))
            .mul(u.activity.mul(0.7).add(0.3))
            .add(blue), 0.0);
    })();
    const curtainMesh = new THREE.Mesh(curtainGeo, curtain);
    curtainMesh.name = 'PyrestormCurtain';
    curtainMesh.frustumCulled = false;
    curtainMesh.renderOrder = 27;
    return {
        meshes: [ventMesh, curtainMesh],
        dispose() {
            ventGeo.dispose();
            vent.dispose();
            curtainGeo.dispose();
            curtain.dispose();
        },
    };
}

// ── The bombs (event-thrown) ──────────────────────────────────────────────────────

/**
 * kinds: a bomb (a clot of lava on a ballistic arc, drawn as its whole glowing trail), a spark
 * (fast, dragged, short-lived), a splash (spatter where a bomb lands), an ember (a landed bomb
 * cooling where it lies on the cone), a wisp (a lick of coloured flame that is not incandescence:
 * it burns in its own tint, as sulphur burns blue).
 */
export const BOMB = Object.freeze({
    bomb: 0, spark: 1, splash: 2, ember: 3, wisp: 4,
});

/**
 * Event bombs fly under a stronger gravity than the world's: seen from fifteen kilometres a real
 * Strombolian arc takes ten seconds and moves a pixel a second. Time-lapsed, a burst's arcs climb
 * hundreds of metres and land on the cone in a few seconds, like a long exposure played back.
 */
export const BOMB_G = 300;
/** Rows a bomb's trail is drawn with (each a segment of its arc). */
export const TRAIL_SEGMENTS = 14;

export class Bombs {
    constructor(u, count = 512) {
        this.u = u;
        this.count = count;
        this.cursor = 0;
        /**
         * When each particle is done (born + flight, + its trail for a bomb), until when it must
         * not be cut (a bomb until it lands, an ember until it has landed: before then it is a
         * promise the arc made), and what it is. A full pool gives up the particle that loses
         * least: sparks and spatter first, then embers cooling on the cone and trails draining
         * into it, nearest their end; a bomb mid-arc or an ember yet to land only if nothing else
         * is left, which the bursts' budget (room()) keeps from happening.
         */
        this.end = new Float64Array(count).fill(-1e9);
        this.held = new Float64Array(count).fill(-1e9);
        this.kinds = new Uint8Array(count);
        /** The theme clock as of the last frame; slots in use, and slots held (in flight). */
        this.now = 0;
        this.busy = 0;
        this.holding = 0;
        /** Particles given up before their end to make room, and of them, ones cut mid-flight. */
        this.evicted = 0;
        this.cut = 0;
        this.start = new Float32Array(count * 4);
        this.move = new Float32Array(count * 4);
        this.look = new Float32Array(count * 4);
        // (gravity m/s², trail s, drag /s, —)
        this.fly = new Float32Array(count * 4);
        for (let i = 0; i < count; i++) {
            this.start[i * 4 + 3] = -1e6;
            this.move[i * 4 + 3] = 0.001;
        }
        const geometry = new THREE.PlaneGeometry(1, 1, 1, TRAIL_SEGMENTS);
        geometry.deleteAttribute('normal');
        geometry.deleteAttribute('uv');
        this.attr = {
            start: new THREE.InstancedBufferAttribute(this.start, 4).setUsage(THREE.DynamicDrawUsage),
            move: new THREE.InstancedBufferAttribute(this.move, 4).setUsage(THREE.DynamicDrawUsage),
            look: new THREE.InstancedBufferAttribute(this.look, 4).setUsage(THREE.DynamicDrawUsage),
            fly: new THREE.InstancedBufferAttribute(this.fly, 4).setUsage(THREE.DynamicDrawUsage),
        };
        geometry.setAttribute('aStart', this.attr.start);
        geometry.setAttribute('aMove', this.attr.move);
        geometry.setAttribute('aLook', this.attr.look);
        geometry.setAttribute('aFly', this.attr.fly);
        this.geometry = geometry;
        this.material = this.createMaterial();
        this.mesh = new THREE.InstancedMesh(geometry, this.material, count);
        this.mesh.name = 'PyrestormBombs';
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 29;
        this.dirty = false;
    }

    createMaterial() {
        const { u } = this;
        const material = additive('PyrestormBombs');
        const start = attribute('aStart', 'vec4');
        const move = attribute('aMove', 'vec4');
        const look = attribute('aLook', 'vec4');
        const fly = attribute('aFly', 'vec4');
        // look: (tint r, g, b as a fire tint), size px + kind × 100; fly: (gravity, trail, drag).
        const kindOf = () => floor(look.w.div(100.0));
        /** Where (and how fast) a particle is `tau` seconds after it left. */
        const flight = (tau) => {
            const g = fly.x;
            const drag = fly.z;
            const dragged = float(1.0).sub(exp(tau.mul(drag).negate())).div(drag.max(1e-3));
            const k = drag.greaterThan(1e-3).select(dragged, tau);
            const p = start.xyz.add(move.xyz.mul(k)).sub(vec3(0.0, tau.mul(tau).mul(0.5).mul(g), 0.0));
            const v = move.xyz.mul(exp(tau.mul(drag).negate())).sub(vec3(0.0, tau.mul(g), 0.0));
            return { p, v };
        };
        const vAlong = varying(float(0.0), 'vPyBombS');
        material.vertexNode = Fn(() => {
            const kind = kindOf().toVar();
            const age = u.time.sub(start.w).toVar();
            const life = move.w;
            const trail = fly.y;
            const px = look.w.sub(kind.mul(100.0));
            const isBomb = kind.equal(0.0);
            // ── A bomb: its whole arc over the last `trail` seconds, a ribbon a few pixels wide ──
            const s = positionGeometry.y.add(0.5);
            const tau = clamp(age.sub(float(1.0).sub(s).mul(trail)), 0.0, life);
            const here = flight(tau);
            const viewP = cameraViewMatrix.mul(vec4(here.p, 1.0)).toVar();
            const tangent = cameraViewMatrix.mul(vec4(here.v, 0.0)).xy;
            const tl = length(tangent);
            const across0 = tl.greaterThan(1e-4)
                .select(vec2(tangent.y.negate(), tangent.x).div(tl.max(1e-4)), vec2(1.0, 0.0));
            // Keep the ribbon's sides one way round along the whole arc (never a twist).
            const head = cameraViewMatrix.mul(vec4(flight(clamp(age, 0.0, life)).p, 1.0)).xy;
            const tail = cameraViewMatrix.mul(vec4(flight(clamp(age.sub(trail), 0.0, life)).p, 1.0)).xy;
            const chord = head.sub(tail);
            const across = across0.dot(vec2(chord.y.negate(), chord.x)).lessThan(0.0).select(across0.negate(), across0);
            const depth = viewP.z.negate().max(1.0);
            // The head is the clot; the trail narrows behind it.
            const width = u.pixelAngle.mul(depth).mul(px.mul(1.04).max(1.75)).mul(mix(float(0.24), float(1.0), s));
            const side = across.mul(positionGeometry.x.mul(width));
            const ribbon = cameraProjectionMatrix.mul(viewP.add(vec4(side, 0.0, 0.0)));
            // ── Everything else: a short streak along its motion ──
            const now = flight(age.max(0.0));
            // (A wisp is drawn out along its climb: a lick of flame, not a speck.)
            const exposure = float(0.07).add(kind.equal(1.0).select(float(0.07), float(0.0)))
                .add(kind.equal(4.0).select(float(0.55), float(0.0)));
            const streak = streakVertex(u, now.p, now.v, px, exposure, kind.equal(3.0).select(float(1.0), float(0.0)));
            vAlong.assign(s);
            const flying = isBomb.select(age.sub(trail).lessThan(life), age.lessThan(life));
            const alive = age.greaterThanEqual(0.0).and(flying);
            // One select over values built first (nested selects round calls break the GLSL builder).
            const clip = isBomb.select(ribbon, streak).toVar();
            return alive.select(clip, vec4(0.0, 0.0, -2.0, 1.0));
        })();
        material.outputNode = Fn(() => {
            const kind = kindOf().toVar();
            const age = u.time.sub(start.w).max(0.0);
            const f = clamp(age.div(move.w), 0.0, 1.0);
            const s = vAlong;
            const c = varying(positionGeometry.xy, 'vPyStreak');
            // A soft profile: the core keeps at least a pixel's width at any range.
            const across = exp(c.x.mul(c.x).mul(kind.equal(0.0).select(float(-7.0), float(-9.0))));
            // A bomb: a hot clot at the head, its trail fading behind it (a long exposure's
            // persistence), cooling as it flies; once landed the trail drains into the ground.
            const isBomb = kind.equal(0.0).select(float(1.0), float(0.0));
            const isEmber = kind.equal(3.0).select(float(1.0), float(0.0));
            const isSplash = kind.equal(2.0).select(float(1.0), float(0.0));
            const isWisp = kind.equal(4.0).select(float(1.0), float(0.0));
            const tailFade = smoothstep(0.0, 0.85, s).mul(s.mul(0.6).add(0.4));
            const clot = exp(float(1.0).sub(s).mul(float(1.0).sub(s)).mul(-90.0));
            const landed = smoothstep(0.0, 0.04, age.sub(move.w));
            const bombT = float(0.91).sub(f.mul(0.31)).sub(float(1.0).sub(s).mul(0.28));
            const bombGain = tailFade.mul(0.35).add(clot.mul(1.04).mul(float(1.0).sub(landed)))
                .mul(smoothstep(0.0, 0.08, age)).mul(1.9);
            // Sparks and splashes flash and die; an ember glows where it fell and cools for seconds.
            const streakAlong = smoothstep(-0.5, -0.3, c.y).mul(float(1.0).sub(smoothstep(0.35, 0.5, c.y).mul(0.5)));
            const sparkT = float(0.92).sub(f.mul(0.7));
            const emberT = float(0.74).mul(exp(f.mul(-1.6))).add(0.12);
            const sparkGain = float(1.0).sub(smoothstep(0.6, 1.0, f)).mul(smoothstep(0.0, 0.02, f))
                .mul(mix(float(2.8), float(1.6), isSplash));
            const emberGain = float(1.0).sub(smoothstep(0.7, 1.0, f)).mul(smoothstep(0.0, 0.03, f)).mul(1.5);
            // One temperature and one gain per kind, one blackbody (no call inside a select).
            const T = mix(mix(sparkT, emberT, isEmber), bombT, isBomb).toVar();
            // A still ember is a round spot, not a streak (its quad is square: the streak's ends drew it as one).
            const round = exp(c.y.mul(c.y).mul(-9.0));
            // A wisp swells in, burns and thins out, soft at both ends.
            const wispGain = float(1.0).sub(smoothstep(0.4, 1.0, f)).mul(smoothstep(0.0, 0.14, f)).mul(0.8);
            // The cool flame narrows to a wavering tip, independent of the spark profile.
            const curl = sin(c.y.mul(7.7).add(age.mul(5.1)).add(start.w)).mul(0.16);
            const stem = c.x.add(curl).mul(c.y.add(0.54).mul(2.4).add(0.68));
            const lick = exp(stem.mul(stem).mul(-8.0)).mul(round).mul(1.85);
            const lit = mix(sparkGain, wispGain.mul(lick), isWisp).mul(streakAlong);
            const gain = mix(mix(lit, emberGain.mul(round), isEmber), bombGain, isBomb).toVar();
            // A piece's colour tints the fire (look.rgb is the fire tint, ~1 = plain lava); a wisp
            // burns in its tint alone.
            const rgb = mix(pyBlackbody(T).mul(look.xyz), look.xyz, isWisp).mul(gain).mul(across);
            return vec4(rgb, 0.0);
        })();
        return material;
    }

    /**
     * Throw one: position (m), velocity (m/s), born (theme clock), life (s: a bomb's flight to
     * where it lands), tint, px, kind; `g` its gravity, `trail` how many seconds of its arc it
     * draws (bombs), `drag` per second (sparks).
     */
    spawn({
        x, y, z, vx, vy, vz, born, life, tint = [1, 1, 1], px = 2, kind = BOMB.bomb, g = G, trail = 0.6, drag = 0,
    }) {
        const i = this.pick();
        this.end[i] = born + life + (kind === BOMB.bomb ? Math.max(0.05, trail) : 0);
        // A bomb is held until it lands, its ember until it has landed; nothing else is held.
        let held = -1e9;
        if (kind === BOMB.bomb) held = born + life;
        else if (kind === BOMB.ember) held = born;
        this.held[i] = held;
        if (this.held[i] > this.now) this.holding++;
        this.kinds[i] = kind;
        this.start[i * 4] = x;
        this.start[i * 4 + 1] = y;
        this.start[i * 4 + 2] = z;
        this.start[i * 4 + 3] = born;
        this.move[i * 4] = vx;
        this.move[i * 4 + 1] = vy;
        this.move[i * 4 + 2] = vz;
        this.move[i * 4 + 3] = life;
        this.look[i * 4] = tint[0];
        this.look[i * 4 + 1] = tint[1];
        this.look[i * 4 + 2] = tint[2];
        this.look[i * 4 + 3] = kind * 100 + Math.max(0.6, Math.min(40, px));
        this.fly[i * 4] = g;
        this.fly[i * 4 + 1] = kind === BOMB.bomb ? Math.max(0.05, trail) : 0;
        this.fly[i * 4 + 2] = Math.max(0, drag);
        this.fly[i * 4 + 3] = 0;
        this.dirty = true;
        return i;
    }

    /**
     * The slot the next particle takes: the first one done, walking on from the last written (in
     * a pool that is not full that is the very next), else the one that loses least (see `held`).
     */
    pick() {
        const {
            count, end, held, kinds, now,
        } = this;
        let i = this.cursor;
        let best = i;
        let bestScore = Infinity;
        for (let k = 0; k < count; k++) {
            const left = end[i] - now;
            if (left <= 0) {
                best = i;
                bestScore = 0;
                break;
            }
            let score;
            if (held[i] > now) score = 1e3 + left;
            else score = kinds[i] === BOMB.spark || kinds[i] === BOMB.splash || kinds[i] === BOMB.wisp ? left * 0.3 : left * 0.5;
            if (score < bestScore) {
                bestScore = score;
                best = i;
            }
            i = i + 1 === count ? 0 : i + 1;
        }
        if (bestScore > 0) {
            this.evicted++;
            if (held[best] > now) {
                this.cut++;
                this.holding--;
            }
        } else this.busy++;
        this.cursor = best + 1 === count ? 0 : best + 1;
        return best;
    }

    /** How full the pool is (0..1): what a burst reads to shed sparks before the pool overflows. */
    get load() {
        return Math.min(1, this.busy / this.count);
    }

    /**
     * Slots a burst may still hold in flight (each bomb holds two: itself and the ember it will
     * lie as). Bursts throw no more than this, so at most 70% of the pool is ever in flight and
     * the rest can always make room: under fast play each burst throws fewer bombs, and every
     * one thrown lands.
     */
    room() {
        return Math.max(0, Math.floor(this.count * 0.7) - this.holding);
    }

    clear() {
        for (let i = 0; i < this.count; i++) this.start[i * 4 + 3] = -1e6;
        this.end.fill(-1e9);
        this.held.fill(-1e9);
        this.cursor = 0;
        this.busy = 0;
        this.holding = 0;
        this.dirty = true;
    }

    live(time) {
        let n = 0;
        for (let i = 0; i < this.count; i++) {
            const age = time - this.start[i * 4 + 3];
            if (age >= 0 && age < this.move[i * 4 + 3] + this.fly[i * 4 + 1]) n++;
        }
        return n;
    }

    /** Once a frame, with the theme clock: count what is still in use, upload what changed. */
    update(time) {
        if (Number.isFinite(time)) {
            this.now = time;
            let busy = 0;
            let holding = 0;
            for (let i = 0; i < this.count; i++) {
                if (this.end[i] > time) busy++;
                if (this.held[i] > time) holding++;
            }
            this.busy = busy;
            this.holding = holding;
        }
        if (!this.dirty) return;
        this.attr.start.needsUpdate = true;
        this.attr.move.needsUpdate = true;
        this.attr.look.needsUpdate = true;
        this.attr.fly.needsUpdate = true;
        this.dirty = false;
    }

    dispose() {
        this.geometry.dispose();
        this.material.dispose();
        this.mesh.dispose?.();
    }
}

// ── The motes at the eye ──────────────────────────────────────────────────────────

/**
 * Embers rising out of the valley past the eye (a few, bright, wandering) and ash falling out of
 * the plume (many, faint, lit by the fire). Closed form: each loops through a box before the eye.
 */
export function createMotes(u, count) {
    const random = mulberry32(0x3073);
    const data = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
        data[i * 4] = random();
        data[i * 4 + 1] = random();
        data[i * 4 + 2] = random();
        // A few are embers (rising off the rivers where they reach the near corners), the rest
        // ash: a mote is an ember while its own number is under the phase's share (u.embers), so
        // a paroxysm fills the air with them and a lull leaves a handful.
        data[i * 4 + 3] = random();
    }
    const geometry = quad();
    geometry.setAttribute('aMote', new THREE.InstancedBufferAttribute(data, 4));
    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'PyrestormMotes';
    material.transparent = true;
    material.depthWrite = false;
    material.blending = THREE.AdditiveBlending;
    material.premultipliedAlpha = true;
    material.side = THREE.DoubleSide;
    material.fog = false;
    material.colorNode = vec4(0.0, 0.0, 0.0, 1.0);
    const mote = attribute('aMote', 'vec4');
    const box = new THREE.Vector3(520, 220, 760);
    // Where the two rivers come nearest the eye (the bottom corners): the embers' sources.
    const cornerL = new THREE.Vector3(-570, 174, -1020);
    const cornerR = new THREE.Vector3(428, 174, -1010);
    const state = () => {
        // A gust lights sleeping embers without transporting ash across the view.
        const ember = mote.w.lessThan(0.4).select(float(1.0), float(0.0));
        const speed = mix(float(-1.6), mote.w.mul(101.0).add(28.0), ember);
        const span = mix(float(box.y), float(450.0), ember);
        const cyc = fract(mote.y.add(u.time.mul(speed).div(span)));
        // Ash: a box before the eye, carried right and away by the wind.
        const wx = u.time.mul(2.4);
        const ax = fract(mote.x.add(wx.div(box.x))).sub(0.5).mul(box.x);
        const ash = vec3(ax.add(EYE.x), cyc.mul(box.y).add(EYE.y - 140.0), mote.z.mul(box.z).negate().sub(18.0).add(EYE.z));
        // Embers: a spread round one of the corners, wandering as they rise and drifting downwind.
        const corner = mix(cornerL, cornerR, mote.x.greaterThan(0.5).select(float(1.0), float(0.0)));
        const phase = u.time.mul(1.3).add(mote.z.mul(40.0));
        const eddy = u.time.mul(0.63).add(mote.x.mul(62.0));
        const wander = sin(phase).mul(17.0).add(sin(eddy).mul(31.0));
        const rise = cyc.mul(span);
        const em = corner.add(vec3(
            fract(mote.z.mul(7.3)).sub(0.5).mul(520.0).add(wander)
                .add(rise.mul(0.2)),
            rise,
            fract(mote.x.mul(5.1)).sub(0.5).mul(300.0),
        ));
        const p = mix(ash, em, ember);
        const drift = cos(phase).mul(22.1).add(cos(eddy).mul(19.53)).add(speed.mul(0.2));
        const v = mix(vec3(2.4, speed, 0.0), vec3(drift, speed, 0.0), ember);
        return {
            p, v, cyc, ember,
        };
    };
    material.vertexNode = Fn(() => {
        const s = state();
        // Embers streak (a longer exposure, wider); ash is a fine grain.
        const size = mote.z.mul(mote.z).mul(2.3).add(0.98);
        return streakVertex(u, s.p, s.v, mix(float(1.1), size, s.ember), mix(float(1 / 30), float(0.065), s.ember));
    })();
    material.outputNode = Fn(() => {
        const s = state();
        const edge = smoothstep(0.0, 0.12, s.cyc).mul(float(1.0).sub(smoothstep(0.88, 1.0, s.cyc)));
        const flicker = sin(u.time.mul(9.0).add(mote.x.mul(60.0))).mul(0.3).add(0.7);
        const on = float(1.0).sub(smoothstep(0.168, 0.24, mote.w.div(u.embers.max(0.1))));
        const emberCol = pyBlackbody(float(0.47).add(mote.z.mul(0.37)).sub(s.cyc.mul(0.16)))
            .mul(vec3(1, 0.7, 0.4)).mul(flicker).mul(on)
            .mul(1.2);
        // Ash catches the fire's light from below.
        const ashCol = u.fireColour.mul(0.012).add(u.ambient.mul(0.35)).mul(u.activity.mul(0.6).add(0.4));
        const dist = length(s.p.sub(u.eye));
        // Ash only near the eye; embers by their corners, cooling as they climb.
        const near = mix(float(1.0).sub(smoothstep(300.0, 760.0, dist)), float(1.0).sub(s.cyc.mul(0.55)), s.ember);
        const rgb = mix(ashCol, emberCol, s.ember).mul(edge).mul(near).mul(streakProfile());
        return vec4(rgb, 0.0);
    })();
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.name = 'PyrestormMotes';
    mesh.frustumCulled = false;
    mesh.renderOrder = 30;
    return {
        mesh,
        meshes: [mesh],
        dispose() {
            geometry.dispose();
            material.dispose();
            mesh.dispose?.();
        },
    };
}

export { normalize };
