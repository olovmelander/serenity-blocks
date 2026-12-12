/** Pose the Blender performance in the live world, from the silk to Vesper. */
import * as THREE from 'three/webgpu';
import { HATCH } from './vesper-chrysalis-cycle.js';
import {
    DEG, EYE, HEART_DROP, fovForAspect, lerp, smooth,
} from './vesper-chrysalis-tsl.js';

const {
    split, escape, open, lift, star, empty,
} = HATCH;
const GOLD = [1.32, 0.81, 0.29];

export function wingFrame(age, stir, motion, drift) {
    if (age < split || age >= empty) {
        const press = Math.max(stir, age >= 0 && age < split ? smooth(0, split, age) : 0);
        return 1 + 11 * press + (1 - press) * (1 + Math.sin(drift * 1.65)) * motion;
    }
    if (age < escape) return lerp(12, 64, smooth(split, escape, age));
    if (age < open) return lerp(64, 92, smooth(escape, open, age));
    if (age < lift) return lerp(92, 160, (age - open) / (lift - open));
    const s = age - lift;
    // A long recovery, compressed downstroke, then a short glide.
    const beats = (s * 1.36 + 0.13 * Math.sin(s * 2.3)) * motion;
    const frame = beats * 28;
    return frame < 12 ? frame + 160 : 172 + ((frame - 12) % 28);
}

export class Flight {
    constructor() {
        this.path = new THREE.CatmullRomCurve3(Array.from({ length: 8 }, () => new THREE.Vector3()));
        this.tangent = new THREE.Vector3();
        this.tip = [0, 0, 0];
        this.lastDrop = -1;
        this.lastAge = -1;
    }

    /** The dive and the turn occupy the free columns. Cross the card at speed
     * only once. In portrait, stay in the cap above it. The two cameras see the
     * same 3D flight, down to the little lift before the feet touch water. */
    soar(world, mesh, age, strength) {
        const { aspect, perch, cycle } = world;
        const t = smooth(lift, star, age);
        const { points } = this.path;
        const width = Math.tan((fovForAspect(aspect) * DEG) / 2) * aspect;
        const tall = perch.y > 4 || aspect < 0.9;
        const side = perch.x > 3 ? -1 : 1;
        const curve = ((cycle.animal.index % 3) - 1) * 0.055;
        const start = points[0].copy(mesh.position);
        const { z } = start;
        const point = (i, x, y, d) => {
            const depth = tall ? -z * (1 + (d - 55) * 0.003) : d;
            const height = tall ? EYE.y + ((start.y - EYE.y) * depth) / -z + (y - 18) * 0.1 : y;
            points[i].set(x * width * depth * side, height, -depth);
        };
        point(1, -0.59 + curve, 21, 60);
        point(2, -0.585, 12.5, 48);
        point(3, -0.45 + curve, 8.6, 48);
        point(4, 0.7, 9.2, 55);
        point(5, 0.735 + curve, 15, 64);
        point(6, 0.734, 28, 79);
        points[7].copy(world.u.starDir.value).multiplyScalar(121);
        if (world._camera) points[7].add(world._camera.position);
        if (strength < 1) {
            // The same destination on a gentle arc, with no last-second leap.
            for (let i = 1; i < 7; i++) {
                this.tangent.lerpVectors(start, points[7], smooth(0, 7, i));
                points[i].lerp(this.tangent, 1 - strength);
            }
        }
        const { position, scale, rotation } = mesh;
        this.path.getPoint(t, position);
        this.path.getTangent(t, this.tangent);
        const speed = smooth(0, 0.14, t) * (1 - smooth(0.82, 1, t));
        const lean = -Math.atan2(this.tangent.x, Math.abs(this.tangent.y) + 0.1);
        rotation.z += lean * speed * strength * 0.82;
        rotation.x += (0.25 + 0.26 * Math.sin(t * 11)) * strength * speed;
        rotation.y += (this.tangent.z * 0.54 + 0.55 * Math.cos(t * 13)) * strength * speed;
        position.y += Math.sin((age - lift) * 8.5) * 0.39 * speed * strength;
        scale.multiplyScalar((1 - smooth(0.69, 1, t)) * (1 - 0.47 * speed));
    }

