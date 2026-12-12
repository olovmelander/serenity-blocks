/**
 * Summer — the things people made.
 *
 * The Falu-red cottage with its white corners on the promontory, the boathouse below it and
 * the pennant on its pole; the maypole on its mown ring, wound with birch leaves, hung
 * with two wreaths and flying ribbons; the roundpole fence, the jetty and the rowboat; and
 * the granite the ice left behind. The Blender meshes carry no materials: their vertex
 * colour says what each face is made of, and one shader here paints them all.
 *
 * The maypole is also the game's bouquet. Each of the seven kinds of flower on its wreaths
 * lights when a piece of that kind is first locked; when all seven burn, the whole pole
 * flares and the bouquet is thrown.
 */
import * as THREE from 'three/webgpu';
import {
    attribute, cameraPosition, color, cos, cross, dot, float, fract, instancedBufferAttribute, mix, normalWorld,
    normalize, positionGeometry, positionLocal, positionWorld, pow, reflect, saturate, sin, smoothstep, step, uniform,
    uniformArray, uv, vec3, vec4,
} from 'three/tsl';
import { summerPropRecord } from './summer-assets.js';
import { summerPetalPalette } from './summer-petals.js';
import {
    SUMMER_PLACES, summerGroundHeight, summerShoreDistance,
} from './summer-terrain.js';
import { flashScale } from '../../utils/photosensitivity.js';

/** What a prop's faces are made of: the code stored in the green channel times eight. */
export const SUMMER_MATERIALS = Object.freeze({
    timber: 0, red: 1, white: 2, roof: 3, stone: 4, glass: 5, door: 6, garland: 7, flowers: 8,
});
const BOUQUET_KINDS = 7;
// The roundpole fence: a line across the meadow down to the shore, left of the maypole.
const FENCE_LINE = [[-27, 1.6], [-17.5, -2.4], [-10.6, -5.2], [-9.2, -8.2]];
const FENCE_SECTION = 3;
// Ribbons: where on the maypole, how long, and which colour (0 blue, 1 yellow): three from the
// end of each arm, four from the top of the pole.
const RIBBONS = [
    ['armLeft', 2.6, 0], ['armLeft', 2.2, 1], ['armLeft', 1.8, 0],
    ['armRight', 2.6, 1], ['armRight', 2.2, 0], ['armRight', 1.8, 1],
    ['top', 3.3, 0], ['top', 2.9, 1], ['top', 2.5, 0], ['top', 2.1, 1],
];
/** How wide a maypole ribbon is, metres. */
const RIBBON_WIDTH = 0.127;
/**
 * Posies tied to the maypole, each a ball of flower heads of all seven kinds: where (an anchor
 * of the pole, or `cross` for where the arm meets it), how far below that point, the ball's
 * radius and how many heads it carries.
 */
const POSIES = [
    ['top', 0.55, 0.3, 16], ['cross', 0, 0.36, 22], ['armLeft', 0.02, 0.24, 13], ['armRight', 0.02, 0.24, 13],
    ['wreathLeft', 0.57, 0.15, 9], ['wreathRight', 0.57, 0.15, 9],
];
/** Petals to a head, and a head's radius in metres. */
const POSY_PETALS = 6;
const POSY_HEAD = 0.119;
const TAU = Math.PI * 2;
const RIBBON_STEPS = 28;

const is = (code, material) => step(0.5, code.sub(material).abs()).oneMinus();

export class SummerHomestead {
    constructor({
        light, props, tier, rng = Math.random,
    }) {
        this.light = light;
        this.props = props;
        this.tier = tier;
        this.rng = rng;
        this.group = new THREE.Group();
        this.group.name = 'SummerHomestead';
        this.owned = [];
        this.boat = null;
        this.boatRing = 5;
        // Vector4 defaults to w = 1: every lantern starts dark, before any frame has run.
        this.bouquetVectors = [new THREE.Vector4(0, 0, 0, 0), new THREE.Vector4(0, 0, 0, 0)];
        this.uBouquet = uniformArray(this.bouquetVectors);
        this.uFlash = uniform(0);
        /**
         * The ring dance: how strongly the lanterns on the wreaths run round in a fever (and
         * glow a little brighter as play warms). A slow travelling wave, never a flash.
         */
        this.uFestival = uniform(0);
        /**
         * The maypole dancing (a twist): how far its ribbons have flown out, and where the wheel
         * of them has turned to. The turn is summed here, so the wheel never jumps.
         */
        this.uWhirl = uniform(0);
        this.uWhirlTurn = uniform(0);
        this.places = {};
    }

