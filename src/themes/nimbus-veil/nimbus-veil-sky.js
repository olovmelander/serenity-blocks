/**
 * Nimbus Veil — the sky dome: the gradient of the hour, the sun with its glow and its fan of
 * beams, the high cloud that streams over the deck, the light the ice in the air draws round the
 * sun, distant cumulus banks on the horizon, and the night's own sky.
 *
 * One draw, a function of the view direction only. Drawn AFTER the opaque cloud sea with the
 * depth test on, so early-Z rejects every pixel the clouds already cover and the sky shades only
 * the visible sky. Below the horizon it returns the colour of the air on that bearing (nvAir),
 * the same colour the cloud sea's haze dissolves into, so the sea line has no seam.
 *
 * The high cloud (the ceiling) lies on a plane over the eye: a direction reads it at
 * dir.xz / dir.y, so its fibres and rows converge on the horizon the way a real cloud layer's do.
 * The air (nimbus-veil-weather.js) says how much of it there is and of what kind: long fibres of
 * cirrus, or the small cloudlets of a mackerel sky. It
 * is lit the way thin cloud is: bright where it thins, white-gold toward the sun, and from BELOW
 * once the sun is low, so an evening ceiling burns while the deck under it is already in shade.
 *
 * Two of the events' own instruments live here: the wave of light that crosses the ceiling for
 * four lines, and a twist's mother-of-pearl in the cloud near the sun. The corona itself and a
 * cascade's rays are drawn in front of the towers (nimbus-veil-optics.js).
 *
 * The night (a uniform branch: by day the whole sky skips it) has stars of several sizes, the
 * Milky Way, a young crescent with earthshine over the place the sun went down, the evening star
 * and now and then a shooting star.
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    If,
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
    length,
    log2,
    max,
    min,
    mix,
    normalize,
    positionWorld,
    sin,
    smoothstep,
    step,
    texture,
    vec2,
    vec3,
} from 'three/tsl';
import {
    EVENING_STAR,
    MOON,
    bearingVector,
    nvAir,
    nvHash21,
    nvSkyGradient,
    nvSpectrum,
    nvSunAlign,
    nvSunGlow,
    rgb,
} from './nimbus-veil-tsl.js';

/** Sky dome radius: beyond everything it must sit behind, inside RIG.far. */
export const SKY_RADIUS = 6000;

/** The ceiling's fibres stream along this bearing (radians from −z, toward +x). */
export const CEILING_WIND = THREE.MathUtils.degToRad(-42);

const fromAzEl = (az, el) => new THREE.Vector3(...bearingVector(az, el));

/** The Milky Way's plane: it rises from the horizon right of the sun and leans over to the left. */
const MILKY_NORMAL = fromAzEl(40, 0).cross(fromAzEl(-20, 50)).normalize();

/**
 * @param {object} u  shared world uniforms
 * @param {object} [opts]
 * @param {boolean} [opts.banks=true]    distant cumulus banks along the horizon
 * @param {boolean} [opts.ripples=true]  the mackerel sky's cloudlets (off: every air's ceiling is fibres)
 * @param {boolean} [opts.fine=true]     the third octave in the ceiling's fibres
 * @param {boolean} [opts.milkyWay=true] the Milky Way and the second, finer layer of stars
 */
