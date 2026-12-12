/**
 * Golden Forest — the water's edge.
 *
 * Reeds standing in the shallows, tufts of grass on the banks, ice-rounded boulders, and
 * the things people left: a plank jetty with a rowboat moored to it, and on the islet a
 * long-dead pine. Everything is instanced and lit by the shared rig, so reeds glow when
 * the sun is behind them and the boat keeps its reflection.
 */
import * as THREE from 'three/webgpu';
import {
    attribute, cameraPosition, color, dot, float, instancedBufferAttribute, mix, normalize, normalWorld,
    positionLocal, positionWorld, pow, saturate, sin, smoothstep, uv, vec2, vec3, vec4,
} from 'three/tsl';
import { GoldenForestInlet } from './golden-forest-inlet.js';
import { goldenForestShoreDistance, goldenForestSurfaceHeight } from './golden-forest-terrain.js';

const JETTY = Object.freeze({ x: 13.6, z: 1, yaw: THREE.MathUtils.degToRad(28) });
// Moor in dock coordinates. The outer plank, hull beam and worst roll + yaw all fit
// inside the 2.47 m between the two centre lines.
const BOAT = Object.freeze({
    x: JETTY.x - 2.47 * Math.cos(JETTY.yaw) - 6.38 * Math.sin(JETTY.yaw),
    z: JETTY.z + 2.47 * Math.sin(JETTY.yaw) - 6.38 * Math.cos(JETTY.yaw),
    yaw: JETTY.yaw,
});
const SNAG = Object.freeze({ x: -20.3, z: -46, yaw: 1.1 });