    own(resource) {
        this.owned.push(resource);
        return resource;
    }

    build() {
        if (!this.props?.meshes) return this;
        this.painted = this.createPaintMaterial(false);
        this.buildCottage();
        this.buildMaypole();
        this.buildWaterside();
        this.buildFence();
        this.buildBoulders();
        return this;
    }

    /** A prop's anchor point in the world, or null when the pack records none. */
    anchor(prop, key) {
        const record = summerPropRecord(prop);
        const local = record?.anchors?.[key];
        const place = this.places[prop];
        if (!place || !Array.isArray(local) || local.length < 3) return null;
        return new THREE.Vector3(local[0], local[1], local[2]).applyAxisAngle(new THREE.Vector3(0, 1, 0), place.yaw)
            .add(new THREE.Vector3(place.x, place.y, place.z));
    }

    /**
     * One shader for every prop. `lanterns` makes the flowers answer the bouquet (the
     * maypole); elsewhere they are simply flowers.
     */
    createPaintMaterial(lanterns) {
        const { light } = this;
        const material = this.own(new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide }));
        material.name = lanterns ? 'SummerMaypolePaint' : 'SummerPaint';
        const paint = attribute('color', 'vec4'); // tone, material code / 8, occlusion, wear
        const code = paint.g.mul(8).round();
        const tone = paint.r;
        const wear = paint.a;
        const world = positionWorld;
        const grain = light.noise(world.xz.mul(2.2).add(world.y.mul(3.1)));
        const M = SUMMER_MATERIALS;
        // Timber left to the weather goes silver; Falu red is matt and chalks where the sun
        // has had it longest.
        const timber = mix(color(0x3d352c), color(0xa39683), tone.mul(0.7).add(grain.b.mul(0.3)));
        const red = mix(
            mix(color(0x80201b), color(0xc43924), tone.mul(0.6).add(grain.g.mul(0.4))),
            color(0xb0604a),
            wear.mul(0.3),
        );
        const white = mix(color(0xcbc5b6), color(0xf5f1e7), tone);
        const tile = mix(
            mix(color(0x512d2b), color(0xb05937), tone.mul(0.6).add(grain.r.mul(0.4))),
            color(0x4f5a2c),
            wear.mul(0.45),
        );
        const stone = mix(color(0x4c4842), color(0xa39b8e), tone.mul(0.6).add(grain.a.mul(0.4)));
        const door = mix(color(0x16382c), color(0x2b6048), tone);
        const garland = mix(color(0x10300a), color(0x3f7a1c), tone.mul(0.7).add(grain.g.mul(0.3)));
        const kind = saturate(tone).mul(BOUQUET_KINDS - 0.001).floor();
        const blossom = uniformArray(summerPetalPalette()).element(kind.toInt());
        let albedo = timber;
        albedo = mix(albedo, red, is(code, M.red));
        albedo = mix(albedo, white, is(code, M.white));
        albedo = mix(albedo, tile, is(code, M.roof));
        albedo = mix(albedo, stone, is(code, M.stone));
        albedo = mix(albedo, color(0x0b1418), is(code, M.glass));
        albedo = mix(albedo, door, is(code, M.door));
        albedo = mix(albedo, garland, is(code, M.garland));
        // Both the baked petals and the posies store the distance from the eye
        // in wear. A saffron centre and a paler lip keep their shapes at play size.
        const outer = mix(blossom, vec3(1, 0.82, 0.58), smoothstep(0.76, 1, wear).mul(0.2));
        const flower = mix(vec3(1, 0.46, 0.035), outer, smoothstep(0.14, 0.33, wear));
        albedo = mix(albedo, flower, is(code, M.flowers));
        const glass = is(code, M.glass);
        const leafy = saturate(is(code, M.garland).add(is(code, M.flowers)));

        const normal = normalize(normalWorld);
        const view = normalize(cameraPosition.sub(world));
        const sun = light.sunlight();
        const toward = dot(normal, light.uSunDir);
        // Leaves and petals are lit from either side; boards only from the front.
        const facing = mix(saturate(toward), toward.abs().mul(0.8).add(0.2), leafy);
        const rim = pow(saturate(dot(normal, view).abs()).oneMinus(), 3)
            .mul(saturate(dot(view, light.uSunDir).negate().mul(0.6).add(0.5)));
        const through = pow(saturate(dot(view, light.uSunDir).negate()), 3).mul(leafy);
        const occlusion = paint.b.mul(0.85).add(0.15);
        let lit = albedo.mul(light.uSunColor).mul(facing.mul(0.36).add(rim.mul(0.22))).mul(sun)
            .add(pow(albedo.max(0), vec3(0.8)).mul(vec3(1.1, 1.3, 0.4)).mul(through.mul(0.16)).mul(light.uSunColor)
                .mul(sun))
            .add(albedo.mul(light.ambient(normal)).mul(occlusion));
        if (!lanterns) {
            // Light bounced off the lawn warms the siding under the eaves. Across
            // the lake, white frames and the courses of clay tile still catch sky.
            const wall = is(code, M.red);
            const course = fract(uv().y.mul(32 / 0.33));
            const tiles = is(code, M.roof).mul(smoothstep(0.08, 0.28, course).mul(0.6).add(0.4));
            const fill = wall.mul(0.37).add(is(code, M.white).mul(0.29)).add(tiles.mul(0.31));
            lit = lit.add(albedo.mul(fill).mul(occlusion.mul(0.75).add(0.25))
                .mul(light.uSkyLight.mul(vec3(3.2, 1.8, 1.2))));
            // Window UVs span the whole sash. Curtains at the two edges, a pool of
            // light low in the room and a different lamp behind each window.
            const pane = uv().clamp(0, 1);
            const across = pane.x.sub(0.5).abs();
            const curtain = smoothstep(0.29, 0.48, across.add(pane.y.mul(0.07)));
            const core = saturate(float(1).sub(across.mul(1.7)).sub(pane.y.sub(0.37).abs().mul(1.1)));
            const flicker = sin(light.uTime.mul(0.93).add(tone.mul(35))).mul(0.045);
            const lamp = mix(vec3(1.45, 0.46, 0.092), vec3(3.6, 2.05, 0.56), core)
                .mul(light.uLamps).mul(tone.mul(0.53).add(0.57).add(flicker))
                .mul(curtain.mul(0.59).oneMinus())
                .mul(light.uWarmth.mul(0.35).add(1));
            const mirrored = light.sky(reflect(view.negate(), normal)).mul(pane.y.mul(0.38).add(0.08));
            lit = mix(lit, mirrored.add(lamp), glass);
        }
        if (lanterns) {
            // The seven kinds on the wreaths: each lights when its piece is first locked.
            const low = this.uBouquet.element(0);
            const high = this.uBouquet.element(1);
            const at = (slot, place) => step(0.5, slot.sub(place).abs()).oneMinus();
            const picked = low.x.mul(at(kind, 0)).add(low.y.mul(at(kind, 1))).add(low.z.mul(at(kind, 2)))
                .add(low.w.mul(at(kind, 3)))
                .add(high.x.mul(at(kind, 4)))
                .add(high.y.mul(at(kind, 5)))
                .add(high.z.mul(at(kind, 6)));
            // In a fever the lanterns dance: a wave of light runs round the wreaths and up the
            // pole, lifting every flower in turn (about one pass every two and a half seconds).
            const dance = pow(sin(light.uTime.mul(2.4).sub(kind.mul(0.9)).add(world.x.mul(1.3))
                .add(world.y.mul(0.7))).mul(0.5).add(0.5), 3);
            const festive = this.uFestival.mul(dance.mul(3.2).add(0.5));
            const lantern = blossom.mul(picked.mul(2.6).add(this.uFlash.mul(2.4)).add(festive))
                .mul(is(code, M.flowers));
            // A finished bouquet (or a sunburst) lights the whole garland.
            const blaze = garland.mul(vec3(2.4, 2.2, 0.9)).mul(this.uFlash).mul(is(code, M.garland));
            lit = lit.add(lantern).add(blaze).add(flower.mul(is(code, M.flowers)).mul(0.42));
        }
        material.fragmentNode = vec4(light.haze(lit, { world }), 1);
        return material;
    }

    /** Stand a prop in the world; `lift` raises it off the ground (the jetty stands on the water). */
    place(name, material, {
        x, z, yaw = 0, y = null, scale = 1,
    }) {
        const geometry = this.props.meshes[name];
        if (!geometry) return null;
        const mesh = new THREE.Mesh(geometry, material);
        mesh.name = `Summer ${name}`;
        const height = y ?? summerGroundHeight(x, z);
        mesh.position.set(x, height, z);
        mesh.rotation.set(0, yaw, 0);
        mesh.scale.setScalar(scale);
        mesh.castShadow = true;
        mesh.frustumCulled = false;
        mesh.updateMatrix();
        mesh.matrixAutoUpdate = false;
        this.group.add(mesh);
        this.places[name] = {
            x, y: height, z, yaw,
        };
        return mesh;
    }

    buildCottage() {
        const { cottage, shed, flagpole } = SUMMER_PLACES;
        // Both stand on terraces the terrain levels for them, their plinths bedded in the turf.
        this.place('cottage', this.painted, { ...cottage, y: summerGroundHeight(cottage.x, cottage.z) - 0.05 });
        this.place('shed', this.painted, { ...shed, y: summerGroundHeight(shed.x, shed.z) - 0.04 });
        this.buildPennant(flagpole);
        this.buildSmoke();
    }

    /** Someone has the stove lit: a thread of smoke leaves the chimney and leans with the wind. */
    buildSmoke() {
        const { light } = this;
        const top = this.anchor('cottage', 'chimneyTop');
        if (!top) return;
        const puffs = 9;
        const seeds = new Float32Array(puffs);
        for (let i = 0; i < puffs; i += 1) seeds[i] = i / puffs;
        const seed = instancedBufferAttribute(new THREE.InstancedBufferAttribute(seeds, 1));
        const material = this.own(new THREE.MeshBasicNodeMaterial({
            transparent: true, depthWrite: false, fog: false,
        }));
        material.name = 'SummerChimneySmoke';
        const t = light.uTime;
        // Each puff is the same puff at a different age: it rises, widens, thins and is gone.
        const age = fract(t.mul(0.085).add(seed));
        const force = light.uWind.add(light.uGust.mul(1.2));
        const rise = age.mul(5.2);
        const lean = age.mul(age).mul(force.mul(5).add(0.6));
        const centre = vec3(top.x, top.y, top.z)
            .add(vec3(light.uWindDir.x.mul(lean), rise, light.uWindDir.z.mul(lean)))
            .add(vec3(sin(t.mul(0.7).add(seed.mul(40))), 0, cos(t.mul(0.6).add(seed.mul(23)))).mul(age.mul(0.22)));
        const toEye = normalize(cameraPosition.sub(centre));
        const right = normalize(cross(vec3(0, 1, 0), toEye));
        const up = cross(toEye, right);
        const size = age.mul(2.1).add(0.38);
        material.positionNode = centre.add(right.mul(positionGeometry.x.mul(size)))
            .add(up.mul(positionGeometry.y.mul(size)));
        const radius = uv().sub(0.5).length().mul(2);
        const soft = pow(saturate(float(1).sub(radius)), 1.6);
        const sunward = saturate(dot(toEye.negate(), light.uSunDir));
        // Wood smoke is blue in shade and catches the evening where the sun finds it.
        material.colorNode = light.uSkyLight.mul(1.5).add(light.uSunColor.mul(pow(sunward, 2).mul(0.22).add(0.05)));
        material.opacityNode = soft.mul(sin(age.mul(Math.PI))).mul(age.oneMinus()).mul(0.53);
        const smoke = new THREE.InstancedMesh(this.own(new THREE.PlaneGeometry(1, 1)), material, puffs);
        smoke.name = 'Summer chimney smoke';
        smoke.frustumCulled = false;
        smoke.matrixAutoUpdate = false;
        smoke.castShadow = false;
        smoke.renderOrder = 12;
        this.group.add(smoke);
    }

    /** A white pole and the long blue-and-yellow pennant that flies when no flag is raised. */
    buildPennant({ x, z }) {
        const { light } = this;
        const foot = summerGroundHeight(x, z);
        const height = 10.6;
        const pole = new THREE.CylinderGeometry(0.035, 0.055, height, 8, 1);
        pole.translate(0, height / 2, 0);
        const poleMaterial = this.own(new THREE.MeshBasicNodeMaterial({ fog: false }));
        poleMaterial.name = 'SummerFlagpole';
        const normal = normalize(normalWorld);
        const lit = color(0xe8e4da).mul(light.uSunColor.mul(saturate(dot(normal, light.uSunDir)).mul(0.36))
            .mul(light.sunlight()).add(light.ambient(normal)));
        poleMaterial.fragmentNode = vec4(light.haze(lit, { world: positionWorld }), 1);
        const mast = new THREE.Mesh(this.own(pole), poleMaterial);
        mast.name = 'Summer flagpole';
        mast.position.set(x, foot, z);
        mast.castShadow = true;
        mast.frustumCulled = false;
        mast.updateMatrix();
        mast.matrixAutoUpdate = false;
        this.group.add(mast);
        this.addStreamers([{
            anchor: new THREE.Vector3(x, foot + height - 0.25, z),
            length: 3.35,
            width: 0.85,
            hue: 2,
            fly: 0.71,
            taper: 1,
        }], 'Summer pennant');
    }

    buildMaypole() {
        const { maypole } = SUMMER_PLACES;
        const material = this.createPaintMaterial(true);
        const pole = this.place('maypole', material, maypole);
        if (!pole) return;
        const streamers = RIBBONS.map(([key, length, hue], index) => {
            const anchor = this.anchor('maypole', key) || this.maypoleAnchors()[key];
            return {
                anchor: anchor.clone().add(new THREE.Vector3(0, -0.1, 0)),
                length,
                width: RIBBON_WIDTH,
                hue,
                fly: 0.12,
                taper: 0,
                phase: index * 2.4 + 0.4,
            };
        });
        this.addStreamers(streamers, 'Summer maypole ribbons');
        this.buildPosies(material);
    }

    /**
     * Posies tied to the maypole: at its head, where the arm crosses it, at the arm's ends and
     * under each wreath. Every head is one of the seven kinds, painted by the maypole's own
     * shader, so each lights as a lantern when its piece is locked and joins the ring dance.
     */
    buildPosies(material) {
        const { rng } = this;
        const fallback = this.maypoleAnchors();
        const read = (key) => this.anchor('maypole', key) || fallback[key];
        const positions = [];
        const normals = [];
        const paints = [];
        const out = new THREE.Vector3();
        const side = new THREE.Vector3();
        const lift = new THREE.Vector3();
        const corner = new THREE.Vector3();
        const push = (point, normal, kind, wear) => {
            positions.push(point.x, point.y, point.z);
            normals.push(normal.x, normal.y, normal.z);
            // Tone is the middle of the kind's band, the code says flowers, fully lit.
            paints.push((kind + 0.5) / BOUQUET_KINDS, 1, 1, wear);
        };
        POSIES.forEach(([key, drop, radius, heads], posy) => {
            const centre = key === 'cross'
                ? read('armLeft').clone().add(read('armRight')).multiplyScalar(0.5)
                : read(key).clone();
            centre.y -= drop;
            for (let head = 0; head < heads; head += 1) {
                // Heads spread evenly over the ball (a golden-angle spiral), each facing outward.
                const y = 1 - (2 * (head + 0.5)) / heads;
                const ring = Math.sqrt(Math.max(0, 1 - y * y));
                const turn = head * 2.39996 + posy;
                out.set(Math.cos(turn) * ring, y, Math.sin(turn) * ring);
                const heart = centre.clone().addScaledVector(out, radius * (0.82 + 0.3 * rng()));
                side.crossVectors(out, Math.abs(out.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0))
                    .normalize();
                lift.crossVectors(out, side);
                const kind = (head + posy * 3) % BOUQUET_KINDS;
                const size = POSY_HEAD * (0.8 + 0.5 * rng());
                const spin = rng() * TAU;
                for (let petal = 0; petal < POSY_PETALS; petal += 1) {
                    const angle = spin + (petal / POSY_PETALS) * TAU;
                    const half = Math.PI / POSY_PETALS;
                    const at = (reach, swing, cup) => corner.copy(heart)
                        .addScaledVector(side, Math.cos(angle + swing) * reach * size)
                        .addScaledVector(lift, Math.sin(angle + swing) * reach * size)
                        .addScaledVector(out, cup * size)
                        .clone();
                    // A petal: from the heart out to a blunt tip, cupped toward the eye.
                    const foot = at(0.12, 0, 0);
                    const left = at(0.7, -half * 0.8, 0.2);
                    const right = at(0.7, half * 0.8, 0.2);
                    const tip = at(1, 0, 0.32);
                    [[foot, 0], [left, 0.7], [right, 0.7], [left, 0.7], [tip, 1], [right, 0.7]]
                        .forEach(([point, wear]) => push(point, out, kind, wear));
                }
            }
        });
        const geometry = this.own(new THREE.BufferGeometry());
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(paints, 4));
        geometry.computeBoundingSphere();
        const mesh = new THREE.Mesh(geometry, material);
        mesh.name = 'Summer maypole posies';
        mesh.castShadow = true;
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false;
        this.group.add(mesh);
        this.posies = mesh;
    }

    /** Where the bouquet is thrown from, when the pack records no anchors. */
    maypoleAnchors() {
        const { x, z, yaw } = SUMMER_PLACES.maypole;
        const foot = summerGroundHeight(x, z);
        const along = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
        return {
            top: new THREE.Vector3(x, foot + 7.4, z),
            armLeft: new THREE.Vector3(x, foot + 5.6, z).addScaledVector(along, -1.7),
            armRight: new THREE.Vector3(x, foot + 5.6, z).addScaledVector(along, 1.7),
            wreathLeft: new THREE.Vector3(x, foot + 4.9, z).addScaledVector(along, -1.7),
            wreathRight: new THREE.Vector3(x, foot + 4.9, z).addScaledVector(along, 1.7),
        };
    }

    /** The top of the maypole and its two wreaths, for the petals the bouquet throws. */
    bouquetAnchors() {
        const fallback = this.maypoleAnchors();
        const read = (key) => this.anchor('maypole', key) || fallback[key];
        return { top: read('top'), wreaths: [read('wreathLeft'), read('wreathRight')] };
    }

    /**
     * Cloth in the wind: ribbons and the pennant. Each is a strip whose every vertex knows
     * its anchor; the vertex shader lets it hang when the air is still and stream when it
     * is not, with waves running down its length.
     */
    addStreamers(streamers, name) {
        const { light } = this;
        const positions = [];
        const uvs = [];
        const data = [];
        const indices = [];
        streamers.forEach(({
            anchor, length, width, hue, fly, taper, phase = 0,
        }) => {
            const base = positions.length / 3;
            for (let i = 0; i <= RIBBON_STEPS; i += 1) {
                const v = i / RIBBON_STEPS;
                for (let side = -1; side <= 1; side += 2) {
                    positions.push(anchor.x, anchor.y, anchor.z);
                    uvs.push(side * 0.5 * width * (1 - taper * v), v * length);
                    data.push(hue, fly, phase, v);
                }
                if (i < RIBBON_STEPS) {
                    const a = base + i * 2;
                    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
                }
            }
        });
        const geometry = this.own(new THREE.BufferGeometry());
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        geometry.setAttribute('cloth', new THREE.Float32BufferAttribute(data, 4));
        geometry.setIndex(indices);
        geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 400);
        const material = this.own(new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide }));
        material.name = name;
        const cloth = attribute('cloth', 'vec4'); // hue, how readily it flies, phase, place along it
        const st = uv(); // metres across, metres along
        const t = light.uTime;
        const front = saturate(this.light.frontStrength());
        const force = light.uWind.add(light.uGust.mul(1.4)).add(front).add(light.uGlow.mul(0.4));
        // The maypole's ribbons (not the pennant) dance on a twist: each flies out from the pole
        // on its own bearing and the whole wheel of them turns.
        const whirl = this.uWhirl.mul(step(cloth.x, 1.5));
        const bearing = this.uWhirlTurn.add(cloth.z.mul(1.37));
        // Still air: it hangs. Wind: it streams, and the stronger the wind the flatter it flies.
        const ribbon = step(cloth.x, 1.5);
        const fan = sin(cloth.z.mul(1.13).add(t.mul(0.63))).mul(0.34).mul(ribbon);
        const lift = saturate(force.mul(0.56).add(cloth.y).add(fan).add(whirl.mul(0.7))).mul(1.41);
        const breeze = vec3(light.uWindDir.x, 0, light.uWindDir.z);
        // (Never a zero vector: where the wheel points dead against the breeze the two cancel.)
        const wind = normalize(mix(breeze, vec3(cos(bearing), 0, sin(bearing)), whirl).add(vec3(0.0007, 0, 0.0011)));
        const sideways = normalize(cross(wind, vec3(0, 1, 0)));
        const along = wind.mul(sin(lift)).add(vec3(0, -1, 0).mul(cos(lift)));
        const ripple = sin(t.mul(5.4).sub(st.y.mul(4.2)).add(cloth.z)).mul(0.5)
            .add(sin(t.mul(8.3).sub(st.y.mul(7.1)).add(cloth.z.mul(2.3))).mul(0.25));
        const loose = cloth.w.mul(saturate(force).mul(0.54).add(0.55));
        // A billow travels down the length and rolls the face around its tangent.
        // Each tail is tied at v=0, so neither the gathering nor its shadow slides.
        const bow = sin(cloth.w.mul(Math.PI)).mul(st.y).mul(0.099);
        const wave = sin(t.mul(2.54).sub(st.y.mul(3.2)).add(cloth.z));
        const roll = sin(st.y.mul(2.95).sub(t.mul(2.1)).add(cloth.z)).mul(1.22).mul(ribbon);
        const bend = wave.mul(loose).mul(0.17).add(bow.mul(fan.mul(2).add(0.45)));
        // The strip's width stands in the plane the wind blows in, so it shows its face to
        // anyone the wind blows past; its waves run out of that plane.
        const edge = normalize(cross(along, sideways));
        material.positionNode = positionLocal
            .add(along.mul(st.y))
            .add(edge.mul(st.x.mul(cos(roll)).add(bend)))
            .add(sideways.mul(ripple.mul(loose).mul(0.24).add(st.x.mul(sin(roll))).add(fan.mul(st.y))))
            .add(vec3(0, sin(t.mul(3.1).add(cloth.z).add(st.y.mul(2))).mul(loose).mul(0.07), 0));
        const world = positionWorld;
        const view = normalize(cameraPosition.sub(world));
        // Hue 0 is blue, 1 yellow, 2 the pennant: blue above, yellow below.
        const blue = color(0x166bd9);
        const yellow = color(0xffd028);
        const pennant = mix(blue, yellow, step(0, st.x));
        const tone = mix(mix(blue, yellow, saturate(cloth.x)), pennant, step(1.5, cloth.x));
        const sun = light.sunlight();
        const through = pow(saturate(dot(view, light.uSunDir).negate()), 2.5);
        const shade = ripple.mul(0.26).add(cos(roll).mul(0.29)).add(0.73);
        const lit = tone.mul(shade).mul(light.uSunColor).mul(sun).mul(through.mul(0.3).add(0.22))
            .add(tone.mul(light.ambient(vec3(0, 0.6, 0.4))).mul(0.95))
            .add(tone.mul(light.uGlow.mul(0.25).add(0.18)))
            .add(vec3(0.24, 0.16, 0.1).mul(wave.pow2()).mul(sun));
        material.fragmentNode = vec4(light.haze(lit, { world }), 1);
        const mesh = new THREE.Mesh(geometry, material);
        mesh.name = name;
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false;
        mesh.castShadow = false;
        this.group.add(mesh);
        return mesh;
    }

    buildWaterside() {
        const { jetty, boat } = SUMMER_PLACES;
        this.place('jetty', this.painted, { ...jetty, y: 0 });
        this.boat = this.place('rowboat', this.painted, { ...boat, y: 0 });
    }

    /** The roundpole fence, section by section along its line. */
    buildFence() {
        const geometry = this.props.meshes.fence;
        if (!geometry) return;
        const sections = [];
        for (let i = 0; i < FENCE_LINE.length - 1; i += 1) {
            const [ax, az] = FENCE_LINE[i];
            const [bx, bz] = FENCE_LINE[i + 1];
            const span = Math.hypot(bx - ax, bz - az);
            const count = Math.max(1, Math.round(span / FENCE_SECTION));
            for (let n = 0; n < count; n += 1) {
                const t = (n + 0.5) / count;
                const x = ax + (bx - ax) * t;
                const z = az + (bz - az) * t;
                if (summerShoreDistance(x, z) > 0.3) {
                    sections.push({
                        x, z, yaw: Math.atan2(-(bz - az), bx - ax), stretch: span / count / FENCE_SECTION,
                    });
                }
            }
        }
        if (!sections.length) return;
        const mesh = new THREE.InstancedMesh(geometry, this.painted, sections.length);
        mesh.name = 'Summer fence';
        const dummy = new THREE.Object3D();
        sections.forEach((section, index) => {
            dummy.position.set(section.x, summerGroundHeight(section.x, section.z) - 0.04, section.z);
            dummy.rotation.set(0, section.yaw, 0);
            dummy.scale.set(section.stretch, 1, 1);
            dummy.updateMatrix();
            mesh.setMatrixAt(index, dummy.matrix);
        });
        mesh.instanceMatrix.needsUpdate = true;
        mesh.castShadow = true;
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false;
        this.group.add(mesh);
    }

    buildBoulders() {
        const { rng, tier } = this;
        const names = ['boulder_a', 'boulder_b', 'boulder_c'].filter((name) => this.props.meshes[name]);
        if (!names.length) return;
        const buckets = names.map(() => []);
        const put = (x, z, size) => {
            const variant = Math.floor(rng() * names.length) % names.length;
            buckets[variant].push({
                x,
                z,
                y: summerGroundHeight(x, z) - size * 0.14,
                size,
                yaw: rng() * Math.PI * 2,
                squash: 0.7 + rng() * 0.4,
            });
        };
        // The stones that hold the picture's corners, then the scatter along the waterline.
        [[-5.4, 9.2, 0.46], [-7.2, 8, 0.22], [7.6, 7.2, 0.3], [9.6, -6.6, 0.26], [3.4, -8.9, 0.36], [-12.6, -9.4, 0.46],
            [-18.4, -62.6, 0.42], [13.4, -30.2, 0.38]].forEach(([x, z, size]) => put(x, z, size));
        const wanted = Math.max(0, tier.rocks - 8);
        for (let made = 0, attempt = 0; made < wanted && attempt < wanted * 16; attempt += 1) {
            const far = rng() < 0.3;
            const x = far ? 14 + rng() * 60 : (rng() * 2 - 1) * 44;
            const z = far ? -50 + rng() * 34 : -16 + rng() * 12;
            const shore = summerShoreDistance(x, z);
            if (shore > -2.2 && shore < 2.6) {
                put(x, z, 0.1 + rng() ** 2 * 0.36);
                made += 1;
            }
        }
        const dummy = new THREE.Object3D();
        buckets.forEach((stones, variant) => {
            if (!stones.length) return;
            const mesh = new THREE.InstancedMesh(this.props.meshes[names[variant]], this.painted, stones.length);
            mesh.name = `Summer ${names[variant]}`;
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

    /**
     * Light the lanterns the game has picked and ride the boat; returns a point for a
     * faint ring when the boat rocks, else null.
     */
    update(time, dt, frame = {}, worn = null) {
        const bouquet = ArrayBuffer.isView(frame.bouquet) || Array.isArray(frame.bouquet) ? frame.bouquet : null;
        const level = (index) => (bouquet && Number.isFinite(bouquet[index])
            ? THREE.MathUtils.clamp(bouquet[index], 0, 1) : 0);
        const unit = (value) => (Number.isFinite(value) ? THREE.MathUtils.clamp(value, 0, 1) : 0);
        this.bouquetVectors[0].set(level(0), level(1), level(2), level(3));
        this.bouquetVectors[1].set(level(4), level(5), level(6), 0);
        // The bouquet's flare, and the sunburst a quad, a back-to-back or a perfect clear sends
        // through the wreath: a flash, so Reduce flashing holds it back (ADR-0021).
        const flare = Math.max(unit(frame.bouquetFlash), unit(worn ? worn.sunburst : frame.sunburst) * 0.6);
        this.uFlash.value = flashScale() * flare;
        this.uFestival.value = worn ? unit(worn.fever * 0.9 + worn.level * 0.15) : 0;
        // The dance: the ribbons fly out, and the wheel turns faster the further out they are.
        const whirl = unit(frame.whirl) * (worn && Number.isFinite(worn.motion) ? unit(worn.motion) : 1);
        this.uWhirl.value = whirl;
        const passed = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.25) : 0;
        this.uWhirlTurn.value = (this.uWhirlTurn.value + passed * whirl * (2.4 + 3.4 * whirl)) % TAU;
        const { boat } = this;
        if (!boat || !Number.isFinite(time)) return null;
        boat.position.y = Math.sin(time * 0.9) * 0.018;
        boat.rotation.set(
            Math.sin(time * 0.53 + 1) * 0.014,
            SUMMER_PLACES.boat.yaw + Math.sin(time * 0.21) * 0.02,
            Math.sin(time * 0.7) * 0.03,
        );
        boat.updateMatrix();
        this.boatRing -= Math.max(0, Number.isFinite(dt) ? dt : 0);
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
    }
}
