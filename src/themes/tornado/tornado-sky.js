/**
 * Tornado — the sky: a supercell's rotating base over a gap of clear evening air.
 *
 * One dome, drawn after the ground so only the pixels that show sky pay for it. Each pixel's ray
 * meets the cloud base (a plane at WORLD.cloudBase): the deck is read there in coordinates wound
 * round the funnel, faster toward the middle, as two cross-faded phases so the winding never
 * runs out. Past the storm's edge the air is clear: the low sun stands in that gap behind rain
 * shafts, shines in under the deck (lobes facing it glow, far cloud on its side burns, cloud on
 * the lee side stays slate) and throws shafts across the frame.
 *
 * The storm has a structure: round its heart the base is stacked in TIERS (rings whose sunward
 * slopes the low sun catches), and out under the anvil hang fields of MAMMATUS, lit from below.
 * And it has weather of its own (u.weather, tornado-core.js weatherAt): the rain core drifts
 * along the horizon, the storm's edge breathes so the bright gap opens and narrows, the mammatus
 * comes and goes, a squall hazes the far deck. A perfect clear parts the deck from the sun's side
 * (u.open); four lines send a ring of light out through it from the heart (u.pulse).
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
    length,
    max,
    min,
    mix,
    normalize,
    positionWorld,
    sin,
    smoothstep,
    step,
    sqrt,
    texture,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';
import { TAU, WORLD } from './tornado-core.js';
import { FLASHES, tnGauss } from './tornado-tsl.js';

/** Radians the deck's middle winds through in one cross-fade phase. */
const WINDING = 4.4;

const rot = (v, ang) => {
    const c = cos(ang);
    const s = sin(ang);
    return vec2(v.x.mul(c).sub(v.y.mul(s)), v.x.mul(s).add(v.y.mul(c)));
};

