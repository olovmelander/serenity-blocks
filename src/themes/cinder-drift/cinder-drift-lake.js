/**
 * Cinder Drift — the lake.
 *
 * A lake of lava under a drifting crust. The crust is a mosaic of plates (a baked Voronoi with
 * true edge distances) that rides the flow from the great fall toward the viewer's right; the
 * seams between the plates are open lava. ONE number decides how much shows: the heat at a
 * point. Cold, the seams are hairlines; warmer, they open and the plates shrink to rafts; hot,
 * the lake stands open and white. Heat comes from the fall, from the shores, from slow
 * upwellings, from the chamber's pressure (a chain of clears), from the rings and waves the board
 * sends through it, and from the lake's own memory: every lock melts a pool that drifts with the
 * plates and takes a quarter of a minute to skin over.
 *
 * Far away the plates are smaller than a pixel, so the lake fades from the drawn seams to the
 * fraction of it that stands open at that heat: the glow keeps its energy to the far wall.
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    If,
    cameraPosition,
    clamp,
    cos,
    dot,
    exp,
    float,
    fwidth,
    length,
    max,
    mix,
    normalize,
    positionWorld,
    reflect,
    sin,
    smoothstep,
    texture,
    vec2,
    vec3,
} from 'three/tsl';
import {
    DRIFT_DIR, LAKE, PLATE_TILE, cdAtmosphere, cdClear, cdCurtain, cdGlowGain, cdHaze, cdHeatColor, cdPart, cdRings,
} from './cinder-drift-tsl.js';

/**
 * @param {object} u  shared uniforms
 * @param {object} [options]
 * @param {boolean} [options.fine=true]   hairline cracks inside the plates, ragged raft edges
 * @param {boolean} [options.glint=true]  the fall mirrored in the crust
 */
