/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Sunset's two distances of cloud. The dome and the sea both call these inside skyColour.
 * The bank is seen from the side in bearing and elevation. The deck is seen from below.
 * All motion is on the world's wind clock, including the small convection inside a head.
 */
import {
    atan, clamp, dot, exp, float, max, mix, normalize, sin, smoothstep, texture, vec2, vec3,
} from 'three/tsl';

/** A bank of cumulus and, above Minimal, a lower shelf passing in front of it. */
export function cloudBanks({
    dir, U, noise, o, sky, base, through, t2, away, awayMoon, TUNE,
}) {
    const { light, cloudClock: clock } = U;
    const night = smoothstep(0.17, 0.86, U.stars).toVar();
    const bearing = atan(dir.x, dir.z.negate()).toVar();
    const level = normalize(vec2(dir.x, dir.z).add(vec2(0.0, 1e-4))).toVar();
    const [wide, tight] = TUNE.towerGate.map((deg) => Math.cos(deg * (Math.PI / 180)));
    // Leave the two channels open. The heads sink toward each channel, keeping rounded silhouettes.
    const gate = (body) => smoothstep(wide, tight, dot(level, body.xz));
    const room = max(gate(U.setDir), gate(U.riseDir)).oneMinus().toVar();
    const bank = smoothstep(0.13, 0.53, U.cover).mul(0.73).mul(U.mackerel.mul(-0.4).add(1.0));
    const weather = max(U.towers, bank).toVar();
    const presence = smoothstep(0.14, 0.38, weather).mul(smoothstep(0.0, 0.8, room));
    const u = bearing.mul(TUNE.towerSpan).toVar();
    const wind = clock.mul(TUNE.towerDrift[0]);
    const boil = clock.mul(TUNE.towerBoil);
    // Only the lowest frequencies decide the height of the whole mass. A sharp line
    // through the noise extrudes every fine tooth into a separate column.
    const root = vec2(u.mul(0.72).add(clock.mul(TUNE.towerDrift[1])), dir.y.mul(0.24).add(0.35));
    // Use the same angular blur on both noise sizes, including the mirror ray.
    const rise = texture(noise, root).level(Math.log2(noise.image.width) - 4.5).toVar();
    const lift = smoothstep(0.22, 0.79, rise.r.mul(0.8).add(rise.b.mul(0.2))).toVar();
    const scale = room.mul(0.82).add(0.18).mul(weather.mul(0.78).add(0.22));
    const h = dir.y.div(scale.mul(TUNE.towerTop)).toVar();
    const slope = lift.mul(0.74).add(0.175).sub(h).toVar();

    // A broad rising lobe carries smaller ones with it. Eddies on its skin lag the
    // crown. The UVs, not the finished colours, move relative to one another.
    const place = vec2(u.add(wind), dir.y.mul(TUNE.towerSpan).add(0.21).sub(boil)).toVar();
    const roll = o.bankLayers > 1 ? texture(noise, place.mul(1.27).add(vec2(0.13, 0.6))).toVar() : rise;
    const puff = place.add(roll.rb.sub(0.5).mul(0.019)).toVar();
    const bud = puff.mul(2.84).add(vec2(wind.mul(-0.55), boil.mul(-0.74))).toVar();
    const head = texture(noise, puff).toVar();
    const small = texture(noise, bud).toVar();
    const skin = o.fine ? texture(noise, bud.mul(2.7).add(vec2(0.4, boil))).g.sub(0.66) : float(0.0);
    const depth = slope.add(head.g.sub(0.61).mul(0.57)).add(small.g.sub(0.62).mul(0.29))
        .add(roll.a.sub(0.5).mul(0.08)).add(skin.mul(0.115))
        .toVar();

    // Project the key into the same plane. The horizontal component is sin(key − bearing).
    // The light skims the tops even after the centre of the sun has gone under the sea.
    const key = mix(U.sun, U.moon, night).toVar();
    const turn = level.x.mul(key.z).sub(level.y.mul(key.x));
    const step = vec2(turn, key.y.mul(0.68).add(0.12)).toVar();
    const ray = step.div(max(0.16, dot(step, step).sqrt())).toVar();
    const shade = texture(noise, puff.add(ray.mul(0.031))).g;
    const fold = o.fine ? small.g.sub(texture(noise, bud.add(ray.mul(0.029))).g) : small.g.sub(0.66);
    const facing = smoothstep(-0.21, 0.29, head.g.sub(shade).add(fold.mul(0.55))
        .add(roll.a.sub(0.5).mul(0.12)).add(skin.mul(0.22))).toVar();
    const heart = smoothstep(0.025, 0.45, depth).toVar();
    const cap = smoothstep(-0.45, 0.12, slope.negate()).toVar();
    const sunward = exp(away.mul(5.2)).toVar();
    const silver = exp(awayMoon.mul(7.5)).mul(U.moonUp).toVar();
    const reach = mix(sunward.mul(0.74).add(0.26), silver, night).toVar();
    const day = night.oneMinus().toVar();
    const skyLight = mix(light.cloudShade, light.cloudDeep, heart.mul(0.8).add(0.15));
    const cool = mix(skyLight.mul(vec3(0.86, 0.72, 1.11)), base.mul(0.68), night).toVar();
    const peach = mix(light.cirrus.mul(0.88), light.cloudLit, clamp(t2.add(U.skyFire.mul(0.4)), 0.0, 1.0))
        .mul(U.skyFire.mul(0.59).add(1.0)).toVar();
    const gleam = mix(day, reach, 0.39).add(night.mul(0.087)).toVar();
    const fire = U.fire.mul(day).toVar();
    const shoulder = facing.mul(0.92).add(cap.mul(0.24)).add(0.045).mul(heart.mul(-0.33).add(1))
        .mul(sunward.mul(fire).mul(-0.62).add(1))
        .mul(gleam);
    const blush = mix(vec3(1), vec3(1.22, 0.52, 1.12), fire.mul(0.88).mul(cap.oneMinus()));
    const tower = mix(cool, peach.mul(blush), clamp(shoulder, 0, 1)).toVar();
    // Two scattering lengths: honey through the shoulder and a much thinner bright crest.
    const edge = max(depth, 0).toVar();
    const lining = exp(edge.mul(-36)).mul(2.0).add(exp(edge.mul(-7.2)).mul(0.47));
    const rim = light.cloudRim.mul(mix(vec3(1), vec3(1.13, 1.74, 1.43), fire))
        .mul(reach).mul(facing.mul(0.76).add(0.24)).mul(day.mul(0.68).add(0.32));
    tower.addAssign(rim.mul(lining).mul(U.skyFire.mul(0.34).add(0.96)));

    // The low shelf moves across the growing heads. A broken, shadowed base stops the
    // light from making the bank look like a collection of separate vertical plumes.
    const foot = smoothstep(TUNE.towerBase[0], TUNE.towerBase[1], dir.y);
    const mass = smoothstep(-0.026, 0.046, depth).toVar();
    let cover = mass;
    if (o.bankLayers > 1) {
        const nearAt = vec2(u.mul(1.29).add(wind.mul(1.9)), dir.y.mul(1.85).add(0.61).sub(boil.mul(0.64)))
            .add(roll.ba.sub(0.5).mul(0.014)).toVar();
        const low = texture(noise, nearAt).toVar();
        const ledge = low.g.mul(0.48).add(low.b.mul(0.15)).add(lift.mul(0.16)).sub(0.025)
            .add(small.a.sub(0.5).mul(0.047))
            .sub(h)
            .toVar();
        const overlap = smoothstep(-0.023, 0.035, ledge).toVar();
        const lip = exp(max(ledge, 0).mul(-23));
        const lowLight = o.fine ? low.g.sub(texture(noise, nearAt.add(ray.mul(0.025))).g) : low.g.sub(0.65);
        const lower = mix(cool.mul(0.76), peach.mul(blush), smoothstep(-0.25, 0.29, lowLight)
            .mul(0.42).add(lip.mul(0.28)).mul(gleam)).add(rim.mul(lip).mul(0.44));
        tower.assign(mix(tower, lower, overlap.mul(0.87)));
        cover = max(mass, overlap);
    }
    const strike = bearing.sub(U.bolt.x).div(0.11);
    tower.addAssign(vec3(0.62, 0.74, 1.25).mul(exp(strike.mul(strike).negate()).mul(U.bolt.y)
        .mul(head.g.mul(1.4).add(0.3))));
    const aired = mix(tower, base, exp(max(dir.y, 0).mul(-20)).mul(0.74).add(0.075));
    sky.assign(mix(sky, aired, cover.mul(foot).mul(presence).mul(through)));
}

