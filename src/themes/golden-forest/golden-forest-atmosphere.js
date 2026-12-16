/**
 * Golden Forest — sky and air.
 *
 * The low sun lights cumulus towers and high ice streaks above the lake. Wisps rise
 * from the mist and dust shows where the sun reaches it. All of it reads the shared
 * light rig, so the far shore dissolves into exactly the colour that is behind it and the motes
 * sparkle in the same shafts the shadow map carves. What the air does to it (how much cloud, how
 * thick the mist) is the rig's too: golden-forest-airs.js.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, If, cameraPosition, cos, dot, exp, float, instancedBufferAttribute, length, max, mix, normalize,
    positionLocal, positionWorld, pow, saturate, sin, smoothstep, sqrt, step, uv, vec2, vec3,
} from 'three/tsl';
import { goldenForestClouds } from './golden-forest-clouds.js';
import { goldenForestGroundHeight } from './golden-forest-terrain.js';

const TAU = Math.PI * 2;
/** Angular radius of the sun's disc: far larger than life, as the lake has always had it. */
export const GOLDEN_FOREST_SUN_RADIUS_DEGREES = 2.5;
// z of each mist bank (far to near), its height, and how thick it lies.
const MIST_BANKS = [
    [-232, 30, 0.6], [-176, 22, 0.52], [-128, 17, 0.46], [-88, 13, 0.4], [-52, 9, 0.34], [-24, 6, 0.26],
];
/**
 * The wisps smoking off the water: sheets lying just over the lake (their height in metres, how
 * fast their wisps drift, a phase), seen almost edge on, so their slow curls draw out along the
 * water. Two of them a little apart slide over one another as the eye breathes.
 */
const SMOKE_SHEETS = [[0.34, 1, 0], [0.95, 1.45, 5.3]];

export class GoldenForestAtmosphere {
    constructor({
        light, tier, clouds = null, rng = Math.random,
    }) {
        this.clouds = clouds;
        this.light = light;
        this.tier = tier;
        this.rng = rng;
        this.group = new THREE.Group();
        this.group.name = 'GoldenForestAir';
        this.owned = [];
        /** The sheets of smoke on the water: not for the lake's mirror (they lie on it). */
        this.smoke = [];
    }

    own(resource) {
        this.owned.push(resource);
        return resource;
    }

    build() {
        this.buildSky();
        this.buildMist();
        this.buildSmoke();
        this.buildMotes();
        return this;
    }

