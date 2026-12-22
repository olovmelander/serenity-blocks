/**
 * Void Ember — the ember itself: a dying star's photosphere and its corona.
 *
 * The photosphere is a real sphere shaded in the star's own frame, so its markings turn with it
 * and go round the limb. One number, `heat`, decides what it is: at rest a banked coal, more than
 * half of it a dark crust of cooled plates with fire showing in the cracks between; blown on, the
 * crust breaks up and sinks, the convection cells under it brighten from red through gold, and
 * past white-hot the whole face is a furnace. Each piece that lands leaves a flash in its own
 * colour, a ripple that runs out over the surface, and a scar that stays hot for a while.
 *
 * The corona is one camera-facing sheet behind the limb: the fiery fringe of the chromosphere, a
 * tight inner glow, and streamers that reach further and whiter the hotter the star is. The
 * depth test hides it behind anything that crosses in front.
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    If,
    Loop,
    abs,
    cameraPosition,
    cameraProjectionMatrix,
    cameraViewMatrix,
    clamp,
    cos,
    dFdx,
    dFdy,
    dot,
    exp,
    float,
    int,
    length,
    max,
    min,
    mix,
    normalize,
    positionGeometry,
    positionLocal,
    positionWorld,
    sin,
    smoothstep,
    step,
    uniform,
    uv,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';
import {
    EMBER, IMPACT_FADE, IMPACT_SPEED, veBell, veBlackbody, veFxMaterial, veGlow, vePart,
    veSolidMaterial,
} from './void-ember-tsl.js';

// ── Photosphere ─────────────────────────────────────────────────────────────────

/**
 * @param {object} u  shared uniforms
 * @param {object} opts
 * @param {number} [opts.detail=3]   At High the three planar samples, the four lattice
 *                                   scales and the plates together cost eight reads.
 * @param {number} [opts.segments=96]  sphere tessellation
 */
