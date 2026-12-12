/**
 * Winter — the sky.
 *
 * One dome, drawn last among the solids so it is shaded only where the sky shows: the polar
 * twilight's gradient and the last light along the horizon (wSky, which every other material
 * also uses as the colour of distance), stars and the band of the galaxy, the fires themselves
 * (wAurora) in whatever form the night has given them, the corona when they break up overhead,
 * the spiral a twist winds them into, pillars of light over the far land, the high thin cloud
 * that drifts over on some nights, the moon, and the ring of ice-light that stands 22° from it
 * when there is ice in the air.
 *
 * The moon is a ball, not a disc: its face is a map drawn once on the CPU (winter-moon.js: seas,
 * rayed craters, the ground's slopes), lit from where the sun lies under the horizon, a few days
 * short of full, so its craters throw shade along the edge of the lit part. Its light is added
 * to the air's, as the sky does it: in the twilight its seas take the sky's blue and its unlit
 * edge is simply sky, and the fires burn in front of it.
 *
 * What only some of the sky needs is branched out, so the rest of the sky does not pay for it:
 * the moon's face is worked out on the moon and its glow near it, the corona, the spiral and the
 * cloud only while there is any.
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    If,
    abs,
    acos,
    cameraPosition,
    cameraViewMatrix,
    clamp,
    dot,
    exp,
    float,
    floor,
    fract,
    length,
    max,
    min,
    mix,
    normalize,
    positionWorld,
    sin,
    smoothstep,
    sqrt,
    step,
    texture,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';
import {
    DEG, LOOK, MOON, RANGE_TOP, moonSunInFace, wAurora, wCorona, wHash23, wLuma, wPart, wPillars, wRange, wSky,
    wSkyTint, wSolidMaterial, wSq, wSwirl, wVeil,
} from './winter-tsl.js';
import { MOON_ALBEDO_RANGE, MOON_FACE_PAD, MOON_SLOPE_RANGE } from './winter-moon.js';

/** Terrain baked in Blender. The channels encode lighting, so this stays in data space. */
export async function loadRange() {
    if (typeof Image === 'undefined') return null;
    try {
        const url = new URL('./assets/winter-range.png', import.meta.url);
        const map = await new THREE.TextureLoader().loadAsync(url.href);
        map.name = 'WinterRange';
        return map;
    } catch {
        // A missing distant ridge leaves the nearer fells against the sky.
        return null;
    }
}

/** The dome's radius (metres): inside the far plane, beyond the last fell. */
export const SKY_RADIUS = 30000;

/**
 * The band of the galaxy: a great circle that rises from the horizon left of the board and leans
 * further left as it climbs. `pole` is the circle's own axis; `along` and `rise` span it.
 */
export const GALAXY = (() => {
    const unit = (v) => {
        const l = Math.hypot(v[0], v[1], v[2]);
        return [v[0] / l, v[1] / l, v[2] / l];
    };
    const foot = [Math.sin(-17 * DEG), 0, -Math.cos(-17 * DEG)];
    const c = Math.cos(42 * DEG);
    const high = [Math.sin(-40 * DEG) * c, Math.sin(42 * DEG), -Math.cos(-40 * DEG) * c];
    const pole = unit([
        foot[1] * high[2] - foot[2] * high[1],
        foot[2] * high[0] - foot[0] * high[2],
        foot[0] * high[1] - foot[1] * high[0],
    ]);
    const rise = unit([
        pole[1] * foot[2] - pole[2] * foot[1],
        pole[2] * foot[0] - pole[0] * foot[2],
        pole[0] * foot[1] - pole[1] * foot[0],
    ]);
    return Object.freeze({ pole, along: foot, rise });
})();

/**
 * @param {object} u
 * @param {object} o
 * @param {number} o.curtains  sheets of aurora to draw
 * @param {boolean} [o.galaxy]  the band of the galaxy
 * @param {boolean} [o.lumps]   the high cloud's second, lumpier read
 * @param {boolean} [o.range]   the far range behind the fells
 */