    buildSky() {
        const { light, tier } = this;
        const material = this.own(new THREE.MeshBasicNodeMaterial({
            side: THREE.BackSide, fog: false, depthWrite: false,
        }));
        material.name = 'GoldenForestSkyDome';
        const sinRadius = Math.sin(THREE.MathUtils.degToRad(GOLDEN_FOREST_SUN_RADIUS_DEGREES));
        const atlas = this.clouds;
        material.colorNode = Fn(() => {
            const direction = normalize(positionWorld.sub(cameraPosition)).toVar();
            const el = direction.y.max(0).toVar();
            const cosSun = dot(direction, light.uSunDir).toVar();
            const sunward = saturate(cosSun).toVar();
            const flat = normalize(vec2(direction.x, direction.z).add(vec2(0.0001, 0))).toVar();
            const sunFlat = normalize(vec2(light.uSunDir.x, light.uSunDir.z)).toVar();
            const toward = saturate(dot(flat, sunFlat)).toVar();
            const col = light.sky(direction).toVar();
            // How much cloud lies over the sun's disc here.
            const veil = float(0).toVar();

            goldenForestClouds({
                light, atlas, fine: tier.post, direction, el, sunward, toward, col, veil,
            });

            // The first stars through clear patches in the white night and as the game ends.
            // Fixed on the sky so their images in the lake follow the moving water.
            If(light.uBlueHour.greaterThan(0.01).and(el.greaterThan(0.13)), () => {
                const night = smoothstep(0.13, 0.39, el).mul(light.uBlueHour)
                    .mul(smoothstep(0, 0.4, veil).oneMinus()).toVar();
                const grid = direction.xy.mul(32).toVar();
                const cell = grid.floor().toVar();
                const h = cell.xyx.mul(vec3(0.1031, 0.103, 0.0973)).fract().toVar();
                h.addAssign(dot(h, h.yzx.add(33.33)));
                const rand = h.xxy.add(h.yzz).mul(h.zyx).fract().toVar();
                const r = grid.fract().sub(rand.xy.mul(0.68).add(0.16)).toVar();
                const star = exp(dot(r, r).mul(rand.z.mul(680).sub(1670))).mul(smoothstep(0.64, 1, rand.z));
                const pulse = sin(light.uTime.mul(0.83).add(rand.x.mul(41))).mul(0.22).add(0.9);
                col.mulAssign(mix(vec3(1), vec3(0.42, 0.54, 0.78), night));
                col.addAssign(vec3(0.81, 0.94, 1.23).mul(star).mul(pulse).mul(night));
            });

            // The sun: an orb of molten gold, white at its heart and deepening to ember at its limb,
            // with a hot rim of glare, dimmed where cloud crosses it.
            const offAxis = sqrt(max(float(1).sub(cosSun.mul(cosSun)), 0)).div(sinRadius);
            const disc = smoothstep(0.95, 1.0, offAxis).oneMinus().mul(step(0.5, cosSun));
            const depth = sqrt(max(float(1).sub(offAxis.mul(offAxis)), 0));
            const orb = mix(vec3(1.0, 0.46, 0.2), vec3(1), smoothstep(0.0, 0.8, depth)).mul(depth.mul(0.7).add(0.3));
            // A perfect clear crowns the treetops: the glare opens into a wide corona (uFlare).
            const glare = pow(sunward, 1400).mul(0.7).add(pow(sunward, 190).mul(light.uFlare.mul(0.5).add(0.2)))
                .add(pow(sunward, 36).mul(light.uFlare.mul(0.1)));
            return col.add(light.uSunColor.mul(orb.mul(disc).mul(2.2).add(glare))
                .mul(veil.oneMinus()).mul(light.uWarmth.mul(0.25).add(1)));
        })();
        const dome = new THREE.Mesh(this.own(new THREE.SphereGeometry(3000, 48, 24)), material);
        dome.name = 'GoldenForestSky';
        dome.renderOrder = 100;
        dome.frustumCulled = false;
        dome.matrixAutoUpdate = false;
        this.sky = dome;
        this.group.add(dome);
    }