export function createPhotosphere(u, { detail = 3, segments = 96 } = {}) {
    const geometry = new THREE.SphereGeometry(1, segments, Math.round(segments * 0.6));
    const material = veSolidMaterial('VoidEmberPhotosphere');

    material.colorNode = Fn(() => {
        // The point in the star's own frame, and how squarely it faces the camera.
        const p = normalize(positionLocal).toVar();
        const N = normalize(positionWorld.sub(u.centre)).toVar();
        const V = normalize(cameraPosition.sub(positionWorld));
        const mu = clamp(dot(N, V), 0.0, 1.0).toVar();
        const heat = u.heat.toVar();

        // Lava erodes a plate from both sides. The broad distortion moves slowly with
        // the mantle, the last few metres of broken coast stay fixed to the turning rock.
        const warp = u.noise3(p.mul(2.35).add(vec3(3.1, u.boil.mul(0.018), 7.7))).toVar();
        const pw = p.add(vec3(warp.x.sub(0.5), warp.y.sub(0.5), warp.x.sub(warp.y)).mul(0.22)).toVar();
        const mass = u.noise3(pw.mul(3.7).add(vec3(11.3, 4.1, u.boil.mul(0.013)))).toVar();
        const folds = u.noise3(pw.mul(8.7).add(vec3(u.boil.mul(0.02), 21.0, 5.3))).toVar();
        const churn = u.noise3(pw.mul(23.0).add(vec3(9.7, u.boil.mul(0.092), 4.5))).toVar();
        // Blend projections in the body's frame. Automatic mips keep fine cinders
        // still even along the foreshortened edge and on the small portrait ember.
        const grit = vec4(churn, folds).toVar();
        if (detail >= 2) {
            const w = p.mul(p);
            const st = p.mul(detail >= 3 ? 9.0 : 5.0).add(pw.mul(0.6));
            grit.assign(u.fbm(st.yz).mul(w.x).add(u.fbm(st.zx).mul(w.y)).add(u.fbm(st.xy).mul(w.z)));
        }
        const broken = vec3(folds, mass.y).sub(0.5).mul(0.066)
            .add(grit.rgb.sub(0.5).mul(detail >= 2 ? 0.043 : 0.021));
        const plates = u.plates(pw.add(broken)).toVar();
        const open = smoothstep(0.15, 1.06, heat).toVar();
        const tide = dot(p, u.moodDir).mul(0.23).add(u.mood.mul(0.12)).toVar();
        const field = mass.x.mul(0.43).add(warp.y.mul(0.22)).add(folds.x.mul(0.21))
            .add(churn.y.mul(0.14))
            .add(tide.mul(0.42))
            .add(grit.x.sub(0.5).mul(0.32))
            .toVar();
        // Molten basins link up along a fault. A crack has a hot river bed, a colder
        // shelf of spatter and a branching fringe which cools all the way to charcoal.
        const bed = smoothstep(0.54, 0.91, field.add(open.mul(0.16))).toVar();
        const width = float(0.062).add(bed.mul(0.14)).add(open.mul(0.08))
            .mul(folds.y.mul(0.86).add(0.58))
            .toVar();
        const dist = max(plates.x.add(grit.y.sub(0.5).mul(0.065)), 0.0).div(width).toVar();
        const prime = exp(dist.mul(-1.38)).toVar();
        const chips = exp(plates.z.mul(-32.0)).mul(smoothstep(
            0.21,
            0.68,
            mass.y.mul(0.38).add(grit.w.mul(0.35)).add(plates.y.mul(0.27)),
        )).toVar();
        const pool = smoothstep(0.42, 0.94, bed.add(grit.z.sub(0.5).mul(1.05))
            .add(plates.y.sub(0.5).mul(0.22))).toVar();
        const lace = chips.mul(grit.y.mul(0.86).add(0.32)).mul(prime.mul(0.36).add(0.62));
        const magma = max(pool, max(prime, lace)).toVar();
        const ash = smoothstep(0.18, 0.78, grit.z.mul(0.54).add(grit.w.mul(0.26)).add(churn.x.mul(0.2))).toVar();
        const bleed = exp(dist.mul(-0.54)).add(chips.mul(0.35)).toVar();
        const blown = smoothstep(0.27, 0.94, heat).toVar();
        const crust = float(1.0).sub(magma).toVar();
        // Even at the peak the light comes from below. Keep the same lava channels
        // visible through the fragments of dark basalt as they sink into the melt.
        const basalt = max(heat.sub(0.18), 0.0).mul(ash.mul(0.34).add(0.11))
            .add(bleed.mul(0.11)).add(bed.mul(0.14))
            .add(ash.mul(0.024));
        const molten = ash.mul(0.35).add(churn.x.mul(0.18)).add(0.28).add(heat.mul(0.35));
        const T = mix(basalt, molten, smoothstep(0.032, 0.96, magma))
            .add(prime.mul(prime).mul(0.29)).mul(smoothstep(0.035, 0.2, heat).mul(0.82).add(0.18)).toVar();

        // ── What the board has done to it ──
        const struck = vec3(0.0).toVar();
        Loop({
            start: int(0), end: u.impactCount, type: 'int', condition: '<', name: 'hit',
        }, ({ hit }) => {
            const A = u.impacts.element(hit.mul(3));
            const C = u.impacts.element(hit.mul(3).add(1));
            // Each scar lasts as long as its slot is expected to be left alone: a slow hand's
            // marks linger, a fast one's fade before the next strike needs the slot.
            const life = max(u.impacts.element(hit.mul(3).add(2)).x, 0.05);
            const age = max(u.time.sub(A.w), 0.0).toVar();
            const born = step(A.w, u.time).mul(C.w);
            // Chord from the site: the same as the arc while it is small.
            const d = length(p.sub(A.xyz)).toVar();
            const flash = exp(d.mul(d).div(age.mul(0.02).add(0.005)).negate()).mul(exp(age.div(-0.22)));
            const front = d.sub(age.mul(IMPACT_SPEED));
            const ring = veBell(front.div(age.mul(0.06).add(0.08))).mul(exp(age.mul(-IMPACT_FADE)));
            const rim = veBell(front.div(age.mul(0.012).add(0.022))).mul(exp(age.mul(-IMPACT_FADE)));
            const scar = exp(d.mul(d).mul(-46.0)).mul(exp(age.div(life).negate()));
            T.addAssign(ring.mul(0.4).add(scar.mul(0.3)).add(flash.mul(0.5)).mul(born));
            // White-hot where it struck and the piece's colour round it; the ripple itself is the
            // star's own fire brightening, with only a breath of that colour at its front.
            struck.addAssign(C.rgb.mul(flash.mul(2.8).add(rim.mul(0.2)))
                .add(vec3(1.0, 0.9, 0.74).mul(flash.mul(flash).mul(4.5)))
                .mul(born));
        });

        const rim = float(1.0).sub(mu).toVar();
        T.subAssign(rim.mul(rim).mul(0.17).mul(blown.add(0.4)));
        // The slow convection front brightens one hemisphere at a time.
        // On a streak a belt of hot material climbs from the equator to both poles.
        const side = smoothstep(-0.75, 0.84, dot(p, u.moodDir).add(folds.x.sub(0.5).mul(0.54)));
        const latitude = abs(p.y.add(grit.x.sub(0.5).mul(0.13))).toVar();
        const band = latitude.sub(u.chain.mul(0.52).add(0.085)).toVar();
        const belt = veBell(band.div(0.14)).mul(u.chain);
        T.addAssign(belt.mul(bleed.add(0.62)).mul(0.74));
        T.mulAssign(float(1.0).sub(u.dusk.mul(0.48)).mul(side.mul(0.33).add(0.78).add(open.mul(0.14))));
        const shade = u.lull.mul(float(1.0).sub(smoothstep(0.12, 0.98, side))).toVar();
        T.mulAssign(float(1.0).sub(shade.mul(0.64)).add(u.weather.z.mul(0.18)));
        const light = veGlow(T).mul(mu.pow(0.67).mul(0.78).add(0.22));
        const col = veBlackbody(min(T.mul(0.83), 1.04)).mul(light).add(struck.mul(mu.mul(0.6).add(0.4))).toVar();
        // A chain opens two incandescent latitudes. Small dark gaps keep
        // the crust visible as they climb, even when the mantle is hot.
        const surge = veBell(band.div(0.049)).mul(u.chain).mul(ash.add(0.22));
        col.addAssign(vec3(1.0, 0.63, 0.2).mul(surge).mul(mu).mul(3.9));
        // Oblique cold light across the ash. The height falls towards fissures,
        // exposing a broken lip on the hot side and casting the far wall in shadow.
        const key = clamp(N.y.mul(0.6).add(N.x.mul(0.37)).add(0.35), 0.0, 1.0);
        const relief = ash.mul(0.7).add(plates.w.mul(0.23)).sub(bleed.mul(0.55)).sub(pool.mul(0.4))
            .toVar();
        const slope = clamp(dFdy(relief).sub(dFdx(relief)).mul(3.2).add(0.48), 0.0, 1.0);
        const facets = ash.mul(0.85).add(0.18).mul(slope.mul(slope).mul(2.6).add(0.15));
        const bounce = u.fill.mul(1.95).add(vec3(0.009, 0.014, 0.032));
        col.addAssign(bounce.mul(facets).mul(key.mul(key).add(0.09)).mul(crust));
        col.addAssign(vec3(1.0, 0.046, 0.003).mul(bleed.mul(ash).mul(0.53)).mul(crust));
        const ice = u.signal.z.mul(0.5).add(u.signal.w.mul(0.35)).add(u.dusk).add(shade.mul(0.74));
        col.addAssign(vec3(0.1, 0.28, 0.88).mul(ice).mul(facets).mul(rim.mul(rim))
            .mul(crust));
        // A thin incandescent horizon links the face to the flares outside the limb.
        const air = exp(mu.mul(-8.1)).mul(folds.x.mul(0.7).add(0.46)).mul(heat.add(0.45));
        col.addAssign(mix(vec3(1.0, 0.26, 0.043), vec3(0.17, 0.34, 1.0), shade).mul(air));
        return vec4(col.mul(u.breath).mul(u.iris.pow(0.25)), 1.0);
    })();

    const part = vePart('VoidEmberPhotosphere', geometry, material, 0);
    part.mesh.matrixAutoUpdate = false;
    return part;
}

