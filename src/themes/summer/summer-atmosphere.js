/**
 * Summer — sky and air.
 *
 * The sky of a summer's eve, seen low: the game looks out over the lake, so what the frame holds
 * is the band from the hills to about twenty-five degrees up, and that is where the clouds are
 * drawn. Two rows of cumulus stand on flat bases over the far shore and above it, seen from the
 * side and lit by the low sun behind them (a dark body, a burning rim); streaks of a high deck
 * and a veil of cirrus cross above; a mackerel field takes over when the air stands still; in
 * the white night noctilucent clouds glow over the place where the sun rests; and when the game
 * earns it the sun throws a fan of rays across all of it. The weather (summer-weather.js) says
 * how much of each there is, the hour of the night (summer-hours.js) what colour it is.
 *
 * Under the sky: the thin mist that lies on still water, pollen that only shows where the sun
 * reaches it, and the rain of a sun shower, every drop lit from behind. All of it reads the
 * shared light rig, so the far shore dissolves into exactly the colour that is behind it.
 */
import * as THREE from 'three/webgpu';
import {
    atan, cameraPosition, cos, cross, dot, exp, float, fract, instancedBufferAttribute, length, mix, normalize,
    positionGeometry, positionLocal, positionWorld, pow, saturate, sin, smoothstep, texture, uv, vec2, vec3, vec4,
} from 'three/tsl';
import { SUMMER_VIEWS, summerEye } from './summer-composition.js';
import { summerGroundHeight } from './summer-terrain.js';

const TAU = Math.PI * 2;
/** Angular radius of the sun's disc: larger than life, as a low sun always seems. */
export const SUMMER_SUN_RADIUS_DEGREES = 1.7;
// z of each mist bank (far to near), its height, and how thick it lies.
const MIST_BANKS = [
    [-262, 34, 0.5], [-196, 24, 0.44], [-140, 17, 0.38], [-96, 12, 0.3], [-58, 8, 0.24],
];
// The cloud bases and heights are tangents of the elevation. A row's scale
// and pace are tiles per radian and tiles per unit of accumulated wind.
const CUMULUS_ROWS = [
    {
        base: 0.094, minHeight: 0.109, reach: 0.315, scale: 0.416, seed: 0.546, pace: 1.15, opacity: 0.94,
    },
    {
        base: 0.287, minHeight: 0.064, reach: 0.212, scale: 0.303, seed: 1.010, pace: 1.62, opacity: 0.93,
    },
];
/** How tall the box of falling rain is, metres, and how far in front of the eye it reaches. */
const RAIN_HEIGHT = 13;
const RAIN_DEPTH = 46;

export class SummerAtmosphere {
    constructor({
        light, tier, rng = Math.random, cumulusMap = null,
    }) {
        this.cumulusMap = cumulusMap;
        this.light = light;
        this.tier = tier;
        this.rng = rng;
        this.group = new THREE.Group();
        this.group.name = 'SummerAir';
        this.owned = [];
        // The rain is drawn (at no strength) for the first frames, and for as long as the theme
        // builds hidden behind another, so its pipeline exists before the first shower.
        this.warmFrames = 4;
        this.warming = false;
    }

    own(resource) {
        this.owned.push(resource);
        return resource;
    }

    build() {
        this.buildSky();
        this.buildMist();
        this.buildMotes();
        this.buildRain();
        return this;
    }

