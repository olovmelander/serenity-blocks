/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Electric Storm — a plasma globe in a dark room at night, shot close, like a macro photograph.
 *
 * Inhale: a dozen filaments set out from the electrode one after another, lengthen with soft tips,
 * fork, and reach the glass, which begins to glow where each one is coming before it arrives.
 * Hold: they hang there, all but still (the stage slows the clock), and the contacts settle: each
 * hot point steadies and its fern of discharge finishes spreading. Exhale (a little longer): they
 * withdraw to the core, which glows on alone through the empty rest. Nothing snaps or flashes:
 * every light here follows the breath's own curve, and the threads sway like kelp in slow water.
 *
 * The whole room breathes with the globe, because the globe is its light: the drapes on the far
 * wall, the smoke in the air and the lacquer of the table all brighten with the charge.
 *
 * The globe is painted in its own units (glass radius 1, centred on the hero). Each filament is a
 * radial thread in 3D that leans toward or away from the lens, so its projection is shorter than
 * the radius and its contact on the glass is foreshortened: those aimed at us end inside the disc
 * in a face-on fern, those aimed sideways end on the rim in a thin crescent, those aimed away pass
 * behind the electrode. The glass mirrors a painted studio (a tall window, strip lights behind, the
 * room's lamps as small warm glints) with a Fresnel rim, mirrors the window a second time, upside
 * down and faint, in its far inner wall, bends and darkens the room behind it toward its edge, and
 * carries dust and smudges.
 *
 * The globe stands on a flared black base on a polished table. The table does not paint the globe
 * twice: each table pixel folds its coordinate about the contact line and the globe is painted
 * once, at the folded point, a little blurred (the analytic glow widths just widen) and dimmed by
 * the table's Fresnel. The room behind is storm-room.js.
 *
 * Moods (MOODS): the electric-blue globe with pink-white filaments in a draped studio (the
 * poster); the same night with rain running down a tall window onto a city out of focus; a
 * teal-cyan globe in a smoky room; an amber and neon-pink globe under neon signs.
 * Airs (AIRS): every mood passes slowly through five states of its room and its gas: the lamps
 * come up and go out, smoke drifts in, the filaments turn from a few bold streamers to fine lace
 * and from pink to blue. Rare events, gentle and seeded per visit: a fingertip on the glass (one
 * filament reaches out, holds a spot for seconds, lets go) and a spark of static that drifts up
 * off the glass.
 */
import { Vector4 } from 'three/webgpu';
import {
    Fn, If, Loop, cos, exp, float, floor, fract, length, max, min, mix, select, sin, smoothstep, sqrt, step,
    uniform, uniformArray, vec2, vec3,
} from 'three/tsl';
import {
    backdropPoint, eventWindow, fadeOut, fbm, fresnel, gnoise, gnoise3, hash21, hash22, layer,
} from '../stage/breath-tsl.js';
import { createAirs } from '../stage/breath-airs.js';
import { MOTE_MOTION } from '../stage/breath-motes.js';
import {
    HORIZON, RADIUS, createLamps, paintRoom, paintTable, rand,
} from './storm-room.js';

const TAU = Math.PI * 2;
// Everything below is in the globe's own units: glass radius 1, centre on the hero.
/** The central electrode's radius. */
const ELECTRODE = 0.17;
/** The plane where the glass sinks into the base's collar, and the glass's radius at that plane. */
const COLLAR = -0.86;
const HOLE = Math.sqrt(1 - COLLAR * COLLAR);
/** The collar ring's outer radius, the base's radius on the table, and the table under its centre. */
const RING = 0.6;
const FOOT = 0.82;
const FOOT_Y = COLLAR - 0.34;
/** Seen from a little above, circles flatten into ellipses this flat. */
const TILT = 0.14;
/**
 * The globe's reflection folds about the table line under the glass's front. (The base folds about
 * its own front edge, nearer the lens: each thing mirrors about the table at its own depth.)
 */
const MIRROR = FOOT_Y - TILT * 0.7;
/** Rows of layout data per filament (see filamentData). */
const ROWS = 5;

/** The studio's key light as the glass mirrors it: a tall window of cool evening light. */
const KEY_LIGHT = vec3(0.7, 0.82, 1.0);

/**
 * A mood's colours as nodes (linear RGB). HOT is the white-hot core and the filaments' own thread.
 * MAGENTA is the gas's warm glow (the electrode's corona, the collar's line, the fern) and VIOLET
 * its cool, wide one (the air, the table's pool, the drapes): the names are the roles' old ones,
 * and in the first mood they are pink and electric blue. BLUE is the room's own tint, NIGHT its
 * air. Filament glow runs from PINK_GLOW to BLUE_GLOW, one hue per filament (their outer haze
 * likewise), cooling to TIP at the glass.
 */
function paletteOf(mood) {
    const c = mood.colors;
    return {
        HOT: vec3(...c.hot),
        MAGENTA: vec3(...c.magenta),
        VIOLET: vec3(...c.violet),
        BLUE: vec3(...c.blue),
        NIGHT: vec3(...c.night),
        PINK_GLOW: vec3(...c.pinkGlow),
        BLUE_GLOW: vec3(...c.blueGlow),
        PINK_HAZE: vec3(...c.pinkHaze),
        BLUE_HAZE: vec3(...c.blueHaze),
        TIP: vec3(...c.tip),
    };
}
const normal3 = (v) => {
    const l = Math.hypot(...v);
    return v.map((c) => c / l);
};

/**
 * A rectangular light in the studio the glass reflects: the direction to its centre and the two
 * axes of its face. A reflected ray is projected onto that face (a gnomonic projection), so the
 * panel keeps its straight edges wherever the sphere bends its reflection.
 */
function panel(direction) {
    const w = normal3(direction);
    const across = normal3([w[2], 0, -w[0]]);
    const up = [
        w[1] * across[2] - w[2] * across[1], w[2] * across[0] - w[0] * across[2], w[0] * across[1] - w[1] * across[0],
    ];
    return { w: vec3(...w), across: vec3(...across), up: vec3(...up) };
}
/** A tall window up and to the left of the globe; strip lights behind it, right and left. */
const WINDOW = panel([-0.74, 0.67, 0.1]);
const STRIP_RIGHT = panel([0.78, 0.08, -0.62]);
const STRIP_LEFT = panel([-0.82, -0.1, -0.56]);

/**
 * The filaments: evenly spread bearings with a little jitter, and leans toward or away from the
 * lens that step by the golden angle, so any count mixes short face-on threads with long side-on
 * ones and a few that pass behind the electrode.
 */
function filamentLayout(count) {
    return Array.from({ length: count }, (_, i) => {
        const lean = 0.84 * Math.sin(i * 2.39996 + 0.7);
        const front = lean > -0.2;
        const hue = rand(i, 1);
        return {
            bearing: ((i + (rand(i, 2) - 0.5) * 0.55) / count) * TAU,
            // The projected length of a radius along this filament, and how much its patch of
            // glass is foreshortened (never fully edge-on: the bloom would vanish into a line).
            length: Math.sqrt(1 - lean * lean),
            squash: Math.max(Math.abs(lean), 0.24),
            front,
            seed: Math.floor(rand(i, 3) * 50) + 0.37 * i,
            drift: 0.025 + 0.03 * rand(i, 4),
            phase: rand(i, 5) * TAU,
            // Some filaments carry more of the current: brighter, with brighter contacts.
            gain: (0.55 + 0.45 * rand(i, 6)) * (front ? 1 : 0.5),
            // Behind the electrode, out of the lens's narrow focus: softer threads.
            focus: front ? 1 : 1.6,
            weight: 0.8 + 0.5 * rand(i, 12),
            // How far into the in-breath it sets out: they leave, and arrive, one after another.
            setOut: 0.15 * rand(i, 7),
            hue,
            forkAt: 0.48 + 0.24 * rand(i, 8),
            side: rand(i, 9) > 0.5 ? 1 : -1,
            spread: 0.3 + 0.22 * rand(i, 10),
            twist: 14 + 9 * rand(i, 11),
            // In an air of a few bold streamers every third one all but goes out.
            thin: i % 3 === 1 ? 0.08 : 1,
            // Its own slow sway (radians per second): a swell every ten to eighteen seconds.
            sway: 0.35 + 0.27 * rand(i, 13),
        };
    });
}

/**
 * The layout as shader data: five vec4 rows per filament in one array, read by index inside one
 * shader loop. The loop body compiles once instead of once per filament, a fraction of the code
 * (and of the pipeline's compile time) of the unrolled form, with exactly the same arrangement.
 */
function filamentData(layout) {
    const rows = [];
    layout.forEach((f) => {
        rows.push(new Vector4(f.bearing, f.length, f.squash, f.seed));
        rows.push(new Vector4(f.drift, f.phase, f.gain, f.focus));
        rows.push(new Vector4(f.weight, f.setOut, f.forkAt, f.side));
        rows.push(new Vector4(f.spread, f.twist, f.front ? 1 : 0, f.hue));
        rows.push(new Vector4(f.thin, f.sway, 0, 0));
    });
    return uniformArray(rows, 'vec4');
}

/**
 * The base: a flared black cone under a collar ring. Its gloss mirrors the globe's light in the
 * upper flare; a studio streak runs down its front and a blue rim lines its edges.
 */
function paintBase(gb, pxg, glow, K) {
    const {
        MAGENTA, VIOLET, HOT, BLUE,
    } = K;
    const { x, y } = gb;
    const edge = pxg.mul(1.5).toVar();
    const body = float(0).toVar();
    const ring = float(0).toVar();
    const ringCol = vec3(0).toVar();
    const col = vec3(0).toVar();
    // Outside this box (the foot's width, from under the foot's front to above the collar ring)
    // the base and its ring are exactly 0: the rest of the frame skips them.
    const inBox = x.abs().lessThan(edge.mul(2).add(FOOT))
        .and(y.greaterThan(edge.mul(-2).add(FOOT_Y - FOOT * TILT)))
        .and(y.lessThan(edge.mul(2).add(COLLAR + RING * TILT * 1.02)));
    If(inBox, () => {
        const f = float(COLLAR).sub(y).div(COLLAR - FOOT_Y).clamp(0, 1)
            .toVar();
        const half = mix(float(RING), float(FOOT), f.mul(f).mul(0.6).add(f.mul(0.4))).toVar();
        const across = x.div(RING);
        const topFront = float(COLLAR).sub(sqrt(float(1).sub(across.mul(across)).max(0)).mul(RING * TILT))
            .toVar();
        const out = x.div(FOOT);
        const footFront = float(FOOT_Y).sub(sqrt(float(1).sub(out.mul(out)).max(0)).mul(FOOT * TILT));
        body.assign(fadeOut(half.sub(edge), half.add(edge), x.abs())
            .mul(fadeOut(topFront.sub(edge), topFront.add(edge), y))
            .mul(smoothstep(footFront.sub(edge), footFront.add(edge), y)));
        // The ring the glass sits in: inside the collar's outer ellipse, outside the glass.
        const flat = length(vec2(x, y.sub(COLLAR).div(TILT))).toVar();
        ring.assign(fadeOut(RING * 0.985, RING, flat).mul(smoothstep(HOLE, HOLE * 1.03, flat)));
        // Black like the rest, but where the glass enters the collar the shell's light gathers in a line.
        // Its back half is seen through the glass's foot, dimmer.
        const lipGlow = flat.sub(HOLE).div(0.02);
        const far = smoothstep(COLLAR - 0.01, COLLAR + 0.03, y).mul(0.65);
        ringCol.assign(MAGENTA.mul(0.035).add(HOT.mul(exp(lipGlow.mul(lipGlow).negate()).mul(0.35)))
            .mul(float(1).sub(far)).mul(glow));

        const nx = x.div(half).clamp(-1, 1).toVar();
        const facing = sqrt(float(1).sub(nx.mul(nx)).max(0)).toVar();
        col.assign(vec3(0.0022, 0.0024, 0.005));
        // The upper flare faces the globe: the black gloss mirrors its light in a band under the collar.
        const band = f.sub(0.12).div(0.1);
        col.addAssign(MAGENTA.mul(exp(band.mul(band).negate()).mul(facing).mul(0.16).mul(glow)));
        col.addAssign(VIOLET.mul(exp(f.mul(-3)).mul(0.03).mul(glow)));
        // A bevel just under the ring catches the light hardest.
        const lip = topFront.sub(y).div(0.018);
        col.addAssign(HOT.mul(exp(lip.mul(lip).negate()).mul(facing).mul(0.25).mul(glow)));
        // The studio window as a narrow streak down the front; the strip lights along the edges.
        const streak = nx.add(0.42);
        col.addAssign(KEY_LIGHT.mul(exp(streak.mul(streak).mul(-160)).mul(fadeOut(0.8, 1.0, f)).mul(0.06)));
        const right = smoothstep(0.55, 0.95, nx);
        const left = smoothstep(0.6, 0.95, nx.negate());
        col.addAssign(BLUE.mul(right.mul(right).mul(0.12)).add(MAGENTA.mul(left.mul(left).mul(0.05))));
        // A machined groove, and the foot a little darker where it meets the table.
        const groove = f.sub(0.58).div(0.012);
        col.mulAssign(float(1).sub(exp(groove.mul(groove).negate()).mul(0.6)));
        col.mulAssign(fadeOut(0.82, 1.0, f).mul(0.5).add(0.5));
    });
    return {
        col, body, ring, ringCol,
    };
}

/** A reflected ray's coordinates on a studio panel's face, and how squarely it faces the panel. */
function onPanel(ray, light) {
    const facing = ray.dot(light.w).toVar();
    const lean = facing.max(0.05);
    return { a: ray.dot(light.across).div(lean), b: ray.dot(light.up).div(lean), facing };
}

/** The direction a ray from the lens (an orthographic view down -z) leaves a sphere's surface at `n`. */
const mirrorRay = (n, nz) => vec3(n.x.mul(nz).mul(2), n.y.mul(nz).mul(2), nz.mul(nz).mul(2).sub(1));

/**
 * The studio the glass reflects, by reflected direction: a tall window up and to the left with
 * glazing bars (the air sets how much evening is left in it), two strip lights behind the globe
 * that draw thin crescents along its rim, and the table below glowing faintly with the charge.
 */
function studio(n, nz, charge, K, A) {
    const { MAGENTA, VIOLET } = K;
    const ray = mirrorRay(n, nz).toVar();
    const win = onPanel(ray, WINDOW);
    const wa = win.a.toVar();
    const wb = win.b.toVar();
    const pane = fadeOut(0.22, 0.38, wa.abs()).mul(fadeOut(0.3, 0.5, wb.abs())).mul(smoothstep(0.2, 0.4, win.facing));
    const bars = float(1).sub(exp(wa.mul(wa).mul(-5000)).mul(0.6))
        .mul(float(1).sub(exp(wb.sub(0.08).mul(wb.sub(0.08)).mul(-5000)).mul(0.6)));
    // The light is brighter toward the window's top and fades toward its sill.
    const window = pane.mul(bars).mul(smoothstep(-0.48, 0.4, wb).mul(0.7).add(0.3));
    const right = onPanel(ray, STRIP_RIGHT);
    const strip = fadeOut(0.07, 0.14, right.a.abs()).mul(fadeOut(0.6, 0.85, right.b.abs()))
        .mul(smoothstep(0.2, 0.4, right.facing));
    const left = onPanel(ray, STRIP_LEFT);
    const kicker = fadeOut(0.05, 0.1, left.a.abs()).mul(fadeOut(0.35, 0.55, left.b.abs()))
        .mul(smoothstep(0.2, 0.4, left.facing));
    const below = smoothstep(0.2, 0.7, ray.y.negate());
    return KEY_LIGHT.mul(window.mul(3.8).mul(A.key))
        .add(vec3(0.5, 0.64, 1.0).mul(strip.mul(4.2).mul(A.key.mul(0.5).add(0.5))))
        .add(MAGENTA.mul(kicker.mul(1.6)))
        .add(VIOLET.mul(below.mul(0.1).mul(charge)));
}

/** The electrode: a frosted ball glowing white-hot at its heart, and the lit gas its filaments root in. */
function paintElectrode(ctx) {
    const {
        u, gq, rq, pxg, light, glow, blur, K,
    } = ctx;
    const {
        MAGENTA, VIOLET, HOT,
    } = K;
    const er = rq.div(ELECTRODE).toVar();
    const enz = sqrt(float(1).sub(er.mul(er)).max(0));
    const soft = pxg.mul(1.5 / ELECTRODE).mul(blur.mul(4).add(1));
    const ball = fadeOut(float(0.985).sub(soft), float(1), er);
    const mottle = gnoise(gq.mul(11).add(vec2(u.time.mul(0.07), 4.2)));
    // Hot at the heart, cooler toward the limb, with a bright rim where the glass ball turns away.
    const limb = float(1).sub(er).div(0.09);
    const surface = mix(mix(MAGENTA, HOT, 0.3).mul(0.34), HOT.mul(1.3), enz.mul(enz).mul(enz))
        .mul(mottle.mul(1.1).add(0.45))
        .add(HOT.mul(exp(limb.mul(limb).negate()).mul(0.4)));
    // The studio window caught on the ball: the one cue that it is round, not a flat disc.
    const glint = gq.div(ELECTRODE).sub(vec2(-0.42, 0.45));
    const spec = KEY_LIGHT.mul(exp(glint.dot(glint).mul(-40)).mul(0.5));
    // The lit gas round it, painted (the lightest tier has no bloom to supply it): the warm glow
    // close in, the cool one wide.
    const shell = rq.sub(ELECTRODE).div(0.026);
    const halo = rq.sub(ELECTRODE).max(0).div(0.09);
    const corona = mix(MAGENTA, HOT, 0.25).mul(exp(shell.mul(shell).negate()).mul(0.5))
        .add(MAGENTA.mul(exp(halo.mul(halo).negate()).mul(0.16)))
        .add(VIOLET.mul(exp(rq.mul(rq).mul(-9)).mul(0.16)));
    // The ball is exactly 0 outside the electrode: there only the gas round it shows.
    const lit = corona.toVar();
    If(er.lessThan(1.01), () => {
        lit.assign(surface.add(spec).mul(ball).add(corona));
    });
    light.addAssign(lit.mul(glow));
}

/**
 * One filament and its forks, in its own frame: `along` out from the electrode, `across` to the
 * side. The thread is the graph of a slowly morphing noise along its length, swaying like kelp (a
 * slow wave that runs out from the root and grows toward the tip); forks split off at a hashed
 * point and curve away; every branch that reaches the glass blooms there. The main branch's
 * contact is offered to the fern (only the nearest contact gets one: the fern costs noise).
 * `rows` are this filament's rows of layout data (see filamentData).
 *
 * Nothing here moves faster than the breath: the tip is soft (the thread fades out over a third
 * of the radius behind it, so its advance is a gradient, not a point), the glass starts to glow
 * in a wide pool while the tip is still on its way, and the hot point of the contact comes last
 * and finishes settling through the held breath (`settle`).
 */
function paintFilament(rows, forks, ctx) {
    const {
        u, gq, rq, light, breath, flow, coreWidth, minWidth, glowK, tailK, contact, charge, settle, K, A,
    } = ctx;
    const {
        HOT, PINK_GLOW, BLUE_GLOW, PINK_HAZE, BLUE_HAZE, TIP,
    } = K;
    const shape = rows[0].toVar();
    const motion = rows[1].toVar();
    const build = rows[2].toVar();
    const branch = rows[3].toVar();
    const style = rows[4].toVar();
    const seed = shape.w;
    const phase = motion.y;
    const focus = motion.w;
    const twist = branch.y;
    const side = build.w;
    const t = u.time;
    // In an air of fine lace every filament is lit; as the air turns bold, every third all but goes out.
    const gain = motion.z.mul(mix(style.x, float(1), smoothstep(0.12, 0.5, A.lace))).toVar();
    // The bearing wanders slowly: filaments drift round the electrode like smoke.
    const bearing = shape.x.add(u.season.sub(0.5).mul(0.48)).add(sin(t.mul(motion.x).add(phase)).mul(0.3))
        .add(sin(t.mul(motion.x.mul(2.6)).add(phase.mul(1.9))).mul(0.08)).toVar();
    const c = cos(bearing).toVar();
    const s = sin(bearing).toVar();
    const along = gq.x.mul(c).add(gq.y.mul(s)).toVar();
    const across = gq.y.mul(c).sub(gq.x.mul(s)).toVar();
    // How far out this pixel is along the filament's own (3D) radius: 1 at the glass.
    const k = along.div(shape.y).toVar();
    const kc = k.clamp(0, 1).toVar();
    // Each sets out at its own moment of the in-breath and is home by the top of it, eased at both
    // ends and never past the glass. Empty lungs: short stubs round the core.
    const stride = breath.sub(build.y).div(0.85).clamp(0, 1).toVar();
    const eased = mix(stride, stride.mul(stride).mul(float(3).sub(stride.mul(2))), 0.6);
    const raw = mix(float(0.47), float(1.07), eased).add(sin(t.mul(0.37).add(phase)).mul(0.012)).toVar();
    const tip = raw.min(1).toVar();
    // The glass feels the thread coming: a wide soft pool first, the hot point once it has landed,
    // steadying through the hold.
    // Both follow the breath itself, not the tip, so each takes a second or more however fast
    // the thread travels.
    const pool = smoothstep(build.y.add(0.35), build.y.add(0.85), breath).mul(gain).toVar();
    const landed = smoothstep(build.y.add(0.68), 1, breath).toVar();
    const touch = landed.mul(settle.mul(0.5).add(0.5)).mul(gain).toVar();
    // Near empty, the stubs round the core are soft tendrils of glow rather than hard pins.
    const sharp = smoothstep(0.4, 1, raw).mul(0.65).add(0.35).toVar();
    // The tip is soft while it travels and firms up once it holds the glass.
    const taper = mix(float(0.48), float(0.16), landed).toVar();
    // Offset from the contact point along the glass, undoing the foreshortening.
    const cu = along.sub(shape.y).div(shape.z).toVar();
    const cu2 = cu.mul(cu).toVar();
    const out = vec3(0).toVar();
    // The air's gas: a filament's own hue slides toward the pink end or the blue end.
    const pinker = branch.w.mul(A.gas.add(1));
    const bluer = branch.w.add(float(1).sub(branch.w).mul(A.gas));
    const hue = mix(pinker, bluer, step(0, A.gas)).toVar();
    // Pink-white at the root, cooling toward blue where it reaches the glass.
    const glowTint = mix(mix(PINK_GLOW, BLUE_GLOW, hue), TIP, kc.mul(kc).mul(0.55)).toVar();
    const wander = float(0).toVar();
    // Where a thread meets the glass: a soft pool, then a hot point, flattened as the glass turns away.
    const bloom = (rho2, weight) => HOT.mul(exp(rho2.mul(-1400)).mul(1.9)).mul(touch)
        .add(glowTint.mul(exp(rho2.mul(-90)).mul(0.29)).mul(pool))
        .mul(weight);
    // Offer this contact to the fern if it is the nearest so far.
    const offer = (rho2) => {
        const closer = rho2.lessThan(contact.d);
        contact.at.assign(select(closer, vec2(cu, across.sub(wander)), contact.at));
        contact.gain.assign(select(closer, touch, contact.gain));
        contact.seed.assign(select(closer, seed, contact.seed));
        contact.d.assign(min(contact.d, rho2));
    };

    If(k.greaterThan(ELECTRODE - 0.03), () => {
        // Free to wander soon after leaving the electrode, so even the empty-lung stubs curl.
        const loose = smoothstep(ELECTRODE, ELECTRODE + 0.3, kc);
        wander.assign(gnoise(vec2(kc.mul(2.2).add(seed), flow.add(seed.mul(0.61)))).sub(0.5).mul(0.5)
            // Kelp in slow water: a swell runs out along the thread, wider toward its free end.
            .add(sin(t.mul(style.y).sub(kc.mul(2.6)).add(phase.mul(3.1))).mul(kc.mul(kc)).mul(A.sway.mul(0.05)))
            .add(sin(kc.mul(twist).add(t.mul(0.45)).add(phase)).mul(0.009))
            .add(sin(kc.mul(twist.mul(2.3)).sub(t.mul(0.33)).add(phase.mul(2.3))).mul(0.0025))
            .mul(loose));
        // Charge travels outward along the thread in slow swells (quicker while the lungs fill): about
        // four seconds from bright to dim at any point, so the plasma lives without ever flickering.
        const swell = sin(k.mul(8).sub(flow.mul(14)).add(phase)).mul(0.1).add(1)
            .add(u.rise.mul(kc).mul(0.18))
            .toVar();
        const hazeTint = mix(PINK_HAZE, BLUE_HAZE, hue).toVar();
        // Behind the electrode the lens's narrow focus softens the threads (focus > 1 there). Bold
        // streamers are thicker than lace.
        const coreScale = coreWidth.mul(build.x).mul(focus).mul(float(1.3).sub(kc.mul(0.5)))
            .mul(mix(float(1.3), float(0.86), A.lace))
            .toVar();
        const glowFocus = glowK.div(focus).toVar();
        // Some filaments carry more of the current; those behind the electrode shine through more gas.
        const current = gain.mul(0.6).add(0.4).mul(swell).toVar();

        const thread = (lateral, from, scale, weight, rootBoost = 0) => {
            const d = across.sub(lateral).toVar();
            const d2 = d.mul(d).toVar();
            const start = float(from);
            // A thread is exactly dark up to its start and from its tip on (its aura is gone by
            // tip + 0.07): skip its light there.
            If(k.greaterThan(start).and(k.lessThan(tip.add(0.08))), () => {
                // A thread finer than a pixel is drawn a pixel wide and dimmed to match (no dotted lines).
                const fine = coreScale.mul(scale).toVar();
                const w = max(fine, minWidth).toVar();
                const span = smoothstep(start, start.add(0.04), k).mul(fadeOut(tip.sub(taper), tip, k));
                const aura = smoothstep(start, start.add(0.06), k)
                    .mul(fadeOut(tip.sub(taper.mul(0.6)), tip.add(0.07), k));
                let core = exp(d2.div(w.mul(w)).negate()).mul(span).mul(fine.div(w)).mul(sharp);
                if (rootBoost) {
                    const root = k.sub(ELECTRODE).mul(7);
                    core = core.mul(exp(root.mul(root).negate()).mul(rootBoost).add(1));
                }
                const glow = exp(d2.mul(glowFocus).negate()).mul(aura);
                const tail = float(1).div(d2.mul(tailK).add(1)).mul(aura);
                out.addAssign(HOT.mul(core.mul(2.2)).add(glowTint.mul(glow.mul(0.45)))
                    .add(hazeTint.mul(tail.mul(0.012)))
                    .mul(current.mul(weight)));
            });
            const rho2 = cu2.add(d2).toVar();
            If(pool.greaterThan(0), () => {
                out.addAssign(bloom(rho2, weight));
            });
            return rho2;
        };

        offer(thread(wander, ELECTRODE - 0.03, 1, 1, 0.9));

        // Forks split off and curve away; each starts tangent to its parent so the branching reads.
        // Lace forks wide and bright; bold streamers keep their forks close and faint.
        const jitter = (kk, rate, offset) => sin(k.mul(twist.mul(kk)).add(t.mul(rate)).add(phase.mul(offset)));
        const spread = branch.x.mul(side).mul(mix(float(0.7), float(1.15), A.lace)).toVar();
        const forked = mix(float(0.45), float(1.1), A.lace).toVar();
        const forkAt = build.z.toVar();
        const da = k.sub(forkAt).max(0).toVar();
        const forkA = wander.add(da.mul(smoothstep(0, 0.2, da)).mul(spread))
            .add(jitter(1.7, 0.5, 3.1).mul(da).mul(0.05)).toVar();
        thread(forkA, forkAt, 0.72, forked.mul(0.62));
        const forkBAt = forkAt.add(0.12).toVar();
        const db = k.sub(forkBAt).max(0).toVar();
        const forkB = wander.sub(db.mul(smoothstep(0, 0.18, db)).mul(spread.mul(0.85)))
            .add(jitter(2.1, -0.42, 1.3).mul(db).mul(0.05));
        thread(forkB, forkBAt, 0.62, forked.mul(0.5));
        if (forks > 2) {
            const forkCAt = forkAt.add(0.22).toVar();
            const dc = k.sub(forkCAt).max(0).toVar();
            const forkC = forkA.add(dc.mul(smoothstep(0, 0.14, dc)).mul(side.mul(0.26)))
                .add(jitter(2.9, 0.6, 0.7).mul(dc).mul(0.04));
            thread(forkC, forkCAt, 0.5, forked.mul(0.38));
        }
    }).Else(() => {
        // Up to the main thread's start every thread is exactly dark, and all of them run straight
        // (`loose` is 0 here, so the wander is, and so is each fork's offset): only the blooms and
        // the offer remain, all at the same distance from the contact.
        const d2 = across.mul(across).toVar();
        const rho2 = cu2.add(d2).toVar();
        const forked = mix(float(0.45), float(1.1), A.lace);
        const weights = float(1).add(forked.mul(forks > 2 ? 1.5 : 1.12));
        If(pool.greaterThan(0), () => {
            out.addAssign(bloom(rho2, weights));
        });
        offer(rho2);
    });
    // Filaments aimed away from the lens pass behind the electrode.
    const shown = mix(smoothstep(ELECTRODE * 0.9, ELECTRODE * 1.12, rq), float(1), branch.z);
    light.addAssign(out.mul(shown).mul(charge));
}

/**
 * The fern: where the nearest filament touches the glass, the discharge spreads over the inner
 * surface in fine branching veins. Veins are the zero crossings of a noise sampled by direction
 * from the contact (no angle seam) and pushed along as the radius grows, so they wander and split.
 */
function paintFern(ctx) {
    const {
        u, contact, light, charge, K,
    } = ctx;
    const { MAGENTA, HOT } = K;
    const o = contact.at;
    const rho = length(o).toVar();
    // The fern spreads further as the contact settles in.
    const size = contact.gain.mul(0.06).add(0.045).toVar();
    // With no contact (gain 0) the fern is exactly dark, and so it is eleven sizes out, where its
    // spread underflows to 0: skip its noise there.
    If(contact.gain.greaterThan(0).and(rho.lessThan(size.mul(11))), () => {
        const dir = o.div(rho.max(1e-4)).toVar();
        const t = u.time;
        const n1 = gnoise(dir.mul(1.3).add(vec2(contact.seed, rho.mul(7).sub(t.mul(0.05)))));
        const n2 = gnoise(dir.mul(2.9).add(vec2(contact.seed.add(7.7), rho.mul(14).add(t.mul(0.04)))));
        const vein = (n) => {
            const v = float(1).sub(n.sub(0.5).abs().mul(2)).max(0).toVar();
            const v2 = v.mul(v);
            const v4 = v2.mul(v2);
            return v4.mul(v4).mul(v2);
        };
        const lines = vein(n1).add(vein(n2).mul(0.3)).toVar();
        const spread = exp(rho.mul(rho).div(size.mul(size)).negate()).mul(smoothstep(0.006, 0.035, rho));
        light.addAssign(mix(MAGENTA, HOT, lines.mul(0.6)).mul(lines.mul(spread).mul(contact.gain).mul(0.95)
            .mul(charge)));
    });
}

/** A short streak of light on the glass at `at` (the globe's units), bent along the glass's curve. */
function glintOn(gq, at, across, alongWidth) {
    const r0 = Math.hypot(...at);
    const rx = at[0] / r0;
    const ry = at[1] / r0;
    const dr = gq.x.mul(rx).add(gq.y.mul(ry)).sub(r0).div(across);
    const dt = gq.y.mul(rx).sub(gq.x.mul(ry)).div(alongWidth);
    return exp(dr.mul(dr).add(dt.mul(dt)).negate());
}

/**
 * The glass itself: the studio reflected with Schlick's Fresnel (stronger in the smudges), the same
 * window a second time, upside down and faint, in the far inner wall (the sign of a hollow ball),
 * the room's lamps as small warm glints, the shell's thickness seen edge-on at the silhouette, the
 * discharge's light gathered near the rim, and dust specks lit by whatever shines near them.
 */
function paintGlass(ctx) {
    const {
        gq, rq, nz, F, pxg, blur, light, charge, K, A, M,
    } = ctx;
    const { BLUE, VIOLET } = K;
    const env = studio(gq, nz, charge, K, A).toVar();
    const smudge = smoothstep(0.5, 0.78, fbm(gq.mul(2.8).add(vec2(7.1, 2.3)), 2)).toVar();
    const shine = env.mul(F).mul(1.19).toVar();
    const surface = shine.mul(smudge.mul(0.9).add(0.7)).toVar();
    // Smudges scatter a little of the discharge's light across the glass.
    surface.addAssign(light.mul(smudge).mul(0.05));
    // The far inner wall is a hollow mirror: it shows the window again, small and upside down.
    const back = gq.mul(-0.84).toVar();
    const backZ = sqrt(float(1).sub(back.dot(back)).max(0)).toVar();
    const ghost = onPanel(mirrorRay(back, backZ), WINDOW);
    const ghostPane = fadeOut(0.2, 0.42, ghost.a.abs()).mul(fadeOut(0.28, 0.55, ghost.b.abs()))
        .mul(smoothstep(0.2, 0.4, ghost.facing));
    surface.addAssign(KEY_LIGHT.mul(ghostPane.mul(0.05).mul(A.key)));
    // The lamps of the room, each a short warm streak bent along the glass.
    const glints = glintOn(gq, [0.86, 0.31], 0.008, 0.05).add(glintOn(gq, [0.91, -0.13], 0.007, 0.035).mul(0.7))
        .add(glintOn(gq, [-0.85, -0.37], 0.008, 0.045).mul(0.6));
    surface.addAssign(vec3(...M.lamps.glint).mul(A.lampTone).mul(glints.mul(A.lamps).mul(0.4)));
    const w = max(float(0.0065), pxg.mul(1.4)).mul(blur.mul(2).add(1));
    const outer = float(1).sub(rq).div(w);
    const inner = float(0.966).sub(rq).div(w);
    surface.addAssign(mix(BLUE, KEY_LIGHT, 0.5).mul(exp(outer.mul(outer).negate()).mul(0.4))
        .add(VIOLET.mul(exp(inner.mul(inner).negate()).mul(0.12))));
    // The shell seen edge-on gathers the discharge's light into a soft ring inside the rim.
    const shell = float(1).sub(rq).div(0.05);
    surface.addAssign(VIOLET.mul(exp(shell.mul(shell).negate()).mul(0.07).mul(charge)));
    const dq = gq.mul(36).toVar();
    const cell = floor(dq).toVar();
    const spot = hash22(cell.add(1.7)).mul(0.8).add(0.1);
    const dd = length(fract(dq).sub(spot)).div(36);
    const size = max(float(0.0026), pxg.mul(0.9));
    const speck = exp(dd.mul(dd).div(size.mul(size)).negate()).mul(step(0.9, hash21(cell.add(5.3))));
    surface.addAssign(speck.mul(shine.mul(2).add(light.mul(0.12)).add(0.006)));
    return surface;
}

/**
 * A fingertip on the glass: now and then one filament reaches slowly out to a single spot on the
 * front of the globe, as if someone had laid a finger there. It thickens and holds on for a few
 * seconds, the spot glowing in a soft pad with a fern of discharge round it, while the other
 * filaments give up a little of their light; then it lets go and withdraws. Every change ramps over
 * a second or more.
 */
function paintTouch(ctx, ev, on) {
    const {
        gq, light, coreWidth, minWidth, glowK, tailK, contact, flow, K,
    } = ctx;
    const {
        HOT, PINK_GLOW, BLUE_GLOW, PINK_HAZE,
    } = K;
    const id = ev.z;
    // Anywhere on the glass's front face but low down, where the base would hide it.
    const bearing = id.mul(Math.PI * 1.5).sub(Math.PI * 0.25).toVar();
    const dir = vec2(cos(bearing), sin(bearing)).toVar();
    const rho = mix(float(0.45), float(0.76), hash21(vec2(id, 3.3))).toVar();
    const across = gq.y.mul(dir.x).sub(gq.x.mul(dir.y)).toVar();
    const k = gq.dot(dir).div(rho).toVar();
    const kc = k.clamp(0, 1);
    // It reaches out slowly, holds on, then lets go and withdraws.
    const tip = smoothstep(0.0, 0.3, ev.y).mul(fadeOut(0.74, 1.0, ev.y)).mul(1 - ELECTRODE).add(ELECTRODE)
        .toVar();
    // Pinned at the electrode and at the fingertip, free to wander between.
    const wander = gnoise(vec2(kc.mul(2.6).add(id.mul(13)), flow.mul(1.4).add(id.mul(5)))).sub(0.5).mul(0.16)
        .mul(sin(kc.mul(Math.PI)));
    const d = across.sub(wander);
    const d2 = d.mul(d).toVar();
    const fine = coreWidth.mul(1.6).toVar();
    const w = max(fine, minWidth);
    const span = smoothstep(ELECTRODE - 0.02, ELECTRODE + 0.03, k).mul(fadeOut(tip.sub(0.2), tip.add(0.005), k))
        .toVar();
    const core = exp(d2.div(w.mul(w)).negate()).mul(span).mul(fine.div(w));
    const glowT = exp(d2.mul(glowK).mul(0.5).negate()).mul(span);
    const tail = float(1).div(d2.mul(tailK).mul(0.6).add(1)).mul(span);
    const tint = mix(PINK_GLOW, BLUE_GLOW, 0.35).toVar();
    light.addAssign(HOT.mul(core.mul(2.2)).add(tint.mul(glowT.mul(0.7))).add(PINK_HAZE.mul(tail.mul(0.025))).mul(on));
    // The fingertip: a pad of light where the thread holds the glass, foreshortened as the glass turns.
    const stick = smoothstep(0.24, 0.4, ev.y).mul(fadeOut(0.66, 0.8, ev.y)).mul(on).toVar();
    const nzT = sqrt(float(1).sub(rho.mul(rho))).max(0.3);
    const ou = gq.dot(dir).sub(rho).div(nzT).toVar();
    const rr2 = ou.mul(ou).add(across.mul(across)).toVar();
    const pad = exp(rr2.div(0.0055).negate());
    const ring = rr2.sqrt().sub(0.07).div(0.013);
    light.addAssign(HOT.mul(exp(rr2.mul(-1600)).mul(1.8))
        .add(tint.mul(pad.mul(0.5).add(exp(ring.mul(ring).negate()).mul(0.28))))
        .mul(stick));
    // The fern spreads over the glass round the fingertip.
    const closer = rr2.lessThan(contact.d).and(stick.greaterThan(0.01));
    contact.at.assign(select(closer, vec2(ou, across), contact.at));
    contact.gain.assign(select(closer, stick, contact.gain));
    contact.seed.assign(select(closer, id.mul(50), contact.seed));
    contact.d.assign(select(closer, rr2, contact.d));
}

/** A spark of static: a speck of light that leaves the top of the glass and drifts up, fading. */
function paintSpark(g, ev, pxg, K) {
    const id = ev.z;
    const t = ev.y;
    // It leaves the glass's upper flank, left or right, and climbs a little way.
    const side = hash21(vec2(id, 1.9)).sub(0.5).sign();
    const a = float(Math.PI / 2).add(side.mul(mix(float(0.45), float(1.1), hash21(vec2(id, 2.6)))));
    const start = vec2(cos(a), sin(a)).mul(1.02);
    const pos = start.add(vec2(
        sin(t.mul(6).add(id.mul(30))).mul(0.025).add(cos(a).mul(0.12).mul(t)),
        t.mul(0.3),
    ));
    const o = g.sub(pos);
    const d2 = o.dot(o).toVar();
    const w = pxg.mul(1.4).add(0.004);
    const glint = exp(d2.div(w.mul(w)).negate()).mul(1.6).add(exp(d2.mul(-900)).mul(0.14));
    const fade = smoothstep(0, 0.25, t).mul(fadeOut(0.4, 1, t));
    return mix(K.HOT, K.PINK_GLOW, 0.3).mul(glint).mul(fade);
}

/**
 * The versions of this world a visit can show (stage/breath-moods.js); the first is the poster's.
 * Colours are linear RGB (see paletteOf). `lamps` are the room's drifting lights (their tints, how
 * bright, the colour of their light on the drapes, their glint on the glass); `drapes` how much
 * the far wall's cloth shows; `parting` where two drapes are pulled apart onto the evening (x as a
 * fraction of the half-width, the gap's half-width at the floor); `window` swaps drapes and lamps
 * for a rainy window onto a city;
 * `neon` hangs two signs on the far wall (their colours); `smoke` how much the hanging smoke shows
 * and how fast it moves; `lacquer` the table's own colour; `dust` the motes'; `touch`/`spark` the
 * rare events (period s, chance per period); `airs` what this mood changes in the shared airs.
 */
const BLUE_COLORS = {
    hot: [1.0, 0.86, 0.96],
    magenta: [1.0, 0.36, 0.86],
    violet: [0.2, 0.36, 1.0],
    blue: [0.12, 0.3, 1.0],
    night: [0.0017, 0.0026, 0.0078],
    pinkGlow: [1.0, 0.3, 0.74],
    blueGlow: [0.16, 0.4, 1.0],
    pinkHaze: [0.62, 0.3, 1.0],
    blueHaze: [0.12, 0.34, 1.0],
    tip: [0.22, 0.5, 1.0],
};
const BLUE_GRADE = {
    shadows: [0.93, 0.96, 1.08], highlights: [1.03, 0.98, 1.02], saturation: 1.08, contrast: 1.05, vignette: 0.45,
};
/** Candlelight, peach, rose and a little ice: the lamps of a warm dark room. */
const WARM_LAMPS = [[1.0, 0.58, 0.22], [1.0, 0.72, 0.46], [1.0, 0.44, 0.4], [1.0, 0.62, 0.3], [0.5, 0.68, 1.0]];
export const MOODS = Object.freeze([
    {
        id: 'violet-studio',
        name: 'Indigo Studio',
        colors: BLUE_COLORS,
        lamps: {
            tints: WARM_LAMPS, gain: 1, wash: [1.0, 0.5, 0.2], glint: [1.0, 0.7, 0.42],
        },
        drapes: 1,
        parting: { x: -0.63, half: 0.12 },
        window: false,
        smoke: { gain: 1, speed: 1 },
        lacquer: [0.002, 0.0022, 0.0052],
        dust: [[0.6, 0.72, 1.0], [1.0, 0.72, 0.8]],
        shaftTint: [0.72, 0.8, 1.0],
        grade: BLUE_GRADE,
        touch: { period: 30, chance: 0.6 },
        spark: { period: 15, chance: 0.55 },
    },
    {
        id: 'rainy-window',
        name: 'Rain on the Window',
        colors: {
            ...BLUE_COLORS,
            magenta: [0.86, 0.4, 1.0],
            pinkGlow: [0.9, 0.36, 0.95],
            blueGlow: [0.2, 0.44, 1.0],
            tip: [0.26, 0.52, 1.0],
        },
        lamps: {
            tints: [], gain: 0, wash: [1.0, 0.5, 0.2], glint: [1.0, 0.6, 0.3],
        },
        drapes: 0,
        window: true,
        smoke: { gain: 0.6, speed: 1 },
        lacquer: [0.002, 0.002, 0.0038],
        dust: [[0.62, 0.72, 1.0], [0.9, 0.7, 1.0]],
        shaftTint: [0.75, 0.8, 1.0],
        grade: {
            shadows: [0.95, 0.96, 1.06],
            highlights: [1.03, 0.98, 1.0],
            saturation: 1.06,
            contrast: 1.05,
            vignette: 0.45,
        },
        touch: { period: 30, chance: 0.6 },
        spark: { period: 18, chance: 0.5 },
    },
    {
        id: 'teal-smoke',
        name: 'Teal Smoke',
        colors: {
            hot: [0.84, 1.0, 0.97],
            magenta: [0.2, 0.9, 0.85],
            violet: [0.1, 0.62, 0.8],
            blue: [0.08, 0.5, 0.7],
            night: [0.0016, 0.0036, 0.0042],
            pinkGlow: [0.3, 1.0, 0.82],
            blueGlow: [0.12, 0.6, 0.95],
            pinkHaze: [0.15, 0.8, 0.8],
            blueHaze: [0.1, 0.45, 0.95],
            tip: [0.18, 0.6, 0.95],
        },
        lamps: {
            tints: [[1.0, 0.6, 0.3], [0.2, 0.8, 0.8], [1.0, 0.74, 0.5], [0.3, 0.85, 0.7], [1.0, 0.5, 0.3]],
            gain: 0.9,
            wash: [0.6, 0.36, 0.2],
            glint: [1.0, 0.72, 0.45],
        },
        drapes: 0.75,
        window: false,
        smoke: { gain: 2.4, speed: 1.6 },
        lacquer: [0.0018, 0.0032, 0.0036],
        dust: [[0.5, 0.95, 1.0], [0.4, 0.8, 0.95]],
        shaftTint: [0.7, 1.0, 1.0],
        grade: {
            shadows: [0.94, 1.0, 1.03], highlights: [1.0, 1.02, 1.0], saturation: 1.05, contrast: 1.05, vignette: 0.45,
        },
        touch: { period: 30, chance: 0.6 },
        spark: { period: 15, chance: 0.55 },
    },
    {
        id: 'amber-neon',
        name: 'Amber Neon',
        colors: {
            hot: [1.0, 0.9, 0.8],
            magenta: [1.0, 0.32, 0.55],
            violet: [1.0, 0.42, 0.22],
            blue: [0.7, 0.25, 0.35],
            night: [0.0052, 0.003, 0.0034],
            pinkGlow: [1.0, 0.22, 0.62],
            blueGlow: [1.0, 0.52, 0.14],
            pinkHaze: [1.0, 0.3, 0.45],
            blueHaze: [1.0, 0.45, 0.15],
            tip: [1.0, 0.3, 0.3],
        },
        lamps: {
            tints: [[1.0, 0.3, 0.6], [1.0, 0.6, 0.2], [0.2, 0.8, 0.8], [1.0, 0.85, 0.6], [1.0, 0.45, 0.3]],
            gain: 1.1,
            wash: [1.0, 0.36, 0.3],
            glint: [1.0, 0.5, 0.6],
        },
        drapes: 0.8,
        window: false,
        neon: [[1.0, 0.25, 0.55], [1.0, 0.55, 0.15]],
        smoke: { gain: 1.5, speed: 1 },
        lacquer: [0.0045, 0.0026, 0.002],
        dust: [[1.0, 0.7, 0.45], [1.0, 0.45, 0.6]],
        shaftTint: [1.0, 0.75, 0.6],
        grade: {
            shadows: [1.02, 0.95, 0.96],
            highlights: [1.04, 0.98, 0.94],
            saturation: 1.05,
            contrast: 1.05,
            vignette: 0.45,
        },
        touch: { period: 30, chance: 0.6 },
        spark: { period: 15, chance: 0.55 },
    },
]);

/**
 * The airs every mood passes through (stage/breath-airs.js), the mood's own look first. Each is a
 * state of the room and of the gas:
 *
 *   lamps, lampTone   how bright the room's lamps are and the colour they lean to
 *   wall, warm        how far the globe's light carries on the drapes, and the lamps' light on them
 *   haze              how much smoke hangs in the air (the globe lights it)
 *   key               how much evening shows between the parted drapes and in its image on the glass
 *   gas               the filaments' colour: below 0 they turn to the pink end, above to the blue
 *   lace              1: every filament lit, fine, widely forked; 0: a few bold, thick streamers
 *   sway              how widely the threads sway
 *   bloom             the lens's glow
 *   city, rain        the window mood: the city's lights, and how wet the pane is
 *   signA, signB      the neon mood: its two signs
 */
export const AIRS = Object.freeze([
    {
        id: 'still',
        name: 'Still Room',
        lamps: 1,
        lampTone: [1, 1, 1],
        wall: 1,
        warm: 1,
        haze: 1,
        key: 1,
        gas: 0,
        lace: 0.6,
        sway: 1,
        bloom: 0.3,
        city: 1,
        rain: 0.4,
        signA: 1,
        signB: 1,
    },
    {
        id: 'lamplight',
        name: 'Lamplight',
        lamps: 1.7,
        lampTone: [1.0, 0.92, 0.8],
        wall: 0.8,
        warm: 2.3,
        haze: 1.15,
        key: 0.7,
        gas: -0.5,
        lace: 0.12,
        sway: 0.8,
        bloom: 0.28,
        city: 1.3,
        rain: 0.22,
        signA: 1.3,
        signB: 0.7,
    },
    {
        id: 'smoke',
        name: 'Hanging Smoke',
        lamps: 0.85,
        lampTone: [1.0, 0.96, 0.92],
        wall: 1.2,
        warm: 1.3,
        haze: 2.6,
        key: 0.55,
        gas: 0.3,
        lace: 0.5,
        sway: 1.35,
        bloom: 0.37,
        city: 0.85,
        rain: 0.95,
        signA: 0.8,
        signB: 1.25,
    },
    {
        id: 'lights-out',
        name: 'Lights Out',
        lamps: 0.28,
        lampTone: [0.8, 0.9, 1.15],
        wall: 1.5,
        warm: 0.3,
        haze: 0.8,
        key: 0.3,
        gas: 0.75,
        lace: 1,
        sway: 1,
        bloom: 0.34,
        city: 0.5,
        rain: 0.6,
        signA: 0.3,
        signB: 0.45,
    },
    {
        id: 'blue-hour',
        name: 'Blue Hour',
        lamps: 0.55,
        lampTone: [1.0, 0.9, 0.86],
        wall: 1.05,
        warm: 0.7,
        haze: 1.2,
        key: 1.7,
        gas: -0.2,
        lace: 0.82,
        sway: 1.2,
        bloom: 0.31,
        city: 1.15,
        rain: 0.5,
        signA: 1.2,
        signB: 1,
    },
]);

export function createStormWorld({ u, quality, mood = MOODS[0] }) {
    const { octaves, detail } = quality;
    const M = mood;
    const K = paletteOf(M);
    const airs = createAirs(AIRS.map((air) => ({ ...air })), { seconds: 64 });
    const A = airs.u;
    // Phones keep eight filaments: fewer and the globe reads as a sparse star.
    const count = Math.max(8, Math.round(14 * detail));
    const filaments = filamentData(filamentLayout(count));
    const forks = detail >= 0.6 ? 3 : 2;
    const lamps = createLamps(u, M, detail);
    const hazeOctaves = Math.max(2, octaves - 2);
    /** How settled the held breath is (0..1): the contacts' hot points finish growing through the hold. */
    const settle = uniform(0);
    const lens = { bloom: 0.3 };

    const backdrop = Fn(() => {
        const p = backdropPoint(u).toVar();
        // As large as the short axis allows: a landscape screen's height, a phone's width.
        const R = mix(float(RADIUS[0]), float(RADIUS[1]), smoothstep(1.2, 2.0, u.ext.y)).toVar();
        const pxg = u.px.div(R).toVar();
        const b = u.breathSoft.toVar();
        const charge = b.mul(0.68).add(0.38).add(u.radiance.mul(0.26)).toVar();
        const glow = b.mul(0.45).add(0.75).toVar();
        // The light the globe casts on the room swings wider than its own: the wall, the smoke and
        // the table go from a faint wash to full glow with the breath.
        const cast = b.mul(0.91).add(0.23).add(u.release.mul(0.29)).toVar();
        // Breath-paced crawl: the filaments' shapes evolve a little faster while the lungs fill.
        const flow = u.time.mul(0.06).add(u.breathInt.mul(0.05)).toVar();

        const g = layer(p, u, 1).div(R).toVar();
        const r = length(g).toVar();
        // Table pixels fold about the contact line: the globe is painted once, at the folded point.
        const belowG = step(g.y, MIRROR).toVar();
        // Foreshorten the virtual image along the tabletop in a wide frame.
        // Keep the fold at the foot and shade the reflected glass only once.
        const depthScale = mix(float(2.12), float(1), smoothstep(1.1, 1.8, u.ext.y));
        const reflectionY = float(MIRROR).sub(g.y).mul(depthScale).add(MIRROR);
        const gq = vec2(g.x, mix(g.y, reflectionY, belowG)).toVar();
        const rq = length(gq).toVar();
        const sunk = float(MIRROR).sub(g.y).max(0).toVar();
        const blur = sunk.mul(1.08).min(1.8).toVar();
        const nz = sqrt(float(1).sub(rq.mul(rq)).max(0)).toVar();
        const F = fresnel(nz, 0.04).toVar();
        // The base folds about its own front edge.
        const out = g.x.div(FOOT);
        const footFront = float(FOOT_Y).sub(sqrt(float(1).sub(out.mul(out)).max(0)).mul(FOOT * TILT)).toVar();
        const belowB = step(g.y, footFront).toVar();
        const baseY = footFront.sub(g.y).mul(depthScale).add(footFront);
        const gb = vec2(g.x, mix(g.y, baseY, belowB)).toVar();

        // The room: seen directly, through the glass, or in the table. The glass is a hollow ball:
        // through its middle the room is all but undisturbed, and toward its edge, where the
        // wall of glass is seen ever more edge-on, the room is drawn in and squeezed.
        const rim = rq.min(1).toVar();
        const rim2 = rim.mul(rim).toVar();
        const bend = rim2.mul(rim2).mul(0.13).add(float(1).sub(nz).mul(0.05));
        const refract = p.sub(gq.mul(R).mul(bend)).toVar();
        const behind = mix(p, refract, step(rq, 1)).toVar();
        // The mirror point, taken back through the camera rig: the reflection meets the room exactly.
        const mirrored = vec2(g.x, float(2 * HORIZON).sub(g.y)).mul(R).sub(u.pan).mul(u.zoom)
            .toVar();
        const roomP = mix(behind, mirrored, step(g.y, HORIZON)).toVar();
        const room = paintRoom(roomP, u, {
            lamps, octaves: hazeOctaves, horizonY: R.mul(HORIZON), K, M, A, charge: cast,
        });

        // The globe's interior and its glass, only where the (folded) pixel is inside the glass.
        const light = vec3(0).toVar();
        const surface = vec3(0).toVar();
        const contact = {
            at: vec2(9, 9).toVar(), gain: float(0).toVar(), seed: float(0).toVar(), d: float(100).toVar(),
        };
        // In the table's reflection the glow widens and dims: a soft mirror.
        const coreWidth = blur.mul(2.5).add(1).mul(0.0052).toVar();
        const minWidth = pxg.mul(0.9).mul(blur.mul(2.5).add(1)).toVar();
        const glowW = float(0.022).mul(blur.add(1));
        const glowK = float(1).div(glowW.mul(glowW)).toVar();
        const tailW = float(0.07).mul(blur.mul(0.6).add(1));
        const tailK = float(1).div(tailW.mul(tailW)).toVar();
        const widths = {
            coreWidth, minWidth, glowK, tailK,
        };
        const ctx = {
            u, gq, rq, nz, F, pxg, blur, light, charge, glow, breath: b, flow, contact, settle, K, A, M, ...widths,
        };
        // A fingertip on the glass, now and then (paintTouch); the visit's seed sets the timetable.
        const touchSalt = u.seed.mul(37.1).add(2.3);
        const touchEv = eventWindow(u.time, float(M.touch.period), float(11), float(M.touch.chance), touchSalt)
            .toVar();
        const touchOn = touchEv.x.mul(u.life).toVar();
        const edge = pxg.mul(1.5).mul(blur.mul(3).add(1)).toVar();
        const hx = gq.x.div(HOLE);
        const holeFront = float(COLLAR).sub(sqrt(float(1).sub(hx.mul(hx)).max(0)).mul(HOLE * TILT)).toVar();
        // The globe shows only through its glass, which is exactly 0 from the rim out and below the
        // front of the hole the glass sinks into: paint it only inside.
        If(rq.lessThan(1.001).and(gq.y.greaterThan(holeFront.sub(edge))), () => {
            paintElectrode(ctx);
            // Thin luminous gas between the filaments, stirring slowly: the globe is never empty,
            // and with the lungs empty this mist round the core is what glows on.
            const wisps = gnoise3(vec3(gq.mul(2.6), u.time.mul(0.05))).toVar();
            const inside = float(1).sub(rq.mul(rq)).max(0);
            const dense = float(1).div(rq.mul(rq).mul(5).add(1));
            light.addAssign(mix(K.VIOLET, K.MAGENTA, wisps.mul(dense).mul(0.6))
                .mul(wisps.mul(wisps).mul(0.26).mul(inside).mul(dense.mul(0.85).add(0.15))
                    .mul(charge.mul(0.6).add(0.4))));
            // While a finger holds the glass it draws the current: the others give up a little light.
            const shared = { ...ctx, charge: charge.mul(float(1).sub(touchOn.mul(0.3))).toVar() };
            Loop(count, ({ i }) => {
                const first = i.mul(ROWS);
                const rows = Array.from({ length: ROWS }, (_, row) => filaments.element(first.add(row)));
                paintFilament(rows, forks, shared);
            });
            If(touchOn.greaterThan(0.001), () => {
                paintTouch(ctx, touchEv, touchOn);
            });
            paintFern(ctx);
            surface.assign(paintGlass(ctx));
            // Ionised gas remains on the shell as the current retreats.
            const after = exp(rq.sub(0.91).pow2().mul(-72)).mul(wisps);
            surface.addAssign(K.BLUE.mul(after).mul(u.release.mul(0.18).add(u.rest.mul(0.064))
                .add(u.crest.mul(0.092))));
        });

        const glass = fadeOut(float(1).sub(edge.mul(2)), float(1), rq)
            .mul(smoothstep(holeFront.sub(edge), holeFront.add(edge), gq.y)).toVar();
        // Seen edge-on the wall of glass is long: it holds back more of the room behind it.
        const transmit = float(1).sub(F).mul(0.88).mul(float(1).sub(rim2.mul(rim2).mul(rim2).mul(0.3)))
            .toVar();
        const base = paintBase(gb, pxg, glow, K);
        const globeLight = light.add(surface).toVar();
        const airGlow = (radius) => {
            const away = radius.sub(0.92).max(0);
            return float(1).div(away.mul(away).mul(6).add(1));
        };

        // The scene in front: room or table, then the collar ring, the glass, the base.
        const onTable = fadeOut(HORIZON - 0.004, HORIZON + 0.004, g.y).toVar();
        const col = room.col.toVar();
        // Above the horizon there is no table (onTable is exactly 0): skip it and what it mirrors.
        If(onTable.greaterThan(0), () => {
            const table = paintTable(g, cast, FOOT_Y, K, M);
            // What the table mirrors: the room, the folded globe and base, fading with distance.
            const glassM = glass.mul(belowG).toVar();
            const image = room.col.mul(float(1).sub(glassM.mul(float(1).sub(transmit))))
                .add(globeLight.mul(glassM).div(blur.mul(1.3).add(1))).toVar();
            image.assign(mix(image, base.col, base.body.mul(belowB)));
            image.addAssign(K.VIOLET.mul(airGlow(rq).mul(0.05).mul(charge).mul(belowG)));
            const tableColor = table.diffuse.add(image.mul(table.reflect).mul(exp(sunk.mul(-0.5))));
            col.assign(mix(room.col, tableColor, onTable));
        });
        col.assign(mix(col, base.ringCol, base.ring.mul(float(1).sub(belowB))));
        const glassD = glass.mul(float(1).sub(belowG)).toVar();
        col.assign(col.mul(float(1).sub(glassD.mul(float(1).sub(transmit)))).add(globeLight.mul(glassD)));
        col.assign(mix(col, base.col, base.body.mul(float(1).sub(belowB))));
        // The globe's light in the air between us and it: a wide soft glow, brightest where the
        // smoke is thick, that swells with the charge.
        const wisp = room.smoke.mul(2.6 * M.smoke.gain).add(A.haze.mul(0.3));
        // The glow reaches further into the room as the lungs fill.
        const wide = float(1).div(r.mul(r).mul(float(1.5).sub(b.mul(0.7))).add(1));
        col.addAssign(K.VIOLET.mul(airGlow(r).mul(0.03).mul(wisp).add(wide.mul(wide).mul(0.028))
            .mul(cast)
            .mul(float(1).sub(glassD.mul(0.6)))));
        // Now and then a spark of static leaves the top of the glass and drifts up.
        const sparkSalt = u.seed.mul(23.9).add(7.7);
        const sparkEv = eventWindow(u.time, float(M.spark.period), float(5), float(M.spark.chance), sparkSalt)
            .toVar();
        If(sparkEv.x.mul(u.life).greaterThan(0.0005), () => {
            col.addAssign(paintSpark(g, sparkEv, pxg, K).mul(sparkEv.x.mul(40).min(1)).mul(u.life));
        });
        return col;
    })();

    return {
        backdrop,
        motes: [
            {
                // Dust hanging in the light.
                motion: MOTE_MOTION.wander,
                count: 140,
                size: 0.009,
                speed: 0.3,
                spread: 0.92,
                band: [-1.1, 1.2],
                depth: 2.4,
                bokeh: 0.2,
                colorA: M.dust[0],
                colorB: M.dust[1],
                gain: 0.55,
            },
            {
                // Closer to the globe the dust catches its glow: finer, brighter specks.
                motion: MOTE_MOTION.wander,
                count: 60,
                size: 0.0055,
                speed: 0.22,
                spread: 0.5,
                band: [-0.55, 0.8],
                depth: 1.4,
                bokeh: 0.05,
                colorA: M.dust[0],
                colorB: [1.0, 0.95, 1.0],
                gain: 1.0,
            },
        ],
        bloom: {
            strength: 0.3, radius: 0.5, threshold: 0.9, breath: 0.4,
        },
        shafts: {
            source: [0, 0, 1],
            radius: 0.22,
            strength: 0.2,
            threshold: 1.6,
            decay: 0.95,
            length: 0.4,
            tint: M.shaftTint,
            breath: 0.55,
        },
        grade: M.grade,
        camera: { dolly: 0.04, drift: [0.025, 0.012], period: 60 },
        exposure: 1.0,
        update(frame) {
            airs.update(frame.air, frame.seed);
            lamps.update(frame, airs.now.lamps, airs.now.lampTone);
            // The held breath settles in over about a second and lets go as slowly. A seek (a
            // capture: no time passes) lands on the settled state at once.
            const held = frame.phase === 1 ? 1 : 0;
            settle.value = frame.delta > 0
                ? settle.value + (held - settle.value) * (1 - Math.exp(-frame.delta * (held ? 0.8 : 0.7)))
                : held;
            lens.bloom = airs.now.bloom;
            frame.tune(lens);
        },
    };
}