/** A clump of tapering blades; uv.x is a per-blade id, uv.y runs from root to tip. */
function createClumpGeometry(rng, blades = 7) {
    const positions = [];
    const uvs = [];
    const indices = [];
    for (let blade = 0; blade < blades; blade += 1) {
        const angle = rng() * Math.PI * 2;
        const spread = rng() * 0.12;
        const lean = 0.08 + rng() * 0.31;
        const height = 0.66 + rng() * 0.34;
        const width = 0.018 + rng() * 0.012;
        const id = rng();
        const across = [Math.cos(angle + 1.57), Math.sin(angle + 1.57)];
        const base = positions.length / 3;
        // One stalk carries a tapered panicle above the bending blades.
        const stalk = blade === 0;
        const knots = stalk ? [0, 0.42, 0.76, 0.82, 0.91, 1] : [0, 0.33, 0.67, 1];
        for (let step = 0; step < knots.length; step += 1) {
            const t = knots[step];
            const out = spread + lean * t * t * (stalk ? 0.65 : 1.32);
            const cx = Math.cos(angle) * out;
            const cz = Math.sin(angle) * out;
            const half = stalk ? [0.011, 0.008, 0.006, 0.022, 0.018, 0.002][step] : width * (1 - t * 0.9);
            const y = t * (stalk ? 1.14 : height * 0.88);
            positions.push(
                cx - across[0] * half,
                y,
                cz - across[1] * half,
                cx + across[0] * half,
                y,
                cz + across[1] * half,
            );
            const tone = stalk ? 1.5 : id;
            uvs.push(tone, t, tone, t);
            if (step + 1 < knots.length) {
                const a = base + step * 2;
                indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
            }
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
}

export class GoldenForestShore {
    constructor({
        light, props, tier, rng = Math.random,
    }) {
        this.light = light;
        this.props = props;
        this.tier = tier;
        this.rng = rng;
        this.group = new THREE.Group();
        this.group.name = 'GoldenForestWatersEdge';
        this.owned = [];
        this.boat = null;
        this.boatRing = 5;
        /** How hard the boat has been rocked (a great wave reaching it, a hard drop beside it): 0..1, dying away. */
        this.rocked = 0;
        this.rockPhase = 0;
    }

    own(resource) {
        this.owned.push(resource);
        return resource;
    }

    build() {
        this.buildBlades();
        if (this.props?.meshes) {
            this.buildBoulders();
            this.buildTimber();
            this.inlet = new GoldenForestInlet(this);
        }
        return this;
    }

    /** Reeds in the shallows and grass on the banks, in one draw. */
    buildBlades() {
        const { light, rng, tier } = this;
        const places = [];
        const scatter = (wanted, box, accept, reed) => {
            let made = 0;
            for (let attempt = 0; made < wanted && attempt < wanted * 14; attempt += 1) {
                const x = box[0] + (box[1] - box[0]) * rng();
                const z = box[2] + (box[3] - box[2]) * rng();
                const shore = goldenForestShoreDistance(x, z);
                if (accept(shore, x, z)) {
                    // Reeds grow in stands: one accepted spot seeds a few neighbours.
                    const stand = reed ? 1 + Math.floor(rng() * 3) : 1;
                    for (let i = 0; i < stand && made < wanted; i += 1) {
                        const px = x + (i ? (rng() - 0.5) * 0.9 : 0);
                        const pz = z + (i ? (rng() - 0.5) * 0.9 : 0);
                        places.push({
                            x: px, z: pz, y: Math.max(-0.03, goldenForestSurfaceHeight(px, pz)), reed, seed: rng(),
                        });
                        made += 1;
                    }
                }
            }
        };
        const { reeds } = tier;
        // The water in front of the board stays open: that is where the rings are read.
        scatter(
            Math.round(reeds * 0.5),
            [-46, 46, -12, 14],
            (s, x) => s > -1.7 && s < 0.3 && Math.abs(x) > 5.5 + 3 * Math.sin(x * 1.7),
            1,
        );
        scatter(Math.round(reeds * 0.1), [-24, -11, -50, -40], (s) => s > -1.6 && s < 0.2, 1);
        scatter(Math.round(reeds * 0.4), [14, 70, -72, -30], (s) => s > -2.4 && s < 0.3, 1);
        scatter(tier.grass, [-48, 48, -12, 26], (s) => s > 0.35 && s < 18, 0);
        // Anchor three tufts by the near stones at every tier. Move clumps on the moss
        // down to the waterline so their stems cannot poke up through solid granite.
        const sites = [[-4.9, 5.34], [4.76, 5.1], [-6.25, 4.18], [6.8, 2.45], [5.02, 4.81]];
        let moved = 0;
        places.forEach((place, index) => {
            if (index >= 3 && Math.hypot(place.x - 7.9, place.z - 3.4) > 1.18
                && Math.hypot(place.x + 7.4, place.z - 6.6) > 1.05) return;
            const [x, z] = sites[moved % sites.length];
            const px = x + (place.seed - 0.5) * 0.52;
            Object.assign(place, {
                x: px, z, y: Math.max(-0.03, goldenForestSurfaceHeight(px, z)), reed: 1,
            });
            moved += 1;
        });
        if (!places.length) return;
        const geometry = this.own(createClumpGeometry(rng));
        const lookData = new Float32Array(places.length * 4);
        const look = instancedBufferAttribute(new THREE.InstancedBufferAttribute(lookData, 4)); // reed, seed, height, -
        const material = this.own(new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide }));
        material.name = 'GoldenForestReedsAndGrass';
        const st = uv();
        const t = light.uTime;
        const force = light.uWind.add(light.uGust).add(light.front(positionLocal.x));
        const sway = sin(t.mul(1.5).add(positionLocal.x.mul(0.45)).add(positionLocal.z.mul(0.31)).add(look.y.mul(6.3)))
            .mul(0.5).add(sin(t.mul(2.9).add(look.y.mul(31)).add(st.x.mul(9))).mul(0.18)).add(0.35);
        const bend = st.y.mul(st.y).mul(look.z).mul(force).mul(sway)
            .mul(0.3);
        material.positionNode = positionLocal.add(vec3(
            light.uWindDir.x.mul(bend),
            bend.abs().mul(-0.25),
            light.uWindDir.z.mul(bend),
        ));

        const world = positionWorld;
        const view = normalize(cameraPosition.sub(world));
        // Reeds: green at the root, straw at the tip. Grass: moss and the first dry blades.
        const head = smoothstep(1.05, 1.45, st.x).mul(smoothstep(0.74, 0.82, st.y));
        const straw = mix(color(0x72531b), color(0xd0993f), saturate(st.x).mul(look.y.mul(0.6).add(0.4)));
        const reedColour = mix(color(0x18321a), straw, smoothstep(0.1, 0.9, st.y));
        // (Clamped: with MSAA a short blade's root pixel extrapolates st.y below 0, which takes the
        // moss below black and its power to NaN.)
        const grassColour = mix(color(0x161c08), mix(color(0x4a4a14), color(0x8a6a22), saturate(st.x)), saturate(st.y));
        const husk = mix(color(0x6a2e0c), color(0xbe8137), look.y);
        const blade = mix(mix(grassColour, reedColour, look.x), husk, head);
        const glowing = pow(blade, vec3(0.7)).mul(vec3(1.15, 0.72, 0.2));
        const sun = light.sunlight();
        const through = pow(saturate(dot(view, light.uSunDir).negate()), 3);
        const normal = normalize(normalWorld);
        const lit = blade.mul(saturate(dot(normal, light.uSunDir).abs().mul(1.4).add(0.3)))
            .add(glowing.mul(through.mul(0.48).add(0.045)).mul(st.y.mul(0.7).add(0.3)))
            .mul(light.uSunColor).mul(sun)
            .mul(look.y.mul(0.44).add(0.35))
            .mul(head.mul(-0.3).add(1))
            .add(blade.mul(light.ambient(vec3(0, 1, 0))).mul(st.y.mul(0.6).add(0.5)).mul(1.2))
            // A combo's gilding reaches the reeds as it comes round the lake: their tips burn.
            .add(glowing.mul(light.uSunColor).mul(light.gild(world)).mul(st.y.mul(st.y)).mul(0.5));
        material.colorNode = light.haze(lit, { world });
        const mesh = new THREE.InstancedMesh(geometry, material, places.length);
        mesh.name = 'GoldenForestReedsAndGrass';
        const dummy = new THREE.Object3D();
        places.forEach((place, index) => {
            const height = place.reed ? 0.56 + place.seed * 0.83 : 0.26 + place.seed * 0.34;
            const girth = place.reed ? 0.9 + place.seed * 0.5 : 0.8 + place.seed * 0.9;
            dummy.position.set(place.x, place.y, place.z);
            dummy.rotation.set(0, place.seed * 31, 0);
            dummy.scale.set(girth, height, girth);
            dummy.updateMatrix();
            mesh.setMatrixAt(index, dummy.matrix);
            lookData.set([place.reed, place.seed, height, 0], index * 4);
        });
        mesh.instanceMatrix.needsUpdate = true;
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false;
        this.blades = mesh;
        this.group.add(mesh);
    }

    createStoneMaterial() {
        const { light } = this;
        const material = this.own(new THREE.MeshBasicNodeMaterial({ fog: false }));
        material.name = 'GoldenForestGranite';
        const paint = attribute('color', 'vec4'); // tone, grain, occlusion, lichen
        const world = positionWorld;
        const speckle = light.noise(world.xz.mul(1.3).add(world.y.mul(0.7)));
        // Granite up close: dark mica and pale quartz flecks in a grey-brown ground.
        const grain = light.noise(world.xz.mul(7.3).add(vec2(world.y.mul(5.1), world.y.mul(-3.7))));
        const ground = mix(color(0x2c2420), color(0x8c7a6e), paint.r.mul(0.7).add(speckle.a.mul(0.3)))
            .mul(paint.g.mul(0.3).add(0.82));
        const granite = mix(
            ground.mul(float(1).sub(smoothstep(0.6, 0.68, grain.a).mul(0.45))),
            color(0xb4aca0),
            smoothstep(0.66, 0.73, grain.b).mul(0.35),
        );
        // Lichen grows in crusty rosettes inside the baked patches, mostly pale sage, now and then
        // the orange of a sunburst lichen.
        const crust = light.noise(world.xz.mul(3.1).add(vec2(world.y.mul(2.3), world.y.mul(1.7))));
        const rosettes = smoothstep(0.62, 0.74, crust.g.mul(0.55).add(paint.a.mul(0.6)));
        const lichen = mix(color(0x8e917a), color(0xb06a28), smoothstep(0.7, 0.8, crust.r));
        // Dark and wet where the lake laps it.
        const wet = float(1).sub(smoothstep(0.02, 0.3, world.y));
        // Moss keeps to the tops, out of the splash.
        const mossy = smoothstep(0.62, 0.86, normalize(normalWorld).y.add(speckle.b.sub(0.5).mul(0.5)))
            .mul(float(1).sub(wet)).mul(0.95);
        const moss = mix(color(0x193822), color(0x668732), crust.b);
        const albedo = mix(mix(granite, lichen, rosettes.mul(0.85)), moss, mossy).mul(wet.mul(-0.55).add(1));
        // A rough surface: the flecks and the broad grain bend the normal a little.
        const normal = normalize(normalWorld.add(grain.rgb.sub(0.5).mul(0.45)).add(speckle.rgb.sub(0.5).mul(0.35)));
        const view = normalize(cameraPosition.sub(world));
        const sun = light.sunlight();
        const facing = saturate(dot(normal, light.uSunDir));
        const rim = pow(saturate(dot(normal, view)).oneMinus(), 3)
            .mul(saturate(dot(view, light.uSunDir).negate().mul(0.6).add(0.5)));
        const direct = facing.mul(1.3).add(rim.mul(0.9)).add(wet.mul(rim).mul(1.2));
        const lit = albedo.mul(light.uSunColor).mul(direct).mul(sun).mul(mossy.mul(-0.45).add(1))
            .add(albedo.mul(light.ambient(normal)).mul(paint.b.mul(0.85).add(0.15)).mul(1.15));
        material.fragmentNode = vec4(light.haze(lit, { world }), 1);
        return material;
    }

    buildBoulders() {
        const { rng, tier } = this;
        const material = this.createStoneMaterial();
        const names = ['boulder_a', 'boulder_b', 'boulder_c'].filter((name) => this.props.meshes[name]);
        if (!names.length) return;
        const buckets = names.map(() => []);
        const place = (x, z, size) => {
            const variant = Math.floor(rng() * names.length) % names.length;
            buckets[variant].push({
                x,
                z,
                y: goldenForestSurfaceHeight(x, z) - size * 0.12,
                size,
                yaw: rng() * Math.PI * 2,
                squash: 0.75 + rng() * 0.4,
            });
        };
        // The stones that hold the picture's corners, then the scatter along the waterline.
        [[-7.4, 6.6, 1.25], [-5.6, 5.2, 0.6], [-13.8, 0.4, 0.95], [6.2, 5.9, 0.8], [7.9, 3.4, 1.35], [12.2, -1.6, 0.7],
            [-17.4, -43.2, 1.3], [-21.6, -44.4, 0.8]].forEach(([x, z, size]) => place(x, z, size));
        const wanted = Math.max(0, tier.rocks - 8);
        for (let made = 0, attempt = 0; made < wanted && attempt < wanted * 16; attempt += 1) {
            const far = rng() < 0.3;
            const x = far ? 14 + rng() * 60 : (rng() * 2 - 1) * 44;
            const z = far ? -72 + rng() * 40 : -10 + rng() * 26;
            const shore = goldenForestShoreDistance(x, z);
            if (shore > -2.2 && shore < 4) {
                place(x, z, 0.25 + rng() ** 2 * 1.1);
                made += 1;
            }
        }
        const dummy = new THREE.Object3D();
        buckets.forEach((stones, variant) => {
            if (!stones.length) return;
            const mesh = new THREE.InstancedMesh(this.props.meshes[names[variant]], material, stones.length);
            mesh.name = `GoldenForestBoulders ${names[variant]}`;
            stones.forEach((stone, index) => {
                dummy.position.set(stone.x, stone.y, stone.z);
                dummy.rotation.set(0, stone.yaw, 0);
                dummy.scale.set(stone.size, stone.size * stone.squash, stone.size);
                dummy.updateMatrix();
                mesh.setMatrixAt(index, dummy.matrix);
            });
            mesh.instanceMatrix.needsUpdate = true;
            mesh.castShadow = true;
            mesh.frustumCulled = false;
            mesh.matrixAutoUpdate = false;
            this.group.add(mesh);
        });
    }

    /** Weathered wood; `painted` gives the boat its red enamel hull. */
    createTimberMaterial(painted) {
        const { light } = this;
        const material = this.own(new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide }));
        material.name = painted ? 'GoldenForestBoatPaint' : 'GoldenForestTimber';
        const paint = attribute('color', 'vec4'); // tone, part id, occlusion, wear
        const world = positionWorld;
        // Follow the planks in model space so the grain moves with the rocking hull.
        const plank = painted ? vec2(positionLocal.z.mul(0.38), positionLocal.y.mul(8))
            : positionLocal.xz.mul(vec2(0.32, 4.8));
        const grain = light.noise(plank.add(paint.g.mul(7)));
        const silvered = mix(color(0x4d3021), color(0xad8560), paint.r.mul(0.75).add(grain.b.mul(0.25)));
        let albedo = silvered;
        if (painted) {
            // Red-oxide strakes with pale rails, thwarts and oars.
            const hull = mix(color(0x661412), color(0xb72d1e), grain.g.mul(0.5).add(paint.r.mul(0.5)));
            // Every outer strake carries mask 0.2. Tone alone also selects the unpainted seats.
            const sheer = pow(saturate(positionLocal.z.abs().div(2.2)), 2.2).mul(0.2).add(0.4);
            const trim = smoothstep(0.01, 0.019, positionLocal.y.sub(sheer).add(0.069).abs()).oneMinus();
            const enamel = mix(hull, color(0xe5b978), trim.mul(0.86));
            albedo = mix(enamel, silvered, smoothstep(0.016, 0.038, paint.a.sub(0.2).abs()));
        }
        const weed = mix(albedo, color(0x1c2010), paint.a.mul(float(1).sub(smoothstep(0.05, 0.7, world.y))).mul(0.8));
        const normal = normalize(normalWorld);
        const view = normalize(cameraPosition.sub(world));
        const sun = light.sunlight();
        const facing = saturate(dot(normal, light.uSunDir).abs());
        const rim = pow(saturate(dot(normal, view).abs()).oneMinus(), 3)
            .mul(saturate(dot(view, light.uSunDir).negate().mul(0.6).add(0.5)));
        const base = weed.mul(light.uSunColor).mul(facing.mul(painted ? 0.61 : 0.87).add(rim.mul(0.42))).mul(sun)
            .add(weed.mul(light.ambient(normal)).mul(paint.b.mul(0.85).add(0.15)).mul(1.45));
        // Only wood on the dock reaches the lantern masks. The dead pine has its own lichen.
        const lamp = painted ? float(0) : smoothstep(0.96, 0.99, paint.a).mul(smoothstep(6, 7, world.x));
        const flame = sin(light.uTime.mul(3.7)).mul(0.12).add(light.uGlow.mul(0.75)).add(light.uBlueHour.mul(1.6))
            .add(1);
        const lit = base.add(vec3(8, 3.1, 0.42).mul(lamp).mul(flame));
        material.fragmentNode = vec4(light.haze(lit, { world }), 1);
        return material;
    }

    buildTimber() {
        const { meshes } = this.props;
        const timber = this.createTimberMaterial(false);
        const add = (name, material, x, y, z, yaw) => {
            if (!meshes[name]) return null;
            const mesh = new THREE.Mesh(meshes[name], material);
            mesh.name = `GoldenForest ${name}`;
            mesh.position.set(x, y, z);
            mesh.rotation.set(0, yaw, 0);
            mesh.castShadow = true;
            mesh.frustumCulled = false;
            mesh.updateMatrix();
            mesh.matrixAutoUpdate = false;
            this.group.add(mesh);
            return mesh;
        };
        add('jetty', timber, JETTY.x, 0, JETTY.z, JETTY.yaw);
        add('snag', timber, SNAG.x, goldenForestSurfaceHeight(SNAG.x, SNAG.z) - 0.1, SNAG.z, SNAG.yaw);
        this.boat = add('rowboat', this.createTimberMaterial(true), BOAT.x, 0, BOAT.z, BOAT.yaw);
    }

    /** Where the boat lies (x, z), for whatever crosses the water to find it. */
    get boatPlace() {
        return BOAT;
    }

    /**
     * Rock the boat (0..1): a great wave has reached it, or the lake was struck beside it. A
     * harder rocking takes over a gentler one; none restarts one under way.
     */
    rock(strength) {
        if (Number.isFinite(strength)) this.rocked = Math.max(this.rocked, Math.min(1, Math.max(0, strength)));
    }

    /** The boat rides the water; returns a point for a faint ring when it rocks, else null. */
    update(time, dt) {
        this.inlet?.update(time);
        const { boat } = this;
        if (!boat) return null;
        const step = Math.max(0, Number.isFinite(dt) ? dt : 0);
        // Rocked, it rolls on its own quicker beat, wider and deeper, and settles over a few seconds.
        this.rocked *= Math.exp(-step * 0.55);
        if (this.rocked < 0.002) this.rocked = 0;
        this.rockPhase += step * (2.3 + this.rocked * 1.2);
        const roll = Math.sin(this.rockPhase) * this.rocked;
        boat.position.y = Math.sin(time * 0.9) * 0.018 + Math.sin(this.rockPhase * 0.5 + 0.6) * this.rocked * 0.05;
        boat.rotation.set(
            Math.sin(time * 0.53 + 1) * 0.014 + Math.cos(this.rockPhase * 0.5) * this.rocked * 0.03,
            BOAT.yaw + Math.sin(time * 0.21) * 0.02,
            Math.sin(time * 0.7) * 0.03 + roll * 0.11,
        );
        boat.updateMatrix();
        // A rocking boat sends its rings out more often.
        this.boatRing -= step * (1 + this.rocked * 5);
        if (this.boatRing > 0) return null;
        this.boatRing = 6.5;
        return boat.position;
    }

    dispose() {
        this.group.traverse((object) => {
            if (object.isInstancedMesh) object.dispose();
        });
        this.owned.forEach((resource) => resource.dispose());
        this.owned.length = 0;
        this.group.removeFromParent();
        this.group.clear();
        this.boat = null;
        this.inlet = null;
    }
}