    buildSky() {
        const { light, tier, cumulusMap } = this;
        const detail = Number.isFinite(tier.sky) ? tier.sky : 2;
        const material = this.own(new THREE.MeshBasicNodeMaterial({
            side: THREE.BackSide, fog: false, depthWrite: false,
        }));
        material.name = 'SummerSkyDome';
        const direction = normalize(positionWorld.sub(cameraPosition));
        const sunward = saturate(dot(direction, light.uSunDir));
        const flat = normalize(vec2(direction.x, direction.z).add(vec2(0.0001, 0)));
        const sunFlat = normalize(vec2(light.uSunDir.x, light.uSunDir.z));
        const toward = saturate(dot(flat, sunFlat).mul(0.5).add(0.5));
        // The sky as the eye lays it out: azimuth from straight ahead and the tangent of the
        // elevation. The clouds of the low sky are drawn in these, from the side.
        const azimuth = atan(direction.x, direction.z.negate().add(0.00001));
        const elevation = direction.y.div(length(vec2(direction.x, direction.z)).max(0.0001));
        const sunAzimuth = light.uSunSky.x;
        const sunElevation = light.uSunSky.y;
        const drift = light.uCloudDrift;
        const octaves = vec4(0.46, 0.29, 0.16, 0.09);
        // The hour's cloud colours, from the side of the sky away from the sun to the side toward it.
        const shade = mix(light.uCloudShadeAway, light.uCloudShadeToward, pow(toward, 1.3));
        const body = mix(light.uCloudBodyAway, light.uCloudBodyToward, pow(toward, 1.6));
        const gilt = mix(light.uCloudGiltAway, light.uCloudGiltToward, pow(toward, 2.2));
        const back = pow(toward, 5);

        // High ice filaments stretch with the wind. A broken ceiling drifts
        // beneath them, with a warmer, thinner edge facing the sun.
        const plane = vec2(direction.x, direction.z).div(direction.y.max(0).add(0.14));
        const shear = light.noise(plane.mul(vec2(0.105, 0.165)).sub(vec2(drift, 0.59)));
        const bent = plane.add(shear.rg.sub(0.5).mul(vec2(0.5, 0.24)));
        const veil = light.noise(bent.mul(vec2(0.29, 0.51)).sub(vec2(drift.mul(1.7), 0.43)));
        const tuftsAt = bent.mul(vec2(0.91, 1.38)).add(veil.rg.sub(0.5).mul(0.26))
            .sub(vec2(drift.mul(3.2), drift.mul(0.8)));
        const tufts = light.noise(tuftsAt);
        const filaments = light.noise(bent.mul(vec2(0.52, 2.45)).add(tufts.rg.sub(0.5).mul(0.21))
            .sub(vec2(drift.mul(2.4), 0.13)));
        const fibre = dot(filaments, octaves);
        const cirrus = smoothstep(0.39, 0.8, veil.r.mul(0.44).add(fibre.mul(0.56)))
            .mul(smoothstep(0.11, 0.41, direction.y)).mul(light.uSky2.y.mul(0.74));
        const thickness = dot(veil, octaves).mul(0.42).add(dot(tufts, octaves).mul(0.38))
            .add(fibre.mul(0.2))
            .add(shear.b.sub(0.5).mul(0.14));
        const deckLine = float(0.632).sub(light.uSky.w.mul(0.2)).add(light.uBreak.x.mul(0.022));
        const cover = smoothstep(deckLine, deckLine.add(0.135), thickness)
            .mul(smoothstep(0.12, 0.34, direction.y)).mul(light.uSky.w.mul(0.85).add(0.37));
        const coreShade = smoothstep(deckLine.add(0.055), deckLine.add(0.23), thickness);
        const streaks = mix(mix(body, gilt, back.mul(0.46)), shade, coreShade.mul(0.79));

        let sky = light.sky(direction);
        let hidden = float(0);
        // How much of what stands behind the clouds still gets through them: each layer takes its
        // share. The sun is behind them all, so its light is measured by this at the end.
        let clear = float(1);
        // -- noctilucent clouds: the white night's own, over the place where the sun rests ---
        if (detail >= 1) {
            const away = azimuth.sub(sunAzimuth);
            const wisp = light.noise(vec2(azimuth.mul(1.9).add(drift.mul(9)), elevation.mul(7.5))
                .add(veil.rg.sub(0.5).mul(0.22)));
            const ripple = sin(azimuth.mul(74).add(elevation.mul(190)).add(wisp.r.mul(9))).mul(0.5).add(0.5);
            // A delicate thing: thin wisps in a low band, brightest over the sun and gone a
            // quarter of the sky to either side of it.
            const band = smoothstep(0.03, 0.11, elevation).mul(smoothstep(0.16, 0.4, elevation).oneMinus());
            const shining = smoothstep(0.5, 0.78, wisp.g.mul(0.55).add(wisp.b.mul(0.45)))
                .mul(ripple.mul(0.6).add(0.4)).mul(band).mul(exp(away.mul(away).mul(-2.6)))
                .mul(light.uSky2.w);
            sky = sky.add(vec3(0.34, 0.62, 1.05).mul(shining.mul(0.5)));
        }
        sky = mix(sky, mix(light.uCirrusAway, light.uCirrusToward, pow(toward, 2)), cirrus.mul(cover.oneMinus()));
        clear = clear.mul(cirrus.mul(cover.oneMinus()).oneMinus());
        // -- the mackerel field: ripples of high cloud the low sun lights from underneath ----
        if (detail >= 1) {
            // Low, broken rolls of altocumulus close up near the horizon.
            // A second wind pushes the smaller tufts along the rolls.
            const laid = bent.sub(vec2(drift.mul(3.7), drift.mul(0.85)));
            const ripple = sin(laid.x.mul(8).add(laid.y.mul(51)).add(veil.g.mul(3)).add(tufts.r.mul(4.6)));
            const breaks = light.noise(laid.mul(vec2(2.62, 2.18)).add(tufts.rg.sub(0.5).mul(0.27)));
            const cells = dot(tufts, octaves).mul(0.24).add(fibre.mul(0.226))
                .add(dot(breaks, octaves).mul(0.534))
                .add(breaks.b.sub(0.5).mul(0.096))
                .add(ripple.mul(0.086));
            const field = smoothstep(0.12, 0.52, shear.r.mul(0.65).add(veil.r.mul(0.35)));
            const mackerel = smoothstep(0.358, 0.638, cells).mul(field)
                .mul(smoothstep(0.112, 0.258, direction.y)).mul(light.uSky2.x);
            const core = smoothstep(0.47, 0.752, cells).mul(0.86);
            const fleece = mix(mix(body, gilt, back.mul(0.38).add(0.16)), shade.mul(0.77), core);
            sky = mix(sky, fleece, mackerel);
            hidden = hidden.max(mackerel.mul(0.45));
            clear = clear.mul(mackerel.oneMinus());
        }
        sky = mix(sky, streaks.mul(light.uWarmth.mul(0.12).add(1)), cover);
        hidden = hidden.max(cover);
        clear = clear.mul(cover.oneMinus());

        // The two banks share a volume bake. Each texel records how much
        // light reaches the eye from the left, right and zenith, and how
        // much of the sky the droplets obscure. The moving sun selects the
        // illuminated flank. Wind lifts the small curls past the shoulders.
        const bearing = azimuth.sub(sunAzimuth);
        const flank = smoothstep(-0.25, 0.25, bearing);
        const through = exp(bearing.mul(bearing).mul(-8));
        const cool = mix(light.uCloudShadeAway, shade, 0.26);
        const cumulus = (row, amount) => {
            const travel = azimuth.mul(row.scale).sub(drift.mul(row.pace)).add(row.seed);
            const shape = light.noise(vec2(travel.mul(2.1).add(drift.mul(1.42)), row.seed));
            const height = light.uSky.y.mul(row.reach).add(row.minHeight)
                .mul(shape.r.mul(0.48).add(0.77)).mul(through.mul(0.34).oneMinus());
            const up = elevation.sub(row.base).add(shape.g.sub(0.5).mul(0.027)).div(height);
            const lean = up.mul(shape.b.sub(0.5)).mul(0.037);
            const rising = vec2(travel.mul(6.7), up.mul(0.9).sub(drift.mul(3.2)));
            const swell = light.noise(rising).rg.sub(0.5);
            let bend = swell.mul(vec2(0.008, 0.057));
            if (detail >= 2) {
                const eddy = light.noise(rising.mul(3.6).add(swell.mul(0.18)).sub(vec2(0, drift.mul(6))));
                bend = bend.add(eddy.gb.sub(0.5).mul(vec2(0.0028, 0.021)));
            }
            const transport = texture(cumulusMap, vec2(travel.sub(lean), up).add(bend));
            const lightPath = transport.rgb.div(transport.a.max(0.04));
            const direct = mix(lightPath.g, lightPath.r, flank);
            const coverage = saturate(amount.mul(2.24).add(shape.g.sub(0.5).mul(0.5)).sub(0.197));
            const cloud = transport.a.mul(coverage).mul(row.opacity);
            const diffuse = mix(direct, lightPath.b, sunElevation.mul(0.86).add(0.142));
            const core = mix(cool.mul(0.47), body.mul(0.657), smoothstep(0.038, 0.65, diffuse));
            const lit = mix(core, gilt, smoothstep(0.54, 0.98, diffuse));
            const shine = direct.pow2().mul(through.mul(0.2).add(0.038))
                .add(transport.a.oneMinus().mul(direct).mul(through.mul(0.93).add(0.55)));
            const tone = lit.add(gilt.mul(shine)).mul(light.uWarmth.mul(0.12).add(1));
            return { cloud, tone };
        };
        if (cumulusMap) {
            const far = cumulus(CUMULUS_ROWS[0], light.uSky.x);
            sky = mix(sky, far.tone, far.cloud);
            hidden = hidden.max(far.cloud);
            clear = clear.mul(far.cloud.oneMinus());
            if (detail >= 1) {
                const near = cumulus(CUMULUS_ROWS[1], light.uSky.z);
                sky = mix(sky, near.tone, near.cloud);
                hidden = hidden.max(near.cloud);
                clear = clear.mul(near.cloud.oneMinus());
            }
        }

        // -- the sun --------------------------------------------------------------------------
        // A clean disc and a soft glare, behind every cloud that crosses them; and, when the
        // weather or the game calls for it, a fan of rays about it: sampled round a circle, so the
        // fan has no seam, and turning slowly.
        const offset = vec2(azimuth.sub(sunAzimuth), elevation.sub(sunElevation));
        const span = length(offset);
        const spoke = light.noise(offset.div(span.max(0.0001)).mul(0.9)
            .add(vec2(0.37, light.uTime.mul(0.0045))));
        const fan = pow(spoke.g.mul(0.78).add(spoke.b.mul(0.22)), 2.6).mul(3.6)
            .mul(exp(span.mul(-2.3))).mul(smoothstep(0.035, 0.14, span));
        const rays = fan.mul(light.uSky2.z.mul(0.46).add(light.uSunburst.mul(1.9))
            .add(light.uBreak.x.mul(0.147)))
            .mul(hidden.mul(0.55).oneMinus());
        // A corona in the droplets of a sun shower. The inner edge is blue,
        // the outer rim warm. Breaks in the cloud let a fragment show at a time.
        if (detail >= 1) {
            const distance = span.sub(light.uBreak.y.mul(0.024).add(0.104));
            const bands = vec3(distance.sub(0.014), distance, distance.add(0.014));
            const bow = exp(bands.mul(bands).mul(-2800));
            const drops = light.uAir.y.mul(0.75).add(light.uAir.x.mul(0.18));
            sky = sky.add(bow.mul(drops).mul(hidden.mul(0.75).oneMinus()).mul(vec3(0.9, 0.74, 0.56)));
        }
        const radius = Math.cos(THREE.MathUtils.degToRad(SUMMER_SUN_RADIUS_DEGREES));
        const disc = smoothstep(radius - 0.00009, radius + 0.00008, sunward);
        const glare = pow(sunward, 1700).mul(0.65).add(pow(sunward, 260).mul(0.17));
        // The disc is many times brighter than any cloud, so a share of it left over a thick bank
        // reads as a sun in front of the bank. Droplets blur an image faster than they dim it: the
        // disc fades with the square of what gets through, burns on through a thin edge and is
        // gone behind a bank, where a trace of the glare still says where the sun stands.
        const seen = disc.mul(3.4).mul(clear.mul(clear)).add(glare.mul(clear.mul(0.9).add(0.1)));
        material.colorNode = sky.add(light.uSunColor.mul(seen).mul(light.uWarmth.mul(0.25).add(1)))
            .add(light.uSunColor.mul(rays.mul(0.25)));
        const dome = new THREE.Mesh(this.own(new THREE.SphereGeometry(3200, 48, 24)), material);
        dome.name = 'SummerSky';
        // Drawn after the land and the lake (the lake's order is 2), behind them all: the depth
        // test then leaves only the sky that shows to be shaded, in the frame and in the lake's
        // mirror. Drawn first, as it was, every pixel of it was shaded and half of them covered.
        dome.renderOrder = 3;
        dome.frustumCulled = false;
        dome.matrixAutoUpdate = false;
        this.sky = dome;
        this.group.add(dome);
    }

