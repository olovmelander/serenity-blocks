/**
 * The black water, its reflections and incoming waves.
 *
 * The hall's floor is a sheet of still water over black glass. On the showcase tiers everything
 * that stands in it stands in it twice: a planar reflector() renders the hall from the mirrored
 * camera at reduced resolution with a mip chain, and the water reads it through its own slope
 * (a slow swell, the rings the towers stir, the rings gameplay drops into it), a little smeared
 * down the line of sight as moving water smears a light. Lower tiers mirror the towers' glow
 * analytically instead.
 *
 * Gameplay writes into the water: a locking piece drops a ring under the board at its own column
 * (a crisp crest with two fainter ones behind it, in the piece's colour, bending the mirror as it
 * passes); a clear sends a straight front of light out to both sides, one crest per line; the
 * four-line strike gilds the whole surface outward from the board.
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    If,
    Loop,
    abs,
    cameraPosition,
    clamp,
    dot,
    exp,
    float,
    length,
    max,
    mix,
    normalize,
    positionWorld,
    pow,
    reflector,
    screenUV,
    sin,
    smoothstep,
    step,
    vec2,
    vec3,
} from 'three/tsl';
import {
    HELIX,
    STAGE,
    SURGE_FADE,
    SURGE_SLOTS,
    cgBell,
    cgPart,
} from './chiral-gold-tsl.js';
import { beamFrame, beamRadius, hallSky } from './chiral-gold-atmosphere.js';

/** Metres a second the clear's front runs out from the board, and the gap between its crests. */
export const SURGE_SPEED = 13;
export const SURGE_GAP = 1.1;

/**
 * @param {object} u  shared hall uniforms
 * @param {object} [opts]
 * @param {number} [opts.reflectionScale=0]  reflector resolution scale (0 = analytic glow)
 * @param {number} [opts.reflectionTaps=3]   taps down the smear (1 or 3)
 * @param {boolean} [opts.beams=false]       the tier draws the beams: light their landing
 */
