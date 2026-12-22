/**
 * Stillwater — the tarn.
 *
 * Black, still water that holds the whole night upside down. The distance (sky, moon, the far
 * wood) is mirrored exactly: the water calls the sky function along its own mirror ray, so the
 * picture in the tarn is as sharp as the one above it and bends with every ripple. What stands
 * IN the scene (the banks, the trunks, the troll, the spirit, every light in flight) comes from
 * a planar reflector() that renders only those things, with alpha, at reduced resolution; the
 * water lays it over the mirrored distance. Lower tiers skip that pass.
 *
 * The lights that live here lie on the water as long columns (the lantern, the spirit, every
 * wisp), which a mirror alone would show only as dots.
 *
 * Gameplay writes onto it: a ring is a real ripple (a packet of wavelets that bends the mirror)
 * and carries its colour on its crest; a clear draws bow strokes across the whole tarn.
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    If,
    Loop,
    abs,
    atan,
    cameraPosition,
    clamp,
    cos,
    dot,
    exp,
    float,
    floor,
    fract,
    fwidth,
    int,
    length,
    max,
    min,
    mix,
    normalize,
    positionWorld,
    reflect,
    reflector,
    screenUV,
    sin,
    smoothstep,
    step,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';
import {
    PULSE_SPEED,
    RING_SLOW,
    RING_SPEED,
    SHORE_SPAN,
    STROKE_GAP,
    STROKE_SPEED,
    TAU,
    swBackdrop,
    swBell,
    swFog,
    swFresnel,
    swHash33,
    swLuma,
    swMax3,
    swPart,
} from './stillwater-tsl.js';

/**
 * @param {object} u  shared uniforms
 * @param {object} [opts]
 * @param {number} [opts.mirrorScale=0]  reflector resolution scale (0 = no pass: mirrored distance only)
 * @param {boolean} [opts.lite=false]    the cut-down sky function in the mirror
 * @param {boolean} [opts.glitter=true]  the fine ripple that breaks bright things into sparks
 * @param {boolean} [opts.columns=true]  the lights' long reflections
 * @param {number} [opts.samples=0]      the reflector's samples: the scene pass's, so its edges are
 *                                       as smooth and a mirrored material builds one pipeline, not two
 */
