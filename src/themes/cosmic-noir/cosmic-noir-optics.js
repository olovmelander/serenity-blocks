/** Camera-space rain and the diffraction pattern shared by the station and the backdrop. */
import {
    If, abs, clamp, dot, exp, float, floor, fract, max, normalize, smoothstep, sqrt, vec2,
} from 'three/tsl';
import { cnHash21 } from './cosmic-noir-tsl.js';

// The foreground haze crosses the foot of the mesh and the stone in the
// backdrop. Roll it off equally on both as the beam sweeps past the eye.
export const stationVeil = (light) => light.mul(0.52).div(light.mul(1.05).add(1));

const RAIN_AIR = 0.75;
const RAIN_SKY = 0.37;
const RAIN_SHEETS = [
    [72, 10.2, 13.6, 0.84],
    [131, 18.8, 15.9, 0.59],
    [215, 30.0, 18.6, 0.4],
];

export function cnOptics(u, st, ray, smoke, out) {
    // ── Rain: it shows only where there is light to show it ──
    // Three sheets of it at three ranges, slanted before the wind, each streak a short line
    // falling at its own pace; lit by the light in the air where it falls (the beam, the
    // lantern's glow) and by the sky when lightning opens it.
    If(u.rain.greaterThan(0.01), () => {
        const lit = smoke.r.mul(RAIN_AIR).add(u.skyGlow.mul(RAIN_SKY)).toVar();
        const wide = st.x.mul(u.viewport.x.div(u.viewport.y)).add(st.y.mul(u.rainSlant)).toVar();
        const fall = float(0.0).toVar();
        RAIN_SHEETS.forEach(([columns, rows, pace, gain], sheet) => {
            const x = wide.mul(columns).toVar();
            const column = floor(x).toVar();
            const own = cnHash21(vec2(column, sheet * 17.0 + 3.0)).toVar();
            const fallen = u.rainClock.mul(pace).mul(own.mul(0.5).add(0.75));
            const y = st.y.mul(rows).sub(fallen).add(own.mul(31.0)).toVar();
            const drop = cnHash21(vec2(column, floor(y)).add(sheet * 7.0)).toVar();
            const across = fract(x).sub(0.5).sub(drop.sub(0.5).mul(0.74));
            const along = fract(y);
            const line = exp(across.mul(across).mul(-90.0))
                .mul(smoothstep(0.0, 0.12, along))
                .mul(float(1.0).sub(smoothstep(drop.mul(0.21).add(0.17), drop.mul(0.28).add(0.27), along)));
            // (How many of a sheet's places hold a streak follows how hard it rains.)
            const least = float(1.0).sub(u.rain.mul(0.29));
            fall.addAssign(line.mul(gain).mul(smoothstep(least, least.add(0.02), drop)));
        });
        out.addAssign(fall.mul(lit).mul(u.breath));
    });

    // ── The lens: halo, star-filter spikes and the glare of a beam looking at us ──
    // (attenuated by the air between us and the lamp, read at the lamp's place).
    const toP = normalize(u.pulsar.sub(u.camPos));
    const cosOff = clamp(dot(ray, toP), -1.0, 1.0);
    const off = sqrt(max(float(2.0).sub(cosOff.mul(2.0)), 0.0)).toVar(); // radians off it, about
    const veil = u.smokeAt(u.pulsarUv).a;
    const seen = u.coreSeen.mul(veil);
    const halo = float(1.0).div(float(1.0).add(off.mul(off).mul(9000.0))).mul(0.22)
        .add(float(1.0).div(float(1.0).add(off.mul(off).mul(300.0))).mul(0.018));
    const aspect = u.viewport.x.div(u.viewport.y);
    const dp = st.sub(u.pulsarUv).mul(vec2(aspect, 1.0));
    const spike = (cx, cy) => {
        const lengthwise = dp.x.mul(cx).add(dp.y.mul(cy));
        const across = dp.x.mul(cy.negate()).add(dp.y.mul(cx));
        const w = u.pixelAngle.mul(1.1).div(0.0012).mul(0.0009);
        return exp(across.mul(across).div(w.mul(w)).negate()).mul(exp(abs(lengthwise).mul(-21.0)));
    };
    const c45 = Math.SQRT1_2;
    const spikes = spike(float(c45), float(c45)).add(spike(float(c45), float(-c45)))
        .add(spike(float(1.0), float(0.0)).mul(0.35)).add(spike(float(0.0), float(1.0)).mul(0.35));
    const glare = float(1.0).div(float(1.0).add(off.mul(off).mul(22.0))).mul(u.glare);
    out.addAssign(halo.add(spikes.mul(0.47).mul(u.spikes)).mul(seen).add(glare.mul(veil.mul(0.6).add(0.4))));

    return max(out, 0.0);
}