    update(world) {
        const {
            cycle: c, u, parts, time, drift, reducedMotion, perch,
        } = world;
        const { age, animal, split: broken } = c;
        const { mesh } = world.imago;
        const calm = reducedMotion ? 0.25 : 1;
        const birth = age >= 0 && age < empty;
        const emerge = birth ? smooth(split + 0.37, escape + 0.5, age) : 0;
        const spread = birth ? smooth(escape - 0.35, open, age) : 0;
        const flare = smooth(star - 1.15, star, age) * (1 - smooth(star, star + 2.5, age));
        const press = Math.max(c.stir, u.beat.value.z);
        u.shellPhase.value.set(c.ripe, broken, c.shell, c.growth);
        u.hatch.value.set(press, c.depart, c.spinning, flare);
        u.airborne.value = c.depart * (1 - smooth(star - 1.65, star, age));
        u.silk.value.fromArray(animal.silk);
        u.velvet.value.fromArray(animal.velvet);
        u.jewel.value.fromArray(animal.eye);
        u.pattern.value.fromArray(animal.pattern);
        parts.chrysalis.open(broken);
        const { position, scale, rotation } = mesh;
        const breathe = Math.sin(drift * 2.3) * calm;
        const still = Math.min(1, perch.wings * 1.39);
        // Keep the entire stroke in the camera frustum, even at 21:9. Above a
        // portrait board the animal has to stay on the same ray as its perch
        // as it moves closer. Keeping the original height cuts off the wings.
        const cap = smooth(3, 10, perch.y);
        const lens = Math.tan((fovForAspect(world.aspect) * DEG) / 2);
        const span = lerp(Math.min(17.65, (lens + 0.078) * 28.5), 6.8, cap) * still;
        const growth = smooth(0.28, 0.9, c.growth);
        scale.set(
            lerp(3.55 + press * 0.68, span, spread),
            lerp(6.7, span, spread),
            lerp(1.95, span, spread),
        ).multiplyScalar(growth);
        const hang = world.relicHeart;
        const at = world.relicAt;
        const depth = hang[2] + 14 * emerge;
        const descent = lerp(2.78, ((EYE.y - hang[1]) * 14) / hang[2] + 1.65, cap);
        position.set(
            (hang[0] * depth) / hang[2],
            hang[1] + 0.77 * c.growth - descent * emerge + breathe * 0.18,
            depth,
        );
        const launch = smooth(lift - 0.55, lift, age) * (1 - smooth(lift, lift + 0.5, age));
        position.y += launch * 0.62 * calm;
        rotation.order = 'YXZ';
        rotation.set(-0.09 + 0.047 * breathe + 0.12 * launch, Math.atan2(-position.x, -depth)
            + Math.sin(drift * 0.77) * 0.14 * calm, -0.075 + Math.cos(drift * 0.92) * 0.085 * calm);
        if (birth && age >= lift) this.soar(world, mesh, age, calm);
        const frame = wingFrame(age, press, calm, drift);
        world.imago.pose(frame);
        mesh.updateMatrix();
        if (spread > 0) {
            // A raised hindwing on the bank can put a swallowtail below the
            // water. Lift smoothly just before contact, including in the mirror.
            let low = Infinity;
            for (let i = 0; i < 4; i++) low = Math.min(low, world.imago.tip(i, this.tip)[1]);
            const liftBy = 0.5 * (1.1 - low + Math.hypot(1.1 - low, 0.94));
            position.y += liftBy * spread;
            mesh.updateMatrix();
        }
        const bright = 0.74 + c.ripe * 0.59 + press * 0.43 - spread * 0.31;
        u.butterfly.value.set(position.x, position.y, position.z, bright * (1 - world.sleep * 0.65));
        if (age < this.lastAge || age < 0 || (age >= empty && this.lastAge < empty)) this.lastDrop = -1;
        this.lastAge = age;
        if (c.spinning > 0) {
            const tick = Math.floor(age * (reducedMotion ? 4 : 15));
            if (tick !== this.lastDrop) {
                this.lastDrop = tick;
                const end = [at[0], at[1] - HEART_DROP * c.growth, at[2]];
                world.dust.emit({
                    at: [at[0] + Math.sin(age * 5) * 7, at[1] + 8, at[2]],
                    time,
                    n: Math.ceil(3 * world.dustShare()),
                    rgb: tick % 2 ? animal.silk : GOLD,
                    home: end,
                    size: 0.24,
                    scatter: 1.65,
                    life: [0.7, 1.16],
                });
            }
        }
        if (!birth) return;
        this.cues(world, calm);
        // Emit at a fixed cadence, bounded independently of frame rate. A
        // repeated draw of the same instant, including a mirror, emits nothing.
        const tick = Math.floor(age * (reducedMotion ? 6 : 24));
        if (tick <= this.lastDrop) return;
        this.lastDrop = tick;
        const n = Math.max(1, Math.round(2.4 * world.dustShare()));
        if (age > escape && age < star - 0.15) {
            for (let i = 0; i < 4; i++) {
                world.imago.tip(i, this.tip);
                world.dust.emit({
                    at: this.tip,
                    n: age > lift ? n : 1,
                    time,
                    spread: 1.35,
                    scatter: 0.18,
                    size: age > lift ? 0.36 : 0.23,
                    life: [0.85, 2.3],
                    rgb: i % 2 ? GOLD : animal.silk,
                });
            }
        } else if (age > star) {
            world.dust.emit({
                at: [hang[0], hang[1] + (0.5 - c.shell) * 10, hang[2]],
                n: n * 2,
                time,
                rgb: tick % 2 ? GOLD : animal.silk,
                vel: [0, 5, 0],
                spread: 4,
                scatter: 5,
                size: 0.34,
            });
        }
    }

    cues(world, calm) {
        const { cycle: c, time, relicHeart: h } = world;
        const { age, animal } = c;
        if (age >= split + 0.52 && c.cue < 1) {
            c.cue = 1;
            world.threadPulse(time, 0, 1.3, animal.silk);
            world.chimeNow(time, 1, animal.eye);
            world.dust.emit({
                at: h,
                time,
                n: Math.round(106 * world.dustShare() * calm),
                rgb: animal.silk,
                spread: 14,
                scatter: 3.2,
                stagger: 0.5,
                size: 0.35,
            });
        }
        if (age >= open && c.cue < 2) {
            c.cue = 2;
            world.bloomWaveNow(time, 1);
            world.ring(h[0], h[2], time, 1.1, animal.silk, 2.2);
        }
        if (age >= lift && c.cue < 3) {
            c.cue = 3;
            world.burstNow(time, calm * 0.9);
            world.chimeNow(time, 0.8, animal.silk);
            world.lift.hit(0.77, time);
        }
        if (age >= star - 0.34 && c.cue < 4) {
            c.cue = 4;
            world.meteorShower(time, 5, animal.index + 43);
            world.starFlare.hit(1.4, time);
            world.gild.hit(0.65, time);
        }
    }
}
