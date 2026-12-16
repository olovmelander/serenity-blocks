/**
 * Solar Eclipse — the dome: the air at totality, the planets and stars it lets out, the black
 * sun (solar-eclipse-sun.js), the far shore, and the salt mirror that gives it all back.
 *
 * One dome round the lens; every pixel reads the scene in its own direction, so nothing is
 * marched and nothing is drawn twice. Below the horizon the water (solar-eclipse-mirror.js)
 * turns the direction over: the pixel then draws the sky the mirror sends the eye on to, and the
 * water's own light on top. Composited back to front:
 *
 *   the air      the dark of the shadow overhead, the band of light low all round (the sky
 *                beyond the moon's shadow is still in sunlight) and its bright rim at the horizon
 *   the points   the planets that come out at totality, and the faint stars a long exposure
 *                (a chain) brings out
 *   the sun      behind the moon: corona, prominences, chromosphere; the moon over them; in front
 *                of it the bead necklace and the diamond's glare
 *   the clouds   a broken deck low over the far shore: dark where the moon's shadow covers it,
 *                burning where it reaches out into the sunlight beyond
 *   the shore    six crest lines standing on the horizon, farthest first: each darker than the
 *                air behind it, mist banked along its foot, its crest rimmed by the light behind;
 *                the farthest range stands outside the shadow and glows, the volcano stands
 *                over the water on the right
 *   the water    Fresnel over the salt's floor, the salt under the film, the crust's dry ridges
 *                catching the light of the horizon, the diamond's glitter path
 */