    /** Thin evening mist on the lake; where the sun finds it, it turns to gold. */
    buildMist() {
        const { light } = this;
        const geometry = this.own(new THREE.PlaneGeometry(1, 1));
        geometry.translate(0, 0.5, 0);
        MIST_BANKS.slice(0, this.tier.mist).forEach(([z, height, thickness], index) => {
            const material = this.own(new THREE.MeshBasicNodeMaterial({
                transparent: true, depthWrite: false, fog: false,
            }));
            material.name = `SummerMistBank ${index}`;
            const st = uv();
            const world = positionWorld;
            const scroll = light.uTime.mul(0.004 + index * 0.0012);
            const broad = vec2(world.x.mul(0.006).add(scroll), st.y.mul(0.45).add(index * 0.37));
            const billow = light.noise(broad).r.mul(0.6)
                .add(light.noise(vec2(world.x.mul(0.019).sub(scroll.mul(1.6)), st.y.mul(1.2))).g.mul(0.4));
            // Thickest on the water, gone by the top of the card; no edge at either side.
            const bank = st.y.sub(billow.sub(0.46).mul(0.32)).max(0);
            const band = exp(bank.mul(-4.6)).mul(smoothstep(0.6, 1, st.y).oneMinus());
            const sides = smoothstep(0, 0.12, st.x).mul(smoothstep(0, 0.12, st.x.oneMinus()));
            const sun = light.sunlight({ cloud: false });
            const direction = normalize(world.sub(cameraPosition));
            const sunward = saturate(dot(direction, light.uSunDir));
            material.colorNode = light.uHazeCool.mul(1.2)
                .add(light.uHazeWarm.mul(sun).mul(pow(sunward, 14).mul(1.2).add(0.14)))
                .add(light.uHazeWarm.mul(light.uWarmth).mul(0.1));
            // The weather thickens the banks when mist rises off the water, and fills their gaps.
            const risen = light.uAir.x;
            material.opacityNode = smoothstep(float(0.36).sub(risen.mul(0.2)), 0.84, billow).mul(band).mul(sides)
                .mul(risen.mul(1.5).add(1))
                .mul(thickness * 0.86)
                .min(0.92);
            const mist = new THREE.Mesh(geometry, material);
            mist.position.set(0, -0.05, z);
            mist.scale.set(460 + -z * 3.2, height, 1);
            mist.name = `SummerMistBank ${index}`;
            mist.renderOrder = 10 + index;
            mist.frustumCulled = false;
            mist.updateMatrix();
            mist.matrixAutoUpdate = false;
            this.group.add(mist);
        });
    }