/** Trade-wind clouds seen from below. Read the weather once and the billows in relief. */
export function cloudDeck({
    dir, U, noise, o, sky, base, through, t2, away, awayMoon, up, TUNE,
}) {
    const {
        light, street, drift, mackerel,
    } = U;
    const range = up.add(TUNE.deckCurve).reciprocal().toVar();
    const night = smoothstep(0.35, 0.96, U.stars).toVar();
    const plane = dir.xz.mul(range);
    const cross = vec2(street.y.negate(), street.x);
    const projected = vec2(dot(plane, street).mul(TUNE.deckAlong), dot(plane, cross).mul(TUNE.deckAcross)).toVar();
    const mid = projected.mul(1 + TUNE.deckThick * 0.5).add(drift).toVar();
    const evolve = U.cloudClock.mul(TUNE.deckEvolve);
    const mask = texture(noise, mid.mul(0.21).add(vec2(0.13, 0.59)).add(vec2(evolve.mul(0.3), evolve.mul(0.2))));
    const broad = texture(noise, mid.mul(0.47).add(vec2(0.71, 0.29)).add(vec2(evolve, evolve.mul(-1.5)))).toVar();
    const coverHere = U.cover.add(mask.b.sub(0.5).mul(TUNE.deckPatch));
    const need = float(TUNE.deckBase).sub(coverHere.mul(TUNE.deckCover)).add(mackerel.mul(0.095)).toVar();

    // Shear the cells across the streets of wind. At the vanishing point an unbroken
    // street reads as a ray, especially if the sun is low at that end of the sky.
    const warp = broad.rb.sub(0.5).mul(0.046);
    const shelf = vec2(up.mul(-0.49).add(0.19), dot(dir.xz, cross).mul(0.36));
    const centre = mid.add(shelf).add(warp).toVar();
    const laceAt = centre.mul(3.15).add(drift.mul(1.2)).add(vec2(0.37, 0.11)).toVar();
    const lace = texture(noise, laceAt).toVar();
    const torn = o.fine ? texture(noise, laceAt.mul(2.15).add(vec2(evolve.mul(1.3), 0.24))).a
        .sub(0.5).mul(0.095) : float(0);
    // Mackerel weather gathers the small billows into broken, bowed rows. They
    // merge into the distant veil before perspective can turn them into lines.
    const phase = centre.x.mul(134).add(centre.y.mul(26)).add(broad.b.mul(4.3)).add(mask.r.mul(4.4));
    const wave = sin(phase).mul(smoothstep(0.11, 0.27, up)).toVar();
    const ripple = wave.mul(0.092).add(lace.g.sub(0.65).mul(0.25)).mul(mackerel);
    const bodyField = broad.r.mul(0.26).add(0.04).add(lace.g.sub(0.64).mul(0.25))
        .add(lace.a.sub(0.5).mul(0.081))
        .add(ripple)
        .add(torn)
        .toVar();
    const here = texture(noise, centre).g.toVar();
    const lee = texture(noise, centre.add(U.keyFlat.mul(0.022))).g;
    const exposure = o.fine ? lace.g.sub(texture(noise, laceAt.add(U.keyFlat.mul(0.025))).g)
        .mul(0.58) : lace.g.sub(0.65).mul(0.5);
    const slope = here.sub(lee).add(exposure).add(lace.a.sub(0.5).mul(0.18)).mul(TUNE.deckEmboss);
    const facing = smoothstep(-1.95, 2.0, slope).toVar();

    // The thin high cloud keeps its rose after the sun has left the lower banks.
    // Once the moon takes over, only the faces close to it catch silver.
    const gold = exp(away.mul(5.6)).toVar();
    const silver = exp(awayMoon.mul(8.5)).mul(U.moonUp).toVar();
    const key = mix(gold, silver, night).toVar();
    const fire = U.fire.mul(night.oneMinus()).toVar();
    const rose = smoothstep(0.08, 0.53, up).mul(fire).mul(U.rose.mul(0.52).add(0.48));
    const hot = clamp(gold.mul(0.92).add(t2.mul(0.21)).add(U.skyFire.mul(0.32)), 0.0, 1.0);
    const lit = mix(light.cirrus.mul(0.92), light.cloudLit, hot)
        .mul(mix(vec3(1), vec3(1.12, 0.49, 1.67), rose))
        .mul(U.skyFire.mul(0.4).add(1.0)).toVar();
    const shade = mix(light.cloudShade, base.mul(0.49), night).toVar();
    const deep = mix(light.cloudDeep, base.mul(0.32), night).toVar();
    const reach = mix(gold.mul(0.34).add(0.66), silver.mul(0.67).add(0.07), night).toVar();
    const density = bodyField.add(here.mul(0.59)).toVar();
    const heart = smoothstep(need.add(0.034), need.add(0.25), density).toVar();
    const shadow = mix(shade, deep, heart.mul(0.91)).mul(vec3(0.96, 0.87, 1.22)).toVar();
    const baseLight = mix(float(0.24), float(0.4), fire).toVar();
    const transmit = float(1).toVar();
    const scatter = float(0).toVar();
    const n = o.slices;
    for (let i = 0; i < n; i += 1) {
        const height = n === 1 ? 0.5 : i / (n - 1);
        const offset = TUNE.deckThick * (height - 0.5);
        const billow = height === 0.5 ? here : texture(noise, centre.add(projected.mul(offset))).g;
        const d = bodyField.add(billow.mul(0.59));
        const start = need.add(TUNE.deckTaper * height * height);
        const a = smoothstep(start, start.add(TUNE.deckSoft), d).toVar();
        // Keep light inside the cloud, not on a contour of each slice. At sunset
        // the underside faces the light. Near noon the upper shoulders are bright.
        const exposed = mix(float(0.46 + 0.54 * height), float(1 - 0.68 * height), fire);
        scatter.addAssign(a.mul(transmit).mul(exposed));
        transmit.mulAssign(a.oneMinus());
    }
    const cover = transmit.oneMinus().toVar();
    const bright = facing.mul(0.95).add(baseLight).mul(heart.mul(-0.71).add(1)).mul(reach);
    const colour = mix(shadow, lit, clamp(scatter.div(max(cover, 0.001)).mul(bright), 0, 1)).toVar();
    const lining = light.cloudRim.mul(key).mul(night.mul(-0.53).add(1))
        .mul(mackerel.mul(-0.57).add(1)).mul(facing.mul(0.64).add(0.45));
    colour.addAssign(lining.mul(transmit.mul(0.95).add(heart.oneMinus().mul(0.135))));
    // A soft pearl edge where the last warm light and the rising moon overlap.
    colour.addAssign(light.moonGlint.mul(silver).mul(fire).mul(transmit).mul(0.18));
    const fog = exp(range.mul(-TUNE.deckFog)).oneMinus();
    const slot = smoothstep(TUNE.deckSlot[0], TUNE.deckSlot[1], dir.y.add(broad.b.sub(0.5).mul(0.084)));
    const seen = cover.mul(slot).mul(smoothstep(0.02, 0.26, U.cover)).mul(fog.mul(-0.31).add(1)).mul(through);
    const behind = base.add(light.sunBloom.mul(exp(away.mul(TUNE.bloomTight))));
    sky.assign(mix(sky, mix(colour, behind, fog.mul(0.42)), seen));
}