export function createSky(u, opts = {}) {
    const withBanks = opts.banks !== false;
    const withRipples = opts.ripples !== false;
    const fine = opts.fine !== false;
    const withMilky = opts.milkyWay !== false;
    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'NimbusSky';
    material.side = THREE.BackSide;
    material.depthWrite = false;
    material.depthTest = true;
    material.fog = false;

    const windC = Math.cos(CEILING_WIND);
    const windS = Math.sin(CEILING_WIND);
    const moonDir = fromAzEl(MOON.az, MOON.el);
    const moonRight = new THREE.Vector3(0, 1, 0).cross(moonDir).normalize().negate();
    const moonUp = moonDir.clone().cross(moonRight).normalize().negate();
    const venus = fromAzEl(EVENING_STAR.az, EVENING_STAR.el);
    const v3 = (v) => vec3(v.x, v.y, v.z);

    material.colorNode = Fn(() => {
        const dir = normalize(positionWorld.sub(cameraPosition)).toVar();
        const e = dir.y.toVar();
        const hLen = max(length(vec2(dir.x, dir.z)), 1e-4);
        const sa = nvSunAlign(dir.z.div(hLen)).toVar();
        const az = atan(dir.x, dir.z.negate()).toVar();
        const pulse = u.sunPulse;
        const m = u.mood;

        // Sun frame: local tangent coordinates ≈ angle from the sun centre (radians).
        const lx = dot(dir, u.sunRight).toVar();
        const ly = dot(dir, u.sunUp).toVar();
        const facing = step(0.0, dot(dir, u.sunDir)).toVar();
        const ang = length(vec2(lx, ly)).toVar();
        const fwA = max(fwidth(ang), 1e-5).toVar();
        const above = smoothstep(-0.0015, 0.0006, e).toVar();
        // Derivatives are taken here, in uniform control flow: a star's cell, the banks' edge and
        // the ceiling's plane (one unit = the layer's height over the eye).
        const fwS = max(fwidth(az), fwidth(e)).toVar();
        const fwE = max(fwidth(e), 1e-5).mul(1.6).toVar();
        const plane = vec2(dir.x, dir.z).div(max(e, 0.02)).toVar();
        const footP = max(fwidth(plane.x), fwidth(plane.y)).toVar();

        // ── Sunbeams: the shadows of clouds beyond the horizon fan out from the sun across its
        // glow. Read on a circle round the sun (no seam), drifting very slowly; a twist turns
        // the fan (u.beamTurn). A broken ceiling (u.air2.x) and the heat of play (u.blaze.x)
        // sharpen it into a crown: the beams reach further, the gaps between them deepen and the
        // beams themselves burn gold. ──
        const blaze = u.blaze.x;
        const around = atan(ly, lx).add(u.beamTurn);
        const ring = vec2(cos(around), sin(around)).mul(3.2).add(vec2(u.time.mul(0.005), 0.0));
        const { noise } = u.fields;
        const streaks = texture(noise, ring.mul(0.18).add(u.ceilFlow.mul(0.19))).level(1.4).toVar();
        const beam = smoothstep(0.24, 0.81, streaks.g.mul(0.67).add(streaks.b.mul(0.33))).toVar();
        const beamFade = smoothstep(0.0, 0.06, e).mul(smoothstep(0.041, 0.17, ang))
            .mul(exp(ang.mul(min(blaze, 1.4).mul(0.35).sub(1.4)))).toVar();
        const beamDepth = blaze.mul(0.9).add(u.air2.x.mul(0.92)).add(0.7);
        const glow = nvSunGlow(u, dir, pulse)
            .mul(float(1.0).add(beam.sub(0.5).mul(beamDepth).mul(beamFade))).toVar();
        const fire = u.twilight.x;
        const col = nvSkyGradient(u, e, sa).add(glow).toVar();
        const trail = beam.mul(beam).mul(beamFade).mul(u.twilight.z.oneMinus());
        col.addAssign(mix(m.sunLight, rgb(0xff823a, 2), fire)
            .mul(trail).mul(u.air2.x.mul(0.23).add(fire.mul(0.32).add(u.twilight.w.mul(0.17))).add(0.07)));
        // Gold in the beams near the sun, fading before they reach the deep sky.
        col.addAssign(rgb(0xffa040, 0.9).mul(beam.mul(beam).mul(beamFade).mul(exp(ang.mul(-1.2))).mul(blaze)));

        // ── The night: stars of several sizes, the Milky Way, the young moon, the evening star,
        // a shooting star. The mood's starlight gates it all (a uniform branch). ──
        // (The starlight is kept: a share of it shows through the high cloud laid over it below.)
        const starLight = vec3(0.0).toVar();
        If(u.starGain.greaterThan(0.001), () => {
            const veil = smoothstep(0.03, 0.2, e).mul(float(1.0).sub(sa.mul(0.6)))
                .mul(float(1.0).sub(smoothstep(0.0, 0.6, glow.x))).toVar();
            const px = fwS.mul(110.0).toVar();
            const stars = vec3(0.0).toVar();
            const milk = float(0.0).toVar();
            if (withMilky) {
                // The band: a soft river of light with darker lanes, and more stars inside it.
                const off = dot(dir, v3(MILKY_NORMAL));
                const band = exp(off.mul(off).mul(-34.0)).toVar();
                const nebula = texture(noise, vec2(az.mul(0.49), off.mul(1.84))).level(0.7).toVar();
                const dust = nebula.g.mul(0.55).add(nebula.b.mul(0.3)).add(nebula.a.mul(0.15));
                milk.assign(band.mul(smoothstep(0.25, 0.8, dust)));
                stars.addAssign(mix(rgb(0x8f9fe0), rgb(0xe6c8d8), dust).mul(milk.mul(0.09)));
            }
            const layer = (scale, seed, floorAt, gain) => {
                const sp = vec2(az.add(u.cloudTime.mul(0.00024)).mul(scale), e.mul(scale)).add(350);
                const cell = floor(sp);
                const hx = nvHash21(cell.add(seed));
                const hy = nvHash21(cell.add(vec2(19.7, 4.3)).add(seed));
                const there = step(floorAt.sub(milk.mul(0.2)), nvHash21(cell.add(vec2(7.3, 11.1)).add(seed)));
                const d = length(fract(sp).sub(vec2(hx, hy).mul(0.55).add(0.225)));
                const size = min(0.19, max(px.mul(scale / 110).mul(0.81), 0.062));
                const rr = d.div(size);
                const core = exp(rr.mul(rr).mul(-1.32)).add(exp(rr.mul(rr).mul(-0.54)).mul(0.08))
                    .mul(smoothstep(0.14, 0.22, d).oneMinus());
                const twinkle = sin(u.time.mul(hx.mul(2.0).add(0.8)).add(hy.mul(40.0))).mul(0.25).add(0.75);
                // A few are bright, most are faint: the fourth power of a flat draw.
                const h2 = hy.mul(hy);
                const bright = h2.mul(h2).mul(h2).mul(2.25).add(0.12);
                return mix(rgb(0xcfdcff), rgb(0xffe6c8), hx).mul(core.mul(there).mul(twinkle).mul(bright).mul(gain));
            };
            // One cell in five holds a star of the fine layer, one in six of the large.
            stars.addAssign(layer(102, 0, float(0.84), 1.65));
            if (withMilky) stars.addAssign(layer(53, 31.7, float(0.87), 3.9));
            starLight.assign(stars.mul(veil).mul(u.starGain).mul(u.starGain));
            col.addAssign(starLight);

            // The young moon: a thin crescent lit from the place the sun went down, the rest of
            // its disc in earthshine.
            const night = smoothstep(0.12, 0.9, u.starGain).mul(smoothstep(-0.052, 0.018, u.sunEl).oneMinus()).toVar();
            const mq = vec2(dot(dir, v3(moonRight)), dot(dir, v3(moonUp))).div(MOON.radius).toVar();
            const mr = length(mq);
            If(mr.lessThan(6.0), () => {
                const aaM = fwA.div(MOON.radius).mul(1.2);
                const disc = float(1.0).sub(smoothstep(float(1.0).sub(aaM), float(1.0).add(aaM), mr));
                // The dark limb is the disc pushed up and away from the sun.
                const dark = length(mq.sub(vec2(0.3, 0.42)));
                const lit = disc.mul(smoothstep(float(1.0).sub(aaM), float(1.0).add(aaM), dark));
                const halo = exp(mr.mul(-1.1)).mul(0.07);
                const moon = rgb(0xfff0d6, 2.6).mul(lit).add(rgb(0x6a7fb8, 0.3).mul(disc))
                    .add(rgb(0xbcc8ff).mul(halo));
                col.assign(mix(col, col.mul(float(1.0).sub(disc)).add(moon), night));
            });
            // The evening star: a point with a soft glow.
            const vd = length(dir.sub(v3(venus)));
            const point = max(fwA.mul(1.3), 0.0016);
            col.addAssign(rgb(0xfff6e6, 3.0).mul(exp(vd.mul(vd).div(point.mul(point)).negate())
                .add(exp(vd.mul(-120.0)).mul(0.12))).mul(night));

            // Shooting stars: each a line from its tail to its head, brightest at the head.
            const here = vec2(az, e);
            const wide = max(fwS.mul(1.2), 0.0018);
            const streak = (line, gain) => {
                const a = vec2(line.z, line.w);
                const ba = vec2(line.x, line.y).sub(a);
                const pa = here.sub(a);
                const h = clamp(dot(pa, ba).div(max(dot(ba, ba), 1e-8)), 0.0, 1.0);
                const d = length(pa.sub(ba.mul(h)));
                return exp(d.mul(d).div(wide.mul(wide)).negate()).mul(h.mul(h)).mul(gain);
            };
            col.addAssign(rgb(0xeaf2ff, 2.4)
                .mul(streak(u.meteorA, u.meteorGain.x).add(streak(u.meteorB, u.meteorGain.y))));
        });

        // ── Sun disc: white-gold today, softly limb-darkened ──
        const r = ang.div(u.sunRadius.mul(fire.mul(0.19).add(1)));
        const aa = fwA.div(u.sunRadius);
        const disc = float(1.0).sub(smoothstep(float(1.0).sub(aa), float(1.0).add(aa), r))
            .mul(facing).mul(above);
        const limb = mix(float(1), float(0.71), min(r.mul(r), 1));
        const arc = smoothstep(-0.04, 0.036, e).oneMinus().mul(0.67).add(0.3);
        const sun = mix(m.sunDisc, rgb(0xffdd76, 8), fire.mul(arc));
        col.assign(mix(col, sun.mul(limb).mul(pulse.mul(0.4).add(1)), disc));

        // Break the sea line with small, wind-blown silhouettes. A gap at
        // the sun allows the last sliver of the disc to sink into the deck.
        if (withBanks) {
            If(e.lessThan(0.09), () => {
                const uv = vec2(az.mul(0.92).add(u.cloudTime.mul(0.0008)), e.mul(1.6).add(0.72));
                const banks = texture(noise, uv).level(0.9).toVar();
                const swell = smoothstep(0.03, 0.29, abs(az)).mul(0.66).add(0.34);
                const top = banks.r.mul(0.034).add(banks.b.mul(0.029)).add(banks.a.mul(0.021)).mul(swell);
                const below = top.sub(e).toVar();
                const cover = smoothstep(fwE.negate(), fwE.mul(1.55), below);
                const rim = exp(max(below, 0).mul(-205));
                const body = mix(m.bankShade, m.bankLit, banks.g.mul(0.72)).mul(u.twilight.z.mul(-0.58).add(1));
                const lit = body.add(m.bankRim.mul(rim).mul(smoothstep(-0.06, 0.04, u.sunEl).add(fire)));
                col.assign(mix(col, lit, cover.mul(0.76).mul(smoothstep(0, 0.009, e))));
            });
        }

        // Shear the cirrus along two winds. Sample the correct mip for each
        // plane footprint so fibres thin into haze on their way to the horizon.
        If(e.greaterThan(0.018), () => {
            const q = vec2(
                plane.x.mul(windC).sub(plane.y.mul(windS)),
                plane.x.mul(windS).add(plane.y.mul(windC)),
            ).toVar();
            const flow = u.ceilFlow;
            const mip = log2(max(footP.mul(512), 1e-4)).toVar();
            const mass = texture(noise, q.mul(0.112).add(flow.mul(0.23))).level(max(mip.sub(3.1), 0)).toVar();
            const wind = texture(noise, q.mul(vec2(0.091, 0.33)).add(flow.mul(0.53)))
                .level(max(mip.sub(1.57), 0)).toVar();
            const warp = mass.r.sub(0.5).mul(0.27).add(wind.g.sub(0.5).mul(0.047));
            const uv = vec2(q.x.mul(0.148).add(flow.x.mul(0.49)), q.y.mul(0.91).add(warp).add(flow.y));
            const stream = texture(noise, uv).level(max(mip, 0)).toVar();
            const wisp = fine ? texture(noise, uv.mul(vec2(1.4, 2.5)).add(wind.rg.mul(0.29)))
                .level(max(mip.add(1.2), 0)).b : stream.a;
            const fib = stream.g.mul(0.42).add(stream.b.mul(0.24)).add(wisp.mul(0.19))
                .add(wind.g.mul(0.15))
                .toVar();
            const nightK = smoothstep(0.23, 0.88, u.starGain).toVar();
            const thr = float(0.692).sub(u.air.x.mul(0.23)).add(nightK.mul(0.16)).toVar();
            const plume = fib.add(mass.g.sub(0.5).mul(0.44)).add(mass.b.sub(0.5).mul(0.18));
            const dens = smoothstep(thr.sub(0.17), thr.add(0.27), plume).toVar();
            if (withRipples) {
                const debris = texture(noise, q.mul(0.72).add(flow).add(mass.rg.mul(0.3)))
                    .level(max(mip.sub(0.32), 0)).toVar();
                const train = sin(q.y.mul(17).add(mass.r.mul(8)).add(wind.g.mul(4)).add(flow.x.mul(6)));
                const field = mass.g.mul(0.44).add(debris.g.mul(0.38)).add(debris.a.mul(0.18))
                    .add(train.mul(0.075).mul(smoothstep(0.06, 0.185, e)))
                    .add(fib.sub(0.5).mul(0.26));
                dens.assign(mix(dens, smoothstep(thr.sub(0.055), thr.add(0.33), field), u.air.y.mul(0.88)));
            }
            const env = smoothstep(0.063, 0.247, e).toVar();
            // The sun shows through: the cloud thins in front of it.
            const alpha = dens.mul(env).mul(mix(float(0.63), float(0.88), u.air.y))
                .mul(float(1.0).sub(nightK.mul(0.58)))
                .mul(float(1.0).sub(exp(ang.mul(-9.0)).mul(facing).mul(0.6)))
                .toVar();

            // Thin cloud is bright where it thins and dull where it is thick; toward the sun it
            // scatters white-gold; and a low sun lights it from below (u.ceil.x), strongest on
            // its thin rims.
            const edge = dens.mul(float(1.0).sub(dens)).mul(4.0);
            const thick = smoothstep(0.55, 1.0, dens);
            const wide = exp(ang.mul(-2.6)).mul(facing);
            const core = exp(ang.mul(-11.0)).mul(facing);
            const body = m.cirrusA.mul(edge.mul(0.3).add(0.74)).mul(float(1.0).sub(thick.mul(0.34)))
                .mul(float(1.0).sub(nightK.mul(0.22)));
            // After sunset only the cloud toward the afterglow, and low over it, still burns: what
            // stands overhead goes dark, a veil the stars show through.
            const afterglow = mix(
                float(1.0),
                clamp(sa.mul(1.3).add(0.1), 0.0, 1.0).mul(float(1.0).sub(smoothstep(0.08, 0.42, e).mul(0.6))),
                nightK,
            );
            const under = m.cirrusT.mul(u.ceil.x).mul(afterglow).mul(edge.mul(0.55).add(0.45))
                .mul(float(1.0).sub(thick.mul(0.45)));
            const fwd = m.cirrusT.mul(wide.mul(0.8).add(core.mul(1.5))).mul(pulse.mul(0.4).add(1.0));
            const cloud = body.mul(u.twilight.y.mul(-0.16).add(0.83)).add(under.mul(0.82)).add(fwd.mul(0.67)).toVar();
            cloud.assign(mix(cloud, rgb(0xff592c, 1.05).mul(edge.mul(0.83).add(0.48))
                .add(rgb(0xffb653, 1.32).mul(edge.mul(wide))), fire.mul(0.86)));
            // A twist's mother-of-pearl: the cloud near the sun takes the colours of thin ice.
            cloud.assign(mix(cloud, rgb(0x889bee, 0.49), u.twilight.z.mul(0.93)));
            const pearl = nvSpectrum(fract(ang.mul(7.0).add(fib.mul(1.6)).sub(u.optics.y)));
            cloud.addAssign(pearl.mul(u.optics.x).mul(exp(ang.mul(-3.2))).mul(facing).mul(0.9));
            col.assign(mix(col, cloud, alpha));
            // Thin cloud does not put a star out: some of what it covers still shows.
            col.addAssign(starLight.mul(alpha).mul(0.7));

            // Four lines: a wave of light crosses the ceiling from the horizon to overhead, in
            // step with the one on the deck. It burns on the cloud and shows as a faint arc on
            // clear sky; a perfect clear's wave carries the spectrum.
            const wave = u.skyWave;
            const off = length(plane).add(fib.sub(0.5).mul(0.97).add(mass.b.sub(0.5).mul(0.65))).sub(wave.x).mul(wave.y)
                .toVar();
            const band = exp(off.mul(off).negate()).mul(wave.z).mul(env);
            // (The spectrum is let down with white: light through ice, not paint.)
            // Deep gold, not white: over a pale sky a wave reads by its colour, and by the shade
            // that runs just ahead of it.
            const bow = nvSpectrum(clamp(off.mul(0.3).add(0.5), 0.0, 1.0)).mul(0.71).add(rgb(0xffcd78, 0.6));
            const gold = mix(u.lampTint, rgb(0xff912e), u.day.mul(0.7)).mul(2.62);
            const waveCol = mix(gold, bow, wave.w).mul(u.lampInfo.z);
            const lead = off.add(1.7);
            col.mulAssign(float(1.0).sub(exp(lead.mul(lead).negate()).mul(wave.z).mul(env).mul(0.29)));
            // The cloud catches most of it; clear sky shows it as an arc of light all the same.
            col.addAssign(waveCol.mul(band).mul(dens.mul(0.6).add(0.4)));
        });

        return mix(nvAir(u, dir, pulse), col, above);
    })();

    const geometry = new THREE.SphereGeometry(SKY_RADIUS, 32, 16);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'NimbusSkyDome';
    mesh.renderOrder = 50;
    mesh.frustumCulled = false;
    return mesh;
}
