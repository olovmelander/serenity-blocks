/**
 * Pyrestorm — the sky dome.
 *
 * The watch's night: zenith to horizon, the dusk's afterglow (or the dawn's rose) low on its own
 * bearing, the haze over the country warmed where the lava glows under it, the eruption's own
 * glow on the air round the summit, stars and the Milky Way over the clear, upwind side (the
 * anvil, drawn in front, roofs the rest), and the moon: a fat crescent with earthshine on its dark
 * limb and a halo in the ash haze, rising amber over the volcano's left shoulder and whitening as
 * it climbs (pyrestorm-hours.js).
 *
 * Drawn LAST among the opaque parts with the depth test on and no depth write, so it is shaded
 * only where the sky shows.
 */
import * as THREE from 'three/webgpu';
import {
    Fn,
    If,
    abs,
    atan,
    clamp,
    dot,
    exp,
    float,
    floor,
    length,
    max,
    mix,
    normalize,
    positionWorld,
    sin,
    smoothstep,
    sqrt,
    texture,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';
import { cloudBank, fromBelow } from './pyrestorm-clouds.js';
import { CRATER, EYE, FISSURE } from './pyrestorm-core.js';
import { pyHash21, pyHash22, wideGlowAt } from './pyrestorm-tsl.js';

export const SKY_RADIUS = 85000;
/** The moon's disc: its radius on the sky (radians; about three times the real one, as a long lens draws it). */
export const MOON_RADIUS = 0.016;
/** Toward the sun in the disc's own frame (right, up, toward the eye): lower left, behind the moon. */
const MOON_SUN = (() => {
    const v = [-0.78, -0.42, -0.46];
    const l = Math.hypot(v[0], v[1], v[2]);
    return Object.freeze(v.map((c) => c / l));
})();

/** The sky's colour along a direction (no stars): what the haze and the anvil's edges melt into. */
export function skyColour(u, t, dir) {
    const el = dir.y;
    const up = smoothstep(-0.015, 0.38, el);
    const base = mix(u.horizon, u.zenith, up.mul(up.mul(-0.4).add(1.4)).clamp(0.0, 1.0)).toVar();
    // The dusk (or dawn) low on its bearing.
    const bearing = atan(dir.x, dir.z.negate());
    const db = bearing.sub(u.duskBearing);
    const band = exp(abs(db).mul(-1.15)).mul(exp(max(el, 0.0).div(-0.15)));
    base.addAssign(u.dusk.mul(band));
    // Haze over the country: warm where the lava glows below it (the far field's wide glow,
    // read where this line meets a layer of smoke two kilometres up).
    const tSmoke = float(2000.0).sub(u.eye.y).div(max(el, 0.012));
    const at = u.eye.xz.add(dir.xz.mul(tSmoke.min(60000.0)));
    const g = wideGlowAt(t, at);
    base.addAssign(u.fireColour.mul(g.mul(0.075).mul(u.activity)).mul(exp(max(el, 0.0).div(-0.05))));
    return base;
}

export function createSky(u, t, detail = 2) {
    const geometry = new THREE.SphereGeometry(SKY_RADIUS, 64, 32);
    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'PyrestormSky';
    material.side = THREE.BackSide;
    material.depthWrite = false;
    material.fog = false;
    const volcanoBearing = Math.atan2(CRATER.x, -CRATER.z);
    const fissureBearing = Math.atan2((FISSURE.a[0] + FISSURE.b[0]) / 2, -(FISSURE.a[1] + FISSURE.b[1]) / 2);
    // From the eye (it never leaves its ridge) toward a point a little over the crater.
    const craterDir = new THREE.Vector3(CRATER.x - EYE.x, CRATER.y + 420 - EYE.y, CRATER.z - EYE.z).normalize();
    material.colorNode = Fn(() => {
        const dir = normalize(positionWorld.sub(u.eye)).toVar();
        const sky = skyColour(u, t, dir).toVar();
        const bearing = atan(dir.x, dir.z.negate());
        // The eruption's glow on the low smoke over the vents.
        const lobe = exp(abs(bearing.sub(volcanoBearing)).mul(-4.0)).mul(1.0)
            .add(exp(abs(bearing.sub(fissureBearing)).mul(-6.0)).mul(0.4));
        sky.addAssign(u.fireColour.mul(lobe.mul(0.05).mul(u.activity)).mul(exp(max(dir.y, 0.0).div(-0.06))));
        // And on the air round the summit itself: a dome of lit haze about the fountain, wider and
        // brighter as it climbs and as a burst glows (two lobes: a tight one, a broad one).
        const fromCrater = length(dir.sub(craterDir));
        const dome = exp(fromCrater.div(-0.055)).mul(0.55).add(exp(fromCrater.div(-0.2)).mul(0.16));
        sky.addAssign(u.fireColour.mul(dome.mul(u.fountain.mul(0.075).add(u.burst.mul(0.05)).add(0.012)).mul(u.activity)));

        If(dir.y.greaterThan(-0.01), () => {
            // Where the moon's disc is (its face is shaded further down): nothing shines through it.
            const off = dir.sub(u.moonDir);
            const lx = dot(off, u.moonRight).div(MOON_RADIUS).toVar();
            const ly = dot(off, u.moonUp).div(MOON_RADIUS).toVar();
            const r2 = lx.mul(lx).add(ly.mul(ly)).toVar();
            const away = sqrt(r2).toVar();
            const rim = u.pixelAngle.div(MOON_RADIUS).mul(1.5).max(0.02);
            const disc = float(1.0).sub(smoothstep(float(1.0).sub(rim), float(1.0).add(rim), away)).mul(u.moonShow).toVar();
            // ── Stars: a lattice on the sphere, one star a cell, two sizes ──
            const starLayer = (scale, keep, gain, size = 0.9) => {
                const q = dir.mul(scale).add(512.0);
                const cell = floor(q);
                const h = pyHash21(cell.xy.add(cell.z.mul(17.0)));
                const jitter = vec3(pyHash22(cell.xz.add(cell.y)), pyHash21(cell.yz.add(cell.x))).mul(0.48).add(0.26);
                const d = length(q.sub(cell.add(jitter)));
                // A star is about a pixel wide whatever the lens; a few of a layer's are bright ones,
                // wider and several times the light, so the sky is not one size of salt.
                const big = smoothstep(0.984, 1.0, h);
                // A star dies inside its own lattice cell, including on a phone.
                const sizeAtEye = u.pixelAngle.mul(0.54).max(0.00072);
                const px = sizeAtEye.mul(scale).mul(big.mul(0.51).add(size)).min(0.172);
                const point = exp(d.div(px).mul(d.div(px)).negate());
                const bright = smoothstep(keep, 1.0, h).mul(big.mul(2.1).add(1.0)).mul(point)
                    .mul(float(1.0).sub(smoothstep(0.18, 0.26, d)));
                const twinkle = sin(u.time.mul(h.mul(3.0).add(1.4)).add(h.mul(90.0))).mul(0.25).add(0.75);
                const tint = mix(vec3(1.0, 0.82, 0.7), vec3(0.75, 0.85, 1.1), pyHash21(cell.yz));
                return tint.mul(bright).mul(twinkle).mul(gain);
            };
            // ── The Milky Way: a band of light up the clear, upwind sky ──
            // It arcs up the left (the anvil roofs the right). Along it the light is drawn out in
            // long soft clouds, never in blots; one dark rift of dust runs down its middle, wandering.
            const across = dir.x.mul(0.667).sub(dir.y.mul(0.285)).sub(dir.z.mul(0.689)).toVar();
            const along = dir.x.mul(0.36).add(dir.y.mul(0.93)).add(dir.z.mul(-0.036)).toVar();
            const bandW = exp(across.mul(across).mul(-20.0)).toVar();
            // (Only inside the band: half the sky pays for none of it. Its noise is read larger than
            // the screen draws it, so an explicit level 0 is the level it would take.)
            const milky = float(0.0).toVar();
            If(bandW.greaterThan(0.004), () => {
                const mw = texture(t.noise, vec2(along.mul(0.55), across.mul(1.9)).add(vec2(0.13, 0.4))).level(0.0).r;
                const fine = texture(t.noise, vec2(along.mul(2.1), across.mul(5.0)).add(vec2(0.6, 0.2))).level(0.0).g;
                const rift = across.sub(sin(along.mul(4.6)).mul(0.035)).sub(0.02);
                const dust = exp(rift.mul(rift).mul(-420.0)).mul(smoothstep(0.2, 0.75, fine)).mul(0.62);
                // Its bright heart low on the left, thinning up the arc.
                const heart = exp(length(dir.sub(vec3(-0.52, 0.33, -0.79))).mul(-2.4)).mul(1.6).add(0.55);
                milky.assign(bandW.mul(mw.mul(0.5).add(fine.mul(0.2)).add(0.42)).mul(float(1.0).sub(dust)).mul(heart));
                const milkyHue = mix(vec3(0.016, 0.022, 0.071), vec3(0.059, 0.041, 0.079), mw);
                sky.addAssign(milkyHue.mul(milky).mul(u.stars).mul(u.milky.mul(1.25)).mul(smoothstep(0.03, 0.3, dir.y)));
                // The band's own dust of faint stars.
                sky.addAssign(starLayer(384.0, 0.78, 0.58).mul(milky).mul(u.stars).mul(smoothstep(0.015, 0.2, dir.y))
                    .mul(float(1.0).sub(disc)));
            });

            const stars = starLayer(152.0, 0.89, 1.08);

            // ── The moon: a fat crescent, earthshine on its dark limb, a halo in the haze ──
            const moonLight = vec3(0.0).toVar();
            // (Its face is worked out only on the disc.)
            If(away.lessThan(1.25), () => {
                // The disc as a sphere: its normal, lit by a sun under the horizon to its lower left.
                const nz = sqrt(max(float(1.0).sub(r2), 0.0));
                const lit = smoothstep(-0.06, 0.2, lx.mul(MOON_SUN[0]).add(ly.mul(MOON_SUN[1])).add(nz.mul(MOON_SUN[2])));
                const seas = texture(t.noise, vec2(lx, ly).mul(0.21).add(vec2(0.31, 0.62))).level(0.0).g;
                const face = mix(float(0.62), float(1.0), smoothstep(0.38, 0.6, seas)).mul(nz.mul(0.35).add(0.65));
                moonLight.assign(u.moonTint.mul(face).mul(lit.mul(1.9).add(0.05)));
            });
            // Its halo in the ash haze: wide and soft, warmer than the disc.
            const halo = exp(away.mul(-0.55)).mul(0.05).add(exp(away.mul(-0.12)).mul(0.012));
            sky.addAssign(u.moonTint.mul(vec3(1.0, 0.9, 0.82)).mul(halo).mul(u.moonShow).mul(smoothstep(-0.03, 0.06, dir.y)));
            // No star shines through the moon.
            sky.addAssign(stars.mul(u.stars).mul(smoothstep(0.015, 0.2, dir.y)).mul(float(1.0).sub(disc)));
            // Its own light on top of the sky's: the dark limb is the sky's colour plus earthshine,
            // never darker than the sky round it (a disc darker than its sky is a sticker).
            sky.addAssign(moonLight.mul(disc));

            // The crater and the fissure shine into opposite sides of the
            // ash bank. Its profile lives in angles, so the low parts stay
            // round even a few degrees above the horizon.
            If(dir.y.lessThan(0.39), () => {
                const dx = bearing.sub(volcanoBearing).toVar();
                const dz = bearing.sub(fissureBearing).toVar();
                const moon = exp(length(off).mul(-8.5)).mul(u.moonShow).toVar();
                const lift = u.cover.mul(0.28).add(0.75).add(u.weather.y.mul(0.055))
                    .sub(moon.mul(0.38))
                    .max(0.55);
                const y = dir.y.sub(0.007).div(lift).toVar();
                const bank = cloudBank(u, t, vec2(bearing.mul(0.51).add(0.56), y.mul(4.21)), detail).toVar();
                const summit = exp(dx.abs().mul(-3.45)).mul(u.fountain.min(2).add(u.burst.mul(0.32)));
                const vent = exp(dz.abs().mul(-4.4)).mul(u.fissure.min(1.7));
                const light = fromBelow(bank, dx).mul(summit).add(fromBelow(bank, dz).mul(vent));
                const glow = u.activity.mul(u.weather.z).toVar();
                const warm = u.fireColour.mul(vec3(0.83, 0.53, 0.51)).mul(glow);
                const fringe = bank.a.mul(bank.a.add(0.05)).toVar();
                const thin = bank.r.mul(float(1).sub(bank.r)).toVar();
                const twilight = exp(abs(bearing.sub(u.duskBearing)).mul(-1.9));
                const ambient = u.zenith.mul(0.78).add(u.haze.mul(0.29))
                    .add(u.horizon.mul(0.068)).add(u.stormLight.mul(0.018));
                const edge = u.moon.mul(moon.mul(0.6).add(0.034)).add(u.dusk.mul(twilight.mul(0.56))).toVar();
                const embers = light.mul(light.add(0.43)).mul(0.91)
                    .add(summit.add(vent).mul(thin.mul(0.64).add(fringe.mul(0.074))));
                const scattered = warm.mul(embers).add(edge.mul(fringe.add(thin.mul(0.7))))
                    .add(u.stormLight.mul(fringe.mul(0.112)));
                // A thinner, more distant row, moving behind the gaps.
                if (detail > 1 && t.clouds) {
                    const farUV = vec2(
                        bearing.mul(-0.67).sub(0.26).add(u.weather.x.mul(0.38)),
                        y.mul(6.7).add(u.weather.y.mul(0.045)),
                    );
                    const far = texture(t.clouds, farUV).level(1).toVar();
                    const distant = mix(u.horizon, u.haze, 0.5).mul(0.66).add(edge.mul(far.a.mul(0.66)))
                        .add(u.fireColour.mul(far.g.add(far.b)).mul(0.13).mul(u.activity));
                    sky.assign(mix(sky, distant, far.r.mul(0.66)));
                }
                const distance = smoothstep(0.016, 0.08, dir.y).mul(0.91)
                    .mul(float(1).sub(smoothstep(0.30, 0.389, dir.y)));
                sky.assign(mix(sky, ambient, bank.r.mul(distance)).add(scattered.mul(distance)));
                const haze = exp(dir.y.sub(0.044).abs().mul(-26.0));
                sky.addAssign(u.fireColour.mul(haze).mul(summit.add(vent)).mul(glow.mul(0.16)));
            });
        });
        sky.assign(max(sky, vec3(0.0)));
        return vec4(sky, 1.0);
    })();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'PyrestormSky';
    mesh.frustumCulled = false;
    mesh.renderOrder = 10;
    return {
        mesh,
        meshes: [mesh],
        dispose() {
            geometry.dispose();
            material.dispose();
        },
    };
}

export { clamp };