export function createWater(u, opts = {}) {
    const mirrorScale = opts.mirrorScale ?? 0;
    const lite = opts.lite === true;
    const glitter = opts.glitter !== false;
    const columns = opts.columns !== false;
    const reflection = mirrorScale > 0
        ? reflector({
            resolutionScale: mirrorScale, bounces: false, generateMipmaps: false, samples: opts.samples ?? 0,
        })
        : null;
    if (reflection) {
        reflection.target.rotateX(-Math.PI / 2);
        reflection.target.name = 'StillwaterReflectorTarget';
    }

    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'StillwaterWater';
    material.fog = false;
    material.toneMapped = false;

    material.fragmentNode = Fn(() => {
        const p = positionWorld;
        const rel = p.sub(cameraPosition).toVar();
        const dist = length(rel).toVar();
        const V = rel.div(dist).toVar();
        const st = p.xz.toVar();

        // ── The surface's slope: all but still, a breath of air in patches ──
        // (The noise is never magnified far: a stretched texel shows in a mirror as a facet.)
        const w1 = u.noise(st.mul(0.047).add(vec2(u.drift.mul(0.0031), u.drift.mul(0.0019)))).toVar();
        const w2 = u.noise(st.mul(0.19).sub(vec2(u.drift.mul(0.0093), u.drift.mul(-0.0057)))).toVar();
        const patch = smoothstep(0.44, 0.74, u.noise(st.mul(0.011).add(vec2(0.37, u.drift.mul(0.0007)))).b).toVar();
        const slope = w1.rg.sub(0.5).mul(0.2)
            .add(w2.ba.sub(0.5).mul(patch.mul(0.5).add(0.08)))
            .toVar();
        if (glitter) {
            const w3 = u.noise(st.mul(0.83).add(vec2(u.drift.mul(0.023), u.drift.mul(0.017))));
            slope.addAssign(w3.rg.sub(0.5).mul(patch.mul(0.34).add(0.03)));
        }
        // (A breeze does more than double it: past a breath of air the mirror begins to break.)
        const breeze = max(u.wind.sub(0.3), 0.0);
        slope.mulAssign(u.wind.mul(0.065).add(breeze.mul(0.16)).add(0.008).mul(u.ruffle));

        // ── Rings: a packet of wavelets behind a crisp front, shorter the further behind ──
        const eventLight = vec3(0.0).toVar();
        // (The hotter play runs, the more rings and swells cross at once: each keeps its bright thread
        // and lets go of its soft band. The bands together laid pink over gold over green, and the
        // night-blue tarn between them went brown.)
        const skirts = float(1.0).sub(u.heat.x.mul(0.4)).sub(u.heat.y.mul(0.45)).toVar();
        Loop({
            start: int(0), end: int(u.counts.x), type: 'int', condition: '<', name: 'rg',
        }, ({ rg }) => {
            const A = u.rings.element(rg.mul(2));
            const C = u.rings.element(rg.mul(2).add(1));
            const age = u.time.sub(A.z).toVar();
            const radius = float(RING_SPEED * RING_SLOW).mul(float(1.0).sub(exp(age.div(-RING_SLOW)))).mul(C.w).toVar();
            const o = st.sub(A.xy).toVar();
            const d = max(length(o), 1e-3).toVar();
            /** Metres behind the front. */
            const back = radius.sub(d).toVar();
            const live = step(0.0, age).mul(exp(age.mul(-0.38))).mul(A.w).div(radius.mul(0.16).add(1.0))
                .toVar();
            const packet = smoothstep(-0.22, 0.0, back).mul(exp(max(back, 0.0).mul(-0.62))).mul(live).toVar();
            const phase = back.mul(back.mul(0.42).add(3.4));
            slope.addAssign(o.div(d).mul(sin(phase)).mul(packet).mul(0.2));
            // The colour rides the first crest and the two behind it.
            const crest = swBell(back.sub(0.08).div(0.17)).add(cos(phase).mul(0.5).add(0.5).mul(0.14)
                .mul(skirts)).mul(packet);
            eventLight.addAssign(C.xyz.mul(crest).mul(1.48));
        });

        // ── A clear's swells: fronts that leave the tarn's heart (behind the card) for the banks ──
        Loop({
            start: int(0), end: int(u.counts.y), type: 'int', condition: '<', name: 'sk',
        }, ({ sk }) => {
            const A = u.strokes.element(sk.mul(2));
            const C = u.strokes.element(sk.mul(2).add(1));
            const age = u.time.sub(A.x).toVar();
            const o = st.sub(u.heartAt.xz).toVar();
            const from = max(length(o), 1e-3).toVar();
            const back = age.mul(STROKE_SPEED).sub(from).toVar();
            const inside = step(0.0, back).mul(step(back, A.y.mul(STROKE_GAP))).mul(step(0.0, age));
            const fade = exp(age.mul(-0.45)).mul(A.z).mul(inside).toVar();
            const phase = back.div(STROKE_GAP).toVar();
            slope.addAssign(o.div(from).mul(sin(phase.mul(TAU))).mul(fade).mul(0.13));
            // Each front carries a thread of light on its crest.
            // (A bright thread in a soft band of its light: a swell is seen crossing, not guessed at.)
            const off = phase.fract().sub(0.25);
            const crest = swBell(off.div(0.11)).add(swBell(off.div(0.42)).mul(0.3).mul(skirts))
                .mul(fade);
            eventLight.addAssign(C.xyz.mul(crest).mul(A.w.mul(0.35).add(1.08)));
        });

        // ── A whirl where a twisted piece went in: two arms of light turning inward, the mirror wound with them ──
        const whirlAge = u.time.sub(u.whirl.z).toVar();
        If(whirlAge.greaterThan(0.0).and(whirlAge.lessThan(5.0)).and(u.whirl.w.greaterThan(0.01)), () => {
            const o = st.sub(u.whirl.xy).toVar();
            const d = max(length(o), 1e-3).toVar();
            const wound = atan(o.y, o.x).mul(2.0).add(d.add(0.35).log().mul(5.5)).sub(whirlAge.mul(4.2));
            const arm = sin(wound).toVar();
            const reach = whirlAge.mul(0.55).add(0.8);
            const live = exp(d.div(reach).mul(d.div(reach)).negate()).mul(smoothstep(0.0, 0.35, whirlAge))
                .mul(exp(whirlAge.mul(-0.75))).mul(u.whirl.w)
                .toVar();
            // (The water turns about the middle and dips into it.)
            slope.addAssign(vec2(o.y.negate(), o.x).div(d).mul(arm).mul(live)
                .mul(0.11));
            slope.addAssign(o.div(d).mul(live).mul(exp(d.mul(-1.6))).mul(-0.12));
            const filament = smoothstep(0.95, 1.0, arm);
            const swirl = mix(u.whirlCol, vec3(0.38, 0.9, 1.0), filament.mul(0.62));
            eventLight.addAssign(swirl.mul(smoothstep(0.67, 1.0, arm)).mul(live).mul(filament.mul(1.7).add(0.64)));
        });

        // ── Rain: in the near water every drop is a ring; far out the tarn is simply dimpled ──
        If(u.rain.greaterThan(0.01), () => {
            const near = smoothstep(17.0, 5.0, dist).toVar();
            [[1.15, 0.0], [1.9, 7.3]].forEach(([scale, salt], layer) => {
                // (Cells shifted positive: the hash wants whole, non-negative numbers.)
                const g = st.mul(scale).add(vec2(700.0 + salt, 700.0 - salt)).toVar();
                const cell = floor(g).toVar();
                const h = swHash33(vec3(cell.x, cell.y, layer * 17.0 + 3.0)).toVar();
                const period = h.x.mul(1.6).add(1.2);
                const phase = fract(u.time.div(period).add(h.z)).toVar();
                const o = g.sub(cell).sub(0.5).sub(vec2(h.y, fract(h.x.mul(7.31))).sub(0.5).mul(0.46)).toVar();
                const d = max(length(o), 1e-3).toVar();
                // A ring that has run a quarter of its cell is spent (it never meets the cell's edge).
                const run = phase.mul(period).mul(0.3).toVar();
                const spent = clamp(float(1.0).sub(run.div(0.24)), 0.0, 1.0);
                const w = d.sub(run).toVar();
                const wave = sin(w.mul(58.0)).mul(exp(w.mul(w).mul(-700.0))).mul(spent).mul(spent)
                    .mul(step(h.z, u.rain.mul(0.85).add(0.1)))
                    .mul(near);
                slope.addAssign(o.div(d).mul(wave).mul(0.085));
                eventLight.addAssign(u.moonLight.mul(max(wave, 0.0)).mul(0.05));
            });
            const dimple = u.noise(st.mul(1.9).add(vec2(u.time.mul(0.31), u.time.mul(-0.27)))).rg.sub(0.5)
                .add(u.noise(st.mul(0.71).sub(vec2(u.time.mul(0.17), u.time.mul(0.23)))).ba.sub(0.5));
            slope.addAssign(dimple.mul(u.rain).mul(0.03));
        });

        // ── The pulses of light the two send each other: a low swell that crosses the whole tarn ──
        const toS = st.sub(u.spiritAt.xz).toVar();
        const toL = st.sub(u.lanternAt.xz).toVar();
        const dS = max(length(toS), 1e-3).toVar();
        const dL = max(length(toL), 1e-3).toVar();
        /** (the front's crest, the light left behind it) of a pulse born at `birth`. */
        const front = (d, birth, strength) => {
            const age = u.time.sub(birth);
            const back = age.mul(PULSE_SPEED).sub(d);
            const live = step(0.0, age).mul(exp(age.mul(-0.2))).mul(strength);
            // (Bounded before it is masked: far ahead of the front `back` is hundreds of metres
            // below zero, exp() of that overflows, and Inf times the mask's zero is not a number.
            // It once drew the tarn's last row at the horizon black for a minute after every pulse.)
            const wake = step(0.0, back).mul(exp(max(back, 0.0).mul(-0.2)));
            return vec3(swBell(back.sub(0.3).div(1.1)), wake, sin(back.mul(1.9))).mul(vec3(live, live, 1.0));
        };
        const pulseS = front(dS, u.pulse.x, u.pulse.y).toVar();
        const pulseL = front(dL, u.pulse.z, u.pulse.w).toVar();
        slope.addAssign(toS.div(dS).mul(pulseS.z).mul(pulseS.x).mul(0.05));
        slope.addAssign(toL.div(dL).mul(pulseL.z).mul(pulseL.x).mul(0.05));

        // ── The mirror ──
        const N = normalize(vec3(slope.x.negate(), 1.0, slope.y.negate())).toVar();
        const cosT = clamp(dot(V, N).negate(), 0.0, 1.0).toVar();
        // Peat-black water mirrors more than clear water does: what is not mirrored is dark.
        const fres = clamp(swFresnel(cosT, 0.02).mul(0.62).add(0.4), 0.0, 1.0).toVar();
        const R = reflect(V, N).toVar();
        const Rup = normalize(vec3(R.x, max(R.y, 0.0).add(0.002), R.z)).toVar();
        const mirror = swBackdrop(u, Rup, { lite, soft: 1.65 }).toVar();
        const shoreM = u.shore(st).sub(0.5).mul(SHORE_SPAN * 2).toVar();
        if (!reflection) {
            // No pass to mirror the banks: the water under them still takes the wood's dark.
            const under = smoothstep(-6.0, -0.4, shoreM).mul(0.72);
            mirror.assign(mix(mirror, u.forest.mul(0.7).add(mirror.mul(0.12)), under));
        }
        if (reflection) {
            // Far water is seen edge-on: its slopes shift the mirror less on screen.
            const reach = float(1.0).div(dist.mul(0.05).add(1.0));
            // (However many rings cross, the picture in the water is bent, never torn.)
            const bend = clamp(vec2(slope.x, slope.y.mul(1.8)), vec2(-0.09), vec2(0.09));
            const ruv = screenUV.flipX().add(bend.mul(reach).mul(1.3));
            const held = vec4(reflection.sample(ruv)).toVar();
            mirror.assign(mirror.mul(float(1.0).sub(clamp(held.a, 0.0, 1.0))).add(max(held.rgb, vec3(0.0))));
        }

        // ── The water's own colour: black, brown-gold where the bed comes up to the bank ──
        const depth = max(shoreM.negate(), 0.0).mul(0.34);
        const shallow = exp(depth.mul(-3.2));
        const bed = u.ground.mul(u.skyAmb.mul(1.6).add(u.moonLight.mul(0.2))).mul(1.4);
        const body = mix(u.deep.mul(0.75), bed, shallow.mul(0.55)).toVar();
        const col = mix(body, mirror, fres).mul(u.breath.mul(0.25).add(0.75)).toVar();

        // ── The gold heart on the tarn's bed: when a chain has woken it, its light comes up through
        // the water in a net of bright threads, strongest over the heart itself. In a fever of play
        // (u.heat.y) the net spreads across the whole tarn, threads of gold over the black ──
        If(u.heartAt.w.greaterThan(0.004), () => {
            const toHeart = st.sub(u.heartAt.xz).toVar();
            const spread = exp(dot(toHeart, toHeart).mul(float(1.0).sub(u.heat.y.mul(0.7)).mul(-0.0075)));
            const n1 = u.noise(st.mul(0.11).add(vec2(u.drift.mul(0.006), u.drift.mul(-0.004))).add(slope.mul(1.5)));
            const n2 = u.noise(st.mul(0.23).sub(vec2(u.drift.mul(0.009), u.drift.mul(0.007))).add(slope.mul(2.0)));
            const net = float(1.0).sub(abs(n1.r.mul(2.0).sub(1.0))).mul(float(1.0).sub(abs(n2.g.mul(2.0).sub(1.0))));
            // (Between the threads the water stays black the wider the net runs, and in a fever the
            // threads draw finer: the tarn keeps its blue between them.)
            const n3 = net.mul(net).mul(net).toVar();
            const threads = mix(n3.mul(3.2).add(0.3), n3.mul(n3).mul(4.6), u.heat.y);
            const gold = threads.mul(u.heartAt.w).mul(spread).toVar();
            // (A thread covers the mirror's blue before it shines: gold laid thin over blue is brown.
            // And it is deeper than the heart itself, which over the water came out cream.)
            col.mulAssign(mix(vec3(1.0), vec3(0.7, 0.4, 0.1), min(gold, 1.0)));
            col.addAssign(u.heart.mul(vec3(1.0, 0.66, 0.26)).mul(gold).mul(float(1.0).sub(fres.mul(0.45))).mul(0.85));
        });

        // ── The lights' long reflections ──
        if (columns) {
            const eye = cameraPosition;
            const column = (at, power, colour, spread) => {
                const ground = at.xz;
                const toLight = ground.sub(eye.xz);
                const span = max(length(toLight), 1e-2);
                const axis = toLight.div(span);
                // Where a flat mirror would show the light…
                const h = max(at.y, 0.02);
                const image = eye.xz.add(toLight.mul(eye.y.div(eye.y.add(h))));
                const off = st.sub(image);
                // …and how the ripples draw it out: a long way toward the viewer, a little beyond.
                const along = dot(off, axis).add(slope.y.mul(9.0));
                const across = dot(off, vec2(axis.y.negate(), axis.x)).add(slope.x.mul(7.0));
                const reachNear = h.mul(2.2).add(1.4).mul(spread);
                const reachFar = h.mul(0.5).add(0.5).mul(spread);
                const a = along.div(mix(reachNear, reachFar, step(0.0, along)));
                const w = span.mul(0.006).add(0.05).mul(spread);
                const b = across.div(w);
                return colour.mul(exp(a.mul(a).negate()).mul(exp(b.mul(b).negate())).mul(power));
            };
            const lights = vec3(0.0).toVar();
            lights.addAssign(column(u.lanternAt.xyz, u.lanternAt.w.mul(1.1), u.lantern, 0.9));
            lights.addAssign(column(u.spiritAt.xyz, u.spiritAt.w.mul(0.6), u.spirit, 1.1));
            lights.addAssign(column(u.orbAt.xyz, u.orbAt.w.mul(1.6), u.heart, 1.0));
            Loop({
                start: int(0), end: int(u.counts.z), type: 'int', condition: '<', name: 'wp',
            }, ({ wp }) => {
                const A = u.wisps.element(wp.mul(2));
                const C = u.wisps.element(wp.mul(2).add(1));
                lights.addAssign(column(A.xyz, A.w.mul(0.42), C.xyz, 0.5));
            });
            // Small horizontal facets split the two columns into coloured scales.
            const scaleUv = vec2(st.x.mul(0.44), st.y.mul(2.6));
            const scales = u.noise(scaleUv.add(vec2(u.drift.mul(0.01), u.drift.mul(-0.06)))).g;
            const broken = smoothstep(0.34, 0.74, scales).mul(1.83).add(0.23);
            col.addAssign(lights.mul(fres).mul(u.breath).mul(broken));

            // The moon's road on the water: flecks of its light between its image and the viewer.
            const flat = max(length(u.moonDir.xz), 1e-3);
            const axis = u.moonDir.xz.div(flat);
            const image = eye.xz.add(axis.mul(eye.y.mul(flat).div(max(u.moonDir.y, 0.03))));
            const off = st.sub(image);
            const along = dot(off, axis);
            const across = dot(off, vec2(axis.y.negate(), axis.x)).add(slope.x.mul(14.0));
            // (It runs from the moon's image a good part of the way to the viewer, never under their feet.)
            const reachTo = length(image.sub(eye.xz));
            const road = exp(across.mul(across).mul(-1.6)).mul(float(1.0).sub(smoothstep(-0.1, 1.4, along)))
                .mul(smoothstep(reachTo.mul(-0.85), reachTo.mul(-0.25), along));
            // Short dashes lying across the line of sight, coming and going.
            // (Their grid shrinks toward the viewer, so a fleck is a fleck at any range.)
            // Project ripples perpendicular to the resting eye, with enough variation
            // across each crest that it breaks into short glints.
            const grid = vec2(st.x.div(max(2.0, float(6).sub(st.y))).mul(14), st.y.mul(4.8));
            const f1 = u.noise(grid.mul(0.36).add(vec2(u.drift.mul(0.009), u.drift.mul(0.061)))).r;
            const f2 = u.noise(grid.mul(0.63).sub(vec2(u.drift.mul(0.015), u.drift.mul(0.056)))).g;
            const fleck = smoothstep(0.64, 0.79, f1.mul(0.52).add(f2.mul(0.48)));
            col.addAssign(u.moon.mul(road).mul(fleck).mul(fres).mul(u.breath)
                .mul(breeze.mul(1.45).add(1.22)));
        }

        // ── The path of light: while a chain holds the two near, light runs out on the water from
        // each of them toward the other, her pale light from her side, his lantern's from his, and
        // flows along it toward the middle ──
        If(u.path.x.greaterThan(0.002), () => {
            const A = u.pathEnds.xy;
            const ab = u.pathEnds.zw.sub(A).toVar();
            const span = max(length(ab), 1e-3).toVar();
            const axis = ab.div(span).toVar();
            const ap = st.sub(A).toVar();
            const along = dot(ap, axis).div(span).toVar();
            const across = abs(dot(ap, vec2(axis.y.negate(), axis.x)).add(slope.x.mul(1.6))).toVar();
            const inside = step(0.0, along).mul(step(along, 1.0));
            const fromEnd = min(along, float(1.0).sub(along));
            const reach = u.path.x.mul(0.5);
            const grown = smoothstep(reach, reach.sub(0.05), fromEnd).mul(inside);
            // (Wider near the two, where it is seen; narrower toward the middle, behind the board.)
            // (Seen across the water at a grazing angle, a band must lie deep to be seen at all.)
            const width = float(0.75).add(u.path.y.mul(0.35)).mul(float(1.4).sub(smoothstep(0.0, 0.35, fromEnd).mul(0.6)));
            const band = exp(across.mul(across).div(width.mul(width)).negate());
            // Flecks flowing from both ends toward the middle.
            const flow = along.sub(0.5).abs().mul(span).mul(1.3)
                .add(u.time.mul(0.9));
            const fleck = u.noise(vec2(flow.mul(0.6), across.mul(2.2).add(along.mul(3.0)))).r;
            const sparkle = smoothstep(0.45, 0.8, fleck).mul(0.9).add(0.18);
            const tint = mix(u.spirit, u.lantern, smoothstep(0.25, 0.75, along));
            const meet = u.heart.mul(swBell(along.sub(0.5).div(0.18)).mul(u.path.x).mul(0.6));
            const power = u.path.x.mul(u.path.y.mul(0.5).add(0.55)).add(u.path.z.mul(0.8));
            col.addAssign(tint.add(meet).mul(band).mul(grown).mul(sparkle)
                .mul(power)
                .mul(u.breath)
                .mul(0.9));
        });

        // ── Their two lights on the water: hers runs out from her in pale threads, his from his
        // lantern in warm ones, each further the nearer the two have grown; where both lie they
        // braid into rose gold. A pulse either sends crosses the whole tarn as a bright front ──
        If(u.reach.x.add(u.reach.y).add(u.pulse.y).add(u.pulse.w).greaterThan(0.004), () => {
            // Threads that travel outward from each: thin winding lines of light (the level lines
            // of the noise), rings of them broken along the bearing. The bearing wraps a whole
            // number of times round the noise, so there is no seam.
            const lace = (to, d, phase, seam) => {
                // (The bearing's seam is turned toward each one's own bank, off the water.)
                const bearing = atan(to.y, to.x.mul(seam)).div(TAU);
                const run = d.mul(0.085).sub(u.drift.mul(0.012)).add(phase);
                // (Two levels down the noise's own detail: a thread winds, it does not jitter.)
                const a = u.noise(vec2(run, bearing.mul(4.0)).add(slope.mul(1.4))).bias(2.0).r.toVar();
                const b = u.noise(vec2(run.mul(2.1).add(0.37), bearing.mul(9.0)).add(slope.mul(2.2))).bias(1.5).g
                    .toVar();
                // A thread is drawn a few pixels wide whatever its range: its width is measured
                // on screen, so a level line is never a band in the near water or lost far out.
                const da = abs(a.sub(0.5)).div(max(fwidth(a), 1e-5));
                const db = abs(b.sub(0.5)).div(max(fwidth(b), 1e-5));
                const line = float(1.0).sub(smoothstep(0.34, 1.88, da));
                const hair = float(1.0).sub(smoothstep(0.22, 1.45, db));
                return line.mul(smoothstep(0.3, 0.62, b).mul(0.8).add(0.2)).add(hair.mul(0.35));
            };
            // Light on water lies in short dashes across the line of sight: the threads are broken
            // into them, so they glitter as they travel and never read as veins.
            const dash = u.noise(vec2(st.x.mul(0.21), st.y.mul(0.83)).add(vec2(u.drift.mul(0.013), u.drift.mul(-0.021)))
                .add(slope.mul(3.0))).b;
            // (Under the viewer's feet the threads go faint: they belong out on the tarn.)
            const far = smoothstep(2.5, 8.0, dist).mul(0.65).add(0.35);
            const glint = smoothstep(0.34, 0.6, dash).mul(0.75).add(0.25).mul(far)
                .toVar();
            const laceS = lace(toS, dS, 0.0, 1.0).mul(glint).toVar();
            const laceL = lace(toL, dL, 0.53, -1.0).mul(glint).toVar();
            const envS = exp(dS.div(u.reach.x.mul(22.0).add(2.0)).negate()).mul(min(u.reach.x, 1.0)).toVar();
            const envL = exp(dL.div(u.reach.y.mul(22.0).add(2.0)).negate()).mul(min(u.reach.y, 1.0)).toVar();
            // Her light is the pale of the moon on water; his the lantern's own.
            const pale = mix(u.crest, vec3(0.14, 0.72, 1.0), 0.62).toVar();
            // (Under each of them the water simply glows a little: the threads begin a way out.)
            const hers = pale.mul(envS.mul(laceS.add(exp(dS.mul(-0.6)).mul(0.2))).mul(u.spiritAt.w.mul(0.3).add(0.6)));
            const his = u.lantern
                .mul(envL.mul(laceL.add(exp(dL.mul(-0.6)).mul(0.14))).mul(u.lanternAt.w.mul(0.3).add(0.6)));
            // Where the two meet they braid: where a thread of hers crosses one of his it burns
            // rose gold, and each lends the other's threads a little of its own colour.
            const both = min(envS, envL).mul(u.reach.z).toVar();
            // (A colour of its own: half her cyan and half his amber is grey.)
            const rose = vec3(1.0, 0.3, 0.34).mul(swLuma(u.lantern).add(0.25)).toVar();
            const braid = laceS.mul(laceL).mul(5.0).add(laceS.add(laceL).mul(0.3));
            // A pulse: its front a soft bright crest, the threads behind it lit a while.
            const lightS = pale.mul(pulseS.x.mul(0.34).add(pulseS.y.mul(laceS).mul(1.2)));
            const lightL = u.lantern.mul(pulseL.x.mul(0.3).add(pulseL.y.mul(laceL).mul(1.1)));
            const cross = rose.mul(pulseS.x.mul(pulseL.x).mul(2.2).add(pulseS.y.mul(pulseL.y).mul(braid).mul(1.0)));
            col.addAssign(hers.mul(0.44).add(his.mul(0.39)).add(rose.mul(both).mul(braid).mul(0.39))
                .add(lightS.add(lightL).add(cross).mul(glint.mul(0.85).add(0.12)))
                .mul(u.breath));
        });

        // ── Gameplay light riding the water itself ──
        // (Held back as play runs hot, when many swells cross at once: their colours must not pile up
        // to cream. What the three channels share where they cross is grey, so most of it is left out,
        // and a bright thread covers the mirror under it.)
        const strong = swMax3(eventLight).toVar();
        eventLight.subAssign(min(eventLight.x, min(eventLight.y, eventLight.z)).mul(0.7));
        eventLight.mulAssign(strong.div(max(swMax3(eventLight), 1e-4)));
        col.mulAssign(float(1.0).sub(min(strong.mul(0.9), 0.7)));
        col.addAssign(eventLight.mul(u.breath).mul(float(0.9).sub(u.heat.x.mul(0.14)).sub(u.heat.y.mul(0.24))));

        // A thread of light where the water meets the bank.
        const edge = swBell(shoreM.add(0.05).div(0.09)).mul(0.5);
        col.addAssign(u.skyAmb.mul(edge).mul(0.5));

        return vec4(swFog(u, col, p, 0.8), 1.0);
    })();

    const geometry = new THREE.PlaneGeometry(900, 900, 1, 1);
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, 0, -300);
    const part = swPart('StillwaterWater', geometry, material, 30);
    part.reflection = reflection;
    part.reflectorTarget = reflection ? reflection.target : null;
    return part;
}
