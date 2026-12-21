import {
    abs, atan, clamp, dot, exp, float, floor, fract, max, min, mix, select, sin, smoothstep, texture, vec2, vec3,
} from 'three/tsl';

// The upper atmosphere moves on a different clock from the four-minute eclipse.
// Each entry controls the red airglow, cirrus opacity, violet skylight and stellar visibility.
// The opening air and the clear night keep a thin veil, so the wind always has cloud to move.
const AIRS = [
    [0.68, 0.48, 0.24, 0.94],
    [1.00, 0.72, 0.04, 0.62],
    [0.08, 0.16, 1.00, 1.36],
    [0.51, 0.86, 0.57, 0.80],
];

/** How fast the cirrus runs, in plate widths a second: wisps, the finer threads, the broad banks. */
export const CIRRUS_WIND = Object.freeze({ wisps: 0.0085, threads: 0.006, banks: 0.0032 });

// Independent of the shadow crossing and the 188 s weather cycle. Curtains
// gather in waves, the film drains back slowly, and the sky turns about its pole.
// Evaluate each from absolute time so a seek and a live frame agree.
export function sampleNightTide(time, target) {
    const t = Number.isFinite(time) ? time : 0;
    const veil = 0.5 + 0.28 * Math.sin(t * 0.099 - 0.8) + 0.22 * Math.cos(t * 0.049 + 1.1);
    target.set(
        veil * veil,
        0.5 + 0.31 * Math.sin(t * 0.082) + 0.19 * Math.sin(t * 0.19),
        0.103 * Math.sin(t * 0.031) + 0.053 * Math.sin(t * 0.052),
        0.5 + 0.5 * Math.sin(t * 0.13 - 0.6),
    );
}

export function sampleNightAir(time, target) {
    const cycle = Number.isFinite(time) ? time / 47 : 0;
    const phase = ((cycle % AIRS.length) + AIRS.length) % AIRS.length;
    const index = Math.floor(phase);
    const f = phase - index;
    const k = f * f * (3 - 2 * f);
    const a = AIRS[index];
    const b = AIRS[(index + 1) % AIRS.length];
    target.set(
        a[0] + (b[0] - a[0]) * k,
        a[1] + (b[1] - a[1]) * k,
        a[2] + (b[2] - a[2]) * k,
        a[3] + (b[3] - a[3]) * k,
    );
}

// Stars sit inside their own projected cells; even a bright star's core clears the cell edge.
// The cube faces keep a bounded projection when the celestial pole wheels through the frame.
export function starField(q, U, fine) {
    const a = abs(q).toVar();
    const face = select(
        a.z.greaterThanEqual(max(a.x, a.y)),
        q.xy,
        select(a.x.greaterThan(a.y), q.zy, q.xz),
    ).div(max(max(a.x, a.y), a.z));
    const scale = fine ? 122 : 46;
    const p = face.mul(scale).add(fine ? 113.6 : 15.7).toVar();
    const cell = floor(p).add(512).toVar();
    const h = fract(sin(vec3(
        dot(cell, vec2(41.31, 17.27)),
        dot(cell, vec2(19.91, 63.17)),
        dot(cell, vec2(73.13, 27.91)),
    )).mul(43758.54)).toVar();
    const off = fract(p).sub(h.xy.mul(0.62).add(0.19)).toVar();
    const energy = h.z.pow(fine ? 7 : 13).toVar();
    const radius = max(U.texel.mul(scale * 0.68), energy.mul(fine ? 0.035 : 0.027).add(0.023)).toVar();
    const dd = dot(off, off).div(radius.mul(radius)).toVar();
    const light = exp(dd.negate()).add(exp(dd.mul(-0.16)).mul(fine ? 0.028 : 0.075)).toVar();
    if (!fine) {
        // Only a handful of giants show diffraction. End the spikes inside
        // their cells even at a phone's much larger angular pixel pitch.
        const cross = min(abs(off.x), abs(off.y)).div(radius);
        const flare = exp(cross.mul(-3.8)).mul(exp(dot(off, off).mul(-106)));
        light.addAssign(flare.mul(smoothstep(0.71, 0.98, energy)).mul(1.6));
    }
    const tint = mix(vec3(0.37, 0.60, 1), vec3(1, 0.58, 0.32), h.x).toVar();
    const twinkle = sin(U.time.mul(h.x.add(0.65)).add(h.y.mul(52))).mul(0.18).add(0.86);
    return tint.mul(light).mul(energy).mul(twinkle).mul(fine ? 0.30 : 2.6);
}

/** Put the rift over the volcano in a wide view, or in the open sky left of the portrait moon. */
export function placeGalacticRift(aspect, U) {
    const wide = Math.max(0, Math.min(1, (aspect - 0.68) / 0.94));
    const foot = -0.16 + wide * 0.72;
    const top = 0.095 - wide * 0.83;
    const a = U.galaxyFoot.value.set(Math.sin(foot), 0.02, -Math.cos(foot)).normalize();
    const b = U.galaxyAlong.value.set(Math.cos(0.95) * Math.sin(top), Math.sin(0.95), -Math.cos(0.95) * Math.cos(top));
    const pole = U.galaxyPole.value.crossVectors(a, b).normalize();
    b.crossVectors(pole, a).normalize();
}