export function createWater(u, opts = {}) {
    const beams = opts.beams === true;
    const reflectionScale = opts.reflectionScale ?? 0;
    const taps = opts.reflectionTaps ?? 3;
    const reflection = reflectionScale > 0
        ? reflector({ resolutionScale: reflectionScale, bounces: false, generateMipmaps: true })
        : null;
    if (reflection) {
        reflection.target.rotateX(-Math.PI / 2);
        reflection.target.name = 'ChiralGoldReflectorTarget';
    }

    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'ChiralGoldWater';
    material.fog = false;

    material.colorNode = Fn(() => {
        const p = positionWorld;
        const rel = p.sub(cameraPosition).toVar();
        const dist = length(rel).toVar();
        const V = rel.div(dist).toVar();
        const st = vec2(p.x, p.z).toVar();
        const t = u.time;

        // ── The water's slope ──
        // A slow swell: two fetches of the noise drifting against each other.
        const nA = u.noise(st.mul(0.041).add(vec2(t.mul(0.0052), t.mul(0.0037)))).toVar();
        const nB = u.noise(st.mul(0.163).sub(vec2(t.mul(0.0093), t.mul(-0.0061)))).toVar();
        // Play works the water: a long chain turns the black mirror into a chop that calms over
        // seconds once the hands rest (u.play.w).
        const swell = u.audio.x.mul(0.5).add(0.55).mul(u.play.w.add(1.0));
        // (Calmer than it was: a stronger swell broke the towers' reflections into heat haze.)
        const slope = nA.rg.sub(0.5).mul(0.044).add(nB.gb.sub(0.5).mul(0.026)).mul(swell)
            .toVar();

        // The towers stir it: slow rings leaving each foot, each crest catching the core's light,
        // and a thread of light where the gold goes into the water. A beam lands round each foot:
        // the water is not a perfect mirror, and lights a little where it falls.
        const light = vec3(0.0).toVar();
        for (let side = -1; side <= 1; side += 2) {
            const o = st.sub(vec2(u.helixX.mul(side), 0.0));
            const d = length(o);
            const flare = side < 0 ? u.flare.x : u.flare.y;
            const phase = d.mul(5.2).sub(t.mul(1.9));
            const reachOut = exp(d.mul(-0.55));
            const stir = sin(phase).mul(reachOut).mul(0.026);
            slope.addAssign(o.div(max(d, 1e-3)).mul(stir));
            const hot = u.heat.mul(0.6).add(0.4).add(flare.mul(0.6));
            // The core's light lying on the water round the foot.
            const pool = exp(d.mul(d).mul(-0.3)).mul(u.heat.mul(0.4).add(0.045).add(flare.mul(0.25)));
            light.addAssign(u.glow.mul(pool).mul(0.36));
            // Crests of the stirred rings, fine lines of the core's light going out.
            const crest = pow(sin(phase).mul(0.5).add(0.5), 14.0).mul(reachOut)
                .mul(smoothstep(0.6, 1.4, d.div(u.helixScale)));
            light.addAssign(u.glow.mul(crest).mul(hot).mul(0.12));
            // Where the braid goes into the water (the ribbons wind at about one radius).
            const rim = d.div(u.helixScale).sub(HELIX.radius * 0.95);
            light.addAssign(u.glow.mul(exp(rim.mul(rim).mul(-145.0))).mul(hot).mul(0.19));
            // The beam's landing: the oval where it meets the surface.
            if (beams) {
                const f = beamFrame(u, side);
                const tWater = f.foot.y.negate().div(max(f.axis.y, 1e-3));
                const centre = f.foot.add(f.axis.mul(tWater));
                const fromCentre = vec3(p.x, 0.0, p.z).sub(centre);
                const off = length(fromCentre.sub(f.axis.mul(dot(fromCentre, f.axis))));
                const R = beamRadius(u, tWater.div(f.len));
                const inBeam = float(1.0).sub(smoothstep(R.mul(0.15), R.mul(1.05), off));
                const beamPower = u.heat.mul(0.2).add(0.5).add(flare.mul(0.2));
                light.addAssign(mix(u.glow, vec3(1.0, 0.9, 0.76), 0.55).mul(inBeam).mul(beamPower)
                    .mul(nA.b.mul(0.6).add(0.6))
                    .mul(0.035));
            }
        }

        // Rings dropped by the board.
        Loop(u.rippleCount, ({ i }) => {
            const A = u.rings.element(i);
            const radius = A.z;
            const o = st.sub(A.xy);
            const d = length(o);
            const x = d.sub(radius);
            const env = A.w;
            const wave = sin(x.mul(5.6)).mul(exp(x.mul(x).mul(-0.42))).mul(env);
            slope.addAssign(o.div(max(d, 1e-3)).mul(wave).mul(0.1));
            const crest = cgBell(x.div(0.128))
                .add(cgBell(x.add(0.37).div(0.105)).mul(0.32))
                .add(cgBell(x.add(1.16).div(0.24)).mul(0.12));
            light.addAssign(u.tints.element(i).xyz.mul(crest.mul(env)).mul(nB.r.add(0.27)));
        });

        // The clears' surges: straight fronts running out to both sides, one crest per line. Each
        // slot is its own front (a cascade sends one after another, each faster than the last);
        // a slot at rest costs one uniform branch.
        const surgeCrest = float(0.0).toVar();
        const surgeWave = float(0.0).toVar();
        for (let i = 0; i < SURGE_SLOTS; i++) {
            const S = u.surgeA[i];
            const sAge = t.sub(S.x).toVar();
            const sEnv = exp(sAge.mul(-SURGE_FADE)).mul(step(0.0, sAge)).mul(S.y).toVar();
            If(sEnv.greaterThan(0.002), () => {
                const sx = abs(p.x).sub(sAge.mul(S.w).mul(SURGE_SPEED));
                for (let k = 0; k < 4; k++) {
                    const on = step(k + 0.5, S.z).mul(sEnv);
                    const xk = sx.add(k * SURGE_GAP);
                    surgeCrest.addAssign(cgBell(xk.div(0.8)).mul(on));
                    surgeWave.addAssign(sin(xk.mul(4.4)).mul(exp(xk.mul(xk).mul(-0.9))).mul(on));
                }
            });
        }
        const along = exp(p.z.sub(3.0).mul(p.z.sub(3.0)).mul(-0.012));
        slope.x.addAssign(surgeWave.mul(along).mul(0.2).mul(p.x.sign()));
        const shimmer = nB.r.mul(0.9).add(0.35);
        light.addAssign(mix(u.glow, vec3(1.0, 0.9, 0.72), 0.3).mul(surgeCrest.mul(along)).mul(shimmer).mul(0.45));

        // The four-line strike gilds the water outward from the board's foot.
        const aAge = t.sub(u.aurum.x);
        // Its gain (aurum.z) grows when another strike lands while the gilt is still bright.
        const aLive = step(0.0, aAge).mul(u.aurum.z);
        const fromBoard = length(st.sub(vec2(0.0, STAGE.boardZ)));
        const gilt = smoothstep(0.0, 9.0, aAge.mul(20.0).sub(fromBoard)).mul(exp(aAge.mul(-0.55))).mul(aLive);
        const nC = u.noise(st.mul(0.71).add(vec2(t.mul(0.031), t.mul(-0.022))));
        const sparkle = pow(nC.r, 6.0).mul(9.0).add(pow(nB.r, 4.0).mul(1.2));
        light.addAssign(u.glow.mul(gilt).mul(sparkle.add(0.03)).mul(0.12));

        // ── The mirror ──
        const cosT = clamp(V.y.negate(), 0.0, 1.0);
        // Water over black glass: more of a mirror than open water is.
        const fres = float(0.26).add(float(0.74).mul(pow(float(1.0).sub(cosT), 3.0)));
        const mirror = vec3(0.0).toVar();
        const rough = length(slope).toVar();
        if (reflection) {
            // Far water is seen edge-on: its slope shifts the mirror less on screen.
            const reach = float(1.0).div(dist.mul(0.07).add(1.0).add(rough.mul(10.0)));
            const ruv = screenUV.flipX().add(vec2(slope.x, slope.y.mul(1.7)).mul(reach).mul(0.16)).toVar();
            // A floor of blur: the thin wires alias into dotted lines in the half-size mirror, and
            // water never returns a perfectly sharp image.
            // A crisp contact at the feet that breaks into short horizontal glints
            // toward the viewer. Keep the mirror legible during overlapping rings.
            const lod = rough.mul(6.7).add(smoothstep(0.0, 8.0, p.z).mul(0.58)).add(0.43);
            if (taps >= 3) {
                // Moving water drags a light down the line of sight.
                const run = rough.mul(0.075).add(0.0012);
                const jitter = nB.a.sub(0.5).mul(run).mul(0.7);
                const tap = (o) => reflection.sample(ruv.add(vec2(0.0, run.mul(o).add(jitter)))).level(lod).rgb;
                mirror.assign(tap(0).mul(0.46).add(tap(1.5).add(tap(-1.5)).mul(0.27)));
            } else {
                mirror.assign(reflection.sample(ruv).level(lod).rgb);
            }
        } else {
            // No second render: follow the mirrored ray to the plane the towers stand in and return
            // their glow there, and the hall's own dark beyond.
            const R = normalize(vec3(V.x.add(slope.x.mul(0.5)), V.y.negate(), V.z.add(slope.y.mul(0.5)))).toVar();
            const reachT = p.z.div(max(R.z.negate(), 1e-3));
            const hx = p.x.add(R.x.mul(reachT));
            const hy = R.y.mul(reachT);
            const ahead = step(0.0, p.z);
            const span = float(HELIX.radius * 1.1).mul(u.helixScale);
            const column = (side, flare) => {
                const dx = hx.sub(u.helixX.mul(side)).div(span);
                const body = exp(dx.mul(dx).mul(-1.4)).mul(step(0.0, hy))
                    .mul(float(1.0).sub(smoothstep(7.0, 13.0, hy)));
                // The three projected ribbon centres in the same rotating frame
                // as the metal, softened by a little lateral refraction.
                const turn = hy.div(u.reflectedPose.z).sub(HELIX.bottom)
                    .mul((Math.PI * 2 * HELIX.turns) / (HELIX.top - HELIX.bottom)).sub(u.reflectedPose.y);
                const x = dx.mul(side).add(slope.x.mul(1.35));
                const strand = (offset) => {
                    const d = x.sub(sin(turn.add(offset)).mul(0.72));
                    return exp(d.mul(d).mul(-16));
                };
                const braid = strand(Math.PI / 2).add(strand((7 * Math.PI) / 6).mul(0.8))
                    .add(strand((11 * Math.PI) / 6).mul(0.6));
                return body.mul(braid.mul(1.42).add(0.11)).mul(u.heat.add(0.74).add(flare.mul(0.8)));
            };
            const towers = column(-1, u.flare.x).add(column(1, u.flare.y)).mul(ahead);
            // And on to the plane the great ring stands in.
            const ringT = p.z.sub(STAGE.ring.z).div(max(R.z.negate(), 1e-3));
            const rx = p.x.add(R.x.mul(ringT));
            const ry = R.y.mul(ringT).sub(STAGE.ring.y);
            const ringScale = u.reflectedPose.x;
            const off = length(vec2(rx, ry)).sub(ringScale.mul(STAGE.ring.radius));
            const hoop = exp(off.mul(off).mul(-18.0)).mul(step(0, ringT));
            mirror.assign(u.alloyA.mul(towers.mul(0.55).add(hoop.mul(0.27))).mul(u.emit).add(hallSky(u, R)));
        }

        // A broken path to each light on the far shore. Sample in world space so
        // individual highlights stay put through camera kicks and changes of FOV.
        const streak = u.noise(st.mul(vec2(0.26, 0.64)).add(vec2(t.mul(0.003), t.mul(0.021))));
        const source = abs(V.x.div(max(length(V.xz), 0.001))).sub(u.sky.z).add(nA.g.sub(0.5).mul(0.09));
        const trail = exp(source.mul(source).mul(-170.0)).mul(exp(V.y.mul(7.5)));
        const glitter = smoothstep(0.47, 0.73, streak.r.mul(0.84).add(nB.b.mul(0.16)));
        light.addAssign(u.glow.mul(vec3(1, 0.71, 0.35)).mul(trail).mul(glitter.mul(0.52).add(0.019)));
        const body = vec3(0.00048, 0.00068, 0.0016);
        const col = body.mul(float(1.0).sub(fres)).add(mirror.mul(fres)).add(light.mul(u.emit)).toVar();
        // The far water goes into the dark the hall ends in.
        const far = smoothstep(55.0, 190.0, dist);
        return mix(col, hallSky(u, V), far);
    })();

    const geometry = new THREE.PlaneGeometry(560, 420, 1, 1);
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, 0, -170);
    const part = cgPart('ChiralGoldWater', geometry, material, 7, false);
    part.mesh.matrixAutoUpdate = false;
    part.reflection = reflection;
    part.reflectorTarget = reflection ? reflection.target : null;
    return part;
}