    /** Pollen and midges: invisible in shade, a slow sparkle wherever the sun crosses them. */
    buildMotes() {
        const { light, rng } = this;
        const count = this.tier.motes;
        if (!(count > 0)) return;
        const data = new Float32Array(count * 4);
        for (let i = 0; i < count; i += 1) {
            const z = 13 - rng() ** 1.5 * 46;
            const x = (rng() * 2 - 1) * (7 + (13 - z) * 0.75);
            data.set([x, Math.max(0, summerGroundHeight(x, z)) + 0.25 + rng() ** 1.6 * 7.5, z, rng()], i * 4);
        }
        const mote = instancedBufferAttribute(new THREE.InstancedBufferAttribute(data, 4));
        const material = this.own(new THREE.MeshBasicNodeMaterial({
            transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
        }));
        material.name = 'SummerPollen';
        const t = light.uTime;
        const phase = mote.w.mul(TAU);
        const drift = vec3(
            sin(t.mul(0.23).add(phase)).mul(0.7).add(light.uWindDir.x.mul(light.uGust).mul(1.2)),
            sin(t.mul(0.17).add(phase.mul(2.3))).mul(0.45),
            cos(t.mul(0.19).add(phase.mul(1.7))).mul(0.6),
        );
        // (A glow-worm's light is a little larger than a grain of pollen.)
        // Limit the angular size near the camera. One bright core with a softer
        // halo lets the insects glimmer over shade without turning into white discs.
        const size = mote.w.mul(0.092).add(0.064).mul(light.uSky2.w.max(light.uBreak.z).mul(0.65).add(1))
            .min(length(mote.xyz.sub(cameraPosition)).mul(0.022));
        material.positionNode = positionLocal.mul(size).add(mote.xyz).add(drift);
        const disc = saturate(float(1).sub(length(uv().sub(0.5)).mul(2)));
        const twinkle = sin(t.mul(mote.w.mul(2).add(1.3)).add(phase.mul(7))).mul(0.4).add(0.6);
        // In the white night the specks that drift low over the flowers are something else:
        // glow-worms, each breathing its own green-gold light slowly on and off.
        const night = light.uSky2.w.max(light.uBreak.z);
        const lamp = pow(sin(t.mul(mote.w.mul(0.5).add(0.45)).add(phase.mul(3))).mul(0.5).add(0.5), 3)
            .mul(night).mul(smoothstep(0.3, 0.62, mote.w).oneMinus());
        material.colorNode = mix(
            light.uSunColor.mul(0.62).add(light.uHazeWarm.mul(light.uGlow)),
            vec3(1.4, 1.75, 0.38),
            saturate(lamp.mul(3)),
        );
        const spark = disc.pow2().mul(0.22).add(pow(disc, 8).mul(1.6));
        material.opacityNode = spark.mul(twinkle
            .mul(light.sunlight({ cloud: false }).mul(0.9).add(light.uGlow.mul(0.3))).add(lamp.mul(1.6)));
        const motes = new THREE.InstancedMesh(this.own(new THREE.PlaneGeometry(1, 1)), material, count);
        motes.name = 'SummerPollen';
        // Specks this small do not survive the mirror's half-size, rippled image.
        motes.userData.unmirrored = true;
        motes.renderOrder = 30;
        motes.frustumCulled = false;
        motes.matrixAutoUpdate = false;
        this.motes = motes;
        this.group.add(motes);
    }