/** Angular coordinates on the galactic plane. Its dust lanes and faint clusters share one mip chain. */
export function galacticRift(q, map, U) {
    const along = atan(dot(q, U.galaxyAlong), dot(q, U.galaxyFoot));
    const off = dot(q, U.galaxyPole);
    const st = vec2(float(0.92).sub(along.mul(0.68)), off.mul(1.65).add(0.5)).toVar();
    const fade = smoothstep(0, 0.10, st.x).mul(smoothstep(0, 0.10, float(1).sub(st.x)))
        .mul(smoothstep(0, 0.12, st.y)).mul(smoothstep(0, 0.12, float(1).sub(st.y)));
    const dust = texture(map, st).rgb.toVar();
    const cool = mix(vec3(0.20, 0.19, 0.44), vec3(0.17, 0.32, 0.73), U.nightAir.z);
    // Let the hot knots shine through cooler, much fainter outer dust.
    const core = smoothstep(0.12, 0.69, dust.r).mul(U.tide.w.mul(0.32).add(0.68));
    return dust.mul(fade).mul(cool.add(vec3(0.24, 0.20, 0.10).mul(core)));
}

/** Folds of upper air above the volcanic rim. Their red tips lean into
 * the crosswind while a fine, cooler lower fringe runs along the folds. */
function lightCurtain(U, clouds, az, rise, warp) {
    const along = az.mul(2.4).add(U.time.mul(0.029)).toVar();
    const bend = sin(along.mul(2.9).sub(U.time.mul(0.18))).mul(0.032)
        .add(sin(along.mul(6.7)).mul(0.009)).add(warp);
    const h = rise.sub(bend).sub(0.115).toVar();
    const pleat = texture(clouds, vec2(along.add(h.mul(0.43)), h.mul(0.42).add(0.26))).r.toVar();
    const rays = smoothstep(-0.02, 0.035, h).mul(exp(max(h, 0).mul(-9)));
    const hem = exp(h.mul(56).pow2().negate());
    const band = mix(vec3(0.46, 0.023, 0.083), vec3(0.09, 0.16, 0.44), U.nightAir.z);
    const folds = pleat.mul(2.6).add(0.14).mul(U.curtain);
    return band.mul(rays).add(vec3(0.13, 0.052, 0.082).mul(hem)).mul(folds);
}

/**
 * Airglow behind the hills and two heights of wind-streaked cirrus, sampled in the mirrored sky too.
 * The cirrus visibly lives: it runs with a wind you can see, its finer threads run at another speed
 * than the wisps (so the cloud forms and melts instead of sliding by as one painted sheet), and
 * broad banks of it drift across the sky and now and then over the moon, which the veil dims.
 */
export function nightAtmosphere(U, clouds, az, el, toMoon, detailed) {
    const air = U.nightAir;
    const azimuth = az.toVar();
    const rise = el.toVar();
    const { time } = U;
    const drift = time.mul(0.009);
    const warp = sin(azimuth.mul(3.8).add(time.mul(0.045))).mul(0.028).toVar();
    const st = vec2(
        azimuth.mul(0.79).add(time.mul(CIRRUS_WIND.wisps)),
        rise.add(warp).mul(2.85).sub(drift.mul(0.12)),
    ).toVar();
    const wisps = texture(clouds, st).r.toVar();
    const threads = detailed
        ? texture(clouds, st.mul(vec2(1.85, 1.54)).add(vec2(0.27, 0.61))
            .add(vec2(time.mul(CIRRUS_WIND.threads), time.mul(-0.0011)))).r
        : wisps;
    const cloud = clamp(wisps.mul(1.8).add(threads.mul(0.65)).sub(0.08), 0, 1).toVar();
    // Broad banks: the plate's coarsest structure, read blurred and slow.
    const bankAt = vec2(azimuth.mul(0.17).add(time.mul(CIRRUS_WIND.banks)), rise.mul(0.8).add(0.37));
    const bank = smoothstep(0.08, 0.5, texture(clouds, bankAt).level(4).r).toVar();
    const banks = exp(rise.sub(0.12).pow2().mul(-48)).add(0.14);
    const density = clamp(cloud.mul(banks).mul(air.y).mul(bank.mul(1.2).add(0.78)), 0, 0.92).toVar();
    const lunarScatter = exp(toMoon.sub(1).mul(12)).toVar();
    const glowHeight = rise.sub(warp).sub(sin(azimuth.mul(6.8).sub(drift)).mul(0.008)).sub(0.115);
    const veil = exp(glowHeight.mul(glowHeight).mul(-98)).toVar();
    const red = vec3(0.186, 0.007, 0.014).mul(air.x).mul(veil)
        .mul(wisps.mul(2.3).add(0.21))
        .mul(lunarScatter.mul(0.66).add(0.34));
    const rim = detailed ? max(wisps.sub(texture(clouds, st.add(vec2(0, 0.019))).r), 0) : wisps;
    const cirrus = mix(vec3(0.058, 0.009, 0.047), vec3(0.43, 0.034, 0.027), lunarScatter)
        .mul(density).mul(air.x.mul(0.72).add(0.48))
        .add(vec3(1.2, 0.23, 0.083).mul(rim).mul(lunarScatter).mul(veil)
            .mul(air.y));
    // Ice crystals in the thickest veil pick out arcs of a 22-degree lunar halo.
    // A red inner edge gives way to a broader pearl band. Gaps follow the moving ice.
    const distance = toMoon.sub(Math.cos(22 * (Math.PI / 180))).toVar();
    const inner = exp(distance.sub(0.002).mul(215).pow2().negate());
    const outer = exp(distance.add(0.004).mul(95).pow2().negate());
    const arc = vec3(0.095, 0.019, 0.023).mul(inner).add(vec3(0.045, 0.033, 0.055).mul(outer))
        .mul(smoothstep(0.34, 0.80, air.y))
        .mul(cloud.mul(1.9).add(0.2));
    const light = red.add(cirrus).add(arc).toVar();
    if (detailed) light.addAssign(lightCurtain(U, clouds, azimuth, rise, warp));
    return {
        light: light.mul(U.exposure),
        transmission: float(1).sub(density.mul(0.82)),
        mist: cloud.mul(0.6).add(bank.mul(0.4)),
    };
}
