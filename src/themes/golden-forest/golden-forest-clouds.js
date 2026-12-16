/**
 * The view from the water sees the sides of the lower clouds and the underside
 * of the high ones. Both use sky directions so the lake reflects the same
 * contours, including the wisps over the foothills.
 */
import {
    atan, float, max, mix, pow, saturate, sin, smoothstep, texture, vec2,
} from 'three/tsl';

/** High ice streaks. Slow folds in the wind shear the finer threads above the sunset. */
function highCloud(light, direction, el, toward, fine) {
    const clock = light.uCloudClock;
    const wind = vec2(light.uWindDir.x, light.uWindDir.z);
    const sheet = direction.xz.div(el.add(0.13)).sub(wind.mul(clock.mul(0.008))).toVar();
    const flow = light.noise(sheet.mul(vec2(0.13, 0.21)).add(0.47)).toVar();
    const crease = sheet.mul(vec2(0.33, 1.07)).add(flow.rg.sub(0.5).mul(0.48))
        .sub(vec2(clock.mul(0.001), 0)).toVar();
    const folds = light.noise(crease).toVar();
    const thread = light.noise(crease.mul(vec2(2.83, 4.7)).add(folds.gb.mul(0.5))
        .sub(vec2(clock.mul(0.003), 0))).toVar();
    const filaments = fine ? light.noise(crease.mul(vec2(7.7, 9.2)).add(thread.gb.mul(0.47))
        .sub(vec2(clock.mul(0.028), 0))).g : thread.a;
    const field = flow.g.mul(0.24).add(folds.g.mul(0.23)).add(folds.b.mul(0.20))
        .add(thread.g.mul(0.17))
        .add(thread.b.mul(0.074))
        .add(filaments.mul(0.086))
        .toVar();
    const density = field.add(light.uDeck.mul(0.16)).add(light.uBars.mul(0.06));
    const scatter = smoothstep(0.5, 0.735, density).mul(smoothstep(0.21, 0.39, el))
        .mul(light.uBars.mul(0.46).add(light.uDeck.mul(0.78))).toVar();
    const rose = mix(light.uCloudDusk, light.uCloudGlow, toward.pow2().mul(0.8));
    const rim = fine ? light.noise(crease.add(vec2(-0.027, 0.032))).g : float(0.5);
    const edge = saturate(folds.g.sub(rim).mul(1.65).add(thread.g.mul(0.32)).add(filaments.mul(0.48)));
    const gold = light.uCloudGilt.mul(edge.mul(toward.mul(0.32).add(0.09)));
    return { scatter, colour: rose.mul(0.79).add(gold) };
}