    /**
     * The rain of a sun shower: fine streaks falling through the air in front of the eye, each a
     * sliver that the sun behind it lights like a thread of glass. They are a box of drops that
     * fall and come round; the weather says how many of them show (none at all, most of the time:
     * the mesh is hidden then, not merely transparent).
     */
    buildRain() {
        const { light, rng } = this;
        const count = Math.round((this.tier.motes || 0) * 1.7);
        if (!(count > 0)) return;
        const [eyeX, , eyeZ] = summerEye(SUMMER_VIEWS.landscape);
        const data = new Float32Array(count * 4);
        for (let i = 0; i < count; i += 1) {
            const depth = 2.5 + rng() ** 1.4 * RAIN_DEPTH;
            const side = (rng() * 2 - 1) * (2.5 + depth * 0.62);
            data.set([eyeX + side, rng(), eyeZ - depth, rng()], i * 4);
        }
        const drop = instancedBufferAttribute(new THREE.InstancedBufferAttribute(data, 4)); // x, phase, z, seed
        const material = this.own(new THREE.MeshBasicNodeMaterial({
            transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
        }));
        material.name = 'SummerRain';
        const t = light.uTime;
        // Each drop falls the height of the box in a little over a second and comes round.
        const fall = fract(t.mul(drop.w.mul(0.16).add(0.74)).add(drop.y)).oneMinus();
        const slant = vec3(light.uWindDir.x, 0, light.uWindDir.z).mul(light.uWind.mul(0.34).add(0.04));
        const down = normalize(vec3(0, -1, 0).add(slant));
        const head = vec3(drop.x, fall.mul(RAIN_HEIGHT), drop.z).add(slant.mul(fall.mul(RAIN_HEIGHT).negate()));
        const toEye = cameraPosition.sub(head);
        const range = length(toEye);
        const side = normalize(cross(down, toEye));
        // A streak keeps about a pixel of width however far off it falls.
        const width = range.mul(0.0011).add(0.004);
        const long = drop.w.mul(0.3).add(0.42);
        material.positionNode = head.add(side.mul(positionGeometry.x.mul(width)))
            .add(down.mul(positionGeometry.y.mul(long)));
        const st = uv();
        const view = toEye.div(range.max(0.001)).negate();
        const against = pow(saturate(dot(view, light.uSunDir)), 5);
        // Only a share of the drops fall in a light shower; all of them at its height.
        const falling = smoothstep(drop.w, drop.w.add(0.2), light.uAir.y.mul(1.2));
        const thread = saturate(float(1).sub(st.x.sub(0.5).abs().mul(2))).mul(sin(st.y.mul(Math.PI)));
        material.colorNode = light.uSunColor.mul(against.mul(1.5).add(0.1)).add(light.uSkyLight.mul(0.5));
        material.opacityNode = thread.mul(falling).mul(smoothstep(1.2, 4, range)).mul(0.5);
        const rain = new THREE.InstancedMesh(this.own(new THREE.PlaneGeometry(1, 1)), material, count);
        rain.name = 'SummerRain';
        rain.userData.unmirrored = true;
        rain.renderOrder = 34;
        rain.frustumCulled = false;
        rain.matrixAutoUpdate = false;
        rain.visible = false;
        this.rain = rain;
        this.group.add(rain);
    }

    /** One frame: the rain is in the scene only while it falls (or while its pipeline is warmed). */
    update() {
        if (this.warmFrames > 0) this.warmFrames -= 1;
        if (this.rain) {
            this.rain.visible = this.light.uAir.value.y > 0.004 || this.warmFrames > 0 || this.warming === true;
        }
    }

    dispose() {
        this.group.traverse((object) => {
            if (object.isInstancedMesh) object.dispose();
        });
        this.owned.forEach((resource) => resource.dispose());
        this.owned.length = 0;
        this.group.removeFromParent();
        this.group.clear();
        this.cumulusMap = null;
        this.rain = null;
    }
}
