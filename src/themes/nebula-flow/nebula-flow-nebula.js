/**
 * Nebula Flow — the nursery: one full-screen triangle draws the whole picture, back to front.
 *
 *   the deep     a dark gradient and a powder of far stars, hidden where gas or lanes stand
 *   the cavity   glowing gas, brightest under the cluster, carried outward along its light by a
 *                flow map (two cross-faded reads), wound by the chain's vortex and a twist
 *   the veils    thin filaments of brighter gas in the same current
 *   the pillars  dust: a tapered-capsule distance per pillar, roughened by a baked relief whose
 *                gradient is exact (smooth normals), lit by the cluster from above and behind
 *                (faces dark, what turns toward the light catches it), self-shadowed by a few
 *                taps toward the light, a burning ionization front on every lit edge and the
 *                gas boiling off it
 *   the board's  every star a lock kindled glows inside the dust in the piece's colour (a lantern
 *   light        in fog); a released star boils a hole in the dust with a burning rim; fronts
 *                from the cluster flare every rim they cross and light the gas they pass
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    If,
    Loop,
    abs,
    atan,
    clamp,
    cos,
    dot,
    dFdx,
    dFdy,
    exp,
    float,
    floor,
    fract,
    int,
    length,
    log2,
    max,
    min,
    mix,
    normalize,
    positionGeometry,
    pow,
    sin,
    smoothstep,
    texture,
    varying,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';

import {
    FAR_FOOT, FAR_SPIRES, FAR_TOP, FRONT_ROWS, LANTERN_ROWS, NOISE_SIZE, PALETTE_KEYS, PILLAR_ROWS, PILLAR_SLOTS, TAU,
} from './nebula-flow-core.js';
import {
    nfGauss, nfHash23, nfHue, nfSmin, nfTaper,
} from './nebula-flow-tsl.js';

/** Taps toward the cluster for the dust's self-shadow (nursery units). */
const LIGHT_STEPS = [0.02, 0.045, 0.085, 0.15, 0.26, 0.42, 0.65];

/** The share of the vortex's turn that winds the gas's coordinates (the arms show the rest). */
const VORTEX_TURN = 0.55;

/** 1 where the condition holds, else 0. */
const on = (cond) => cond.select(1, 0);

/**
 * @param {object} u          the world's uniforms (createNebulaUniforms)
 * @param {THREE.Texture} noiseTex
 * @param {THREE.Texture} reliefTex
 * @param {object} look       build-time switches from the tier:
 *   lightTaps (2..7)   shadow taps toward the cluster
 *   detail (1..3)      octaves of relief
 *   veils (bool)       the second veil octave and the near wisps
 *   litGas (bool)      the cavity's gas lit as a volume (one more pair of reads)
 *   stars (1..2)       far-star layers
 *   farRim (bool)      the far range's rims follow its rough edges (one more distance and read)
 *   debug              'diffuse' | 'lit' | 'th' | 'n', or 'off:a+b' to leave terms out (playground only)
 */
