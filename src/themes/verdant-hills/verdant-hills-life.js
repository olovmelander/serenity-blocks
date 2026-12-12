/**
 * Verdant Hills — what lives in the air over the hill.
 *
 * Butterflies working the flowers of the down and swallows hunting over the brow, out
 * where the hill falls away. Every path is a closed-form function of time, so all of it
 * runs in two vertex shaders on both backends with no per-frame CPU work, and a capture
 * at a given time always shows the same sky. A line clear sends the butterflies up; a big
 * one startles the swallows too.
 */
import * as THREE from 'three/webgpu';
import {
    attribute, cos, cross, dot, float, instancedBufferAttribute, mix, normalize, positionGeometry, sin, smoothstep,
    uniform, uniformArray, vec3,
} from 'three/tsl';
import { VERDANT_HILLS_VIEWS, verdantHillsEye } from './verdant-hills-composition.js';
import { verdantHillsMeadowCover } from './verdant-hills-meadow.js';
import { VERDANT_HILLS_CROWN, verdantHillsGroundHeight } from './verdant-hills-terrain.js';

const TAU = Math.PI * 2;
// Brimstone, cabbage white, chalkhill blue, small tortoiseshell, marbled white.
const WING_COLOURS = [0xf6e24a, 0xf7f4ea, 0x468bff, 0xff7623, 0xf4efe0];

/** Rounded forewings and scalloped hindwings, hinged down the body. Edge ink and
 * the little eye spots are interpolated from the fans, so even the nearest pair
 * can bank through the light without a texture or an alpha-tested quad. */