    /** Banks of mist lying on the lake; where the sun finds them they turn to gold. */
    buildMist() {
        const { light } = this;
        const geometry = this.own(new THREE.PlaneGeometry(1, 1));
        geometry.translate(0, 0.5, 0);
        MIST_BANKS.slice(0, this.tier.mist).forEach(([z, height, thickness], index) => {
            const material = this.own(new THREE.MeshBasicNodeMaterial({
                transparent: true, depthWrite: false, fog: false,
            }));
            material.name = `GoldenForestMistBank ${index}`;
            const st = uv();
            const world = positionWorld;
            const scroll = light.uTime.mul(0.004 + index * 0.0012);
            // The banks billow as they drift: the broad shapes one way, the finer the other, and
            // both slowly upward, so a bank changes shape rather than only sliding.
            const rise = light.uTime.mul(0.0045);
            const broad = vec2(world.x.mul(0.006).add(scroll), st.y.mul(0.45).add(index * 0.37).sub(rise));
            const billow = light.noise(broad).r.mul(0.6)
                .add(light.noise(vec2(world.x.mul(0.019).sub(scroll.mul(1.6)), st.y.mul(1.2).sub(rise.mul(2.2)))).g
                    .mul(0.4));
            // Thickest on the water, gone by the top of the card; no edge at either side.
            // Wind shears a lace of rising strands out of the denser banks.
            const crest = light.noise(broad.mul(vec2(6.7, 3.2)).add(billow.mul(0.16)).sub(rise)).b;
            const band = exp(st.y.mul(-2.8)).mul(smoothstep(0.54, 1, st.y).oneMinus())
                .mul(smoothstep(0.12, 0.87, crest).mul(0.56).add(0.68));
            const sides = smoothstep(0, 0.12, st.x).mul(smoothstep(0, 0.12, st.x.oneMinus()));
            const sun = light.sunlight();
            const direction = normalize(world.sub(cameraPosition));
            const sunward = saturate(dot(direction, light.uSunDir));
            material.colorNode = light.uHazeCool.mul(1.25)
                .add(light.uHazeWarm.mul(sun).mul(pow(sunward, 5).mul(1.26).add(0.2)))
                .add(light.uHazeWarm.mul(light.uWarmth).mul(0.1));
            // The air sets how thick the banks lie (a mist fills them in and stands them taller);
            // the rising wind of hot play lifts them off the water (uClearAir).
            const fill = light.uMist.sub(1).mul(0.16);
            material.opacityNode = smoothstep(float(0.3).sub(fill), float(0.78).sub(fill), billow).mul(band).mul(sides)
                .mul(thickness)
                .mul(light.uMist)
                .mul(light.uClearAir.mul(-0.55).add(1))
                .min(0.94);
            material.positionNode = positionLocal.mul(vec3(1, light.uMist.mul(0.3).add(0.7), 1));
            const mist = new THREE.Mesh(geometry, material);
            mist.position.set(0, -0.05, z);
            mist.scale.set(420 + -z * 3.2, height, 1);
            mist.name = `GoldenForestMistBank ${index}`;
            mist.renderOrder = 10 + index;
            mist.frustumCulled = false;
            mist.updateMatrix();
            mist.matrixAutoUpdate = false;
            this.group.add(mist);
        });
    }

    /**
     * Wisps smoking off the water: level sheets just over the lake, seen almost edge on. Their
     * curls come from one noise bent by another, each drifting at its own pace, so the wisps
     * form, lean with the breeze and melt; they stand thickest in a mist and are gone in a wind.
     */
    buildSmoke() {
        const { light } = this;
        const sheets = SMOKE_SHEETS.slice(0, this.tier.smoke || 0);
        if (!sheets.length) return;
        const geometry = this.own(new THREE.PlaneGeometry(1, 1));
        geometry.rotateX(-Math.PI / 2);
        sheets.forEach(([height, pace, phase], index) => {
            const material = this.own(new THREE.MeshBasicNodeMaterial({
                transparent: true, depthWrite: false, fog: false,
            }));
            material.name = `GoldenForestWaterSmoke ${index}`;
            const world = positionWorld;
            const wind = vec2(light.uWindDir.x, light.uWindDir.z);
            const drift = wind.mul(light.uTime.mul(0.011 * pace));
            const broad = light.noise(world.xz.mul(0.0085).sub(drift.mul(0.4)).add(vec2(phase, phase * 0.37)));
            const curl = light.noise(world.xz.mul(vec2(0.021, 0.034)).sub(drift).add(broad.gb.sub(0.5).mul(0.42))
                .add(vec2(phase * 1.7, 0.2)));
            const wisps = smoothstep(0.42, 0.78, broad.r.mul(0.45).add(curl.g.mul(0.55)));
            const offset = world.sub(cameraPosition);
            const range = length(offset);
            const direction = offset.div(max(range, 0.001));
            // No edge near the eye, none at the sheet's rim, and nothing over the bank at your feet.
            const reach = smoothstep(16, 44, range).mul(smoothstep(180, 330, range).oneMinus());
            const sunward = saturate(dot(direction, light.uSunDir));
            // (No shadow lookup: the open water these wisps lie on is in the sun, and two sheets of nine
            // taps a pixel over a third of the frame is the dearest thing a wisp could ask for.)
            material.colorNode = light.uHazeCool.mul(1.2)
                .add(light.uHazeWarm.mul(pow(sunward, 2).mul(1.5).add(0.2)).mul(0.85))
                .add(light.uHazeWarm.mul(light.uWarmth).mul(0.1));
            material.opacityNode = wisps.mul(reach).mul(light.uSmoke).mul(0.5)
                .mul(light.uClearAir.mul(-0.7).add(1))
                .mul(light.uGust.mul(-0.4).add(1).max(0));
            const sheet = new THREE.Mesh(geometry, material);
            sheet.position.set(0, height, -150);
            sheet.scale.set(620, 1, 330);
            sheet.name = `GoldenForestWaterSmoke ${index}`;
            // Over the water and the reeds' feet, under the mist banks.
            sheet.renderOrder = 6 + index;
            sheet.frustumCulled = false;
            sheet.updateMatrix();
            sheet.matrixAutoUpdate = false;
            this.smoke.push(sheet);
            this.group.add(sheet);
        });
    }