export function createSky({ u, noise, tier }) {
    const geometry = new THREE.SphereGeometry(8000, 32, 16);
    const material = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });

    /** The deck at a wound point: (coarse body, full density). */
    const deck = (q) => {
        const a = texture(noise, q.div(5200.0)).r;
        const b = texture(noise, q.div(1300.0).add(a.mul(0.15))).g;
        const coarse = a.mul(0.6).add(b.mul(0.4));
        if (!tier.detail) return { coarse, full: coarse };
        const c = texture(noise, q.div(310.0)).a;
        return { coarse, full: a.mul(0.52).add(b.mul(0.34)).add(c.mul(0.14)) };
    };

    material.fragmentNode = Fn(() => {
        const d = normalize(positionWorld.sub(cameraPosition)).toVar();
        const up = clamp(d.y, 0.0, 1.0).toVar();
        const sunDot = dot(d, u.sunDir).toVar();
        const s1 = clamp(sunDot, 0.0, 1.0).toVar();
        const s2 = s1.mul(s1).toVar();
        const s4 = s2.mul(s2).toVar();
        const s8 = s4.mul(s4).toVar();
        const s64 = s8.mul(s8).mul(s8).mul(s8).mul(s8)
            .mul(s8)
            .mul(s8)
            .mul(s8)
            .toVar();

        // ── Clear air beyond the storm ──
        const air = mix(u.gapLow, u.gapHigh, smoothstep(0.0, 0.16, up)).toVar();
        air.assign(mix(air, u.skyTop, smoothstep(0.07, 0.42, up)));
        // The gap is brightest round the sun and deepens away from it.
        air.mulAssign(s1.mul(0.55).add(0.45));
        air.addAssign(u.sun.mul(s2.mul(0.2).add(s8.mul(0.45)).add(s64.mul(1.1))));
        // High cirrus, far above the storm: what the sky shows where the deck has parted.
        const cirrusAt = d.xz.div(up.add(0.22)).mul(0.19).add(vec2(u.wind.mul(0.0006), 0.0));
        const cirrus = smoothstep(0.5, 0.82, texture(noise, cirrusAt).r).mul(smoothstep(0.03, 0.2, up));
        air.addAssign(u.cloudLit.mul(0.6).add(u.cloudRim.mul(0.4)).mul(cirrus).mul(s1.mul(0.6).add(0.18))
            .mul(0.55));

        // Rain shafts hanging in the gap, thickest between the funnel and the sun.
        const az = atan(d.x, d.z.negate()).toVar();
        const ua = az.div(TAU).toVar();
        const sunAz = atan(u.sunDir.x, u.sunDir.z.negate()).toVar();
        const sunDist = length(d.sub(u.sunDir)).toVar();
        const sunlight = u.skyLight.x;
        const bank = u.skyLight.y;
        // A break in high cloud reveals ripples of altocumulus beyond the rain.
        // The gaps compress toward the horizon, torn by crosswinds.
        const farAir = vec2(ua.mul(2.0).add(u.wind.mul(0.002)), up.mul(2.4));
        const high = texture(noise, farAir).toVar();
        const wave = up.mul(205.0).div(up.mul(3.0).add(0.65)).add(az.mul(5.0))
            .add(high.r.mul(8.0))
            .add(u.wind.mul(0.12));
        const ribs = sin(wave).mul(0.17).add(high.g).add(high.b.sub(0.5).mul(0.45));
        const ripple = smoothstep(0.38, 0.89, ribs).mul(smoothstep(0.0, 0.1, up)).toVar();
        const warmth = s4.mul(0.59).add(0.38);
        air.mulAssign(warmth.mul(ripple.mul(-0.49).add(1.0)));
        air.addAssign(u.cloudRim.mul(smoothstep(0.56, 0.81, ribs)).mul(ripple).mul(s8).mul(0.45));
        // One broad aureole and a narrow warm scatter near the limb.
        const corona = exp(sunDist.mul(-15.0)).mul(sunlight.mul(0.66).add(0.32));
        air.addAssign(u.sun.mul(corona).mul(1.04));
        const broad = texture(noise, vec2(ua.mul(5.0).add(u.wind.mul(0.0015)), 0.31)).level(1.0).r;
        const falling = vec2(ua.mul(70.0).sub(up.mul(7.0)), up.mul(1.2).add(u.wind.mul(0.03)));
        const streak = texture(noise, falling).level(0.0).g;
        const shaft = smoothstep(0.4, 0.68, broad).mul(streak.mul(0.5).add(0.5))
            .mul(mix(0.3, 1.0, smoothstep(-0.05, 0.25, az)))
            .mul(smoothstep(0.0, 0.05, up).mul(0.5).add(0.5))
            .mul(u.fury.mul(0.4).add(0.8))
            .mul(u.weather.y)
            .toVar();
        // The rain core: a heavy curtain that hangs left of the sun and drifts along the horizon
        // with the weather, and a second, wider one out toward the funnel.
        const veiled = streak.mul(0.55).add(0.45).mul(smoothstep(0.0, 0.025, up).mul(0.4).add(0.6)).toVar();
        const core = az.sub(sunAz).add(0.15).sub(u.weather.x).toVar();
        const curtain = tnGauss(core.div(0.065)).add(tnGauss(core.add(0.5).div(0.15)).mul(0.6));
        shaft.assign(max(shaft, curtain.mul(veiled).mul(u.weather.y).mul(0.9)).min(1.0));
        // A squall over the lens veils the whole gap.
        shaft.assign(max(shaft, u.squall.mul(veiled).mul(0.62)));
        const slate = u.cloudMid.mul(1.2).add(u.haze.mul(0.21));
        const virga = smoothstep(0.0, 0.14, up).mul(0.43).add(0.57);
        air.assign(mix(air, slate.add(u.sun.mul(s8).mul(0.42)), shaft.mul(virga).mul(0.94)));
        air.assign(mix(air, slate, bank.mul(s1.oneMinus()).mul(0.66)));

        // The sun's disc: a clean limb, darker toward it, a hot heart, barred by thin strata low
        // in the air and veiled where a shaft hangs in front of it.
        const disc = smoothstep(0.016, u.pixelAngle.mul(1.1).add(0.016), sunDist).oneMinus();
        const heart = smoothstep(0.99985, 0.99999, sunDot);
        const strata = smoothstep(0.52, 0.7, texture(noise, vec2(ua.mul(2.0), d.y.mul(26.0).add(u.wind.mul(0.0011)))).level(0.0).r);
        air.addAssign(u.sun.mul(disc).mul(u.sunPower).mul(heart.mul(0.45).add(0.75))
            .mul(strata.mul(-0.42).add(1.0))
            .mul(shaft.mul(-0.75).add(1.0)));

        const sky = vec3(air).toVar();

        // ── The cloud base ──
        If(d.y.greaterThan(0.004), () => {
            const reach = float(WORLD.cloudBase).sub(cameraPosition.y).div(d.y).toVar();
            const p = cameraPosition.xz.add(d.xz.mul(reach)).toVar();
            const rel = p.sub(u.axis.xz).toVar();
            const r = length(rel).toVar();
            const sunXZ = normalize(u.sunDir.xz).toVar();
            const omega = float(1.0).div(r.div(650.0).mul(r.div(650.0)).add(1.0)).toVar();

            const dens = float(0.0).toVar();
            const relief = float(0.0).toVar();
            const read = (phase, weight) => {
                const ang = u.deckTurn.add(phase.sub(0.5).mul(WINDING).mul(omega)).toVar();
                const q = rot(rel, ang).toVar();
                const here = deck(q);
                dens.addAssign(here.full.sub(0.5).mul(weight));
                if (tier.relief) {
                    const toward = deck(q.add(rot(sunXZ, ang).mul(150.0)));
                    relief.addAssign(here.coarse.sub(toward.coarse).mul(weight));
                }
            };
            if (tier.shear) {
                const ph1 = u.deck.fract().toVar();
                const ph2 = u.deck.add(0.5).fract().toVar();
                const w1 = abs(ph1.mul(2.0).sub(1.0)).oneMinus().toVar();
                const w2 = w1.oneMinus().toVar();
                read(ph1, w1);
                read(ph2, w2);
                // Two fields averaged lose contrast: put it back.
                const norm = sqrt(w1.mul(w1).add(w2.mul(w2)));
                dens.assign(dens.div(norm));
                relief.assign(relief.div(norm));
            } else {
                read(float(0.5), float(1.0));
            }
            dens.addAssign(0.5);

            // The storm's edge breathes with the weather; a perfect clear parts the deck from the
            // sun's side, back toward the funnel.
            const R = float(WORLD.stormRadius).mul(u.weather.z).toVar();
            const radial = rel.div(max(r, 1.0)).toVar();
            const sunward = dot(radial, sunXZ).toVar();
            const parted = u.open.mul(smoothstep(-0.55, 0.7, sunward)).mul(1750.0);
            // Read the lip of the shelf in angular space. Projecting it on
            // the horizontal anvil alone flattens every billow into a stripe.
            const sheet = vec2(ua.mul(3.0).add(u.deckTurn.mul(0.45)), up.mul(1.1).sub(u.wind.mul(0.003)));
            const lobes = texture(noise, sheet).toVar();
            const roll = tier.detail ? texture(noise, sheet.mul(3.9).add(lobes.rg.mul(0.23))).toVar() : lobes;
            const curl = lobes.r.mul(0.5).add(roll.g.mul(0.32)).add(roll.b.mul(0.18)).sub(0.5)
                .toVar();
            const edgeAt = r.add(parted).sub(dens.sub(0.5).mul(800.0)).sub(curl.mul(2150.0))
                .sub(bank.mul(280.0))
                .div(R)
                .toVar();
            const cover = smoothstep(0.905, 1.035, edgeAt).oneMinus().toVar();
            const density = dens.add(curl.mul(0.45)).toVar();
            const col = mix(u.cloudDark, u.cloudMid, smoothstep(0.27, 0.78, density)).toVar();

            // The low sun skims in under the deck from its own side.
            const under = max(R.sub(dot(rel, sunXZ)), 0.0);
            const skim = exp(under.div(-1020.0)).mul(sunlight.mul(0.54).add(0.65)).toVar();
            const facing = tier.relief ? clamp(relief.mul(3.4).add(0.3), 0.0, 1.0) : smoothstep(0.35, 0.8, dens);
            const sideLight = facing.add(curl.mul(0.7)).clamp(0, 1).toVar();
            col.addAssign(u.cloudLit.mul(skim).mul(sideLight.mul(sideLight).mul(1.3).add(0.012)));
            // The thin edge of the anvil catches the light.
            const edge = smoothstep(0.48, 1.0, edgeAt);
            const lip = tnGauss(edgeAt.sub(0.974).div(0.074)).toVar();
            col.addAssign(u.cloudRim.mul(edge.mul(edge)).mul(skim.mul(0.53).add(0.028)).mul(density.add(0.22)));
            col.addAssign(u.sun.mul(lip).mul(s4.mul(1.45).add(0.06)).mul(sunlight.add(0.34)));
            // The mesocyclone: a dark heart, and round it the base stacked in TIERS: smooth rings
            // whose slopes toward the low sun burn and whose lee slopes fall into shade (which
            // side is which turns over across the heart), sharper as the storm winds up.
            const meso = tnGauss(r.div(800.0));
            col.mulAssign(meso.mul(-0.5).add(1.0));
            const tierAt = r.div(31.0).add(sin(r.div(114.0)).mul(1.25)).sub(dens.mul(7.0))
                .add(curl.mul(3.0))
                .add(dot(radial, vec2(cos(u.deck), sin(u.deck))).mul(2.8))
                .toVar();
            // (Uneven spacing, and broken into arcs by the deck's own lobes: even rings out to
            // the storm's edge read as a pressed record.)
            const tiered = smoothstep(260.0, 620.0, r).mul(exp(r.div(-900.0)))
                .mul(smoothstep(0.34, 0.62, dens).mul(0.75).add(0.25))
                .mul(u.fury.mul(0.6).add(0.8))
                .toVar();
            const tierLit = cos(tierAt).mul(sunward).toVar();
            col.mulAssign(sin(tierAt).mul(0.5).add(0.5).mul(tiered)
                .mul(-0.3)
                .add(1.0));
            col.addAssign(u.cloudLit.mul(max(tierLit, 0.0)).mul(tiered).mul(skim.mul(0.95).add(0.04)).mul(1.45));
            col.mulAssign(min(tierLit, 0.0).mul(tiered).mul(0.45).add(1.0));
            if (tier.detail) {
                // Mammatus: pouches hanging under the base on the sun's side of the storm's heart,
                // in fields that come and go, each lit on the side the low sun reaches (a second
                // read a little toward it). A flat deck seen from the side is all streaks: the
                // pouches are the one thing overhead that is round.
                const qm = rot(rel, u.deckTurn).div(560.0).toVar();
                const pouch = texture(noise, qm).bias(1.7).b.toVar();
                const field = smoothstep(330.0, 760.0, r).mul(smoothstep(-0.35, 0.4, sunward)).mul(u.weather.w)
                    .mul(smoothstep(0.36, 0.56, texture(noise, qm.mul(0.17).add(0.37)).r))
                    .toVar();
                const hang = smoothstep(0.3, 0.74, pouch).toVar();
                const shade = tier.relief
                    ? clamp(pouch.sub(texture(noise, qm.add(rot(sunXZ, u.deckTurn).mul(0.07))).bias(1.7).b).mul(3.4).add(0.4), 0.0, 1.0)
                    : hang;
                // Dark creases between the pouches, each pouch a lit belly.
                col.assign(mix(col, col.mul(hang.mul(0.55).add(0.4))
                    .add(u.cloudLit.mul(shade.mul(hang)).mul(skim.mul(1.3).add(0.14)).mul(0.62))
                    .add(u.cloudRim.mul(shade.mul(shade)).mul(hang).mul(skim.add(0.05)).mul(0.16)), field));
            }
            // A second, lower shelf curls under the lit anvil. The variable
            // height casts a shadow on the tier above it. Rain eats its edge.
            const shelfAt = up.sub(0.205).sub(bank.mul(0.058)).sub(curl.mul(0.2))
                .add(lobes.g.sub(0.5).mul(0.105))
                .add(sunward.mul(0.053))
                .sub(u.open.mul(0.23))
                .toVar();
            const shelf = smoothstep(-0.04, 0.035, shelfAt).mul(smoothstep(0.04, 0.25, shelfAt).oneMinus());
            const scud = smoothstep(0.28, 0.74, density.add(roll.r.sub(0.5).mul(0.44))).toVar();
            const crest = tnGauss(shelfAt.div(0.048)).mul(scud).mul(s1.mul(0.7).add(0.15));
            col.assign(mix(
                col,
                mix(u.cloudDark, u.cloudMid, scud).mul(vec3(0.68, 0.91, 1.16)),
                shelf.mul(bank.mul(0.44).add(0.46)),
            ));
            col.addAssign(u.cloudLit.mul(crest).mul(sunlight.add(0.25)).mul(0.75));
            if (tier.detail) {
                // A ragged undercut on the rain side. Follow the lower layer
                // in projection, sampling toward the sun at two scales. The
                // shallower slope catches only a thin rim of transmitted light.
                const bankUV = sheet.mul(vec2(1.55, 1.8)).add(lobes.rg.mul(0.32))
                    .add(roll.bg.mul(0.057)).add(vec2(u.wind.mul(0.0025), 0))
                    .toVar();
                const rough = texture(noise, bankUV.mul(3.2)).toVar();
                const reliefUV = bankUV.add(rough.rg.sub(0.5).mul(0.031)).toVar();
                const undercut = texture(noise, reliefUV).toVar();
                const towards = texture(noise, reliefUV.add(vec2(0.028, -0.035))).r;
                const billow = undercut.r.mul(0.74).add(rough.g.mul(0.2)).add(rough.a.mul(0.06)).toVar();
                const edgeLight = smoothstep(-0.02, 0.3, billow.sub(towards)).toVar();
                const ledge = up.add(curl.mul(0.09)).add(billow.sub(0.5).mul(0.19))
                    .sub(bank.mul(0.055)).sub(lobes.g.mul(0.079))
                    .sub(u.open.mul(0.28))
                    .toVar();
                const fold = smoothstep(0.125, 0.171, ledge).mul(smoothstep(0.22, 0.4, ledge).oneMinus());
                const shadow = mix(u.cloudDark.mul(0.48), u.cloudMid, smoothstep(0.19, 0.79, billow));
                const western = skim.mul(0.6).add(s4.mul(0.47)).add(0.05);
                const velvet = shadow.add(u.cloudLit.mul(edgeLight).mul(western).mul(0.85));
                col.assign(mix(col, velvet, fold.mul(0.86)));
                const lining = tnGauss(ledge.sub(0.14).div(0.023)).mul(edgeLight.mul(0.89).add(0.11));
                col.addAssign(u.cloudRim.mul(lining).mul(western).mul(sunlight.add(0.57)));
                // Fine erosion on the anvil and scattered light at night.
                col.mulAssign(rough.b.sub(0.5).mul(0.35).add(1.0));
                col.addAssign(u.bolt.mul(u.skyLight.z).mul(edgeLight).mul(smoothstep(0.36, 0.65, lobes.g)).mul(0.061));
            }
            col.assign(mix(col, col.mul(vec3(0.58, 1.32, 1.04)), u.fury.mul(0.74).mul(exp(r.div(-1500.0)))));
            // Four lines: a ring of light runs out through the base from the storm's heart.
            const front = r.sub(u.pulse.x).add(curl.mul(116.0)).div(u.pulse.z).toVar();
            const ring = tnGauss(front).add(tnGauss(front.add(1.55).mul(2.4)).mul(0.45)).mul(u.pulse.y);
            col.addAssign(u.pulseRgb.mul(ring).mul(scud.mul(1.6).add(0.28)));
            // A wound-up storm: the colours the funnel holds burn in the deck round its heart,
            // brightest in the thick lobes (nothing at rest: the charge is zero).
            col.addAssign(u.charge.mul(exp(r.div(-1100.0))).mul(dens.mul(0.9).add(0.15)));
            // Light from inside.
            for (let i = 0; i < FLASHES; i += 1) {
                const f = u.flashes.element(i);
                const lit = exp(length(p.sub(f.xy)).div(max(f.w, 1.0)).negate()).mul(f.z);
                col.addAssign(u.bolt.mul(lit).mul(dens.mul(0.4).add(0.05)));
            }
            const fogged = exp(reach.div(u.squall.mul(-4200.0).add(7000.0)).negate()).oneMinus();
            col.assign(mix(col, mix(u.cloudMid, u.haze, s4.mul(0.65)), fogged.mul(0.65)));
            sky.assign(mix(sky, col, cover));
        });

        // Shelter belts on the horizon, two lines of them. A single row of smoothed bumps read as a
        // row of identical tents: each belt is now trees, rounded crowns of their own heights in
        // stretches broken by open fields, the far one lower, fainter and lost in the haze.
        const px = u.pixelAngle.mul(1.2).max(0.0004).toVar();
        const hash = (k) => {
            const z = k.add(4096.0).mul(0.1031).fract();
            const p = z.mul(z.add(33.33));
            return p.mul(p.add(p)).fract();
        };
        const beltLine = (count, seedShift, base, tall, stretch) => {
            // Two sets of crowns of different spacing, merged: trees of many widths overlapping.
            const tree = (n, shift) => {
                const x = ua.mul(n).add(shift).toVar();
                const k = x.floor();
                const f = x.fract().mul(2.0).sub(1.0);
                const crown = float(1.0).sub(f.mul(f)).max(0.0).sqrt();
                // Most are broad crowns, a few tall poplars, some missing.
                const kind = hash(k.add(71.0));
                const height = hash(k).mul(0.55).add(0.45)
                    .mul(mix(float(1.0), float(1.8), step(0.9, kind)))
                    .mul(step(0.12, kind));
                return crown.mul(height);
            };
            const crowns = max(tree(count, float(seedShift)), tree(count.mul(1.73), float(seedShift + 0.41)).mul(0.85));
            // Twigs and leaves along the top edge.
            const ragged = texture(noise, vec2(ua.mul(count.mul(0.9)), 0.61)).level(0.0).a.sub(0.5).mul(0.35);
            const present = smoothstep(0.34, 0.5, texture(noise, vec2(ua.mul(stretch).add(seedShift), 0.37)).level(0.0).r);
            return crowns.add(ragged.mul(crowns.min(1.0))).mul(tall).add(base).mul(present);
        };
        If(d.y.lessThan(0.05), () => {
            const ridge = texture(noise, vec2(ua.mul(8.0), 0.53)).level(1).r;
            const hills = ridge.mul(0.02).add(0.002);
            const farCrest = beltLine(float(1650.0), 0.31, 0.0018, 0.0065, 9.0).add(hills);
            const farTrees = smoothstep(farCrest.sub(px), farCrest, d.y).oneMinus().mul(step(0.0002, farCrest));
            const distanceTint = mix(u.cloudMid, u.haze, s2.mul(0.68));
            sky.assign(mix(sky, distanceTint.add(u.sun.mul(s64).mul(0.52)), farTrees.mul(0.72)));
            const nearCrest = beltLine(float(780.0), 0.77, 0.004, 0.0145, 6.0).add(hills.mul(0.32));
            const nearTrees = smoothstep(nearCrest.sub(px), nearCrest, d.y).oneMinus().mul(step(0.0002, nearCrest));
            sky.assign(mix(sky, distanceTint.mul(0.32).add(u.cloudDark).add(u.sun.mul(s64).mul(0.14)), nearTrees));
            // A scatter of warm yard lights between trees, revealed at blue hour.
            const lots = ua.mul(870.0).add(0.31).toVar();
            const yard = hash(lots.floor().add(829.0)).toVar();
            const lamp = vec2(lots.fract().sub(0.5).mul(TAU / 870), d.y.sub(0.0031).sub(yard.mul(0.0015)));
            const glow = exp(dot(lamp, lamp).div(px.mul(px)).mul(-1.6));
            sky.addAssign(vec3(1.0, 0.44, 0.11).mul(glow).mul(smoothstep(0.89, 0.99, yard))
                .mul(nearTrees)
                .mul(u.skyLight.z)
                .mul(2.8));
        });

        // Shafts of sun under the deck, fanned out from the disc.
        const sr = normalize(vec3(u.sunDir.z.negate(), 0.0, u.sunDir.x));
        const su = sr.cross(u.sunDir);
        const fan = atan(dot(d, su), dot(d, sr)).div(TAU).toVar();
        // Broad shafts with a few fine ones in them, strongest low over the field and gone high
        // under the deck (a fan of thin spokes across the whole frame read as a lens filter).
        const rn = texture(noise, vec2(fan.mul(5.0), u.wind.mul(0.004))).level(1.0).r
            .mul(0.72)
            .add(texture(noise, vec2(fan.mul(19.0), u.wind.mul(0.0023).add(0.7))).level(0.0).g.mul(0.28));
        const rays = smoothstep(0.39, 0.86, rn).mul(s2).mul(smoothstep(0.016, 0.16, sunDist))
            .mul(exp(up.mul(-3.9)))
            .mul(u.rays)
            .mul(sunlight.mul(0.84).add(0.16));
        sky.addAssign(u.sun.mul(rays).mul(1.18));
        // A perfect clear opens the ice halo, with warmer parhelia to each side.
        If(u.open.greaterThan(0.001), () => {
            const ice = sunDist.sub(0.375).add(high.b.sub(0.5).mul(0.003)).toVar();
            const prismatic = vec3(
                tnGauss(ice.div(0.013)),
                tnGauss(ice.sub(0.012).div(0.019)),
                tnGauss(ice.sub(0.025).div(0.022)),
            );
            const halo = prismatic.mul(0.62).add(u.cloudRim.mul(tnGauss(ice.div(0.053))).mul(0.52));
            const dog = tnGauss(up.sub(u.sunDir.y).div(0.039)).mul(2.8).add(0.74);
            sky.addAssign(halo.mul(dog).mul(u.open).mul(high.r.add(0.55)));
        });
        sky.mulAssign(mix(vec3(1), vec3(0.36, 0.47, 0.66), u.skyLight.w));

        return vec4(sky, 1.0);
    })();

    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 30;
    mesh.name = 'tornado-sky';

    return {
        object: mesh,
        update(camera) {
            mesh.position.copy(camera.position);
        },
        dispose() {
            geometry.dispose();
            material.dispose();
        },
    };
}