export function createSky(u, {
    curtains = 3, galaxy = true, lumps = true, range = true,
} = {}) {
    const geometry = new THREE.SphereGeometry(SKY_RADIUS, 40, 20, 0, Math.PI * 2, 0, Math.PI * 0.62);
    const material = wSolidMaterial('WinterSky');
    material.side = THREE.BackSide;
    material.depthWrite = false;
    material.colorNode = Fn(() => {
        const raw = normalize(positionWorld.sub(cameraPosition));
        const dir = normalize(vec3(raw.x, max(raw.y, 0.0), raw.z)).toVar();
        const air = wSky(u, dir).toVar();
        const col = vec3(air).toVar();
        const low = smoothstep(0.03, 0.3, dir.y).toVar();
        // How many stars show: the hour's, and more of them on a clear night than under cloud or
        // through falling snow.
        const snowing = min(u.weather.x.mul(1.6), 1.0);
        const seen = u.stars.mul(max(float(1.42).sub(u.weather.y.mul(0.75)).sub(snowing.mul(0.2)), 0.2)).toVar();

        // ── Where the moon is ──
        // Its disc is drawn in the lens's image plane, so it is round wherever the frame puts it:
        // laid on the dome, a wide lens stretched it into an egg toward the corner it stands in.
        // Its radius there is the egg's short axis (tan R over the cosine of its angle off the axis).
        const cs = dot(dir, u.moonDir).toVar();
        const vD = cameraViewMatrix.mul(vec4(dir, 0.0)).xyz;
        const vM = cameraViewMatrix.mul(vec4(u.moonDir, 0.0)).xyz;
        const offAxis = max(vM.z.negate(), 0.2);
        const plane = vD.xy.div(max(vD.z.negate(), 0.05)).sub(vM.xy.div(offAxis));
        const m = plane.mul(offAxis).div(u.moonFace.z).toVar();
        const r = length(m).toVar();
        const disc = smoothstep(float(1.0), float(1.0).sub(u.moonFace.y), r).mul(smoothstep(0.0, 0.2, cs)).toVar();

        // ── Stars: a jittered grid on the dome, each with its own beat ──
        const sp = dir.xz.div(dir.y.add(0.55)).mul(150.0);
        const cell = floor(sp);
        const h = wHash23(cell);
        const d = length(fract(sp).sub(0.5).sub(h.xy.sub(0.5).mul(0.7)));
        const size = h.z.mul(h.z).mul(0.09).add(0.035);
        const beat = sin(u.time.mul(h.x.mul(3.0).add(1.2)).add(h.y.mul(40.0))).mul(0.3).add(0.7);
        const bright = wSq(wSq(wSq(h.z))).mul(3.2).add(0.045);
        const tone = mix(vec3(0.8, 0.88, 1.0), vec3(1.0, 0.9, 0.78), h.x);
        const star = smoothstep(size, size.mul(0.25), d).mul(bright).mul(beat)
            .mul(low)
            .mul(seen)
            .mul(smoothstep(1.0, 3.8, r));
        const starlight = tone.mul(star).toVar();

        // ── The galaxy: a band of points too faint to count, a glow under them, a dark lane ──
        if (galaxy && LOOK.milkyWay > 0) {
            const across = dot(dir, vec3(...GALAXY.pole));
            const on = vec2(dot(dir, vec3(...GALAXY.along)), dot(dir, vec3(...GALAXY.rise)));
            // (Noise does only the broad things: star clouds and where the lane wanders. The band
            // itself is points, which neither blur nor crawl.)
            const clouds = u.noise(on.mul(vec2(0.9, 1.3)).add(vec2(0.23, 0.61)));
            const band = exp(wSq(across.div(0.15)).negate());
            const lane = smoothstep(0.012, 0.06, abs(across.add(clouds.a.sub(0.5).mul(0.11))));
            const rich = band.mul(smoothstep(0.25, 0.8, clouds.r).mul(0.75).add(0.25)).mul(lane.mul(0.8).add(0.2));
            const gp = dir.xz.div(dir.y.add(0.55)).mul(262.0).add(vec2(31.0, 57.0));
            const gh = wHash23(floor(gp));
            const gd = length(fract(gp).sub(0.5).sub(gh.xy.sub(0.5).mul(0.6)));
            const point = smoothstep(0.24, 0.06, gd).mul(step(gh.z, rich.mul(0.82))).mul(gh.x.mul(0.5).add(0.22));
            starlight.addAssign(mix(vec3(0.72, 0.8, 1.0), vec3(1.0, 0.86, 0.74), gh.y)
                .mul(point.add(rich.mul(0.035)).mul(low).mul(seen).mul(LOOK.milkyWay)));
        }

        // ── The fires ──
        // (The colour the fires have at this bearing, their own or a piece's: worked out once.)
        const tint = wSkyTint(u, dir.x.div(max(dir.z.negate(), 0.2)), u.fire).toVar();
        const fires = wAurora(u, dir, { count: curtains, fine: true, tint }).toVar();
        If(u.form2.x.greaterThan(0.004), () => {
            fires.addAssign(wCorona(u, dir, tint));
        });
        If(u.swirlA.w.greaterThan(0.004), () => {
            fires.addAssign(wSwirl(u, dir));
        });
        If(u.pillars.x.add(u.pillars.z).greaterThan(0.004), () => {
            fires.addAssign(wPillars(u, dir));
        });

        // Streamers from the fox's brush. Use angular distance along its
        // actual path so they follow the gallop even in the icon framing.
        If(u.spirit.z.greaterThan(0.001), () => {
            const back = u.spirit.x.sub(dir.x.div(max(0.2, dir.z.negate()))).toVar();
            const wave = back.mul(13.0).sub(u.auroraRun.mul(0.92));
            const offset = dir.y.div(max(0.1, length(dir.xz))).sub(u.spirit.y).add(back.mul(u.spirit.w));
            const along = offset.add(sin(wave).mul(0.021)).add(wSq(back).mul(0.11));
            const width = clamp(back, 0.0, 0.6).mul(0.024).add(0.006);
            const first = exp(wSq(along.div(width)).negate());
            const second = exp(wSq(along.add(sin(wave.mul(1.38)).mul(0.036)).div(width.mul(0.54))).negate());
            const tail = smoothstep(0.08, 0.2, back).mul(smoothstep(0.88, 0.19, back));
            const behind = exp(wSq(back.div(0.23)).add(wSq(offset.div(0.14))).negate());
            fires.mulAssign(float(1).sub(behind.mul(0.74).mul(min(u.spirit.z, 1.0))));
            const trail = u.fire.mul(first).add(u.crown.mul(second)).add(vec3(0.23, 0.42, 0.57).mul(first));
            fires.addAssign(trail.mul(tail).mul(u.spirit.z).mul(u.breath));
        });

        // ── The high thin cloud: it hides what is behind it, and has light of its own ──
        const hidden = float(0.0).toVar();
        const cloud = vec3(0.0).toVar();
        If(u.weather.y.greaterThan(0.012), () => {
            const veil = wVeil(u, dir, { lumps });
            hidden.assign(veil.a);
            cloud.assign(veil.rgb);
        });
        // (Stars go out behind it sooner than the fires do, and none shows through the moon.)
        col.addAssign(starlight.mul(u.breath).mul(max(float(1.0).sub(hidden.mul(1.6)), 0.0)).mul(float(1.0).sub(disc)));
        // Let the moon keep its relief when a bright curtain passes in front.
        col.addAssign(fires.mul(smoothstep(0.85, 2.4, r).mul(0.94).add(0.06)));
        col.assign(mix(col, cloud, hidden));

        // ── The far range: it stands in front of all of that ──
        if (range && u.rangeTex) {
            If(dir.y.lessThan(RANGE_TOP), () => {
                const far = wRange(u, dir, air);
                col.assign(mix(col, far.rgb, far.a));
            });
        }

        // ── The moon ──
        // (How bright the hour's moonlight is, with a share of its own hue: the rest is the
        // ivory of sunlit rock, which is what stands out against a cold sky.)
        const moonLight = mix(vec3(wLuma(u.moonCol)), u.moonCol, LOOK.moonHue).toVar();
        const through = float(1.0).sub(hidden.mul(0.6)).toVar();
        /** How much of a pixel is the moon's lit face (its unlit edge is sky to everything else). */
        const litFace = float(0.0).toVar();
        If(disc.greaterThan(0.0), () => {
            // The map is the face seen from in front: the disc turned to the face's own north.
            const tc = Math.cos(MOON.tilt);
            const ts = Math.sin(MOON.tilt);
            const q = vec2(m.x.mul(tc).add(m.y.mul(ts)), m.y.mul(tc).sub(m.x.mul(ts))).toVar();
            const map = texture(u.moonTex, q.mul(0.5 / MOON_FACE_PAD).add(0.5)).level(u.moonFace.x);
            // The ball's own normal, tipped by the ground's slope (east, north, and what that
            // leaves toward the eye).
            const nz = sqrt(max(float(1.0).sub(r.mul(r)), 0.0)).toVar();
            const slope = map.yz.sub(0.5).mul(2 * MOON_SLOPE_RANGE * LOOK.moonRelief).toVar();
            const n = normalize(vec3(q.sub(slope), nz.add(dot(slope, q).div(max(nz, 0.25)))));
            // Lit as dust is: as bright at the limb as in the middle where the sun is high, and
            // falling to nothing where it sets, so the edge of the lit part is soft and every
            // crater along it holds a shadow.
            const sun = moonSunInFace();
            const mu0 = dot(n, vec3(sun[0], sun[1], sun[2])).toVar();
            const lit = clamp(mu0.mul(2.0).div(max(mu0, 0.0).add(nz).add(0.02)), 0.0, 1.1);
            const ground = map.x.mul(MOON_ALBEDO_RANGE);
            // (The seas are a shade cooler than the highlands.)
            const rock = mix(vec3(1.0, 0.91, 0.75), vec3(0.84, 0.88, 1.0), map.w);
            const face = moonLight.mul(rock).mul(ground).mul(lit.add(LOOK.moonEarth)).mul(LOOK.moonGain);
            // Its light is added to the air's, but where it is lit it stands before some of the
            // air too: a moon that kept all of the twilight in front of it was a pale print of
            // itself. (Cloud over it softens its face; the fires burn in front of it untouched.)
            litFace.assign(disc.mul(smoothstep(0.0, 0.4, lit)));
            col.subAssign(air.mul(float(1.0).sub(hidden)).mul(litFace).mul(LOOK.moonSolid));
            col.addAssign(face.mul(disc).mul(through).mul(u.breath.mul(0.65).add(0.35)));
        });
        // Its glow: a little light hugging the limb, and where thin cloud lies over it the rings
        // its droplets draw: a pale aureole, brown-red at its edge.
        If(r.lessThan(9.0), () => {
            const out = max(r.sub(1.0), 0.0).toVar();
            const near = exp(out.div(-LOOK.moonGlowReach)).mul(LOOK.moonGlow)
                .mul(float(1.0).sub(litFace.mul(0.75)));
            const aureole = exp(wSq(out.div(1.5)).negate());
            const rim = exp(wSq(r.sub(3.1).div(0.62)).negate());
            const rings = vec3(0.86, 0.94, 1.0).mul(aureole).add(vec3(1.0, 0.56, 0.3).mul(rim).mul(0.42))
                .mul(hidden)
                .mul(LOOK.moonCorona);
            // (The air and the cloud lie before the moon too: its unlit edge melts into their glow.)
            const shown = smoothstep(0.0, 0.2, cs).mul(u.breath.mul(0.65).add(0.35));
            col.addAssign(moonLight.mul(rings.add(near)).mul(shown));
        });

        // ── The ring of ice-light, 22° out: sharp and red inside, soft and blue outside ──
        const away = acos(clamp(cs, -1.0, 1.0)).sub(MOON.halo);
        const inner = exp(wSq(away.div(0.55 * DEG)).negate());
        const outer = exp(max(away, 0.0).div(-2.6 * DEG));
        const ring = mix(inner, outer, smoothstep(-0.2 * DEG, 0.4 * DEG, away));
        const ringTone = mix(vec3(1.0, 0.72, 0.55), vec3(0.8, 0.92, 1.15), smoothstep(-0.4 * DEG, 1.6 * DEG, away));
        // Its dogs stand on it at the moon's own height.
        const dogs = exp(wSq(dir.y.sub(u.moonDir.y).div(0.035)).negate()).mul(2.2).add(1.0);
        const horizon = smoothstep(0.0, 0.08, dir.y);
        col.addAssign(u.moonCol.mul(ringTone).mul(ring.mul(dogs).mul(u.halo).mul(0.55)).mul(horizon));
        // Back-to-back clears set a second pair of warm, growing arcs inside
        // the ice halo, with two bright knots level with the moon.
        If(u.form2.w.greaterThan(0.005), () => {
            const side = exp(wSq(m.y.mul(0.51)).negate());
            const band = r.sub(1.24).sub(u.form2.w.mul(0.96));
            const innerArc = exp(wSq(band.div(0.041)).negate());
            const outerArc = exp(wSq(band.sub(0.15).div(0.073)).negate());
            const dogsLight = exp(wSq(m.y.div(0.042)).add(wSq(band.div(0.62))).negate());
            const amber = vec3(1.0, 0.61, 0.23).mul(innerArc.add(dogsLight.mul(2.4)));
            col.addAssign(amber.add(vec3(0.36, 0.64, 1.0).mul(outerArc.mul(0.52))).mul(side).mul(u.form2.w));
        });
        // A pillar of moonlight above and below the disc: plate crystals settling in the coldest
        // air. It stands only when play runs hot (a fever, a back-to-back, a perfect clear).
        // (It stands in the air before the moon: over its unlit edge as over the sky, off its lit face.)
        const pillar = exp(wSq(m.x.div(0.5)).negate()).mul(exp(abs(m.y).div(-6.5))).mul(float(1.0).sub(litFace));
        col.addAssign(u.moonCol.mul(pillar.mul(u.heat.w).mul(0.55)).mul(horizon));
        return col;
    })();
    const part = wPart('WinterSky', geometry, material, 30);
    return part;
}
