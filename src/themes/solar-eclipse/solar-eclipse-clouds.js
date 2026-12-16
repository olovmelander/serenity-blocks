/**
 * The salt flat and the sky above it share this cloud shader. It receives the
 * sky direction after the water has reflected it, so even the finest bright
 * edges follow the same waves as the moon. Composite from the far banks
 * through the broken ceiling and low strata to the wind over the volcano.
 */
import {
    If,
    Loop,
    abs,
    array,
    atan,
    clamp,
    cos,
    dot,
    exp,
    float,
    int,
    length,
    log2,
    max,
    mix,
    smoothstep,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';
import {
    CLOUDS, CLOUDS_TOP, DECK, LENTICULAR, RANGES, TOWERS, UMBRA, cloudRowSpan,
} from './solar-eclipse-core.js';
import { BANK_HEIGHT, BANK_WIDTH } from './solar-eclipse-cloud-relief.js';
import { noiseAt, seGauss } from './solar-eclipse-tsl.js';

// The same angular scale along and up the relief keeps the billows round.
const TILES_PER_RADIAN = 0.64;
const VOLCANO = RANGES.find((range) => range.cone).cone;

/**
 * @param {{ u: object, noise: THREE.Texture, relief: THREE.Texture|null, tier: object }} env
 * @param {{ d, alt, az, side, plane, sky, day }} c  the look direction, its altitude and bearing, the
 *   shadow's side term, the point in the sun's plane, and the sky var the clouds are laid over
 */
export function drawClouds(env, c) {
    const {
        u, noise, relief, tier,
    } = env;
    if (!tier.towers && !tier.deck && !tier.clouds && !tier.lenticular) return;
    const {
        d, alt, az, side, plane, sky, day,
    } = c;
    const clock = u.cloudClock;
    // Shared by every layer, so pinned before their branches.
    // The shadow ends nearest toward its bright side, and its reach breathes with the clock.
    const edgeKm = float(1.0).sub(side.mul(UMBRA.lean)).mul(u.shadowReach).toVar();
    // No cloud ever crosses the black sun: its disc stays the darkest thing in the sky.
    const clear = smoothstep(1.04, 1.4, length(plane.xy)).toVar();
    const airBehind = sky.toVar();
    const shade = u.ridge.mul(1.6).add(u.mid.mul(0.9)).add(u.horizon.mul(0.1)).toVar();
    const sunlit = u.alpen.mul(u.alpenPower).toVar();
    const sunAz = atan(u.sunDir.x, u.sunDir.z.negate()).toVar();

    // The light travels across the relief as the sun moves. Compress the banks
    // under the corona and the summit instead of cutting holes in their outlines.
    if (tier.towers) {
        If(u.weather.y.greaterThan(0.01).and(alt.greaterThan(0)).and(alt.lessThan(TOWERS.top + 0.021)), () => {
            const offset = az.sub(sunAz).toVar();
            const opening = smoothstep(0.08, 1.96, abs(offset).div(TOWERS.sunGate)).toVar();
            const stoop = opening.mul(0.42).add(0.58);
            const gap = seGauss(az.sub(VOLCANO.az).div(0.089));
            const towerHeight = stoop.mul(gap.mul(-0.32).add(1)).toVar();
            const v = alt.div(towerHeight).toVar();
            // The broad updraft moves slower than the crown. Surface eddies
            // roll up the face while the whole bank travels with the wind.
            const drift = az.mul(TOWERS.span).add(clock.mul(TOWERS.drift[0])).toVar();
            const slowDrift = az.mul(0.86).add(clock.mul(TOWERS.drift[1]));
            const lift = v.mul(1.34).sub(clock.mul(TOWERS.boil));
            const large = noiseAt(noise, vec2(slowDrift, lift), 1).toVar();
            const uv = vec2(drift, v.mul(TOWERS.span).sub(clock.mul(TOWERS.boil * 2))).toVar();
            const lod = clamp(log2(max(u.texel.mul(BANK_WIDTH), 1.0)), 0, 5).toVar();
            const curl = noiseAt(noise, uv.add(large.gb.mul(0.07)), lod).toVar();
            const grainAt = uv.mul(2.86).add(curl.rg.mul(0.037)).toVar();
            const grain = noiseAt(noise, grainAt, lod.add(0.35)).toVar();
            const warp = large.gb.sub(0.5).mul(0.014).add(curl.gb.sub(0.5).mul(0.009))
                .add(grain.gb.sub(0.5).mul(0.0045));
            const rise = v.mul(large.r.mul(-0.52).add(1.25));
            const at = vec2(drift.div(TOWERS.span).sub(v.mul(0.048)), rise).add(warp)
                .mul(vec2(TILES_PER_RADIAN, TILES_PER_RADIAN * (BANK_WIDTH / BANK_HEIGHT)))
                .add(vec2(0.5, 0.0));
            const bank = noiseAt(relief, at, lod).toVar();
            const edge = bank.r.sub(0.5).add(grain.a.sub(0.5).mul(0.105)).toVar();
            const base = smoothstep(0.006, 0.036, alt.add(large.b.sub(0.5).mul(0.022)));
            const opacity = smoothstep(-0.113, 0.16, edge).mul(base)
                .mul(smoothstep(TOWERS.top - 0.007, TOWERS.top + 0.021, alt).oneMinus())
                .mul(opening.mul(0.88).add(0.12))
                .mul(gap.mul(-0.83).add(1))
                .mul(u.weather.y)
                .mul(clear)
                .toVar();
            If(opacity.greaterThan(0.001), () => {
                const sunSide = smoothstep(-0.13, 0.13, offset);
                const facing = mix(bank.a, bank.b, sunSide).toVar();
                const slope = vec2(sunSide.mul(-0.048).add(0.024), 0.02);
                const next = noiseAt(noise, grainAt.add(slope), lod.add(0.35));
                const light = clamp(facing.mul(0.86).add(curl.b.sub(0.45).mul(0.38))
                    .add(grain.g.sub(next.g).mul(0.46)), 0, 1).toVar();
                const forward = seGauss(offset.div(0.49)).toVar();
                const crest = smoothstep(0.022, 0.103, alt).toVar();
                const thin = exp(max(edge, 0).mul(-10.2));
                const core = u.mid.mul(1.24).add(u.belt.mul(0.37)).add(vec3(0.017, 0.003, 0.029));
                const scatter = u.horizon.mul(0.8).add(u.belt.mul(0.63)).add(vec3(0.038, 0.009, 0.047));
                const lit = light.mul(light).mul(crest.mul(0.74).add(0.44)).toVar();
                const tower = mix(core, scatter, light.mul(0.66).add(bank.g.mul(0.1))).toVar();
                const rim = thin.mul(light.mul(1.46).add(0.35)).mul(forward.mul(0.91).add(0.32));
                tower.addAssign(sunlit.mul(lit.mul(0.54)));
                tower.addAssign(sunlit.add(vec3(0.34, 0.24, 0.21)).mul(rim));
                tower.addAssign(u.haze.mul(day.mul(0.79)));
                const air = exp(alt.mul(-37)).mul(0.8).add(0.024);
                sky.assign(mix(sky, mix(tower, airBehind, air), opacity));
            });
        });
    }

    // The broken ceiling. Compress the depth of its perspective at grazing angles:
    // a true plane stretches the last few kilometres of every pillow into a thin dash.
    if (tier.deck) {
        If(u.weather.z.greaterThan(0.01).and(alt.greaterThan(DECK.fadeLow[0])), () => {
            const sinA = max(d.y, 0.008).toVar();
            const km = float(DECK.height).div(sinA.add(0.094)).toVar();
            const spot = d.xz.mul(km).toVar();
            const dist = length(d.xz).mul(DECK.height).div(sinA).toVar();
            const head = vec2(Math.cos(DECK.heading), Math.sin(DECK.heading));
            const across = vec2(-Math.sin(DECK.heading), Math.cos(DECK.heading));
            const footprint = km.mul(u.texel).div(sinA.add(0.094)).toVar();
            const lod = (tile) => clamp(log2(max(footprint.mul(256 / tile), 1.0)), 0, 6);
            const wind = vec2(dot(spot, head), dot(spot, across)).toVar();
            const field = noiseAt(noise, wind.add(clock.mul(DECK.drift[1])).div(DECK.field), lod(DECK.field)).toVar();
            // The higher field carries wide openings. Smaller tufts form and evaporate
            // along the banks in two currents with different velocities.
            const p = wind.add(vec2(clock.mul(DECK.drift[0]), 0)).div(DECK.wave * 11)
                .add(field.rg.sub(0.5).mul(0.112)).toVar();
            const cells = noiseAt(noise, p, lod(DECK.wave * 11)).toVar();
            const tuftAt = p.mul(vec2(2.1, 3.1)).add(cells.gb.mul(0.058)).sub(vec2(0, clock.mul(0.003)));
            const silk = noiseAt(noise, tuftAt, lod(DECK.wave * 5)).toVar();
            const shape = field.r.mul(0.46).add(cells.g.mul(0.32)).add(silk.g.mul(0.15)).add(silk.a.mul(0.07))
                .toVar();
            const fringe = smoothstep(0.437, 0.614, shape).toVar();
            const nearSun = smoothstep(1.45, 4.55, length(plane.xy));
            const low = smoothstep(DECK.fadeLow[0], DECK.fadeLow[1] + 0.06, alt.add(field.r.sub(0.5).mul(0.048)));
            const amount = fringe.mul(low).mul(u.weather.z).mul(nearSun).mul(clear)
                .toVar();
            If(amount.greaterThan(0.002), () => {
                // Step out on the ceiling, down the sky toward the sunset.
                const toward = vec2(sunAz.sub(az).mul(2.7).add(d.x), d.z);
                const step = vec2(dot(toward, head), dot(toward, across)).mul(0.032);
                const ahead = noiseAt(noise, p.add(step), lod(DECK.wave * 11)).g;
                const facing = clamp(cells.g.sub(ahead).mul(2.15).add(0.27), 0, 1).toVar();
                const lit = smoothstep(edgeKm.mul(0.59), edgeKm.mul(1.29), dist);
                const gleam = seGauss(az.sub(u.twilight.x).div(u.twilight.z)).mul(u.twilight.y);
                const lowLight = exp(alt.mul(-7.3)).toVar();
                const thick = smoothstep(0.48, 0.62, shape).toVar();
                const shadeSide = u.mid.mul(0.68).add(u.belt.mul(0.14)).add(vec3(0.019, 0.002, 0.032));
                const embers = mix(sunlit.mul(vec3(0.86, 0.26, 0.48)), sunlit, lit.mul(0.95));
                const light = lowLight.mul(1.24).add(0.027).mul(facing.mul(1.04).add(silk.b.mul(0.57)).add(0.17))
                    .mul(thick.mul(-0.91).add(1))
                    .mul(gleam.mul(0.71).add(1));
                const colour = shadeSide.add(embers.mul(light)).add(u.haze.mul(day.mul(0.83)));
                sky.assign(mix(sky, colour, amount.mul(0.92)));
            });
        });
    }

    // Low strata crossing the feet of the towers. The three intervals overlap a little,
    // so keep their far-to-near order, but compile only one copy of the shader.
    if (tier.clouds) {
        const bottom = cloudRowSpan(CLOUDS.rows[0]).base - 0.004;
        If(u.weather.x.greaterThan(0.01).and(alt.greaterThan(bottom)).and(alt.lessThan(CLOUDS_TOP)), () => {
            const shapes = array(CLOUDS.rows.map((row, i) => {
                const unit = row.lump * (4.5 + i * 0.84);
                return vec4(row.distance, row.depth, unit, row.squash);
            })).toVar();
            const layers = array(CLOUDS.rows.map((row) => (
                vec4(row.wind, row.cover, row.aerial, cloudRowSpan(row).top)
            ))).toVar();
            Loop({ start: int(0), end: int(CLOUDS.rows.length), name: 'rowId' }, ({ rowId }) => {
                const shape = shapes.element(rowId).toVar();
                const row = layers.element(rowId).toVar();
                const distance = shape.x;
                const base = alt.mul(distance).sub(CLOUDS.base).toVar();
                If(base.greaterThan(-0.3).and(alt.lessThan(row.w)), () => {
                    const k = float(rowId);
                    const lod = clamp(log2(max(u.texel.mul(distance).mul(256).div(shape.z), 1)), 0, 6);
                    const x = az.mul(distance).add(clock.mul(row.x)).div(shape.z).add(k.mul(0.37))
                        .add(0.11)
                        .toVar();
                    const wind = noiseAt(noise, vec2(x.mul(0.24), k.mul(0.29).add(0.13)), lod).toVar();
                    const h = base.div(shape.y).sub(wind.r.sub(0.5).mul(0.67)).toVar();
                    const p = vec2(x.add(clock.mul(0.0007)), h.mul(0.16).mul(shape.w).add(k.mul(0.53))
                        .sub(clock.mul(0.0014))).toVar();
                    const curls = noiseAt(noise, p, lod).toVar();
                    const cotton = noiseAt(noise, p.mul(vec2(1.7, 1.15)).add(curls.gb.mul(0.045)), lod).toVar();
                    const mass = curls.g.mul(0.48).add(cotton.g.mul(0.34)).add(cotton.b.mul(0.18))
                        .add(row.y.sub(0.5).mul(0.32))
                        .add(wind.g.sub(0.5).mul(0.54))
                        .toVar();
                    const bottomEdge = h.add(curls.g.sub(0.5).mul(0.24)).toVar();
                    const density = smoothstep(0.46, 0.706, mass.sub(h.mul(h).mul(0.25)))
                        .mul(smoothstep(-0.17, 0.15, bottomEdge))
                        .mul(smoothstep(0.77, 1.24, h).oneMinus()).toVar();
                    If(density.greaterThan(0.002), () => {
                        const lit = smoothstep(edgeKm.mul(0.85), edgeKm.mul(1.18), distance);
                        const under = seGauss(bottomEdge.sub(0.08).mul(4.6)).mul(cotton.r.add(0.42));
                        const dark = shade.add(u.horizon.mul(0.26)).add(sunlit.mul(under.mul(0.62)));
                        const fire = mix(u.belt, sunlit, clamp(h.mul(0.58).add(curls.g.mul(0.34)), 0, 1));
                        const colour = mix(dark, fire, lit).add(u.haze.mul(day.mul(0.8)));
                        const opacity = density.mul(row.z.oneMinus()).mul(clear).mul(u.weather.x).mul(CLOUDS.opacity);
                        sky.assign(mix(sky, colour, opacity.mul(0.85)));
                    });
                });
            });
        });
    }

    // Air spills past the peak. The lens stays put, but a soft skirt trails
    // downwind and fresh ridges condense on its lit, windward side.
    if (tier.lenticular) {
        const centre = VOLCANO.az + LENTICULAR.az;
        const alt0 = VOLCANO.peak + LENTICULAR.over;
        const reach = LENTICULAR.halfHeight * (LENTICULAR.plates + 3);
        If(u.weather.w.greaterThan(0.01).and(abs(alt.sub(alt0)).lessThan(reach))
            .and(abs(az.sub(centre)).lessThan(LENTICULAR.halfWidth * 1.7)), () => {
            const x = az.sub(centre).div(LENTICULAR.halfWidth).toVar();
            const y = alt.sub(alt0).div(LENTICULAR.halfHeight).toVar();
            const at = vec2(x.mul(0.24).add(clock.mul(0.005)), y.mul(0.084));
            const wind = noiseAt(noise, at, 0.65).toVar();
            const curl = noiseAt(noise, at.mul(1.84).add(wind.rg.mul(0.065)), 1.4).toVar();
            const across = x.add(wind.r.sub(0.5).mul(0.18)).toVar();
            const arch = y.add(0.55).add(x.mul(x).mul(2.8)).add(x.mul(0.55)).add(wind.g.sub(0.5).mul(0.91))
                .toVar();
            const sunward = smoothstep(-0.89, 0.92, x).toVar();
            const fall = smoothstep(0.26, 1.08, abs(across)).oneMinus().toVar();
            const fringe = smoothstep(0.95, 2.64, abs(arch.add(0.65))).oneMinus().mul(fall);
            const thick = smoothstep(0.22, 0.68, wind.r.mul(0.67).add(curl.g.mul(0.33)));
            const ribs = cos(arch.mul(3.15).add(curl.b.mul(1.32))).mul(0.21).add(0.79);
            const lens = fringe.mul(thick.mul(0.66).add(0.68)).mul(ribs);
            const tail = seGauss(across.sub(0.27).mul(1.33));
            const feather = seGauss(y.add(wind.r).add(2.43).mul(0.95)).mul(tail).mul(curl.g);
            const amount = clamp(lens.add(feather.mul(0.63)), 0, 1).mul(u.weather.w).mul(clear);
            const light = smoothstep(-0.86, 1.29, arch).mul(0.57).add(sunward.oneMinus().mul(0.26));
            const shadeSide = shade.mul(0.74).add(u.belt.mul(0.39));
            const lightSide = mix(u.horizon, sunlit, u.summitLit.mul(0.59).add(0.3));
            const lip = arch.sub(0.73).add(curl.g.sub(0.5).mul(0.82));
            const gilt = seGauss(lip.mul(2.08)).mul(sunward.mul(-0.4).add(0.69));
            const colour = mix(shadeSide, lightSide, light).add(sunlit.mul(gilt)).add(u.haze.mul(day.mul(0.85)));
            sky.assign(mix(sky, colour, amount));
        });
    }
}