// ── Corona ──────────────────────────────────────────────────────────────────────

/**
 * @param {object} u
 * @param {object} opts
 * @param {number} [opts.detail=2]  0 = broad rays, 1 adds fine rays and spray, 2 adds the fringe
 */
export function createCorona(u, { detail = 2 } = {}) {
    const reach = EMBER.coronaReach;
    const geometry = new THREE.PlaneGeometry(1, 1);
    const material = veFxMaterial('VoidEmberCorona');
    const uniforms = {
        /** The star's axis as the camera sees it, in the sheet. */
        axis: uniform(new THREE.Vector2(0, 1)),
        /** How far the streamers reach (0..1) and how bright the whole corona is. */
        reach: uniform(0.3),
        gain: uniform(0.4),
        /** The fringe of fire at the limb (1 at rest): a back-to-back or a perfect clear rings it. */
        fringe: uniform(1),
    };

    // A sheet through the star's centre, square to the line of sight.
    const viewCentre = cameraViewMatrix.mul(vec4(u.centre, 1.0)).xyz;
    const size = u.radius.mul(reach * 2);
    material.vertexNode = cameraProjectionMatrix.mul(vec4(
        viewCentre.add(vec3(positionGeometry.xy.mul(size), 0.0)),
        1.0,
    ));

    material.colorNode = Fn(() => {
        const q = uv().sub(0.5).mul(reach * 2).toVar();
        // Distance of the actual camera ray from the centre. A circular mask in the
        // billboard misses the limb by several pixels on a wide, off-axis shot.
        const ray = normalize(viewCentre.add(vec3(q.mul(u.radius), 0.0)));
        const b = max(length(viewCentre.sub(ray.mul(dot(ray, viewCentre)))).div(u.radius), 1e-4).toVar();
        const out = max(b.sub(1.0), 0.0).toVar();
        const dir = q.div(length(q).add(1e-5)).toVar();
        // A twist winds the corona into a pinwheel: the further out, the further round.
        const turn = u.twist.mul(out);
        const cs = cos(turn);
        const sn = sin(turn);
        const d2 = vec2(dir.x.mul(cs).sub(dir.y.mul(sn)), dir.x.mul(sn).add(dir.y.mul(cs))).toVar();
        const { heat } = u;

        // Streamers: noise that changes fast round the star and slowly along the ray, streaming out.
        const wide = u.noise3(vec3(d2.mul(2.1), out.mul(0.42).sub(u.flow.mul(0.03)).add(5.0))).toVar();
        let fine = float(0.5);
        if (detail >= 1) {
            fine = u.noise3(vec3(d2.mul(7.5), out.mul(1.3).sub(u.flow.mul(0.1)))).x;
        }
        let hair = float(0.5);
        if (detail >= 2) {
            hair = u.noise3(vec3(d2.mul(23.0), out.mul(3.2).sub(u.flow.mul(0.3)).add(u.boil.mul(0.2)))).x;
        }
        // The long ones stand off the star's equator; fine plumes at its poles.
        const lat = abs(dot(d2, uniforms.axis));
        const belt = float(1.0).sub(lat.mul(lat).mul(0.62));
        const stream = wide.x.mul(wide.x).mul(wide.x).mul(2.6).mul(belt)
            .add(fine.mul(fine).mul(0.55))
            .toVar();

        // The fringe of fire at the limb, the tight inner glow, the long reach.
        const fringe = exp(out.mul(-34.0)).mul(hair.mul(1.5).add(0.35)).mul(heat.mul(1.5).add(0.5));
        const inner = exp(out.mul(mix(float(12.0), float(9.0), uniforms.reach)).negate());
        const far = float(1.0).div(float(1.0).add(out.mul(mix(float(3.4), float(1.25), uniforms.reach))).pow(3.0));
        const body = inner.mul(stream.mul(0.6).add(0.4)).mul(0.6).add(far.mul(stream).mul(uniforms.reach.mul(2.2).add(0.14)));
        const k = body.mul(uniforms.gain).add(fringe.mul(uniforms.fringe.mul(0.5)))
            .mul(smoothstep(0.93, 1.0, b))
            .mul(float(1.0).sub(smoothstep(reach * 0.62, reach * 0.98, b)));
        // Hot at the limb, cooling as it thins.
        // (Gold at the limb at the hottest, and soon red: gold laid thin over the violet dust is
        // brown, and one burning white would wash the frame round the star.)
        const T = min(heat.mul(0.92).add(0.12), 0.82).sub(out.mul(0.34)).add(stream.mul(0.07));
        // Wind combs the spicules into fine, swept-back sprays above active regions.
        // Parameterise on the direction vector so the back of the circle has no seam.
        const gust = wide.y.mul(0.6).add(fine.mul(0.4)).toVar();
        const spray = float(0.0).toVar();
        if (detail >= 1) {
            const sweep = out.mul(gust.mul(0.23).add(0.09)).add(wide.x.mul(0.035));
            const uvFlow = d2.add(vec2(d2.y, d2.x.negate()).mul(sweep));
            const wisps = u.fbmLod(uvFlow.mul(1.5).add(out.mul(0.035).sub(u.flow.mul(0.009))), 0.0);
            spray.assign(smoothstep(0.38, 0.75, wisps.x.mul(0.65).add(wisps.z.mul(0.35))));
        }
        const plume = exp(out.div(gust.mul(gust).mul(0.27).add(0.035)).negate())
            .mul(spray.mul(1.6).add(hair.mul(0.38))).mul(gust.mul(gust)).mul(uniforms.gain)
            .mul(u.weather.z.mul(2.1).add(2.55));
        const strand = exp(out.mul(-124.0)).mul(gust.add(0.2)).mul(uniforms.fringe);
        const col = veBlackbody(T).mul(k).add(vec3(1.0, 0.16, 0.022).mul(plume))
            .add(vec3(1.0, 0.51, 0.115).mul(strand));
        const feather = spray.mul(exp(out.mul(-5.4))).mul(fine.mul(0.82).add(0.18));
        const frost = u.signal.z.mul(1.2).add(u.signal.w.mul(0.69)).add(u.dusk.mul(0.26)).add(u.lull);
        const polar = u.chain.mul(lat.mul(lat)).mul(2.1);
        const fire = vec3(1.0, 0.44, 0.075).mul(polar).add(vec3(0.24, 0.55, 1.0).mul(frost));
        // Back-to-back. Two stars of light chase one another around the limb.
        // Their wakes braid as they move in and out of the jets.
        const light = col.mul(float(1.0).sub(u.lull.mul(0.6))).add(fire.mul(feather)).toVar();
        If(u.signal.x.greaterThan(0.001).and(out.lessThan(0.54)), () => {
            const phase = u.weather.w.mul(1.54);
            const aim = vec2(cos(phase), sin(phase));
            const x = dot(dir, aim).toVar();
            const y = dot(dir, vec2(aim.y, aim.x.negate())).toVar();
            const lane = out.sub(0.165).add(x.mul(y).mul(0.14)).add(wide.x.sub(0.5).mul(0.035)).toVar();
            const edge = abs(lane).toVar();
            const braid = exp(edge.mul(-90.0)).add(exp(abs(lane.add(y.mul(0.09))).mul(-135.0)).mul(0.68));
            const bead = exp(y.mul(y).mul(-170.0)).mul(exp(lane.mul(lane).mul(-670.0)));
            const glare = exp(abs(y).mul(-7.0)).mul(exp(edge.mul(-11.0)));
            const wake = smoothstep(-0.15, 0.1, x.mul(y)).mul(fine.add(0.4));
            const halo = vec3(1.0, 0.58, 0.075).mul(braid).mul(wake.mul(4.0).add(1.35));
            const pair = vec3(1.0, 0.91, 0.56).mul(bead.mul(19.0).add(glare.mul(3.3)));
            light.addAssign(halo.add(pair).mul(u.signal.x).mul(u.iris.sqrt()));
        });
        return vec4(light.mul(u.breath), 0.0);
    })();

    const part = vePart('VoidEmberCorona', geometry, material, 10);
    part.uniforms = uniforms;
    return part;
}
