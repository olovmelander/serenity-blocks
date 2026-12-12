/**
 * Ice crystals catch the light along a moving front. Each path is a cubic in
 * bearing and elevation. The particles arrive in order, then drift apart and
 * fall. They stand behind the peaks, so even the longest tails set into the land.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, If, abs, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, cos, dot, exp,
    float, instanceIndex, instancedBufferAttribute, max, mix, positionGeometry, sin, smoothstep,
    uniform, uniformArray, uv, varyingProperty, vec2, vec3, vec4,
} from 'three/tsl';

const GOLD = [1, 0.53, 0.11];
const PEARL = [1, 0.88, 0.55];
const ROSE = [1, 0.12, 0.36];
const ICE = [0.31, 0.89, 1];
const VIOLET = [0.69, 0.34, 1];
const ROWS = 4;
const SIDES = [-1, 1];

// On the flanks, a horizontal screen edge subtends a lower elevation than at the centre.
function trailPoint(pair, x0, y0, x1, y1, base, height) {
    let a = base + y0 * height;
    let b = base + y1 * height;
    if (base > 0) {
        a = Math.atan(Math.tan(a) * Math.cos(x0));
        b = Math.atan(Math.tan(b) * Math.cos(x1));
    }
    pair.set(x0, a, x1, b);
}

export class AuroraTrails {
    constructor(parent, preset, u, random) {
        this.slots = preset.enablePost ? 12 : 8;
        this.grains = Math.max(100, Math.round(preset.spindriftCount * 0.8));
        this.data = Array.from({ length: this.slots * ROWS }, () => new THREE.Vector4());
        this.end = new Float64Array(this.slots);
        this.motion = uniform(1);
        this.gain = uniform(1);
        const table = uniformArray(this.data, 'vec4');
        const count = this.grains * this.slots;
        const seeds = new Float32Array(count * 4);
        for (let i = 0; i < count; i += 1) {
            seeds[i * 4] = ((i % this.grains) + random()) / this.grains;
            seeds[i * 4 + 1] = random();
            seeds[i * 4 + 2] = random();
            seeds[i * 4 + 3] = random();
        }
        const seed = instancedBufferAttribute(new THREE.InstancedBufferAttribute(seeds, 4));
        const material = new THREE.MeshBasicNodeMaterial({
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            fog: false,
            premultipliedAlpha: true,
        });
        const shine = varyingProperty('vec3', 'auroraTrailLight');
        material.vertexNode = Fn(() => {
            const slot = instanceIndex.div(this.grains).toInt().mul(ROWS).toVar();
            const life = table.element(slot.add(2)).toVar();
            const s = seed.x.toVar();
            const age = u.time.sub(life.x).sub(s.mul(life.y)).toVar();
            const clip = vec4(0, 0, 2, 1).toVar();
            shine.assign(vec3(0));
            If(age.greaterThanEqual(0).and(age.lessThan(life.z)), () => {
                const a = table.element(slot).toVar();
                const b = table.element(slot.add(1)).toVar();
                const hue = table.element(slot.add(3)).toVar();
                const k = clamp(age.div(life.z), 0, 1).toVar();
                const t = s.oneMinus().toVar();
                const curve = a.xy.mul(t.mul(t).mul(t)).add(a.zw.mul(t.mul(t).mul(s).mul(3)))
                    .add(b.xy.mul(t.mul(s).mul(s).mul(3))).add(b.zw.mul(s.mul(s).mul(s)))
                    .toVar();
                const scatter = seed.z.mul(seed.z).mul(hue.w).toVar();
                const width = scatter.mul(k.mul(0.9).add(0.19)).add(0.0015);
                const phase = seed.y.mul(2 * Math.PI).add(k.mul(1.7)).toVar();
                const flight = vec2(cos(phase), sin(phase)).mul(width)
                    .sub(vec2(0, k.mul(k).mul(scatter.mul(1.45).add(0.024)))).mul(this.motion);
                const at = curve.add(flight).toVar();
                const dir = vec3(cos(at.y).mul(sin(at.x)), sin(at.y), cos(at.y).mul(cos(at.x)).negate());
                const point = cameraProjectionMatrix.mul(cameraViewMatrix)
                    .mul(vec4(cameraPosition.add(dir.mul(4700)), 1)).toVar();
                const flare = smoothstep(0.91, 1, seed.w).toVar();
                const size = max(u.viewHeight.div(720), 0.76)
                    .mul(seed.w.mul(3.1).add(2.4).add(flare.mul(9))).mul(k.mul(-0.49).add(1));
                const delta = positionGeometry.xy.mul(vec2(float(1).div(u.aspect), 1))
                    .mul(size.mul(2).div(u.viewHeight));
                clip.assign(vec4(point.xy.add(delta.mul(point.w)), point.z, point.w));
                const tail = k.oneMinus().mul(k.oneMinus()).mul(seed.y.mul(0.6).add(0.4));
                const head = exp(k.mul(-13)).mul(1.9);
                const taper = smoothstep(0, 0.09, s).mul(smoothstep(0.8, 1, s).oneMinus());
                const energy = tail.add(head).mul(life.w).mul(taper).mul(flare.mul(1.7).add(0.62));
                shine.assign(mix(hue.rgb, vec3(1), flare.mul(0.44)).mul(energy).mul(this.gain));
            });
            return clip;
        })();
        material.outputNode = Fn(() => {
            const p = uv().sub(0.5).mul(2);
            const r2 = dot(p, p);
            const core = exp(r2.mul(-9));
            const glint = exp(abs(p.x.mul(p.y)).mul(-56)).mul(exp(r2.mul(-3.4))).mul(0.39);
            return vec4(shine.mul(core.add(glint).add(exp(r2.mul(-3)).mul(0.11))), 0);
        })();
        this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, count);
        this.mesh.name = 'Aurora — trails of starlight';
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = -870;
        this.warmed = false;
        this.mesh.onAfterRender = () => { this.warmed = true; };
        parent.add(this.mesh);
        this.reset();
    }

    reset() {
        this.end.fill(-Infinity);
        for (let i = 2; i < this.data.length; i += ROWS) this.data[i].set(-100, 0, 0, 0);
        this.mesh.visible = !this.warmed;
    }

    // Keep the longest-lived gestures when a high-speed run fills the pool.
    arc(side, color, delay, duration, tail, power, spread, path) {
        let slot = 0;
        for (let i = 1; i < this.slots && this.end[slot] > this.now; i += 1) {
            if (this.end[i] < this.end[slot]) slot = i;
        }
        const end = this.now + delay + duration + tail;
        if (end < this.end[slot]) return;
        const [x0, y0, x1, y1, x2, y2, x3, y3] = path;
        const index = slot * ROWS;
        const origin = this.bearing + side * this.edge;
        const span = this.span * side;
        const base = side > 0 ? this.floor : 0;
        const h = this.top - base;
        trailPoint(this.data[index], origin + x0 * span, y0, origin + x1 * span, y1, base, h);
        trailPoint(this.data[index + 1], origin + x2 * span, y2, origin + x3 * span, y3, base, h);
        this.data[index + 2].set(this.now + delay, duration, tail, power);
        this.data[index + 3].set(color[0], color[1], color[2], spread);
        this.end[slot] = end;
    }

    launch(cue, top, tangent) {
        const { side, color, variation } = cue;
        this.top = top;
        // The large, mirrored fans still rise from the lake. Small gestures need
        // the unobstructed strip of sky above the score on the right.
        const fan = cue.kind === 'perfect' || cue.kind === 'quad' || cue.kind === 'level';
        this.floor = fan ? 0 : cue.scoreElevation;
        this.bearing = cue.azimuth;
        this.edge = cue.halfWidth * 1.06;
        this.span = Math.max(0.04, Math.min(0.59, Math.atan(tangent) - this.edge)) * this.motion.value;
        const bend = variation * 0.13;
        if (cue.kind === 'lock') {
            this.arc(side, color, 0, 0.39, 0.42, 0.42, 0.029, [
                0.03, 0.24, 0.19, 0.29, 0.21, 0.39, 0.13 + bend, 0.45,
            ]);
        } else if (cue.kind === 'drop') {
            this.arc(side, color, 0, 0.29, 0.79, 0.78, 0.052, [
                0.37 + bend, 0.78, 0.32, 0.6, 0.24, 0.38, 0.11, 0.14,
            ]);
        } else if (cue.kind === 'clear') {
            for (let i = 0; i < cue.lines; i += 1) {
                this.arc(i === 1 ? -side : side, i === 2 ? ROSE : color, i * 0.14, 0.72, 0.96, 1.25, 0.064, [
                    0.02, 0.26, 0.32, 0.38 + i * 0.08, 0.56 + bend, 0.36 + i * 0.18,
                    0.66 - i * 0.12, 0.64 + i * 0.12,
                ]);
            }
        } else if (cue.kind === 'quad' || cue.kind === 'perfect') {
            const gold = cue.kind === 'perfect';
            for (const sign of SIDES) {
                // Long outer bows followed by a second, steeper pair and a falling gold train.
                this.arc(sign, gold ? GOLD : VIOLET, 0, 0.92, 1.44, 2.45, 0.104, [
                    0, 0.27, 0.51, 0.36, 0.73, 0.48, 0.92, 0.89,
                ]);
                this.arc(sign, gold ? PEARL : ICE, 0.17, 0.96, 1.14, 1.85, 0.075, [
                    0.04, 0.29, 0.36, 0.43, 0.53, 0.65, 0.44, 0.94,
                ]);
                if (gold) {
                    this.arc(sign, GOLD, 0.57, 1.39, 1.94, 2.5, 0.14, [
                        0.03, 0.92, 0.33, 0.54, 0.93, 1.16, 0.79, 0.45,
                    ]);
                    this.arc(sign, PEARL, 0.91, 1.13, 1.39, 1.8, 0.11, [
                        0, 0.91, 0.36, 0.71, 0.75, 0.99, 0.87, 0.64,
                    ]);
                }
            }
        } else if (cue.kind === 'twist' || cue.kind === 'spin') {
            const twist = cue.kind === 'twist';
            this.arc(side, VIOLET, 0.02, 0.97, 0.92, twist ? 1.52 : 0.78, 0.052, [
                0.41, 0.48, 0.92, 0.85, -0.21, 0.68, 0.37, 0.37,
            ]);
            if (twist) {
                this.arc(-side, ICE, 0.28, 1, 0.97, 1.29, 0.061, [
                    0.29, 0.46, 0.57, 0.72, 0.12, 0.72, 0.17, 0.38,
                ]);
            }
        } else if (cue.kind === 'cascade') {
            for (let i = 0; i < Math.min(5, cue.depth); i += 1) {
                const x = 0.16 + i * 0.09;
                this.arc(i % 2 ? side : -side, i % 2 ? color : VIOLET, i * 0.13, 0.64, 0.97, 1.65, 0.053, [
                    x + 0.14, 0.91 - i * 0.055, x + 0.04, 0.71, x, 0.51, x + 0.088, 0.26,
                ]);
            }
        } else if (cue.kind === 'pair') {
            for (const sign of SIDES) {
                for (let i = 0; i < 2; i += 1) {
                    const h = 0.48 + i * 0.086;
                    this.arc(sign, i ? GOLD : ROSE, i * 0.2, 0.86, 1.18, 1.91, 0.064, [
                        0, h, 0.27, h + 0.08, 0.64, h - 0.08, 1, h + 0.05,
                    ]);
                }
            }
        } else if (cue.kind === 'streak') {
            const sign = cue.combo % 2 ? side : -side;
            this.arc(sign, color, 0, 1.17, 1.24, 1.74, 0.09, [
                1, 0.67, 0.52, 0.3, 0.49, 0.83, 0, 0.9,
            ]);
        } else if (cue.kind === 'level') {
            for (const sign of SIDES) {
                this.arc(sign, PEARL, 0.1, 1.25, 1.32, 1.31, 0.092, [
                    0.34, 0.16, 0.36, 0.57, 0.41, 0.71, 0.39, 0.88,
                ]);
            }
        }
    }

    update(time, director, tangent) {
        this.now = time;
        this.motion.value = director.reducedMotion ? 0.19 : 1;
        this.gain.value = (director.reducedMotion ? 0.35 : 1) * (0.32 + 0.68 * director.flashing)
            * (1 - director.hush) * (1 - director.heatFever * 0.32);
        for (let i = 0; i < director.traceCount; i += 1) {
            this.launch(director.traces[i], director.skyTop, tangent);
        }
        let live = this.slots;
        while (live > 0 && this.end[live - 1] <= time) live -= 1;
        this.mesh.visible = !this.warmed || live > 0;
        this.mesh.count = Math.max(live, 1) * this.grains;
    }

    dispose() {
        this.mesh.removeFromParent();
        this.mesh.geometry.dispose();
        this.mesh.material.dispose();
        this.mesh.dispose();
    }
}