    /** The sheets of smoke lie on the water: the lake's mirror would only show their undersides. */
    keepOutOfMirror(layer) {
        this.smoke.forEach((sheet) => sheet.layers.disable(layer));
    }

    /** Dust and midges: invisible in shade, a slow sparkle wherever a shaft crosses them. */
    buildMotes() {
        const { light, rng } = this;
        const count = this.tier.motes;
        if (!(count > 0)) return;
        const data = new Float32Array(count * 4);
        for (let i = 0; i < count; i += 1) {
            const z = 12 - rng() ** 1.4 * 62;
            const x = (rng() * 2 - 1) * (9 + (12 - z) * 0.7);
            data.set([x, Math.max(0, goldenForestGroundHeight(x, z)) + 0.3 + rng() * 9, z, rng()], i * 4);
        }
        const mote = instancedBufferAttribute(new THREE.InstancedBufferAttribute(data, 4));
        const material = this.own(new THREE.MeshBasicNodeMaterial({
            transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
        }));
        material.name = 'GoldenForestSunMotes';
        const t = light.uTime;
        const phase = mote.w.mul(TAU);
        const drift = vec3(
            sin(t.mul(0.23).add(phase)).mul(0.7).add(light.uWindDir.x.mul(light.uGust).mul(1.2)),
            sin(t.mul(0.17).add(phase.mul(2.3))).mul(0.45),
            cos(t.mul(0.19).add(phase.mul(1.7))).mul(0.6),
        );
        const range = length(mote.xyz.sub(cameraPosition));
        const size = mote.w.mul(0.076).add(0.05).min(range.mul(0.016));
        material.positionNode = positionLocal.mul(size).add(mote.xyz).add(drift);
        const disc = saturate(float(1).sub(length(uv().sub(0.5)).mul(2)));
        const twinkle = sin(t.mul(mote.w.mul(2).add(1.3)).add(phase.mul(7))).mul(0.4).add(0.6);
        material.colorNode = light.uSunColor.mul(0.5).add(light.uHazeWarm.mul(light.uGlow));
        const focus = smoothstep(4, 9, range);
        const glimmer = mix(disc.mul(0.34), disc.pow2().mul(1.4), focus);
        material.opacityNode = glimmer.mul(twinkle).mul(light.sunlight().mul(0.9).add(light.uGlow.mul(0.35))
            .add(0.075));
        const motes = new THREE.InstancedMesh(this.own(new THREE.PlaneGeometry(1, 1)), material, count);
        motes.name = 'GoldenForestSunMotes';
        motes.renderOrder = 30;
        motes.frustumCulled = false;
        motes.matrixAutoUpdate = false;
        this.motes = motes;
        this.group.add(motes);
    }

    dispose() {
        this.group.traverse((object) => {
            if (object.isInstancedMesh) object.dispose();
        });
        this.owned.forEach((resource) => resource.dispose());
        this.owned.length = 0;
        this.smoke.length = 0;
        this.group.removeFromParent();
        this.group.clear();
    }
}