import * as THREE from 'three/webgpu';
import {
    Fn,
    If,
    abs,
    asin,
    atan,
    cameraPosition,
    clamp,
    cos,
    dot,
    exp,
    float,
    floor,
    fract,
    log2,
    max,
    mix,
    normalize,
    positionWorld,
    pow,
    select,
    sin,
    smoothstep,
    texture,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';
import {
    BRIGHT_POINTS, DEG, RANGES, RIDGE_SPAN, UMBRA,
} from './solar-eclipse-core.js';
import {
    crestU, noiseAt, seGauss, seHash21, seLuma, sized, sunPlane,
} from './solar-eclipse-tsl.js';
import { drawSun } from './solar-eclipse-sun.js';
import { drawClouds } from './solar-eclipse-clouds.js';
import { bandsAt, glintAt, waterAt } from './solar-eclipse-mirror.js';

/** Per range, in RANGES order (farthest first): how much air stands between it and the lens. */
const AERIAL = Object.freeze([0.63, 0.32, 0.13, 0.079, 0.03, 0.006]);
/** The mist along each range's foot: (how far up it reaches in radians, how thick). */
const MIST = Object.freeze([[0.003, 0.3], [0.004, 0.34], [0.006, 0.3], [0.006, 0.26], [0.004, 0.2], [0.003, 0.1]]);
/** The light behind each crest, a thin rim. */
const RIM = Object.freeze([1.0, 0.6, 0.42, 0.24, 0.12, 0.05]);

/** A bright point's colour from its temperature: 0 ember … 0.5 white … 1 blue. */
const pointColour = (temp) => {
    const warm = [1.0, 0.72, 0.46];
    const white = [1.0, 0.97, 0.93];
    const blue = [0.7, 0.82, 1.0];
    const k = temp < 0.5 ? temp / 0.5 : (temp - 0.5) / 0.5;
    const a = temp < 0.5 ? warm : white;
    const b = temp < 0.5 ? white : blue;
    return vec3(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k);
};

export function createSky({
    u, noise, relief, ranges, tier,
}) {
    const geometry = new THREE.SphereGeometry(6000, 32, 16);
    const material = new THREE.MeshBasicNodeMaterial({
        side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    });

    const env = {
        u, noise, relief, tier,
    };

    material.fragmentNode = Fn(() => {
        const view = normalize(positionWorld.sub(cameraPosition)).toVar();

        // ── The water: below the horizon, the sky the mirror sends the eye on to ──
        const d = view.toVar();
        const wet = float(0.0).toVar();
        const mirror = float(1.0).toVar();
        const salt = float(0.0).toVar();
        const glint = float(0.0).toVar();
        const wakes = float(0.0).toVar();
        const rings = float(0.0).toVar();
        const banded = float(1.0).toVar();
        If(view.y.lessThan(0.0), () => {
            const w = waterAt(env, view);
            d.assign(w.look);
            wet.assign(1.0);
            mirror.assign(w.mirror);
            // Where the water gives the sun back the crust lies sunk under the film: its ridges
            // never draw veins across the black sun's reflection.
            const sunk = smoothstep(0.986, 0.9975, dot(w.look, u.sunDir));
            salt.assign(w.salt.mul(float(1.0).sub(sunk.mul(0.9))));
            wakes.assign(w.wakes);
            rings.assign(w.rings);
            If(u.bands.greaterThan(0.001), () => {
                banded.assign(bandsAt(env, w.g, w.foot));
                // A double leaves two sunlit crests between the shadow bands.
                const front = sin(w.g.y.mul(1.32).add(w.g.x.mul(0.15)).sub(u.time.mul(3.2)));
                const crest = seGauss(front.mul(3.0)).mul(float(1).sub(smoothstep(0.08, 0.4, w.foot)));
                rings.addAssign(crest.mul(u.contact.z).mul(0.084));
            });
            If(u.glint.w.greaterThan(0.001), () => {
                glint.assign(glintAt(env, view, w.n, w.g, w.foot));
            });
        });

        const alt = asin(clamp(d.y, -1.0, 1.0)).toVar();
        const az = atan(d.x, d.z.negate()).toVar();
        const up = max(alt, 0.0);

        // ── The air at totality ──
        // The lens does not stand in the middle of the moon's shadow: toward its nearest edge the
        // band of light burns brighter and climbs higher, and under the sun the air is darkest.
        const side = cos(az.sub(u.umbraAz)).toVar();
        const fire = seGauss(az.sub(u.twilight.x).div(u.twilight.z)).mul(u.twilight.y).toVar();
        const bright = side.mul(UMBRA.lean).add(0.78).add(fire.mul(0.48)).toVar();
        const tall = side.mul(0.3).add(1.0).toVar();
        const sky = mix(u.mid, u.zenith, smoothstep(0.094, 0.302, up)).toVar();
        const bandH = u.bandHeight.mul(tall).mul(0.79).toVar();
        const glowH = u.glowHeight.mul(tall).mul(0.83).toVar();
        // The daylight here: the diamond's (all the sky at once), and the light a sweeping shadow
        // still holds ahead of its front (a perfect clear, the run's end coming back): the moon's
        // shadow rushes in from the west (left), so the right of the sky stays lit a moment
        // longer, and its edge is a darker curtain on the air. (u.sweep: front's bearing, its
        // softness, the daylight ahead of it, the curtain's depth.)
        const ahead = smoothstep(u.sweep.x.sub(u.sweep.y), u.sweep.x.add(u.sweep.y), az);
        const day = max(u.daylight, u.sweep.z.mul(ahead)).toVar();
        const curtain = seGauss(az.sub(u.sweep.x).add(u.sweep.y).div(u.sweep.y.mul(1.4))).mul(u.sweep.w).toVar();
        // A level-up's pulse of light running round the horizon from the shadow's bright side
        // (u.pulse: start, strength, the bearing it leaves from).
        const pAge = u.time.sub(u.pulse.x);
        const pulse = float(0.0).toVar();
        If(u.pulse.y.greaterThan(0.001).and(pAge.greaterThan(0.0)).and(pAge.lessThan(4.5)), () => {
            const front = u.pulse.z.sub(pAge.mul(0.44));
            const across = az.sub(front).div(pAge.mul(0.045).add(0.113));
            pulse.assign(seGauss(across).mul(smoothstep(0.0, 0.3, pAge)).mul(exp(pAge.div(-1.7))).mul(u.pulse.y));
        });
        // The band all round; toward the shadow's near edge its rim burns yellow (the sunlight
        // just beyond it), away from it a deeper red.
        const lift = bright.mul(pulse.mul(1.6).add(1.0)).toVar();
        // Keep the high air cool. Only a narrow, moving sector of the horizon
        // is white hot. The rest falls through vermilion and carmine.
        const rimFire = seGauss(up.sub(0.011).div(glowH.mul(0.74))).mul(fire);
        sky.addAssign(vec3(1.0, 0.62, 0.24).mul(rimFire.mul(0.56)));
        const afterglow = exp(up.div(bandH.mul(pulse.mul(0.6).add(1.0))).negate());
        sky.addAssign(u.horizon.mul(afterglow).mul(lift).mul(1.6)
            .mul(float(1.0).sub(smoothstep(0.105, 0.22, up))));
        const sunward = smoothstep(0.15, 1.0, side);
        const tint = mix(vec3(1.2, 0.48, 0.49), vec3(1.0, 1.18, 1.38), sunward.mul(0.65).add(fire.mul(0.35)));
        sky.addAssign(u.glow.mul(tint).mul(exp(up.div(glowH).negate())).mul(lift));
        // The belt of paler light where the band gives way to the dark.
        // It stands above where the band has faded, so the two never overlap into grey.
        const belt = up.sub(bandH.mul(1.84)).div(bandH.mul(0.92));
        sky.addAssign(u.belt.mul(seGauss(belt)).mul(bright.mul(0.84).add(0.52)));
        // The moment the diamond burns, daylight floods back into the air.
        sky.addAssign(mix(u.horizon.mul(1.6), vec3(0.09, 0.13, 0.22), smoothstep(0.0, 0.3, up)).mul(day));
        // At third contact a rising crescent warms the air from the left.
        const firstLight = seGauss(az.add(0.27).div(0.34)).mul(seGauss(up.div(0.23)));
        sky.addAssign(vec3(0.56, 0.235, 0.085).mul(firstLight).mul(u.contact.y));
        sky.mulAssign(float(1.0).sub(curtain.mul(0.62)));
        // A cool boundary between the returning shadow and the last sunlit air.
        sky.addAssign(vec3(0.008, 0.026, 0.079).mul(curtain).mul(smoothstep(0.0, 0.28, up)));

        // Light on ice crystals above the far shore. A level sends a single
        // bright front through it. A perfect clear reveals the full avenue,
        // standing in the dark after the diamond and mirrored down to the salt.
        If(u.contact.x.add(pulse).greaterThan(0.004), () => {
            const field = az.mul(24).add(0.33).toVar();
            const ix = floor(field);
            const seed = seHash21(vec2(ix.add(71.0), 0.78)).toVar();
            const gap = seHash21(vec2(ix.mul(1.47), 3.8)).toVar();
            const offset = fract(field).sub(0.5).add(seed.sub(0.5).mul(0.54));
            const width = gap.mul(0.038).add(0.017);
            const line = seGauss(offset.div(width)).add(seGauss(offset.div(width.mul(3.2))).mul(0.35));
            const high = gap.mul(0.18).add(0.03);
            const veil = seGauss(up.sub(0.021).div(high));
            const shaft = noiseAt(noise, vec2(ix.mul(0.18), up.mul(2.4).sub(u.cloudClock.mul(0.055))), 1.0).g;
            const lit = line.mul(veil).mul(shaft.add(0.22)).mul(smoothstep(0.26, 0.91, seed))
                .mul(float(1).sub(smoothstep(0.33, 0.5, abs(fract(field).sub(0.5)))));
            const colour = mix(vec3(1, 0.29, 0.19), vec3(0.28, 0.75, 1.0), smoothstep(0.04, 0.24, up));
            sky.addAssign(colour.mul(lit).mul(u.contact.x.mul(0.6).add(pulse.mul(0.63))));
        });

        const plane = sunPlane(u, d).toVar();

        // ── The planets, placed off the sun ──
        const pointLight = vec3(0.0).toVar();
        const spot = sized(u, 1.15, 0.9).div(u.sunTan);
        BRIGHT_POINTS.forEach(([x, y, power, temp], index) => {
            const at = vec2(Math.tan(x * DEG), Math.tan(y * DEG)).div(u.sunTan);
            const dd = plane.xy.sub(at).div(spot);
            const twinkle = sin(u.time.mul(1.7 + index * 0.37).add(index * 2.1)).mul(0.08).add(0.92);
            const rr = dd.dot(dd);
            const shine = exp(rr.negate()).add(exp(rr.mul(-0.049)).mul(0.045)).mul(power).mul(twinkle);
            pointLight.addAssign(pointColour(temp).mul(shine));
        });
        const night = float(1.0).sub(day).toVar();
        sky.addAssign(pointLight.mul(u.starPower).mul(u.exposure.mul(0.5).add(0.55)).mul(0.6).mul(night));

        // A windblown stripe of the Milky Way and small cold stars that are
        // always there. As the eye adapts, reveal fainter suns continuously.
        if (tier.stars) {
            If(alt.greaterThan(0.072), () => {
                const dark = float(1.0).sub(smoothstep(0.02, 0.124, seLuma(sky)))
                    .mul(smoothstep(0.072, 0.17, alt)).mul(night)
                    .toVar();
                const vault = d.xy.div(max(d.z.negate(), 0.3)).toVar();
                const across = vault.y.add(vault.x.mul(0.38)).sub(0.348).toVar();
                if (tier.flow) {
                    const path = vec2(vault.x.mul(1.45), across.mul(3.1)).toVar();
                    const gas = noiseAt(noise, path, 0.8).toVar();
                    const dust = noiseAt(noise, path.mul(2.4).add(gas.rg.mul(0.16)), 1.3).g;
                    const lane = seGauss(across.add(gas.r.sub(0.5).mul(0.062)).div(0.047));
                    const haze = smoothstep(0.35, 0.81, gas.r.mul(0.56).add(dust.mul(0.44))).mul(lane);
                    sky.addAssign(mix(vec3(0.013, 0.022, 0.056), vec3(0.068, 0.026, 0.048), gas.g)
                        .mul(haze).mul(dark).mul(u.twilight.w.add(u.exposure.mul(0.86))));
                }
                const cell = 0.012;
                const g = vault.div(cell).add(148.0);
                const id = floor(g);
                const at = fract(g).sub(0.5);
                const place = vec2(seHash21(id.add(3.1)), seHash21(id.add(9.7))).sub(0.5).mul(0.67);
                const away = at.sub(place).mul(cell);
                const rad = sized(u, 0.78, 0.62);
                const h = seHash21(id.add(41.3)).toVar();
                const rr = away.dot(away).div(rad.mul(rad)).toVar();
                const scintillation = sin(u.time.mul(1.55).add(h.mul(90.0)).add(id.x)).mul(0.16).add(0.84);
                const mag = pow(h, 11.0).mul(0.23).add(pow(h, 4.0).mul(u.exposure.mul(0.34)));
                const shine = exp(rr.negate()).add(exp(rr.mul(-0.14)).mul(0.04))
                    .mul(mag).mul(scintillation)
                    .mul(u.starPower)
                    .mul(dark)
                    .mul(float(1.0).sub(wet.mul(0.76)));
                const temp = seHash21(id.add(19.2));
                sky.addAssign(mix(vec3(1.0, 0.73, 0.5), vec3(0.47, 0.78, 1.0), temp).mul(shine));
            });
        }

        // ── The black sun ──
        const behind = vec3(0.0).toVar();
        const front = vec3(0.0).toVar();
        const cover = float(0.0).toVar();
        const face = vec3(0.0).toVar();
        const spikes = vec3(0.0).toVar();
        If(plane.z.greaterThan(0.2), () => {
            drawSun({ u, noise, tier }, plane.xy, {
                behind, cover, face, front, spikes,
            });
        });
        sky.addAssign(behind);
        sky.assign(mix(sky, face, cover));

        // ── The clouds (solar-eclipse-clouds.js): the weather's towers beyond the shadow, the
        // altocumulus deck, the low strata over the far shore and the cap on the volcano ──
        drawClouds(env, {
            d, alt, az, side, plane, sky, day,
        });

        // ── The ranges, farthest first ──
        const top = RANGES.reduce((m, r) => Math.max(m, r.base + r.amp * 1.4, r.cone ? r.cone.peak : -1), -1);
        If(alt.lessThan(top + 0.004), () => {
            const uu = crestU(az, RIDGE_SPAN);
            const row0 = texture(ranges, vec2(uu, 0.25)).level(0);
            const row1 = texture(ranges, vec2(uu, 0.75)).level(0);
            const crests = [row0.x, row0.y, row0.z, row0.w, row1.x, row1.y];
            const fuzz = u.texel.mul(0.75);
            // The air between the lens and the far ranges: the band's light scattered in it, with
            // a little of the belt's cooler light, so far ranges pale into the band rather than
            // turn a flat brown.
            const farAir = mix(u.haze.mul(0.7).add(u.horizon.mul(0.7)), u.belt.mul(1.2), 0.35)
                .add(u.glow.mul(fire.mul(0.15).add(0.045)))
                .toVar();
            const daylit = day.mul(0.6);
            for (let k = 0; k < RANGES.length; k += 1) {
                const below = crests[k].sub(alt);
                const inside = smoothstep(fuzz.negate(), fuzz, below);
                const body = mix(u.ridge, farAir, AERIAL[k]).toVar();
                // The near ranges stand under the dark of the shadow: a little of its blue.
                body.addAssign(u.mid.mul((k / (RANGES.length - 1)) * 0.26));
                // Mist rising from its foot, banked where the valleys hold it.
                const [reach, thick] = MIST[k];
                let banks = float(1.0);
                if (tier.mist) {
                    // Banks that roll along the valley and thin as they climb.
                    const roll = u.time.mul(0.002 * (k + 1));
                    const bankAt = vec2(az.mul(3.1 + k * 0.9).add(roll), below.mul(26.0).add(k * 0.17));
                    banks = noiseAt(noise, bankAt, 1.5).r
                        .mul(1.5).add(0.25);
                }
                const mistColour = mix(u.haze, u.mid.mul(1.32).add(u.haze.mul(0.16)), k / (RANGES.length - 1));
                const thins = float(1.0).sub(smoothstep(reach, reach * 4.0, below).mul(0.6));
                body.addAssign(mistColour.mul(smoothstep(0.0, reach, below).mul(thick).mul(banks)).mul(thins));
                // The light behind its crest, a thin rim.
                const rimWidth = u.texel.mul(1.1).add(0.0002 + k * 0.0001);
                // Bounded before it is masked: far above the crest the exponent would overflow, and
                // mix(sky, Inf, 0) is NaN.
                const rim = exp(max(below, 0.0).div(rimWidth).negate());
                // Only against bright sky: a near range standing in front of the volcano has no
                // light behind its crest there.
                const backlit = smoothstep(0.012, 0.09, seLuma(sky));
                body.addAssign(u.alpen.mul(u.alpenPower).mul(rim).mul(backlit).mul(RIM[k] * 0.32));
                if (k === 0) {
                    // The sunlit range: its snow catches the light outside the shadow, brightest
                    // on the faces that turn toward it, cut by couloirs.
                    const slope = row1.z;
                    const facing = smoothstep(-0.8, 0.8, slope.negate()).mul(0.6).add(0.4);
                    let snow = float(0.75);
                    if (tier.faces) {
                        const couloir = noiseAt(noise, vec2(az.mul(11.0), below.mul(70.0).add(0.3)), 0.5).b;
                        snow = smoothstep(0.4, 0.78, couloir).mul(0.7).add(0.25);
                    }
                    const band = smoothstep(0.0, 0.002, below).mul(exp(max(below, 0.0).div(-0.01)));
                    body.addAssign(u.alpen.mul(u.alpenPower).mul(facing).mul(snow).mul(band)
                        .mul(0.14));
                }
                if (RANGES[k].cone) {
                    // The volcano, sculpted: gullies fan down its flanks from the summit, the
                    // flank toward the shadow's bright side takes the band's light, snow lies
                    // above a ragged line that lingers down the gullies, and when the shadow draws
                    // back off its summit the sunlight creeps down from the top and the snow burns.
                    const { cone } = RANGES[k];
                    const off = az.sub(cone.az).toVar();
                    const hw = select(
                        off.lessThan(0.0),
                        float(cone.halfWidth * (1 + cone.skew)),
                        float(cone.halfWidth * (1 - cone.skew * 0.5)),
                    );
                    const x = off.div(hw).toVar();
                    const hf = clamp(alt.div(cone.peak), 0.0, 1.2).toVar();
                    const onCone = float(1.0).sub(smoothstep(0.68, 0.98, abs(x)))
                        .mul(smoothstep(-0.01, 0.24, hf)).toVar();
                    If(onCone.greaterThan(0.001), () => {
                        // Across the fan the gullies converge on the summit: their own scale.
                        const narrow = max(float(1.0).sub(hf.mul(0.82)), 0.16).toVar();
                        const fan = x.div(narrow).toVar();
                        const lod = clamp(log2(max(u.texel.mul(256 * 1.2).div(hw.mul(narrow)), 1.0)), 0.0, 5.0);
                        // Foreshortened buttresses. Compare height at two points along
                        // the sun direction so a rib has a warm wall and a blue one.
                        const at = vec2(fan.mul(0.91).add(0.42), hf.mul(0.25).add(0.58)).toVar();
                        const foot = noiseAt(noise, at, lod).toVar();
                        const east = noiseAt(noise, at.add(vec2(0.017, 0.0)), lod).g;
                        const rib = smoothstep(-0.18, 0.18, foot.g.sub(east)).toVar();
                        const flank = smoothstep(-0.24, 0.34, fan.add(foot.r.sub(0.5).mul(0.47)));
                        const facing = clamp(rib.mul(0.72).add(flank.mul(0.65)).sub(0.22), 0.0, 1.0).toVar();
                        const stone = u.ridge.add(u.mid.mul(0.32)).add(u.belt.mul(0.13));
                        const lit = facing.mul(u.summitLit.mul(0.58).add(0.42));
                        const rock = stone.add(u.horizon.mul(lit.mul(0.31))).add(u.mid.mul(foot.b.mul(0.34)));
                        // Wind scour exposes dark rock between the hanging snowfields.
                        const cap = hf.add(foot.g.sub(0.5).mul(0.39)).sub(abs(fan).mul(0.07)).toVar();
                        if (tier.faces) {
                            const cuts = noiseAt(noise, at.mul(2.28).add(foot.rr.mul(0.11)), lod.add(0.4)).b;
                            cap.addAssign(cuts.sub(0.5).mul(0.25).add(foot.b.sub(0.5).mul(0.19)));
                        }
                        const snow = smoothstep(0.565, 0.64, cap).toVar();
                        const shade = vec3(0.048, 0.069, 0.14).add(u.belt.mul(0.68)).mul(foot.g.add(0.6));
                        const line = float(1.0).sub(u.summitLit.mul(0.4));
                        const dawn = max(
                            smoothstep(line.sub(0.09), line.add(0.04), hf).mul(u.summitLit),
                            clamp(pulse.add(day), 0, 1),
                        );
                        const hot = mix(
                            u.horizon.mul(0.95).add(vec3(0.21, 0.098, 0.094)),
                            u.alpen.mul(u.alpenPower).add(vec3(0.18, 0.21, 0.24)),
                            dawn,
                        );
                        const ice = mix(shade, hot, facing.mul(facing).mul(0.94));
                        const faceLight = mix(rock, ice, snow);
                        const haze = exp(hf.mul(-6.0)).mul(0.74);
                        body.assign(mix(body, faceLight.add(farAir.mul(haze.mul(0.36))), onCone));
                    });
                }
                body.addAssign(u.haze.mul(daylit).mul(AERIAL[k] + 0.25));
                sky.assign(mix(sky, body, inside));
            }
        });

        // Glare sits on the lens, in front of everything; the starburst is the lens's own, so
        // the mirror never shows it.
        sky.addAssign(front);
        sky.addAssign(spikes.mul(float(1.0).sub(wet)));

        // ── The water's own light ──
        If(wet.greaterThan(0.5), () => {
            // The light the salt gathers from the whole sky: the dark overhead, the band all
            // round, a little of the glow; daylight when the diamond burns.
            const ambient = u.mid.mul(1.4)
                .add(u.horizon.mul(0.42))
                .add(u.belt.mul(0.3))
                .add(u.glow.mul(0.025))
                .add(u.haze.mul(day.mul(1.4)))
                .mul(banded);
            const film = ambient.mul(float(1.0).sub(mirror)).mul(0.22);
            sky.assign(sky.mul(mirror).add(film));
            const crust = mix(ambient, u.coronaOut.mul(0.22).add(u.belt), 0.48);
            sky.assign(mix(sky, crust, salt));
            sky.addAssign(vec3(0.96, 0.56, 0.33).mul(wakes.mul(0.19)));
            const cool = max(u.exposure, smoothstep(0.03, 0.63, u.twist));
            const rim = mix(vec3(1, 0.51, 0.18), vec3(0.32, 0.83, 1), cool);
            sky.addAssign(rim.mul(rings).mul(mirror).mul(u.contact.w));
            // Shadow bands ripple over the whole flat, film and salt alike: soft bars of light
            // and dark racing across it (a factor about 1, so they are a breath, never a strobe).
            sky.mulAssign(mix(float(1.0), banded, 0.55));
            sky.addAssign(vec3(1.0, 0.93, 0.8).mul(glint).mul(float(1.0).sub(salt)));
            // A breath of mist lies on the far water, lit by the band of light all round.
            const lying = exp(view.y.div(0.011)).mul(0.55).add(exp(view.y.div(0.003)).mul(0.45));
            const mist = mix(u.haze, u.glow, 0.3).mul(bright).mul(0.32);
            sky.assign(mix(sky, sky.add(mist), lying));
        });
        return vec4(sky, 1.0);
    })();

    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 10;
    mesh.name = 'solar-eclipse-sky';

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