export function createNebulaMaterial(u, noiseTex, reliefTex, look = {}) {
    const lightTaps = Math.max(2, Math.min(LIGHT_STEPS.length, look.lightTaps ?? 5));
    const detail = Math.max(1, Math.min(3, look.detail ?? 3));
    const fineVeils = look.veils !== false;
    const litGas = look.litGas !== false;
    const starLayers = look.stars ?? 2;
    const farRim = look.farRim !== false;
    // Playground cost bisects (`dbg=off:far+comb+gal+wipe+fore+buried`): leave a term out.
    const skipTerms = new Set((/off:([\w+]+)/.exec(look.debug || '')?.[1] || '').split('+'));

    const N = (uvNode, level = null) => (level === null
        ? texture(noiseTex, uvNode) : texture(noiseTex, uvNode).level(level));

    /**
     * Signed distance to the dust (negative inside): the pillars and the ridge they stand on.
     * Returns vec2(distance, depth of the nearest pillar: 0 near … 1 far).
     */
    const shapeAt = Fn(([pIn]) => {
        const p = vec2(pIn).toVar();
        // the ridge: a low, lumpy crest along the bottom
        const crest = float(-0.86)
            .add(sin(p.x.mul(1.3).add(0.6)).mul(0.06))
            .add(sin(p.x.mul(2.9).add(1.7)).mul(0.035))
            .add(sin(p.x.mul(6.1).add(0.2)).mul(0.015));
        const d = p.y.sub(crest).toVar();
        const depth = float(0.25).toVar();
        Loop({
            start: int(0), end: int(PILLAR_SLOTS), type: 'int', condition: '<', name: 'pl',
        }, ({ pl }) => {
            const o = pl.mul(PILLAR_ROWS);
            const b = u.pillars.element(o.add(1));
            // two tapered capsules, foot → knee → head, laid out once per stage (packPillars):
            // (from, up) + (r1, length, b, a)
            const capsule = (row) => {
                const at = u.pillars.element(o.add(row));
                const k = u.pillars.element(o.add(row + 1));
                const rel = p.sub(at.xy);
                const local = vec2(dot(rel, vec2(at.w, at.z.negate())), dot(rel, at.zw));
                return nfTaper(local, k.x, k.x.sub(k.z.mul(k.y)), k.y, k.w, k.z);
            };
            const dp = nfSmin(capsule(2), capsule(4), float(0.05));
            // depth follows whichever surface is nearer (a soft switch across the union)
            const k = clamp(d.sub(dp).mul(6.0).add(0.5), 0, 1);
            depth.assign(mix(depth, b.z, k));
            d.assign(nfSmin(d, dp, float(0.16)));
        });
        return vec2(d, depth);
    });

    /**
     * The dust at p: its signed distance roughened by the relief. With `parts`, also the relief's
     * height (+ = a billow standing out) and its exact gradient (baked, so normals built from it
     * are smooth), the first read's (the billows) apart from the finer reads' (the grain).
     * `oct` octaves of relief; `shape` the pillars' shapeAt(p) when the caller already has it.
     */
    const dustAt = (p, oct, shape = null, parts = false) => {
        const warp = N(p.mul(0.31).add(vec2(0.11, 0.73)), 1).rb.sub(0.5).mul(0.28);
        // Small-scale shear in the evaporating skin follows the cluster wind.
        // The large, static shape still holds every CPU anchor.
        const q = p.add(warp).add(u.lightCycle.yz.mul(vec2(0.019, 0.012)));
        const octaves = [[0.9, 0.0, 0.26], [2.3, 0.37, 0.1], [5.3, 0.71, 0.035]];
        let rough = null;
        let coarse = null;
        let fine = null;
        for (let i = 0; i < Math.min(oct, 3); i += 1) {
            const [f, off, amp] = octaves[i];
            // an explicit level from the pixel's footprint (texels of this octave per pixel), so
            // the read is legal inside a branch on WebGPU and still filtered at a distance
            const lod = max(log2(u.texel.mul(f * NOISE_SIZE)), 0);
            const r = texture(reliefTex, q.mul(f).add(off)).level(lod);
            const h = r.x.sub(0.5).mul(amp);
            const g = r.yz.mul(amp * f);
            rough = rough ? rough.add(h) : h;
            if (i === 0) coarse = g;
            else fine = fine ? fine.add(g) : g;
        }
        const sd = shape || shapeAt(p);
        const dist = sd.x.sub(rough);
        if (!parts) return dist;
        return {
            dist, rough, coarse, fine: fine || vec2(0), q,
        };
    };
    /**
     * The billows' slope alone: the first relief read again, two and a half levels up its mip
     * chain. A box-filtered chain of a gradient is the gradient of the filtered height, so this is
     * the slope of the relief with its finer octaves gone: lumps a fifth of a pillar wide.
     */
    const billowSlope = (q) => {
        const lod = max(log2(u.texel.mul(0.9 * NOISE_SIZE)), 0).add(2.5);
        return texture(reliefTex, q.mul(0.9)).level(lod).yz.mul(0.26 * 0.9);
    };
    /**
     * The far range's signed distance (no relief): one tapered capsule per spire, its foot at its
     * share of the frame's half-width (FAR_SPIRES, laid out once here: only the foot's x follows
     * the aspect).
     */
    const farDistance = (pS) => {
        let d = null;
        FAR_SPIRES.forEach((f) => {
            const hx = f.lean;
            const hy = f.top - f.w1 - FAR_FOOT;
            const h = Math.hypot(hx, hy);
            const [ux, uy] = [hx / h, hy / h];
            const b = (f.w0 - f.w1) / h;
            const a = Math.sqrt(1 - b * b);
            const rel = pS.sub(vec2(u.aspect.mul(f.s), FAR_FOOT));
            const local = vec2(dot(rel, vec2(uy, -ux)), dot(rel, vec2(ux, uy)));
            const di = nfTaper(local, float(f.w0), float(f.w1), float(h), float(a), float(b));
            d = d ? min(d, di) : di;
        });
        return d;
    };

    /** Thickness of the dust: 0 outside, 1 deep inside; the edge is a translucent band. */
    const thick = (d) => smoothstep(0.02, -0.22, d);

    /** Two cross-faded reads of a layer carried along the outward flow (a flow map). */
    const flowed = (p, dir, rate, reach, read) => {
        const ph0 = fract(u.flow.mul(rate));
        const ph1 = fract(u.flow.mul(rate).add(0.5));
        const w0 = float(1).sub(abs(ph0.mul(2).sub(1)));
        const a = read(p.sub(dir.mul(ph0.mul(reach))), 0.0);
        const b = read(p.sub(dir.mul(ph1.mul(reach))), 0.5);
        return mix(b, a, w0);
    };

    /**
     * The chain's vortex and a twist's twist: turn a point about the board. The vortex turns the
     * gas only part of its way (VORTEX_TURN): wound its whole way, the shear drew every billow out
     * into arcs, a twirl filter over the picture; the spiral arms carry the rest.
     */
    const wind = (p) => {
        const rel = p.sub(u.vortex.xy);
        const r = length(rel);
        const fall = nfGauss(r.div(u.vortex.w));
        const ang = u.vortex.z.mul(fall).mul(VORTEX_TURN).add(u.twist.mul(nfGauss(r.div(1.15))));
        const c = cos(ang);
        const s = sin(ang);
        return vec2(rel.x.mul(c).sub(rel.y.mul(s)), rel.x.mul(s).add(rel.y.mul(c))).add(u.vortex.xy);
    };

    const fragment = Fn(() => {
        const ndc = varying(positionGeometry.xy, 'v_nfNdc');
        const screen = vec2(ndc.x.mul(u.aspect), ndc.y).mul(u.view.z).add(u.view.xy);
        // three depths of parallax: the deep, the gas, the dust
        const pFar = screen.add(u.cam.mul(0.3));
        const pGas = screen.add(u.cam.mul(0.6));
        const p = screen.add(u.cam).toVar();
        const t = u.time;
        // A level-up's palette arrives as a wave from the cluster: inside the wave's radius the
        // new palette, outside it the one it replaces (u.wipe: centre, radius, edge; a radius far
        // past the frame when no wave runs, and then the two palettes are one).
        const wipeR = length(screen.add(u.cam.mul(0.6)).sub(u.wipe.xy));
        const wipeK = smoothstep(u.wipe.z.add(u.wipe.w), u.wipe.z.sub(u.wipe.w), wipeR).toVar();
        const P = {};
        PALETTE_KEYS.forEach((key) => {
            P[key] = skipTerms.has('wipe') ? u[key] : mix(u.wipeFrom[key], u[key], wipeK).toVar();
        });
        P.prism = skipTerms.has('wipe') ? u.prism : mix(u.wipeFrom.prism, u.prism, wipeK).toVar();

        // ── the deep ─────────────────────────────────────────────────────────
        const col = mix(P.deepLow, P.deepHigh, smoothstep(-1.0, 1.2, pFar.y)).toVar();

        // far stars: one per cell at most
        const starLayer = (scale, power, seed, rarity) => {
            const g = pFar.mul(scale).add(seed).add(512.0);
            const cell = floor(g);
            const h = nfHash23(cell);
            const at = cell.add(h.xy.mul(0.7).add(0.15));
            const r = length(g.sub(at));
            const present = smoothstep(rarity, 1.0, h.z);
            const tint = mix(vec3(1.0, 0.8, 0.6), vec3(0.7, 0.84, 1.0), h.x);
            const twinkle = sin(t.mul(h.y.mul(2.0).add(0.6)).add(h.x.mul(TAU))).mul(0.25).add(0.85);
            return tint.mul(exp(r.mul(r).mul(-93.0)).mul(present).mul(power).mul(h.y.mul(h.y).add(0.15))
                .mul(twinkle));
        };
        let stars = starLayer(float(74.0), 1.85, vec2(3.1, 7.7), 0.71);
        if (starLayers >= 2) stars = stars.add(starLayer(float(33.0), 2.8, vec2(9.4, 1.3), 0.87));
        // far galaxies seen through the gaps: a few small smudges, each its own tilt and shape
        // (a deep field behind the nursery), at most one a cell and kept to the middle of it
        if (!skipTerms.has('gal')) {
            const g = pFar.mul(11.0).add(vec2(5.3, 2.9));
            const cell = floor(g);
            const h = nfHash23(cell.add(vec2(71.0, 19.0)));
            const o = g.sub(cell.add(h.xy.mul(0.2).add(0.4)));
            const ca = cos(h.x.mul(TAU));
            const sa = sin(h.x.mul(TAU));
            const along = o.x.mul(ca).add(o.y.mul(sa));
            const across = o.y.mul(ca).sub(o.x.mul(sa)).div(h.y.mul(0.45).add(0.3));
            const r2 = along.mul(along).add(across.mul(across));
            const disc = exp(r2.mul(-900.0)).add(exp(r2.mul(-260.0)).mul(0.35));
            const tint = mix(vec3(1.0, 0.6, 0.38), vec3(0.82, 0.86, 1.0), h.y.mul(h.y));
            stars = stars.add(tint.mul(disc).mul(smoothstep(0.9, 0.97, h.z)).mul(0.5));
        }

        // ── the cavity: gas streaming out of the cluster's light ─────────────
        const q = wind(pGas).toVar();
        const cycle = u.lightCycle;
        const wide = smoothstep(0.48, 1.46, u.aspect);
        const torch = cycle.x.mul(0.57).mul(wide);
        const bank = q.x.sub(torch).toVar();
        const rel = q.sub(u.cluster);
        const r = length(rel);
        const outward = rel.div(max(r, 1e-3));
        const warpC = N(q.mul(0.25).add(vec2(0.31, cycle.y.mul(0.035).add(0.6))), 1).rb.sub(0.5).toVar();
        const broad = (qq, off) => N(qq.mul(0.42).add(warpC.mul(0.55)).add(off)).r;
        const gasRead = (qq, off) => {
            const a = broad(qq, off);
            const { b } = N(qq.mul(1.1).add(warpC.mul(0.3)).add(off + 0.27));
            return vec2(a.mul(0.7).add(b.mul(0.45)), a);
        };
        const gasPair = flowed(q, outward, 1.0, 0.55, gasRead).toVar();
        const gas = gasPair.x;
        // The gas as a lit volume, not a pattern (nor, wound by the vortex, a twirl filter): its
        // broad billows read again a step nearer the cluster, in the same carried, wound
        // coordinates. Where the gas thickens away from the light, its face looks at the light.
        // (The lean tiers keep the gas flat: 0.5 is a face side-on to the light.)
        const nearer = litGas ? flowed(q.sub(outward.mul(0.05)), outward, 1.0, 0.55, broad) : null;
        const facing = litGas ? clamp(gasPair.y.sub(nearer).mul(9.0).add(0.5), 0, 1).toVar() : float(0.5);
        // how much of the cluster's light reaches this part of the cavity
        // (in a fever the light holds a share of its place while the gas winds through it: the
        // whirl reads as coloured arms over a deep cavity, not one pale sheet)
        const rLit = mix(r, length(pGas.sub(u.cluster)), u.lightHold);
        const lightWell = nfGauss(bank.mul(0.91)).mul(0.39).add(0.8);
        const nearLight = float(1).div(pow(rLit.div(1.4), 2.6).add(1.0)).mul(u.shine)
            .mul(lightWell)
            .mul(wide.mul(0.26).add(0.74))
            .toVar();
        const gasDen = pow(smoothstep(0.41, 0.99, gas), 1.62).toVar();
        // the vortex gathers the gas into two spiral arms about the board with dark lanes between,
        // wound the way the gas is and turning with the chain
        const vAt = pGas.sub(u.vortex.xy);
        const vr = max(length(vAt), 0.02);
        const vTurned = vec2(
            vAt.x.mul(u.vortexSpin.x).add(vAt.y.mul(u.vortexSpin.y)),
            vAt.y.mul(u.vortexSpin.x).sub(vAt.x.mul(u.vortexSpin.y)),
        ).toVar();
        const spiral = cos(atan(vTurned.y, vTurned.x).add(log2(vr).mul(1.6)).mul(2.0)).toVar();
        const armsOn = clamp(u.vortex.z.div(3.0), 0, 1).mul(nfGauss(vr.div(u.vortex.w.mul(1.25)))).toVar();
        gasDen.mulAssign(mix(float(1), smoothstep(-0.35, 0.85, spiral).mul(1.5).add(0.12), armsOn));
        // the emission's colour by how close to the cluster: hot pale core, saturated middle, dim rim
        const cavityCol = mix(P.cavityFar, P.cavityNear, smoothstep(0.03, 0.78, nearLight)).toVar();
        cavityCol.assign(mix(cavityCol, P.clusterGlow, smoothstep(0.91, 1.6, nearLight).mul(0.4)));
        // the prismatic palette spreads the gas round the hue wheel
        const relTurn = atan(rel.y, rel.x).div(TAU).toVar();
        const prismHue = fract(relTurn.mul(3.0).add(gas.mul(0.6))
            .add(r.mul(0.18))
            .add(t.mul(0.004)));
        const prismCol = nfHue(prismHue).mul(mix(0.25, 1.0, smoothstep(0.0, 0.9, nearLight)));
        cavityCol.assign(mix(cavityCol, prismCol, P.prism.mul(0.85)));
        const glow = gasDen.mul(nearLight.mul(1.48).add(0.105)).toVar();
        // The cluster's light combed into the gas: streamers running out from it. Read in the angle
        // round the cluster a whole number of times a turn (the tile closes on itself, no seam)
        // and along the log of the distance, drawn outward with the flow; ridged, a level up, so
        // they are strands, not pepper. Strongest near the light, gone by the frame's lower half.
        const comb = N(vec2(relTurn.mul(12.0), log2(max(r, 0.05)).mul(0.35).sub(u.flow.mul(0.09)))
            .add(vec2(0.37, 0.71)), 2).a;
        const combOn = smoothstep(2.7, 1.3, r).mul(smoothstep(0.75, 1.2, r)).mul(u.streamers);
        if (!skipTerms.has('comb')) glow.mulAssign(mix(float(1), comb.mul(1.7).add(0.3), combOn));
        // the faces turned to the light are brighter and take its colour at their edges; those
        // turned away sink
        const relief = glow.mul(mix(0.39, 1.85, smoothstep(0.12, 0.91, facing)));
        cavityCol.assign(mix(cavityCol, P.clusterGlow, smoothstep(0.6, 1.0, facing).mul(nearLight).mul(0.15)));
        // lanes of cool dust in the cavity: they hide the gas behind them
        // (the weather's dust tide thickens them: u.lanes, 1 at rest)
        const lane = smoothstep(0.5, 0.8, N(q.mul(0.6).add(warpC.mul(0.8)).add(vec2(0.53, 0.19))).b);
        const laneT = exp(lane.mul(-1.95).mul(u.lanes)).toVar();

        // A wrinkled sheet lit edge-on inside the bubble. A broad fold, swept by
        // the cluster, splits into finer strands as it turns towards the eye.
        // Keep the fold and its cooler shadow in the same moving coordinates.
        const foldUV = vec2(q.x.mul(0.58), q.y.mul(0.84).add(cycle.y.mul(0.09)))
            .add(warpC.mul(0.62)).add(vec2(0.19, 0.41));
        const silk = N(foldUV).toVar();
        const ripple = fineVeils
            ? N(q.mul(1.84).add(warpC.mul(0.49)).add(vec2(u.flow.mul(-0.075), 0.25))).rb
            : silk.rb;
        const filament = fineVeils
            ? N(foldUV.mul(3.6).add(silk.rb.mul(0.38)).add(ripple.mul(0.31)).add(vec2(0.0, u.flow.mul(0.06)))).a
            : silk.a;
        const wave = q.y.add(q.x.mul(0.29)).sub(0.46).sub(cycle.y.mul(0.24))
            .add(warpC.x.mul(1.11))
            .add(silk.r.sub(0.5).mul(0.45))
            .add(ripple.x.sub(0.5).mul(0.17))
            .toVar();
        const folds = wave.add(filament.sub(0.5).mul(0.088)).toVar();
        const eddy = nfGauss(folds.div(0.053)).mul(0.82)
            .add(nfGauss(folds.add(0.1).div(0.024)).mul(0.4))
            .add(nfGauss(wave.sub(0.08).div(0.26)).mul(0.52));
        const lightSheet = eddy.mul(silk.b.mul(0.52).add(filament.mul(filament).mul(1.54)))
            .mul(laneT).mul(nearLight.mul(0.77).add(0.02)).toVar();
        const sheetColor = mix(cavityCol, P.veil, silk.r.mul(0.72));
        col.addAssign(sheetColor.mul(lightSheet).mul(ripple.y.mul(1.46).add(0.22)));
        // Powdered stars clustered in the channels left clear between the filaments.
        const sparks = smoothstep(0.35, 0.83, silk.b.add(warpC.x.mul(0.44))).toVar();

        // ── the far range: smaller pillars further back in the cavity ────────
        // Silhouettes between the far stars' parallax and the gas's, standing in the gas (they
        // hide the far stars and the half of the gas behind them, and the half in front veils
        // them), their heads and the faces turned to the cluster rimmed by its light. Drawn
        // only below the tallest head.
        const farA = float(0).toVar();
        const pS = screen.add(u.cam.mul(0.45)).toVar();
        // (a cheap bound first: how far across from the nearest spire's axis, past its foot's
        // width, its relief and its rim's reach; nothing is worked out away from them)
        let farNear = null;
        FAR_SPIRES.forEach((f) => {
            const dx = abs(pS.x.sub(u.aspect.mul(f.s).add(f.lean * 0.5))).sub(f.w0 + 0.14);
            farNear = farNear ? min(farNear, dx) : dx;
        });
        If(pS.y.lessThan(skipTerms.has('far') ? -10 : FAR_TOP + 0.04).and(farNear.lessThan(0)), () => {
            const toLS = normalize(u.cluster.sub(pS));
            const lodS = max(log2(u.texel.mul(1.3 * NOISE_SIZE)), 0);
            const roughS = (at) => texture(reliefTex, at.mul(1.3).add(vec2(0.53, 0.29))).level(lodS).x
                .sub(0.5).mul(0.12);
            const dS = farDistance(pS).sub(roughS(pS)).toVar();
            const aS = smoothstep(0.012, -0.03, dS).mul(0.8);
            // a face the cluster's light reaches: the distance grows toward the light
            const stepL = 0.03;
            const litS = farRim
                ? clamp(farDistance(pS.add(toLS.mul(stepL))).sub(roughS(pS.add(toLS.mul(stepL)))).sub(dS)
                    .div(stepL), 0, 1)
                : smoothstep(-0.6, 0.2, pS.y);
            const sunS = exp(length(u.cluster.sub(pS)).sub(1.2).max(0).mul(-0.6)).mul(u.shine);
            const rimS = exp(abs(dS.add(0.004)).mul(-70.0)).mul(litS).mul(sunS);
            // the heads catch the most of it (a far pillar is a dark column with a lit crown)
            const crownS = smoothstep(-0.55, 0.2, pS.y);
            const faceS = smoothstep(-0.08, 0.0, dS).mul(litS.mul(litS)).mul(sunS).mul(crownS);
            const bodyS = P.dustDark.mul(0.8).add(cavityCol.mul(glow.mul(0.12).add(0.012)));
            col.assign(mix(col, bodyS.add(P.dustLit.mul(P.dustLit).mul(faceS.mul(0.22))), aS));
            col.addAssign(mix(P.dustLit, P.front, 0.5).mul(rimS).mul(crownS.mul(0.4).add(0.12)));
            farA.assign(aS);
        });
        col.addAssign(stars.mul(sparks.mul(1.65).add(0.43)).mul(exp(gasDen.mul(-1.7)))
            .mul(laneT).mul(float(1).sub(farA)));

        // fronts: the cluster's light sent down through the nursery by a clear
        const frontLit = vec3(0).toVar();
        const frontSum = float(0).toVar();
        Loop({
            start: int(0), end: u.frontCount, type: 'int', condition: '<', name: 'fr',
        }, ({ fr }) => {
            const A = u.fronts.element(fr.mul(FRONT_ROWS));
            const C = u.fronts.element(fr.mul(FRONT_ROWS).add(1));
            const x = length(p.sub(A.xy)).sub(A.z).div(A.w);
            // a sharp leading edge and a short glow behind it
            const wake = exp(min(x, 0).mul(2.2)).mul(on(x.lessThan(0))).mul(0.12);
            const band = exp(x.mul(x).negate()).add(wake).mul(C.w);
            frontLit.addAssign(C.rgb.mul(band));
            frontSum.addAssign(band);
        });
        // the gas a front crosses glows in its own hue, brightened, not as a grey smoke
        const cavityHue = cavityCol.div(max(max(cavityCol.x, max(cavityCol.y, cavityCol.z)), 1e-3));
        const frontGas = frontLit.mul(mix(vec3(1), cavityHue, 0.79))
            .mul(gasDen.mul(1.16).add(lightSheet.mul(0.68)).add(0.01)).mul(u.iris);

        col.addAssign(cavityCol.mul(relief).mul(laneT.mul(0.85).add(0.15))
            .mul(ripple.x.mul(0.83).add(0.62)).mul(float(1).sub(farA.mul(0.45))));
        col.addAssign(frontGas);
        // the vortex glows in the colours of the pieces that wound it: one arm per quarter turn
        // about its heart, read in the wound gas so the arms spiral with it. The weights are the
        // squared halves of the arm's cos and sin (they sum to 1: no trig, no seams).
        const windAmt = clamp(length(q.sub(pGas)).mul(2.5), 0, 1);
        const armAt = q.sub(u.vortex.xy);
        const armDir = vec2(
            armAt.x.mul(u.vortexSpin.x).sub(armAt.y.mul(u.vortexSpin.y)),
            armAt.x.mul(u.vortexSpin.y).add(armAt.y.mul(u.vortexSpin.x)),
        ).div(max(length(armAt), 1e-3));
        const armP = max(armDir, vec2(0));
        const armN = max(armDir.negate(), vec2(0));
        const armTint = u.vortexArms[0].mul(armP.x.mul(armP.x)).add(u.vortexArms[1].mul(armP.y.mul(armP.y)))
            .add(u.vortexArms[2].mul(armN.x.mul(armN.x)))
            .add(u.vortexArms[3].mul(armN.y.mul(armN.y)));
        col.addAssign(armTint.mul(u.vortexGlow).mul(gasDen.mul(0.8).add(0.012)).mul(windAmt).mul(u.iris));
        // A chain's arms are where stars form: knots of new light strung along their crests, in
        // the pieces' colours, each breathing on its own. Laid out in the arms' own turning frame
        // (round, riding round with them; in the wound gas the shear drew them into dashes). At
        // most one a cell, kept to its middle.
        If(armsOn.greaterThan(0.02), () => {
            const g = vTurned.mul(10.0).add(vec2(17.0, 31.0));
            const cell = floor(g);
            const h = nfHash23(cell);
            const br = length(g.sub(cell.add(h.xy.mul(0.3).add(0.35))));
            const crest = smoothstep(0.35, 0.95, spiral);
            const pulse = sin(t.mul(h.z.mul(2.0).add(1.0)).add(h.x.mul(TAU))).mul(0.3).add(0.7);
            const bead = exp(br.mul(br).mul(-110.0)).mul(2.6).add(exp(br.mul(br).mul(-16.0)).mul(0.16))
                .mul(smoothstep(0.45, 0.8, h.z))
                .mul(crest)
                .mul(armsOn)
                .mul(pulse);
            col.addAssign(mix(armTint, vec3(1), exp(br.mul(br).mul(-300.0)).mul(0.65)).mul(bead)
                .mul(u.vortexGlow.mul(2.6).add(0.25)).mul(u.iris));
        });
        // the cluster's own glow, beyond the frame's top
        col.addAssign(P.clusterGlow.mul(exp(length(pGas.sub(u.cluster)).mul(-2.1))).mul(0.19).mul(u.shine));

        // ── the veils: filaments in the same current ─────────────────────────
        const side = vec2(outward.y, outward.x.negate());
        const veilRead = (qq, off) => {
            const along = dot(qq, outward);
            const across = dot(qq, side);
            const f1 = N(vec2(across.mul(1.5), along.mul(0.8)).add(warpC.mul(0.7)).add(off)).a;
            let v = pow(f1, 4.0).mul(0.8);
            if (fineVeils) {
                const f2 = N(vec2(across.mul(3.4), along.mul(1.8)).add(warpC.mul(0.5)).add(off + 0.41)).a;
                v = v.add(pow(f2, 5.0).mul(0.35));
            }
            return v;
        };
        const veil = flowed(q, outward, 1.35, 0.4, veilRead)
            .mul(smoothstep(0.3, 0.75, gas)).mul(nearLight.mul(0.9).add(0.04)).toVar();
        const veilCol = mix(P.veil, nfHue(fract(prismHue.add(0.33))), P.prism.mul(0.85));
        col.addAssign(veilCol.mul(veil).mul(0.55).mul(laneT).mul(frontSum.mul(1.5).add(1)));

        // ── a perfect clear's light echo ─────────────────────────────────────
        // The great star's flash reaches the dust round it later the further the dust lies, so
        // shells of its light sweep out through the whole nursery, slowly, each in its own colour
        // (dust at four depths), lighting the gas's own structure as they pass: its billows, and
        // brightest its filaments, which a front never shows. Only while one runs (u.echo.w).
        const echoLit = vec3(0).toVar();
        If(u.echo.w.greaterThan(0.001), () => {
            const er = length(pGas.sub(u.echo.xy));
            const lead = u.echo.z.mul(0.55);
            const shades = [[0.5, 0.62, 0.8], [1.0, 0.76, 0.36], [1.0, 0.34, 0.5], [0.56, 0.36, 1.0]];
            shades.forEach(([cr, cg, cb], i) => {
                const R = lead.sub(0.17 * i);
                const w = u.echo.z.mul(0.006).add(0.05 + i * 0.012);
                const band = nfGauss(er.sub(R).div(w)).mul(on(R.greaterThan(0))).mul(1 - i * 0.14);
                echoLit.addAssign(vec3(cr, cg, cb).mul(band));
            });
            echoLit.mulAssign(u.echo.w.mul(u.iris));
            const structure = gasDen.mul(1.2).add(veil.mul(3.2)).add(0.03);
            col.addAssign(echoLit.mul(structure));
        });

        // ── the pillars ──────────────────────────────────────────────────────
        // the pillars' shape once: the relief's read and the normal's slope both start from it
        const shape0 = shapeAt(p).toVar();
        // One evaluation of the analytic distance. Screen and nursery Y run
        // opposite ways on the GPU. Use p.y itself for the backend's sign.
        const gShape = vec2(dFdx(shape0.x).mul(dFdx(p.x)), dFdy(shape0.x).mul(dFdy(p.y)))
            .div(u.texel.mul(u.texel)).toVar();
        const dust = dustAt(p, detail, shape0, true);
        const skinUV = dust.q.mul(vec2(2.4, 1.67)).add(vec2(0.31, u.flow.mul(-0.027)));
        const curl = N(skinUV, max(log2(u.texel.mul(NOISE_SIZE * 2.4)), 0)).toVar();
        // Shallow fissures and projecting fingers, concentrated on the upwind heads.
        const heads = smoothstep(-0.38, 0.54, p.y).mul(smoothstep(-0.36, 0.6, gShape.y));
        const chips = curl.b.sub(0.5).mul(0.056).add(curl.a.sub(0.51).mul(0.027))
            .mul(heads.mul(1.2).add(0.64))
            .mul(wide.mul(0.6).add(0.4));
        const dDust = dust.dist.sub(chips).toVar();
        const rough = dust.rough.toVar();
        const gCoarse = dust.coarse.toVar();
        const gGrain = dust.fine.toVar();
        const qDust = dust.q.toVar();
        const depth = shape0.y;

        // the stars the board kindled: their glow inside the dust, and the holes the released
        // ones boil open. Their light and holes are worked out once a frame on the CPU and only
        // the lit ones are packed, so a pixel pays for what shows.
        const lantern = vec3(0).toVar();
        const carve = float(-10).toVar();
        const holeRim = vec3(0).toVar();
        Loop({
            start: int(0), end: u.lanternCount, type: 'int', condition: '<', name: 'bi',
        }, ({ bi }) => {
            const A = u.lanterns.element(bi.mul(LANTERN_ROWS));
            const C = u.lanterns.element(bi.mul(LANTERN_ROWS).add(1));
            const delta = p.sub(A.xy);
            const reach = max(C.w.mul(3.0), A.w.add(0.12));
            If(dot(delta, delta).lessThan(reach.mul(reach)), () => {
                const dist = length(delta);
                lantern.addAssign(C.rgb.mul(A.z).mul(nfGauss(dist.div(C.w))));
                const hr = A.w;
                carve.assign(max(carve, hr.sub(dist)));
                holeRim.addAssign(C.rgb.mul(exp(abs(dist.sub(hr)).mul(-70.0))).mul(on(hr.greaterThan(0.004))));
            });
        });
        // the great star's hole, healing
        const greatHole = u.hole.z.mul(float(1).sub(u.hole.w)).sub(length(p.sub(u.hole.xy)));
        carve.assign(max(carve, greatHole));
        const d = max(dDust, carve).toVar();
        const th = thick(d).toVar();

        const toL = normalize(u.cluster.sub(p).add(vec2(torch.mul(0.67), 0))).toVar();
        // Only near the dust is it worth working out how the light falls on it: in the open
        // cavity (most of the frame) the dust's light terms have faded to nothing.
        const lit = float(1).toVar();
        // the same column seen through the light the dust scatters inside itself: it reaches
        // deeper than the direct light, so the billows on a pillar's face still read
        const litSoft = float(1).toVar();
        // dust a little way back from the light: where there is, this point lies over a face the
        // light is boiling (a head, a shoulder), in the plume it streams off
        const upwind = float(0).toVar();
        // the plumes' strands: the gas drawn out along the light, running toward it with the flow
        const strand = float(0).toVar();
        const n = vec3(0, 0, 1).toVar();
        If(d.lessThan(0.32), () => {
            upwind.assign(thick(dustAt(p.sub(toL.mul(0.14)), 1)));
            const strandAt = vec2(
                dot(p, vec2(toL.y, toL.x.negate())).mul(5.5),
                dot(p, toL).mul(1.2).sub(u.flow.mul(0.11)),
            );
            strand.assign(N(strandAt.add(vec2(0.19, 0.63)), max(log2(u.texel.mul(5.5 * NOISE_SIZE)), 0)).g);
            // column density toward the light: the shadows the pillars throw on themselves
            const tau = float(0).toVar();
            for (let i = 0; i < lightTaps; i += 1) {
                tau.addAssign(thick(dustAt(p.add(toL.mul(LIGHT_STEPS[i])), i < 2 ? detail : 1)));
            }
            lit.assign(exp(tau.mul(-1.25)));
            litSoft.assign(exp(tau.mul(-0.32)));
            // relief: the dust as a surface whose height rises from its edge (a rounded column)
            // with the billows on it. The shape's own slope fades out toward the middle of a
            // pillar (its medial axis is a crease in any distance field). The billows round the
            // dust everywhere; the full reads' slope crisps only its skin: every octave of an fBm
            // has the same slope, so read whole, the grain outweighed the billows and the dust
            // shaded as crumpled foil. Only the dust itself and its skin read the normal: the
            // shadow taps above reach further out, the slope does not need to.
            If(d.lessThan(0.1), () => {
                const edgeW = exp(min(d, 0).mul(11.0));
                const gRelief = billowSlope(qDust).mul(1.1)
                    .add(gCoarse.mul(edgeW.mul(0.25).add(0.16)))
                    .add(gGrain.mul(edgeW.mul(0.25).add(0.09)));
                const gradD = gShape.mul(edgeW.mul(1.3)).sub(gRelief);
                n.assign(normalize(vec3(gradD, 1.0)));
            });
        });
        // the cluster stands above and a little behind the pillars: faces stay dark, what turns
        // toward the light catches it
        const L3 = normalize(vec3(toL, -0.15)).toVar();
        const diffuse = max(dot(n, L3).add(0.25).div(1.25), 0).toVar();
        // how strongly the cluster lights this height of the nursery
        const sun = exp(length(u.cluster.sub(p)).sub(1.22).max(0).mul(-0.48)).mul(u.shine)
            .mul(wide.mul(0.27).add(0.78)).mul(cycle.x.mul(p.x).mul(0.15).clamp(-0.27, 0.27).add(1))
            .toVar();
        // how much of what lies behind the dust it hides (0 outside it)
        const alpha = float(0).toVar();

        // the dust: dark where the light cannot reach, warm where it does; interior lanes
        const inner = N(p.mul(1.7).add(vec2(0.77, 0.21))).r.toVar();
        // Striations: the dust drawn out up the columns (the pillars stand nearly upright) into
        // long dark lanes and paler threads, wavy with the relief's own warp. Ridged threads read a
        // level up: stretched 7:1, the finest octave would be dashes.
        const stri = float(0.5).toVar();
        // The dust's own colour only where there is dust (its opacity is zero past d = 0.02, so
        // outside it the composite below is the identity): most of the frame skips two reads, a
        // hash and every term of it.
        If(d.lessThan(0.025), () => {
            alpha.assign(float(1).sub(exp(th.mul(-7.3))).mul(float(1).sub(depth.mul(0.25))));
            const lanes = N(p.mul(0.75).add(vec2(0.13, 0.57)), max(log2(u.texel.mul(0.75 * NOISE_SIZE)), 0)).b;
            stri.assign(N(vec2(qDust.x.mul(3.2), qDust.y.mul(0.94)).add(curl.rb.mul(0.22))
                .add(vec2(0.31, 0.11)), 0.6).a);
            const striLane = smoothstep(0.42, 0.85, stri);
            const height = smoothstep(-1.1, 0.6, p.y);
            // the billows stand out and the folds between them sink: an occlusion from the relief's
            // own height
            const fold = smoothstep(-0.071, 0.1, rough.add(curl.r.sub(0.5).mul(0.065))).mul(0.76).add(0.24);
            // a column's dense core is darker than its skin
            const core = smoothstep(-0.04, -0.3, d);
            const dustCol = P.dustDark.mul(inner.mul(0.8).add(0.45)).mul(height.mul(0.9).add(0.55)).mul(fold)
                .mul(float(1).sub(core.mul(0.4)))
                .mul(float(1).sub(striLane.mul(0.3)))
                .toVar();
            // the cavity's light falls on the dust from in front: a cool fill in the shadows
            dustCol.addAssign(cavityCol.mul(glow.mul(0.11).add(0.011)).mul(max(n.z, 0).mul(0.6).add(0.2)));
            // The cluster's light on the dust, by how much of it arrives: deep and red where little
            // does (the palette's lit colour squared), the lit colour itself, and white-gold where a
            // head or a shoulder turns full into it. The threads catch it more than the lanes.
            const litAmt = diffuse.mul(lit).mul(sun).toVar();
            const litCol = mix(
                mix(P.dustLit.mul(P.dustLit), P.dustLit, smoothstep(0.05, 0.55, litAmt)),
                mix(P.dustLit, P.front, 0.6).mul(1.3),
                smoothstep(0.6, 1.4, litAmt),
            );
            dustCol.addAssign(litCol.mul(litAmt).mul(fold).mul(stri.mul(0.5).add(0.75)).mul(1.25));
            // Young stars still buried in the dust (the telescope's red points along every pillar): at
            // most one a cell and kept to its middle, each glowing through the dust round it and
            // breathing on a slow clock of its own (the weather's deep hours bring them up: u.embers)
            {
                const ec = p.mul(10.0).add(64);
                const ecell = floor(ec);
                const eh = nfHash23(ecell.add(vec2(13.0, 41.0)));
                const er = length(ec.sub(ecell.add(eh.xy.mul(0.2).add(0.4))));
                const ePulse = sin(t.mul(eh.y.mul(0.5).add(0.15)).add(eh.x.mul(TAU))).mul(0.3).add(0.75);
                // most of them near a column's skin, where the light has uncovered them
                const skinward = smoothstep(0.06, 0.32, th).mul(float(1).sub(smoothstep(0.7, 1.0, th).mul(0.49)));
                const buried = exp(er.mul(er).mul(-395.0)).mul(4.6).add(exp(er.mul(er).mul(-32.0)).mul(0.28))
                    .mul(smoothstep(0.9, 0.97, eh.z))
                    .mul(eh.y.mul(eh.y).mul(0.8).add(0.35))
                    .mul(ePulse)
                    .mul(skinward);
                dustCol.addAssign(mix(P.dustGlow.mul(2.5), vec3(1.0, 0.065, 0.023), 0.86).mul(buried).mul(u.embers));
            }
            // the body of a column glows faintly with the light it scatters all through itself, rust
            // red and threaded along the striations: a pillar is a translucent heap, not a hole in the gas
            dustCol.addAssign(P.dustLit.mul(P.dustLit).mul(litSoft).mul(sun).mul(stri.mul(0.61).add(0.2))
                .mul(fold)
                .mul(float(1).sub(core.mul(0.5)))
                .mul(0.16));
            // light the dust scatters on inside itself: the billows that turn toward the cluster keep
            // a warm glow deep into a pillar, so its face is a heap of lit lumps, not a silhouette
            const deepLight = max(dot(n, L3).add(0.3), 0).div(1.3).mul(litSoft).mul(float(1).sub(lit));
            dustCol.addAssign(mix(P.dustLit, P.dustGlow, 0.35).mul(deepLight).mul(sun).mul(fold.mul(fold))
                .mul(0.3));
            // Layers of compressed warm dust at different depths inside the wall.
            const strata = fold.mul(0.64).add(stri.mul(0.28)).add(curl.a.mul(0.53)).add(inner.mul(0.42));
            const scallop = smoothstep(0.94, 1.48, strata).mul(litSoft.mul(2.4).add(0.14));
            const scatter = mix(P.dustGlow, P.dustLit, smoothstep(0.82, 1.56, strata).mul(0.58));
            dustCol.addAssign(scatter.mul(scallop).mul(sun).mul(0.41));
            dustCol.addAssign(P.dustGlow.mul(smoothstep(0.56, 1.0, inner)).mul(th.mul(th)).mul(0.21));
            // back-lit edges: the cavity's own light through the thin rim on the shadowed side
            const rim = th.mul(float(1).sub(th)).mul(4.0).mul(float(1).sub(lit));
            dustCol.addAssign(cavityCol.mul(glow.mul(0.6).add(0.04)).mul(rim).mul(0.45));
            // the stars the board kindled light the dust round them from within (the dust's own
            // grain shows in their light)
            dustCol.addAssign(lantern.mul(th).mul(inner.mul(0.9).add(0.25)).mul(0.49).mul(u.iris));
            // the far pillars stand behind more of the glowing gas
            dustCol.assign(mix(dustCol, cavityCol.mul(glow.add(0.06)), depth.mul(0.55)));
            // translucent lanes: thinner dust lets the cavity show through
            alpha.mulAssign(float(1).sub(smoothstep(0.45, 0.85, lanes).mul(0.19)));
            // what shows through thin dust is reddened (it takes more blue than red), then the dust's
            // own light on top
            const through = pow(vec3(max(float(1).sub(alpha), 1e-4)), vec3(0.78, 1.0, 1.32));
            col.assign(col.mul(through).add(dustCol.mul(alpha)));
        });
        // thin dust passes the cluster's light on toward the eye (forward scatter): a warm,
        // translucent band just inside every lit edge, under the front's hairline
        // (its depth and strength vary with the billows, so it is not an outline drawn round them)
        const sheerAt = d.add(rough.mul(0.25)).add(0.035);
        const sheer = exp(abs(sheerAt).mul(-26.0)).mul(lit.mul(lit)).mul(sun)
            .mul(diffuse.mul(0.6).add(0.4))
            .mul(inner.mul(0.9).add(0.3));
        col.addAssign(mix(P.dustLit, P.front, 0.14).mul(sheer).mul(0.56));
        // the lantern's haze in the gas just outside the dust
        col.addAssign(lantern.mul(float(1).sub(alpha)).mul(0.05).mul(u.iris));
        // a light echo passing over the pillars lights their faces and their threads too
        col.addAssign(echoLit.mul(th).mul(stri.mul(0.5).add(0.25)).mul(diffuse.mul(0.6).add(0.4)).mul(0.35));

        // the ionization front: a thin skin on every lit edge, flaring as a front crosses it
        const flare = frontSum.mul(2.1).add(1.0);
        const skin = exp(abs(d.add(0.008)).mul(-90.0)).mul(lit.mul(lit)).mul(sun).mul(diffuse.mul(0.7).add(0.3));
        // the heat of play keeps the rims burning (u.burn − 1 on top of their own light); the
        // fronts flare them as ever
        col.addAssign(P.front.mul(skin).mul(2.28).mul(flare.add(u.burn).sub(1)));
        col.addAssign(frontLit.mul(skin).mul(2.0).mul(u.iris));
        // the burning rims of the holes the released stars boiled open
        col.addAssign(holeRim.mul(th.mul(0.6).add(0.15)).mul(0.6).mul(u.iris));
        // the gas the light boils off a lit face, streaming toward the light
        const outside = max(d, 0);
        const across = dot(p, vec2(toL.y, toL.x.negate()));
        const streak = N(vec2(across.mul(2.0), dot(p, toL).mul(0.6).sub(u.flow.mul(0.05)))).r;
        const evap = exp(outside.mul(-13.0)).mul(lit.mul(lit)).mul(sun).mul(float(1).sub(th))
            .mul(streak.mul(0.7).add(0.45));
        col.addAssign(P.evap.mul(evap).mul(0.3).mul(flare));
        // the plumes: that gas carried on toward the cluster in long, thin streamers off every lit
        // head and shoulder, running outward with the flow (faded out before the band where the
        // light is worked out ends)
        const plume = upwind.mul(exp(outside.mul(-3.6))).mul(smoothstep(0.32, 0.16, d)).mul(lit.mul(lit)).mul(sun)
            .mul(float(1).sub(th))
            .mul(strand.mul(strand).mul(strand).mul(2.4).add(0.1));
        // (a front only stirs the plumes and the halo: flared like the hairline, they washed a
        // whole pillar pale)
        const stir = frontSum.mul(0.8).add(1.0);
        col.addAssign(mix(P.evap, P.front, 0.28).mul(plume).mul(0.68).mul(stir));
        // the gas just off a lit face is the densest the light reaches: a halo in the cavity's own
        // colour over every lit edge, which lifts the dust off the gas behind it
        const halo = exp(outside.mul(-6.5)).mul(smoothstep(0.32, 0.12, d)).mul(lit).mul(sun)
            .mul(float(1).sub(th))
            .mul(strand.mul(0.6).add(0.4));
        col.addAssign(mix(cavityCol, P.clusterGlow, 0.35).mul(halo).mul(0.045).mul(stir));

        // ── the near air ─────────────────────────────────────────────────────
        // the pillars rise out of a haze that lies low over the ridge, and wisps of gas drift in
        // front of the dust (both nearer than the dust: they move further with the parallax)
        // (each only where it can show: the haze below the middle, the wisps beside the board)
        const pNear = screen.add(u.cam.mul(1.64)).toVar();
        const low = smoothstep(0.15, -1.0, pNear.y).toVar();
        If(low.greaterThan(0.0), () => {
            const mist = N(vec2(pNear.x.mul(0.32).add(u.flow.mul(0.01)), pNear.y.mul(0.85)).add(vec2(0.41, 0.17)), 1).r;
            const haze = low.mul(low).mul(smoothstep(0.25, 0.75, mist).mul(0.75).add(0.25)).mul(0.42);
            const hazeCol = mix(P.cavityFar, cavityCol, 0.45).mul(glow.mul(0.5).add(0.06))
                .add(P.dustLit.mul(sun.mul(0.012)));
            col.assign(col.mul(float(1).sub(haze.mul(0.55))).add(hazeCol.mul(haze)));
        });
        if (fineVeils) {
            // wisps: thin threads of lit gas, drawn out across the frame's diagonal and drifting
            // with the flow, strongest beside the board where the pillars stand
            const flank = smoothstep(0.35, 1.1, abs(pNear.x)).mul(smoothstep(1.0, -0.2, pNear.y)).toVar();
            If(flank.greaterThan(0.0), () => {
                const wq = vec2(dot(pNear, vec2(0.87, 0.5)), dot(pNear, vec2(-0.5, 0.87)));
                const thread = N(vec2(wq.x.mul(0.5).add(u.flow.mul(0.015)), wq.y.mul(1.4)).add(vec2(0.07, 0.29)), 1).a;
                const wisp = smoothstep(0.55, 0.95, thread).mul(flank);
                col.addAssign(mix(cavityCol, P.veil, 0.4).mul(wisp).mul(nearLight.mul(0.42).add(0.035)).mul(0.16));
            });
        }

        // ── the near dust ────────────────────────────────────────────────────
        // Dark, soft masses close to the eye in the lower corners: out of focus (wide soft edges,
        // a blurred read), their tops lit faintly from above, and they move furthest with the
        // parallax, so the nursery has a foreground. Only on a wide frame, where the corners are
        // clear of the card and the stats bar.
        const pF = screen.add(u.cam.mul(2.4)).toVar();
        const cornerX = abs(pF.x).div(u.aspect).toVar();
        const wideF = smoothstep(1.05, 1.4, u.aspect).toVar();
        const foreOn = pF.y.lessThan(skipTerms.has('fore') ? -10 : -0.3).and(cornerX.greaterThan(0.55));
        If(foreOn.and(wideF.greaterThan(0.0)), () => {
            const lump = N(vec2(pF.x.mul(0.55), pF.y.mul(0.5)).add(vec2(0.21, 0.64)), 2).r;
            const edgeY = float(-1.04).add(cornerX.sub(0.6).mul(1.34)).add(lump.sub(0.5).mul(0.63));
            const dF = pF.y.sub(edgeY);
            const aF = smoothstep(0.08, -0.12, dF).mul(smoothstep(0.55, 0.72, cornerX)).mul(wideF).mul(0.93);
            const topLit = exp(abs(dF.add(0.028)).mul(-27.0));
            const nearCol = P.dustDark.mul(0.3)
                .add(mix(P.dustLit.mul(P.dustLit), cavityCol, 0.5).mul(topLit).mul(0.119));
            col.assign(mix(col, nearCol, aF));
        });

        // the hush before the great star: everything sinks
        // At dusk the cavity loses its blue light first. The last hot seams
        // and buried embers remain after the upper cloud goes to indigo.
        const twilight = col.mul(vec3(0.36, 0.19, 0.62))
            .add(P.dustGlow.mul(th).mul(inner.mul(inner)).mul(0.18));
        col.assign(mix(col, twilight, cycle.w));
        col.mulAssign(float(1).sub(u.hush.mul(0.68)));

        if (look.debug === 'diffuse') return vec4(vec3(diffuse.mul(th)), 1);
        if (look.debug === 'lit') return vec4(vec3(lit), 1);
        if (look.debug === 'th') return vec4(vec3(th), 1);
        if (look.debug === 'n') return vec4(n.mul(0.5).add(0.5), 1);
        return vec4(col, 1);
    });

    const material = new THREE.MeshBasicNodeMaterial();
    material.vertexNode = vec4(positionGeometry.xy, 0.0, 1.0);
    material.fragmentNode = fragment();
    material.depthTest = false;
    material.depthWrite = false;
    return material;
}

/** The nursery as a part (drawn first; everything else adds light on top). */
export function createNebula(u, noiseTex, reliefTex, look) {
    const geometry = new THREE.PlaneGeometry(2, 2);
    const material = createNebulaMaterial(u, noiseTex, reliefTex, look);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'NebulaFlow.nebula';
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = 0;
    return { mesh, material, geometry };
}