export function createLake(u, { fine = true, glint = true } = {}) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([
        LAKE.x0, 0, LAKE.z1, LAKE.x1, 0, LAKE.z1, LAKE.x1, 0, LAKE.z0, LAKE.x0, 0, LAKE.z0,
    ], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);

    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'CinderLake';
    material.fog = false;

    const D = vec2(DRIFT_DIR[0], DRIFT_DIR[1]);

    material.colorNode = Fn(() => {
        const p = positionWorld.toVar();
        const xz = p.xz.toVar();
        const rel = cameraPosition.sub(p).toVar();
        const dist = length(rel).toVar();
        const V = rel.div(dist).toVar();

        // ── Plate space: where the crust holds still ──
        const q = u.plateSpace(xz).toVar();
        // A twist turns the crust round the foot of the board: a whirl that winds up and lets go
        // (the world winds it on the CPU, so a second twist adds to a turn still going).
        const wRel = xz.sub(u.whirl.xy);
        const wind = u.whirl.w.mul(exp(dot(wRel, wRel).div(-380.0)));
        const cw = cos(wind);
        const sw = sin(wind);
        q.addAssign(vec2(wRel.x.mul(cw).sub(wRel.y.mul(sw)), wRel.x.mul(sw).add(wRel.y.mul(cw))).sub(wRel));
        // The chamber bends the mosaic as it passes (anchored to the world, not to the plates).
        const bend = u.noise(xz.mul(1 / 97)).rg.sub(0.5).mul(7.0);
        const qp = q.add(bend).toVar();
        // One short parallax step. The near face of a raft hides a sliver of the
        // seam behind it while the opposite lip exposes a fractured clinker wall.
        if (fine) {
            const bed = texture(u.plateTex, qp.div(PLATE_TILE)).rg.toVar();
            const height = smoothstep(0.018, 0.30, bed.r).mul(bed.g.mul(0.052).add(0.051));
            const offset = height.mul(float(1).sub(smoothstep(14, 43, dist))).div(max(V.y, 0.27));
            qp.addAssign(V.xz.mul(offset));
        }
        const plate = texture(u.plateTex, qp.div(PLATE_TILE)).toVar();

        // ── Heat ──
        const shore = u.shore(xz);
        const nearRock = float(1.0).sub(smoothstep(0.0, 0.17, shore));
        const toFall = length(xz.sub(u.fallFoot.xz));
        const fallHeat = exp(toFall.div(-20.0)).mul(0.95).mul(u.fallGain).add(exp(toFall.div(-6.0)).mul(1.0));
        // Upwellings: slow patches of hotter lava that ride with the plates.
        const upwell = smoothstep(0.5, 0.8, u.noise(q.mul(1 / 67).add(vec2(u.flow.mul(0.003), 0.0))).b).mul(0.6);
        const memory = u.memory(q);

        const ringHeat = float(0.0).toVar();
        const ringTint = vec3(0.0).toVar();
        const ringFlash = vec3(0.0).toVar();
        If(u.ringsLive.greaterThan(0.5), () => {
            const rings = cdRings(u, p);
            ringHeat.assign(rings.heat);
            ringTint.assign(rings.tint);
            ringFlash.assign(rings.flash);
        });
        const wave = vec3(0.0).toVar();
        const afterglow = float(0.0).toVar();
        If(u.clearLive.greaterThan(0.5), () => {
            const c = cdClear(u, p);
            wave.assign(c.xyz);
            afterglow.assign(c.w);
        });
        const front = max(wave.x, max(wave.y, wave.z));

        // A meandering upwelling travels down the lake on a different clock from
        // the crust. Heat rises in patches and drains again between hot tides.
        const current = sin(xz.y.mul(0.28).add(xz.x.mul(0.32)).add(bend.x.mul(1.7)).sub(u.draft.z.mul(0.52)));
        const bedHeat = smoothstep(0.22, 1, current).mul(u.tide.x.mul(0.33).add(0.13));
        const heat = float(0.19).add(upwell).add(bedHeat).add(fallHeat)
            .add(nearRock.mul(0.47))
            .add(memory)
            .add(u.power.mul(0.4))
            .add(u.surge.mul(0.25))
            .add(ringHeat.mul(0.6))
            .add(afterglow.mul(0.22))
            .add(front.mul(0.5))
            .mul(float(1).sub(u.tide.y.mul(0.66)))
            .toVar();

        // ── How much of the lake stands open ──
        // The seam's half-width in the texture's edge units: a hairline cold, a river hot.
        // Residual heat can stack through many locks. Keep islands of cooling
        // skin between the newest breaches, even when the memory saturates.
        const excess = max(heat.sub(0.75), 0);
        const hot = excess.div(excess.mul(0.57).add(1));
        const fracture = fine ? u.noise(qp.mul(1 / 8.4)).toVar() : null;
        const grit = fine ? u.noise(qp.mul(vec2(1.48, 1.86)).add(fracture.rg.mul(0.17))).rg.toVar() : null;
        const grain = u.noise(qp.mul(1 / 2.9)).rg.sub(0.5).toVar();
        const pinch = fine ? fracture.g.mul(fracture.g).mul(2.6).add(0.47) : float(1.0);
        const width = float(0.021).add(heat.mul(0.095)).mul(pinch).add(hot.mul(hot).mul(0.38))
            .add(front.mul(0.03))
            .toVar();
        const chips = fine ? smoothstep(0.30, 0.69, grit.r.add(grain.y.mul(0.51)))
            .mul(smoothstep(0.29, 0.69, fracture.b)) : float(0.0);
        const ragged = fine ? fracture.a.sub(0.5).mul(0.11).add(grain.x.mul(0.13)).add(chips.mul(0.042))
            : grain.x.mul(0.205).add(grain.y.mul(0.133));
        const edge = plate.r.add(ragged).toVar();
        const footprint = fwidth(plate.r).min(0.042);
        const open = float(1).sub(smoothstep(width.mul(0.37).sub(footprint), width.add(footprint), edge));
        const closed = float(1.0).sub(clamp(width.div(0.84), 0.0, 1.0));
        const cover = float(1.0).sub(closed.mul(closed));
        const farAway = smoothstep(60.0, 180.0, dist).toVar();
        const molten = mix(open, cover, farAway).toVar();

        // ── Open lava: its skin flows faster than the crust rides ──
        const flowA = u.noise(xz.mul(1 / 12).sub(D.mul(u.flow.mul(0.045)))).r;
        const flowB = u.noise(xz.mul(1 / 4.4).sub(D.mul(u.flow.mul(0.1))).add(vec2(flowA.mul(0.12), 0.0))).g;
        const skin = flowA.mul(0.6).add(flowB.mul(0.4));
        const inSeam = float(1.0).sub(clamp(edge.div(max(width, 1e-3)), 0.0, 1.0));
        // Open lava is never a flat sheet: it skins over in small dark plates as fast as it is
        // exposed, and the skin tears along a finer net of bright cracks.
        const net = fine ? texture(u.plateTex, qp.add(fracture.rg.sub(0.5).mul(0.95))
            .div(PLATE_TILE / 3.3).add(vec2(0.37, 0.11))).r.toVar() : float(0.0);
        const skinned = fine
            ? smoothstep(0.06, 0.29, net).mul(smoothstep(0.3, 0.64, skin.add(heat.min(1.5).mul(-0.09)).add(0.16))).mul(float(1.0).sub(farAway))
            : float(0.0);
        // A wide seam runs white down its middle; a hairline stays red.
        const core = inSeam.mul(inSeam).mul(smoothstep(0.03, 0.12, width));
        const temp = float(0.39).add(heat.min(1.25).mul(0.27)).add(inSeam.mul(0.32)).add(core.mul(0.56))
            .add(skin.sub(0.5).mul(1.06))
            .sub(skinned.mul(0.84))
            .add(ringHeat.mul(0.4))
            .add(front.mul(0.3));
        const lava = cdHeatColor(u, temp).add(ringTint.mul(0.84)).add(wave.mul(1.03));

        // ── The crust ──
        const tilt = vec2(plate.g.sub(0.5), plate.a.sub(0.5));
        // Each plate is a raft: domed over its heart, its rim rolled down into the seam.
        const slope = vec2(0.0).toVar();
        const fold = float(0.0).toVar();
        const foldLight = float(0.0).toVar();
        if (fine) {
            const eps = 0.22;
            const bulge = (r) => smoothstep(0.0, 0.42, r);
            const h0 = bulge(plate.r);
            const hx = bulge(texture(u.plateTex, qp.add(vec2(eps, 0.0)).div(PLATE_TILE)).r);
            const hz = bulge(texture(u.plateTex, qp.add(vec2(0.0, eps)).div(PLATE_TILE)).r);
            const lifted = plate.g.mul(0.48).add(0.24);
            slope.assign(vec2(hx.sub(h0), hz.sub(h0)).mul(lifted.div(eps)).mul(float(1.0).sub(farAway)));
            // Pāhoehoe folds are squeezes in the skin, drawn into curved ribs as a raft drifts.
            // Preserve the wide smooth centres; folds cluster on one flank and disappear at distance.
            const phase = qp.y.mul(10.5).add(qp.x.mul(3.2)).add(plate.b.mul(14.0))
                .add(fracture.r.mul(9.0))
                .add(grain.g.mul(2.7))
                .add(plate.a.mul(5.0));
            const intact = smoothstep(0.29, 0.65, fracture.b.mul(0.68).add(grit.g.mul(0.32)));
            const folded = smoothstep(0.27, 0.78, fracture.g.mul(0.38).add(plate.g.mul(0.62))).mul(0.82).add(0.18)
                .mul(intact.mul(0.9).add(0.10))
                .mul(float(1.0).sub(smoothstep(0.35, 1.9, fwidth(phase))))
                .mul(float(1.0).sub(farAway));
            fold.assign(sin(phase).mul(folded));
            foldLight.assign(smoothstep(0.60, 1.0, cos(phase)).mul(folded));
        }
        // Ropy wrinkles where the skin was pushed as it cooled.
        const rope = u.noise(qp.mul(vec2(1 / 1.3, 1 / 0.55))).g.sub(0.5);
        const n = normalize(vec3(
            tilt.x.mul(0.26).add(grain.x.mul(0.16)).sub(slope.x).add(fold.mul(0.12)),
            1.0,
            tilt.y.mul(0.26).add(grain.y.mul(0.16)).sub(slope.y).add(rope.mul(0.23))
                .add(fold.mul(0.36)),
        )).toVar();
        // Heat soaks into a plate from its seams.
        const soak = exp(max(edge.sub(width), 0.0).mul(hot.mul(70.0).add(19.0)).negate());
        const glow = cdHeatColor(u, float(0.2).add(heat.min(1.0).mul(0.28)).add(front.mul(0.5))).mul(soak).mul(front.mul(1.5).add(0.95)).toVar();
        if (fine) {
            // A finer net of cracks inside every plate, alight where the lake is warm.
            const stress = smoothstep(0.25, 0.64, fracture.b.mul(0.74).add(plate.a.mul(0.28)).sub(edge.mul(0.22)));
            const hair = float(1.0).sub(smoothstep(0.015, heat.mul(0.036).add(0.059), net))
                .mul(stress)
                .mul(smoothstep(0.07, 0.22, edge));
            glow.addAssign(cdHeatColor(u, float(0.29).add(heat.mul(0.53))).mul(hair).mul(0.72));
            // Hot, chipped facets down one wall, a thin carbon lip on the other.
            const wall = float(1).sub(smoothstep(0.008, 0.122, edge.sub(width)));
            const hotFace = smoothstep(-0.15, 0.41, slope.y.negate().add(grain.x.mul(0.72)));
            const gritLight = smoothstep(0.34, 0.70, grit.y.add(grain.x.mul(0.64)));
            glow.mulAssign(mix(float(1), hotFace.mul(0.91).add(0.25), wall));
            glow.addAssign(u.mid.mul(wall).mul(gritLight).mul(hotFace).mul(0.45));
        }
        // Basalt: glassy where it skinned over fast, dusted with ash toward the plate's heart.
        // Ash settles on a raft's crown; its rim, quenched fast, stays black glass.
        const ash = smoothstep(0.25, 0.7, plate.r).mul(plate.g.mul(0.5).add(0.5));
        const albedo = u.rock.mul(mix(vec3(0.63, 0.73, 0.89), vec3(1.23, 1.32, 1.45), ash))
            .mul(plate.g.mul(0.65).add(0.64)).mul(grain.x.mul(0.84).add(1.0)).mul(foldLight.mul(0.50).add(0.85));
        const toKey = u.fallPos.sub(p);
        const keyDist2 = dot(toKey, toKey);
        const key = u.mid.mul(0.78).add(u.hot.mul(0.22)).mul(u.fallGain).mul(float(1500.0).div(keyDist2.add(500.0)));
        const lit = key.mul(max(dot(n, toKey.div(keyDist2.sqrt())), 0.0))
            .add(cdHaze(u, vec3(V.x.negate(), 0.2, V.z.negate()), 2.0).mul(0.8))
            .add(u.cool.mul(clamp(n.z.mul(-0.39).add(n.x.mul(0.13)).add(0.30), 0.025, 0.65)))
            .add(cdCurtain(u, p, n))
            .add(ringFlash.mul(3.0));
        // The crust itself lights along a ring's front: the rock is being broken there.
        const crust = albedo.mul(lit).add(glow).add(u.mid.mul(ringHeat).mul(0.5)).add(ringTint.mul(0.5))
            .toVar();
        if (fine) {
            // A glancing light resolves the ridge and its lee separately, even far from the
            // falls. Patches of porous clinker break up the smooth, glassy skin between ribs.
            const close = float(1.0).sub(smoothstep(20.0, 90.0, dist));
            const clinker = smoothstep(0.34, 0.76, fracture.a.mul(0.67).add(plate.a.mul(0.33)));
            const scoria = smoothstep(0.35, 0.74, grit.r.mul(0.58).add(grit.g.mul(0.42)))
                .mul(clinker).mul(close);
            const rib = foldLight.mul(smoothstep(0.10, 0.42, edge)).mul(close);
            const sunken = fold.max(0.0).mul(smoothstep(0.10, 0.44, edge)).mul(close);
            const rubble = chips.mul(float(1.0).sub(smoothstep(0.01, 0.16, edge.sub(width)))).mul(close);
            crust.mulAssign(float(1.0).sub(sunken.mul(0.44)).mul(float(1.0).sub(rubble.mul(0.74))));
            crust.addAssign(vec3(0.061, 0.036, 0.027).mul(rib)
                .add(vec3(0.19, 0.073, 0.026).mul(rubble).mul(smoothstep(0.48, 0.69, grit.g)))
                .add(vec3(0.035, 0.029, 0.028).mul(scoria))
                .add(vec3(0.014, 0.014, 0.019).mul(ash).mul(close)));
        } else {
            // Recover some relief on the coarse tiers using the existing noise tap.
            const face = smoothstep(-0.13, 0.23, grain.x.sub(grain.y));
            const rim = float(1).sub(smoothstep(0.0, 0.11, edge.sub(width)));
            crust.mulAssign(face.mul(0.68).add(0.57));
            crust.addAssign(u.mid.mul(rim).mul(face).mul(0.34));
            crust.addAssign(u.cool.mul(face).mul(ash.add(0.27)).mul(0.112));
        }

        // The chamber mirrored in the glassy skin: its glow at a grazing angle, and the fall as a
        // long streak of light across the plates.
        const R = reflect(V.negate(), n);
        const cosV = clamp(dot(V, n), 0.0, 1.0);
        const m = float(1.0).sub(cosV);
        const fresnel = m.mul(m).mul(m).mul(m).mul(m)
            .mul(0.96)
            .add(0.04);
        const glassy = float(1.0).sub(ash).mul(0.75).add(0.25);
        const sheen = u.haze.mul(cdGlowGain(u)).mul(fresnel).mul(glassy).mul(0.3)
            .toVar();
        if (glint) {
            // A dark glass edge can catch a sliver of blue sky between the reflected rock faces.
            const skyRay = normalize(u.skyTop.sub(p));
            const blueMirror = smoothstep(0.978, 0.9996, dot(R, skyRay)).mul(glassy).mul(fresnel);
            const moonAxis = V.x.negate().add(V.z.mul(-0.49));
            const path = exp(moonAxis.mul(moonAxis).mul(-23));
            const fleck = smoothstep(0.37, 0.88, n.y.sub(n.z.mul(0.92)).sub(0.58).add(grain.x));
            const broken = path.mul(fleck).mul(glassy).mul(fresnel.mul(0.7).add(0.23));
            sheen.addAssign(u.cool.mul(blueMirror.mul(1.13).add(broken.mul(0.65))).mul(u.night.x));
            const toFoot = u.fallFoot.xz.sub(xz);
            const footDist = length(toFoot);
            const flat = max(length(R.xz), 1e-3);
            const aim = clamp(dot(R.xz.div(flat), toFoot.div(max(footDist, 1e-3))), 0.0, 1.0);
            const a2 = aim.mul(aim);
            const a8 = a2.mul(a2).mul(a2).mul(a2);
            const streak = a8.mul(a8).mul(a8).mul(a8).mul(a8)
                .mul(a8);
            const rise = R.y.div(flat);
            const tall = u.fallPos.y.mul(3.2).div(max(footDist, 1.0));
            const within = smoothstep(0.0, 0.02, rise).mul(float(1.0).sub(smoothstep(tall.mul(0.7), tall.mul(1.25), rise)));
            // (Glass mirrors it, ash does not; each raft's own tilt breaks the streak up.)
            const mirror = smoothstep(0.45, 0.85, plate.a).mul(glassy);
            sheen.addAssign(u.mid.mul(0.7).add(u.hot.mul(0.3)).mul(streak.mul(within).mul(fresnel).mul(mirror).mul(u.fallGain)
                .mul(0.9)));
        }
        crust.addAssign(sheen.mul(float(1.0).sub(farAway.mul(0.6))));

        // A tight moving glint resolves the wave even over a hot lake. On a
        // perfect clear the coolest colour briefly catches the rims of the rafts.
        const corona = u.tide.z.mul(smoothstep(0.02, 0.09, edge.sub(width)))
            .mul(float(1).sub(smoothstep(0.09, 0.18, edge.sub(width))));
        crust.addAssign(u.cool.mul(corona).mul(grain.y.add(0.39)).mul(1.35));
        const col = mix(crust, lava, molten).add(ringTint.mul(ringHeat.min(1)).mul(0.54))
            .mul(u.breath.mul(0.85).add(0.15)).toVar();
        // Wind a broken string of fire through the same eye the grains orbit.
        // A no-line twist leaves one short arm. A clearing twist winds a second,
        // blue-hot arm into the exposed lake, with a dark trough between them.
        If(u.whirl.w.abs().greaterThan(0.035), () => {
            const delta = wRel.div(u.spiral.x);
            const radius = length(delta).toVar();
            const theta = radius.mul(6.7).sub(u.time.sub(u.whirl.z).mul(3.55).mul(u.spiral.z))
                .add(grain.x.mul(0.82)).mul(u.whirl.w.sign());
            const phase = dot(delta, vec2(cos(theta), sin(theta))).div(max(radius, 0.001));
            const weight = smoothstep(0.04, 0.26, radius).mul(float(1).sub(smoothstep(0.91, 1.63, radius)))
                .mul(smoothstep(0.20, 0.78, u.whirl.w.abs())).mul(u.spiral.z);
            const primary = smoothstep(0.87, 0.997, phase);
            const returnArm = smoothstep(0.92, 0.998, phase.negate()).mul(u.spiral.y);
            const ribbon = u.hot.mul(primary.mul(2.4)).add(u.cool.mul(returnArm.mul(2.55)));
            col.assign(mix(col, col.mul(0.38).add(ribbon.mul(grain.y.add(0.86))), weight));
        });
        return cdAtmosphere(u, col, p);
    })();

    return cdPart('CinderLake', geometry, material, 2);
}