function createButterflyGeometry() {
    const positions = [];
    const marks = [];
    const fans = [
        [[0.38, -0.22], [0, -0.46], [0.56, -0.81], [0.9, -0.84], [1, -0.69],
            [0.97, -0.42], [0.85, -0.14], [0.63, 0.1], [0, 0.32]],
        [[0.34, 0.35], [0, 0.04], [0.64, 0.09], [0.75, 0.32], [0.7, 0.53],
            [0.56, 0.57], [0.47, 0.74], [0.25, 0.7], [0, 0.36]],
    ];
    for (const side of [-1, 1]) {
        for (const fan of fans) {
            for (let i = 1; i < fan.length; i += 1) {
                for (const j of [0, i, i === fan.length - 1 ? 1 : i + 1]) {
                    const [x, z] = fan[j];
                    positions.push(x * side, x * (1 - x) * 0.43, z);
                    marks.push(j === 0 ? 0 : 1, j === 3 || j === 6 ? 1 : 0);
                }
            }
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('mark', new THREE.Float32BufferAttribute(marks, 2));
    return geometry;
}

/** A swallow gliding toward -Z: slim body, swept wings, forked tail; `wing` runs 0 (body) to 1 (tip). */
function createSwallowGeometry() {
    const triangles = [
        [[0, 0, -0.34, 0], [-0.045, 0, 0, 0], [0.045, 0, 0, 0]],
        [[-0.045, 0, 0, 0], [-0.1, 0, 0.5, 0], [0, 0, 0.26, 0]],
        [[0.045, 0, 0, 0], [0, 0, 0.26, 0], [0.1, 0, 0.5, 0]],
        [[-0.045, 0, 0, 0], [0, 0, 0.26, 0], [0.045, 0, 0, 0]],
    ];
    [-1, 1].forEach((side) => {
        triangles.push(
            [[side * 0.04, 0, -0.14, 0], [side * 0.46, 0, -0.02, 0.5], [side * 0.04, 0, 0.06, 0]],
            [[side * 0.46, 0, -0.02, 0.5], [side * 0.98, 0, 0.3, 1], [side * 0.42, 0, 0.1, 0.5]],
            [[side * 0.04, 0, 0.06, 0], [side * 0.46, 0, -0.02, 0.5], [side * 0.42, 0, 0.1, 0.5]],
        );
    });
    const positions = [];
    const wings = [];
    triangles.forEach((triangle) => triangle.forEach(([x, y, z, wing]) => {
        positions.push(x, y, z);
        wings.push(wing);
    }));
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('wing', new THREE.Float32BufferAttribute(wings, 1));
    return geometry;
}

/** How quickly the butterflies and swallows follow what the frame asks of them (per second). */
const LIFE_EASE = 2.5;

export class VerdantHillsLife {
    constructor({ light, tier, rng = Math.random }) {
        this.light = light;
        this.tier = tier;
        this.rng = rng;
        this.group = new THREE.Group();
        this.group.name = 'VerdantHillsLife';
        this.uFlutter = uniform(0);
        this.uStartle = uniform(0);
        // The swallows' wingbeat, carried forward at the rate of the moment: a startle quickens
        // the wings without throwing them to another point of their beat.
        this.uWingClock = uniform(0);
        this.owned = [];
        this.butterflies = 0;
        this.swallows = 0;
    }

    build() {
        this.buildButterflies();
        this.buildSwallows();
        return this;
    }

    buildButterflies() {
        const { light, rng } = this;
        const count = Math.max(0, Math.floor(this.tier.birds * 2));
        this.butterflies = count;
        if (!count) return;
        const [eyeX, , eyeZ] = verdantHillsEye(VERDANT_HILLS_VIEWS.landscape);
        const homes = new Float32Array(count * 4); // x, y, z, seed
        const looks = new Float32Array(count * 4); // colour, size, beat, range
        for (let i = 0; i < count; i += 1) {
            let x = 0;
            let z = 0;
            for (let attempt = 0; attempt < 30; attempt += 1) {
                const depth = 5.5 + rng() ** 1.3 * 12;
                const angle = (rng() * 2 - 1) * 0.74;
                x = eyeX + Math.sin(angle) * depth;
                z = eyeZ - Math.cos(angle) * depth;
                if (verdantHillsMeadowCover(x, z) > 0.5) break;
            }
            // Two close flights over the flowers on either side of the playfield.
            if (i < 2) {
                x = eyeX + (i ? 2.45 : -2.35);
                z = eyeZ - (i ? 4.65 : 4.1);
            }
            homes.set([x, verdantHillsGroundHeight(x, z) + 0.7 + rng() * 0.6, z, rng()], i * 4);
            looks.set(
                [Math.floor(rng() * WING_COLOURS.length), 0.055 + rng() * 0.034, 13 + rng() * 9, 1.2 + rng() * 2.4],
                i * 4,
            );
            if (i < 2) {
                looks[i * 4] = i ? 2 : 3;
                looks[i * 4 + 1] = 0.09;
                looks[i * 4 + 3] = 0.68;
                homes[i * 4 + 1] = verdantHillsGroundHeight(x, z) + 0.83;
            }
        }
        const home = instancedBufferAttribute(new THREE.InstancedBufferAttribute(homes, 4));
        const look = instancedBufferAttribute(new THREE.InstancedBufferAttribute(looks, 4));
        const material = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
        material.name = 'VerdantHillsButterflies';
        const t = light.uTime;
        const phase = home.w.mul(TAU);
        // A butterfly never flies straight: it loops from flower to flower and bobs as it goes.
        const reach = look.w.mul(this.uFlutter.mul(1.4).add(1));
        const rate = home.w.mul(0.3).add(0.34);
        const path = (time) => vec3(
            sin(time.mul(rate).add(phase)).mul(reach)
                .add(sin(time.mul(rate).mul(2.3).add(phase.mul(1.7))).mul(reach.mul(0.4))),
            sin(time.mul(rate).mul(1.9).add(phase.mul(2.1))).mul(0.34)
                .add(sin(time.mul(7.3).add(phase.mul(5))).mul(0.07)),
            cos(time.mul(rate).mul(0.8).add(phase.mul(1.3))).mul(reach)
                .add(cos(time.mul(rate).mul(2.7).add(phase)).mul(reach.mul(0.35))),
        );
        const lifted = vec3(0, this.uFlutter.mul(home.w.mul(1.6).add(0.8)), 0);
        // A startled flight can otherwise brush the lens and cover most of a card.
        const flight = home.xyz.add(path(t)).add(lifted);
        const position = vec3(flight.xy, flight.z.min(eyeZ - 3.1));
        const flat = path(t.add(0.12)).sub(path(t)).mul(vec3(1, 0, 1)).add(vec3(0.0001, 0, 0.0002));
        const heading = normalize(flat);
        const right = normalize(cross(heading, vec3(0, 1, 0)));
        // Wings clap over the back, then open flat: the beat lives mostly above the body.
        const mark = attribute('mark', 'vec2');
        const bank = sin(t.mul(rate).mul(1.7).add(phase)).mul(0.54);
        const beat = sin(t.mul(look.z).add(phase.mul(9))).mul(0.62).add(0.52);
        const span = positionGeometry.x.mul(look.y);
        const angle = beat.add(bank.mul(positionGeometry.x.sign()));
        const local = vec3(
            span.mul(cos(angle)),
            span.abs().mul(sin(angle)).add(positionGeometry.y.mul(look.y)),
            positionGeometry.z.mul(look.y),
        );
        material.positionNode = position.add(right.mul(local.x)).add(vec3(0, local.y, 0)).sub(heading.mul(local.z));
        // Rounded: read interpolated, a colour index a bit under itself truncated to the one before.
        const wingColour = look.x.add(0.5).toInt();
        const tone = uniformArray(WING_COLOURS.map((hex) => new THREE.Color(hex))).element(wingColour);
        // Lit from either side, a little darker at the wing's root, and glowing against the sun.
        const ink = smoothstep(0.72, 0.96, mark.x);
        const pearl = smoothstep(0.52, 0.66, mark.y).mul(smoothstep(0.91, 0.8, mark.y));
        const velvet = mix(tone.mul(1.2), vec3(0.023, 0.012, 0.046), ink);
        const lit = mix(velvet, vec3(1, 0.94, 0.75), pearl)
            .mul(light.uSunColor.mul(0.3).mul(light.sunlight()).add(light.ambient(vec3(0, 1, 0))));
        material.colorNode = light.haze(lit, { world: position });
        const mesh = new THREE.InstancedMesh(createButterflyGeometry(), material, count);
        mesh.name = 'VerdantHillsButterflies';
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false;
        mesh.castShadow = false;
        this.group.add(mesh);
        this.owned.push(material, mesh.geometry);
    }

    buildSwallows() {
        const { light, rng } = this;
        const count = Math.max(0, Math.floor(this.tier.birds));
        this.swallows = count;
        if (!count) return;
        const data = new Float32Array(count * 4); // seed, lane, height, size
        for (let i = 0; i < count; i += 1) data.set([rng(), rng(), rng(), 0.55 + rng() * 0.3], i * 4);
        const bird = instancedBufferAttribute(new THREE.InstancedBufferAttribute(data, 4));
        const material = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
        material.name = 'VerdantHillsSwallows';
        const t = light.uTime;
        const phase = bird.x.mul(TAU);
        // Swallows quarter the air off the brow in long figures of eight, level with the
        // crown of the hill, and tower when something startles them.
        const rate = bird.x.mul(0.16).add(0.3);
        const wide = bird.y.mul(46).add(28).mul(this.uStartle.mul(0.5).add(1));
        const deep = bird.y.mul(26).add(18);
        const path = (time) => vec3(
            sin(time.mul(rate).add(phase)).mul(wide),
            sin(time.mul(rate).mul(2).add(phase.mul(1.3))).mul(bird.z.mul(2.4).add(0.8))
                .add(bird.z.mul(11).add(VERDANT_HILLS_CROWN - 3))
                .add(this.uStartle.mul(bird.x.mul(14).add(6))),
            sin(time.mul(rate).mul(2).add(phase.mul(2))).mul(deep).sub(58),
        );
        const position = path(t);
        const heading = normalize(path(t.add(0.1)).sub(position).add(vec3(0.0001, 0, 0)));
        const right = normalize(cross(heading, vec3(0, 1, 0)));
        const up = cross(right, heading);
        const wing = attribute('wing', 'float');
        // A few quick beats, then a glide; a startled bird only beats.
        const beating = smoothstep(-0.2, 0.4, sin(t.mul(1.1).add(bird.x.mul(40)))).max(this.uStartle);
        const flap = sin(this.uWingClock.add(bird.x.mul(31))).mul(beating)
            .add(float(0.12).mul(beating.oneMinus()));
        // Bank into the turn.
        const bank = dot(normalize(path(t.add(0.4)).sub(position)), right).mul(0.9);
        const local = positionGeometry.add(vec3(0, wing.mul(flap).mul(0.3), 0)).mul(bird.w);
        const tilted = up.add(right.mul(bank));
        material.positionNode = position.add(right.mul(local.x)).add(tilted.mul(local.y)).sub(heading.mul(local.z))
            .add(tilted.mul(local.x.mul(bank).mul(-0.5)));
        // Blue-black above; seen against the bright valley they are almost silhouettes.
        material.colorNode = light.haze(mix(vec3(0.02, 0.025, 0.045), vec3(0.09, 0.07, 0.06), wing.mul(0.3)), {
            world: position,
        });
        const mesh = new THREE.InstancedMesh(createSwallowGeometry(), material, count);
        mesh.name = 'VerdantHillsSwallows';
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false;
        mesh.castShadow = false;
        this.group.add(mesh);
        this.owned.push(material, mesh.geometry);
    }

    /**
     * The butterflies lift and the swallows tower as the game stirs them. Both follow the frame
     * over a moment rather than in one step (a quad sends the birds up, it does not move them
     * forty metres between two frames), and settle back as slowly as the frame lets them.
     */
    update(frame = {}, dt = 1 / 60) {
        const read = (value) => (Number.isFinite(value) ? THREE.MathUtils.clamp(value, 0, 1) : 0);
        const step = Number.isFinite(dt) ? THREE.MathUtils.clamp(dt, 0, 0.25) : 0;
        const ease = 1 - Math.exp(-LIFE_EASE * step);
        this.uFlutter.value += (read(frame.flutter) - this.uFlutter.value) * ease;
        this.uStartle.value += (read(frame.flock) - this.uStartle.value) * ease;
        this.uWingClock.value = (this.uWingClock.value + step * (13 + 5 * this.uStartle.value)) % (TAU * 1000);
    }

    dispose() {
        this.group.traverse((object) => {
            if (object.isInstancedMesh) object.dispose();
        });
        this.owned.forEach((resource) => resource.dispose());
        this.owned.length = 0;
        this.group.removeFromParent();
        this.group.clear();
    }
}