/** The sun and skylight were integrated separately through the billows in Blender. */
export function goldenForestClouds({
    light, atlas, fine, direction, el, sunward, toward, col, veil,
}) {
    const ice = highCloud(light, direction, el, toward, fine);
    col.assign(mix(col, ice.colour, ice.scatter));
    veil.assign(ice.scatter.mul(0.58));
    if (!atlas) return;

    const clock = light.uCloudClock;
    const bearing = atan(direction.x, direction.z.negate()).toVar();
    const altitude = atan(el, max(direction.xz.length(), 0.001)).toVar();
    // The map spans 120 degrees. Its transparent margins wrap at either end.
    const angle = bearing.mul(3 / (2 * Math.PI)).toVar();
    const warm = pow(sunward, 5).toVar();
    const blue = light.uBlueHour;
    const cover = saturate(light.uBars.mul(0.91).add(light.uDeck.mul(0.81))).toVar();
    const weight = smoothstep(0.13, 0.73, cover).toVar();
    const glow = light.uCloudGilt.mul(blue.mul(-0.59).add(1)).mul(light.uWarmth.mul(0.26).add(1)).toVar();
    const drift = clock.mul(0.00076).toVar();
    const field = vec2(angle.sub(drift), altitude.mul(0.52)).toVar();
    // Small curls rise through the slower mass. Use the same coordinates for
    // opacity and both kinds of light so each rolling edge keeps its shading.
    const curl = light.noise(field.mul(3.2).sub(vec2(0, clock.mul(0.004)))).toVar();
    const fray = light.noise(field.mul(9.7).add(curl.rg.mul(0.33))
        .sub(vec2(clock.mul(0.004), clock.mul(0.018)))).toVar();
    const grain = fine ? light.noise(field.mul(28).add(fray.gb.mul(0.24))
        .sub(vec2(clock.mul(0.003), clock.mul(0.037)))).gb : fray.ba;
    const eddy = curl.gb.sub(0.5).mul(0.011).add(fray.gb.sub(0.5).mul(0.0045))
        .add(grain.sub(0.5).mul(0.0028))
        .toVar();
    const shade = mix(light.uCloudHigh, light.uCloudDusk, smoothstep(0.17, 0.49, el).oneMinus());
    const dusk = mix(shade, light.uCloudEmber, warm.mul(0.61)).toVar();
    // A lower, slower bank behind the towers. The green and blue channels are
    // already weighted by opacity, so only attenuate the sky behind them.
    if (fine) {
        const far = texture(atlas, vec2(
            angle.mul(2).add(0.17).sub(drift.mul(0.74)).add(eddy.x),
            altitude.sub(0.165).mul(7.3).add(eddy.y.mul(6)),
        )).toVar();
        const distance = cover.mul(0.34).add(0.15).mul(smoothstep(0.09, 0.37, cover));
        const colour = dusk.mul(far.r).add(glow.mul(far.g.mul(0.43))).add(light.uCloudGlow.mul(far.b.mul(0.56)));
        col.addAssign(colour.sub(col.mul(far.r)).mul(distance));
        veil.assign(max(veil, far.r.mul(distance).mul(0.58)));
    }
    // The base stays level as the warm air lifts the crowns. Wind stretches
    // the foot into tatters, while the tops lean independently.
    const lift = sin(field.x.mul(29).sub(clock.mul(0.037))).mul(0.098)
        .add(curl.r.sub(0.5).mul(0.12)).add(light.uDeck.mul(0.17))
        .add(cover.mul(0.29))
        .add(0.52)
        .toVar();
    const height = altitude.sub(0.19).div(lift.mul(0.29)).toVar();
    const skirt = smoothstep(0.045, 0.23, height).oneMinus().toVar();
    const shear = sin(clock.mul(0.027).add(field.x.mul(16))).mul(height.mul(0.011));
    const st = vec2(
        field.x.add(0.5).add(eddy.x).add(eddy.x.mul(5.5).mul(skirt)).add(shear),
        height.add(eddy.y.mul(5.3)).add(fray.g.sub(0.5).mul(0.06).mul(skirt)),
    ).toVar();
    const bank = texture(atlas, st).toVar();
    const fire = glow.mul(warm.mul(0.61).add(0.46)).mul(bank.g).mul(skirt.mul(-0.52).add(1));
    const fill = mix(light.uSkyLight, light.uCloudGlow, warm.mul(0.57).add(0.21)).mul(bank.b.mul(0.76));
    const inside = dusk.mul(bank.r.mul(0.65));
    const day = inside.add(fire).add(fill);
    // In the white night the cloud is darker than its patch of sky except
    // where it catches the low sun. The same veil occludes the first stars.
    const silver = light.uCloudGilt.mul(bank.g).mul(warm.pow2().mul(0.53).add(0.07));
    const night = mix(col.mul(0.45), shade.mul(0.48), 0.6).mul(bank.r)
        .add(silver).add(light.uSkyLight.mul(bank.b.mul(0.34)));
    const colour = mix(day, night, blue.mul(0.76));
    const opening = smoothstep(0.18, 0.63, cover.add(curl.r.sub(0.5).mul(0.58)).add(fray.g.mul(0.07)));
    const presence = weight.mul(0.96).mul(skirt.mul(-0.47).add(1)).mul(opening);
    col.addAssign(colour.sub(col.mul(bank.r)).mul(presence));
    veil.assign(max(veil, bank.r.mul(presence).mul(0.67)));
}
