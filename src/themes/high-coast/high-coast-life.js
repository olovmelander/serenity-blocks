/**
 * High Coast — gulls over the bay, and the lighthouse's light.
 *
 *  - Gulls wheel on the air over the water in slow circles (closed form in the clock), wings
 *    flapping now and then; the great rebound (four lines) startles them: they lift off the
 *    shores in a burst and climb before settling back to their rounds (a second quad lifts them
 *    higher while they still climb). Hot play draws them in over the bay, riding higher.
 *  - The lighthouse on its far island shows its character after sunset (two flashes every ten
 *    seconds) and, while a back-to-back run lasts (or a perfect clear's glass holds), burns
 *    steady and sweeps its beam through the haze over the sea. A level-up, a back-to-back clear
 *    and the crown each give a long flash.
 */
import * as THREE from 'three/webgpu';
import {
    Fn,
    attribute,
    clamp,
    dot,
    exp,
    float,
    max,
    mix,
    normalWorld,
    normalize,
    positionGeometry,
    positionLocal,
    positionWorld,
    sin,
    smoothstep,
    uniform,
    uv,
    vec3,
    vec4,
} from 'three/tsl';
import { coastalGeometry } from './high-coast-wildlife.js';
import { Swell } from '../shared/swell.js';
import { EYE, mulberry32, smooth } from './high-coast-core.js';
import { aerial, airClarity } from './high-coast-light.js';

/** The gulls' circles: centre, radius, height, angular speed, phase. */
export function gullRounds(count = 18, seed = 0x6011) {
    const random = mulberry32(seed);
    const out = [];
    // Three rounds ride the updraught off the summit's own face, a hundred-odd metres out and a
    // little below the eye: those are the gulls the frame can see as birds, white against the bay
    // on either side of the card (the ones over the far bay are a pixel or two). Listed first, so
    // every tier has them.
    const centres = [
        [-31, -95, 134], [51, -119, 134], [-33, -172, 115],
        [-150, -700, 18], [300, -700, 18], [80, -1100, 18], [600, -1300, 18], [-300, -1300, 18], [250, -500, 18],
    ];
    for (let i = 0; i < count; i++) {
        const c = centres[i % centres.length];
        const near = c[2] > 50;
        out.push({
            x: c[0] + (random() - 0.5) * (near ? 30 : 160),
            z: c[1] + (random() - 0.5) * (near ? 30 : 160),
            r: near ? 16 + random() * 30 : 25 + random() * 70,
            h: c[2] + random() * (near ? 24 : 45),
            w: (0.18 + random() * 0.16) * (random() < 0.5 ? -1 : 1),
            phase: random() * Math.PI * 2,
            seed: random(),
        });
    }
    return out;
}

export function createLife(u, t, tier, lantern) {
    const rounds = gullRounds([8, 12, 18][Math.min(2, Math.max(0, tier.props))]);
    const gullGeo = coastalGeometry('gull');
    const flap = new Float32Array(rounds.length * 4);
    const flapAttr = new THREE.InstancedBufferAttribute(flap, 4).setUsage(THREE.DynamicDrawUsage);
    gullGeo.setAttribute('aFlap', flapAttr);
    const gullMat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    gullMat.name = 'HighCoastGulls';
    gullMat.fog = false;
    const fl = attribute('aFlap', 'vec4');
    gullMat.positionNode = Fn(() => {
        const p = positionLocal;
        // Wing tips beat up and down (the pace a constant; the amount per bird, per moment). How far
        // out along the wing a vertex lies is read from the bird itself: positionLocal already holds
        // the instance matrix, so its x is metres across the bay (read as a wing, it threw every
        // bird tens of metres apart: the gulls drew as nothing).
        const span = positionGeometry.x.abs();
        const tip = smoothstep(0.05, 0.76, span);
        const cycle = u.time.mul(fl.y.mul(3.0).add(9.0)).add(fl.y.mul(40.0));
        // Wrist leads, swept primaries follow. The body rides a little in counterphase.
        const beat = sin(cycle.sub(tip.mul(0.86))).mul(tip.mul(0.51)).sub(sin(cycle).mul(0.036));
        return p.add(vec3(0.0, beat.mul(fl.x), 0.0));
    })();
    gullMat.colorNode = Fn(() => {
        const P = positionWorld;
        const n = normalize(normalWorld);
        const region = attribute('aRegion', 'float');
        const mantle = mix(vec3(0.92, 0.9, 0.83), vec3(0.38, 0.45, 0.51), region.clamp(0, 1));
        const primary = mix(mantle, vec3(0.016, 0.024, 0.046), smoothstep(1.1, 1.65, region));
        const albedo = mix(primary, vec3(0.9, 0.42, 0.06), smoothstep(2.2, 2.8, region));
        const lit = albedo.mul(u.sun.mul(dot(n, u.sunDir).abs().mul(0.6).add(0.25)).mul(u.sunUp).add(u.fill.mul(1.1)));
        return vec4(aerial(u, P, lit), 1.0);
    })();
    const gulls = new THREE.InstancedMesh(gullGeo, gullMat, rounds.length);
    gulls.name = 'HighCoastGulls';
    gulls.frustumCulled = false;
    gulls.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    // The lighthouse's light: a glow facing the eye, and a beam ribbon rebuilt each frame.
    const glowGeo = new THREE.PlaneGeometry(1, 1);
    const glowMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    glowMat.name = 'HighCoastLanternGlow';
    glowMat.fog = false;
    const light = { flash: 0, beam: 0 };
    // How much of the beam shows across the view (0 when it points at the eye or away).
    const beamAcross = uniform(1.0);
    glowMat.colorNode = Fn(() => {
        const st = uv().sub(0.5).mul(2.0);
        const r2 = st.dot(st);
        const star = exp(st.y.abs().mul(-82)).mul(exp(st.x.abs().mul(-3.8)));
        const core = exp(r2.mul(-132)).mul(6.5).add(exp(r2.mul(-17)).mul(0.94))
            .add(exp(r2.mul(-4.2)).mul(0.16))
            .add(star.mul(1.75));
        const clarity = airClarity(u, positionWorld);
        return vec4(vec3(1.0, 0.86, 0.6).mul(core).mul(u.beacon.y.max(0.0)).mul(clarity.mul(0.7).add(0.3)), 1.0);
    })();
    const glow = new THREE.Mesh(glowGeo, glowMat);
    glow.name = 'HighCoastLanternGlow';
    glow.frustumCulled = false;
    glow.renderOrder = 31;
    const beamGeo = new THREE.BufferGeometry();
    const beamPos = new Float32Array(12);
    beamGeo.setAttribute('position', new THREE.BufferAttribute(beamPos, 3).setUsage(THREE.DynamicDrawUsage));
    beamGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 1, 1, 0, 1, 1], 2));
    beamGeo.setIndex([0, 2, 1, 1, 2, 3]);
    const beamMat = new THREE.MeshBasicNodeMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    beamMat.name = 'HighCoastLanternBeam';
    beamMat.fog = false;
    beamMat.colorNode = Fn(() => {
        const st = uv();
        const across = st.y.sub(0.5).mul(2.0);
        // A soft shaft: brightest by the lantern, dying away in the haze along its length.
        const lobes = across.abs().sub(0.38);
        const core = exp(across.mul(across).mul(-4.2)).add(exp(lobes.mul(lobes).mul(-62)).mul(0.62));
        const fade = exp(st.x.mul(-1.85)).mul(smoothstep(0.0, 0.017, st.x)).mul(smoothstep(0.58, 1, st.x).oneMinus());
        // Seen in the haze: stronger the more air the hour holds and the darker the sky.
        const air = u.hazeDensity.mul(0.5).add(u.mistDensity).add(0.3).mul(float(1.0).sub(u.day.mul(0.7)));
        return vec4(vec3(1.0, 0.88, 0.66).mul(core).mul(fade).mul(air)
            .mul(u.beacon.x)
            .mul(beamAcross)
            .mul(1.45), 1.0);
    })();
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.name = 'HighCoastLanternBeam';
    beam.frustumCulled = false;
    beam.renderOrder = 31;

    /**
     * The startle: a lift that rises in a couple of seconds and settles over half a minute. A second
     * quad lifts the flock still climbing higher instead of dropping it to the water to start again.
     */
    const startle = new Swell({
        attack: 0.6, release: 10, ceiling: 1.3, knee: 1,
    });
    const state = { gather: 0 };
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const sc = new THREE.Vector3();
    const pos = new THREE.Vector3();
    const toEye = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const side = new THREE.Vector3();
    const end = new THREE.Vector3();

    const part = {
        mesh: gulls,
        meshes: [gulls, glow, beam],
        light,
        reset() {
            startle.reset();
            state.gather = 0;
        },
        /** A quad (amount 1), the crown: the flock lifts off the shores and climbs. */
        startle(time, amount = 1) { startle.hit(amount, time); },
        update(time, dt, world) {
            const sea = world ? world.u.sea.value : 0;
            const heat = world ? world.heat.level : 0;
            const motion = world ? world.motion : 1;
            // The startle's lift, and the flock riding higher on the air as play heats.
            const lift = startle.valueAt(time) + heat * 0.3 * motion;
            // A chain draws them in: they gather lower over the near bay as it grows (eased); hot
            // play draws them in too.
            const asked = world ? Math.max(smooth(2, 6, world.combo), heat * 0.8) : 0;
            state.gather = (state.gather || 0) + (asked - (state.gather || 0)) * (1 - Math.exp(-0.8 * dt));
            const { gather } = state;
            rounds.forEach((g, i) => {
                const a = g.phase + time * g.w * (g.h > 60 ? 0.71 : 0.43);
                const r = g.r * (1 + lift * (g.h > 60 ? 0.22 : 0.8)) * (1 - gather * 0.35);
                const cx = g.x + (60 - g.x) * gather * 0.45;
                const cz = g.z + (-650 - g.z) * gather * 0.45;
                const climb = lift * (g.h > 60 ? 11 + 12 * g.seed : 40 + 60 * g.seed);
                const height = sea + g.h * (1 - gather * 0.4) + climb + Math.sin(time * 0.3 + g.seed * 9) * 3;
                pos.set(cx + Math.cos(a) * r, height, cz + Math.sin(a) * r);
                // Heading along the circle; banked into the turn.
                const heading = Math.atan2(Math.sin(a) * Math.sign(g.w), -Math.cos(a) * Math.sign(g.w));
                e.set(0, heading, Math.sign(g.w) * (0.32 + 0.17 * Math.cos(a * 2)), 'YXZ');
                q.setFromEuler(e);
                sc.setScalar(1.3);
                m.compose(pos, q, sc);
                gulls.setMatrixAt(i, m);
                // Flapping in bouts, and hard while startled.
                const bout = Math.max(0, Math.sin(time * 0.45 + g.seed * 20)) ** 3;
                flap.set([Math.min(1, bout + lift * 1.5) * motion, g.seed, 0, 0], i * 4);
            });
            gulls.instanceMatrix.needsUpdate = true;
            flapAttr.needsUpdate = true;
            // The lighthouse: two flashes every ten seconds after sunset; steady while b2b lasts.
            const beacon = world ? world.u.beacon.value.x : 0;
            const lamps = world ? world.u.lamps.value : 0;
            const c = (time % 10) / 10;
            const flashes = Math.exp(-(((c - 0.05) / 0.012) ** 2)) + Math.exp(-(((c - 0.11) / 0.012) ** 2));
            // A level-up, a back-to-back clear, the crown: the light signals (a long flash), day or
            // night; signals close together add up instead of restarting.
            const signal = world ? world.signalShown || 0 : 0;
            light.flash = Math.max(lamps * flashes, beacon * 0.85 + beacon * flashes * 0.4, signal * 1.4);
            if (world) world.u.beacon.value.y = light.flash;
            if (lantern) {
                const eye = world?._camera?.position || new THREE.Vector3(EYE.x, EYE.y, EYE.z);
                const dist = eye.distanceTo(lantern);
                glow.position.copy(lantern);
                glow.quaternion.copy(world?._camera?.quaternion || glow.quaternion);
                glow.scale.setScalar(dist * (0.027 + 0.035 * beacon));
                // The beam sweeps round (a constant pace) while the run is back-to-back.
                const sweep = time * 0.74 * u.motion.value;
                dir.set(Math.sin(sweep), -0.012, -Math.cos(sweep)).normalize();
                end.copy(lantern).addScaledVector(dir, 2600);
                toEye.subVectors(eye, lantern);
                const facing = Math.abs(dir.dot(toEye) / Math.max(toEye.length(), 1e-3));
                beamAcross.value = 1 - smooth(0.45, 0.85, facing);
                side.crossVectors(dir, toEye).normalize();
                const w0 = 6;
                const w1 = 210;
                beamPos.set([
                    lantern.x - side.x * w0, lantern.y - side.y * w0, lantern.z - side.z * w0,
                    lantern.x + side.x * w0, lantern.y + side.y * w0, lantern.z + side.z * w0,
                    end.x - side.x * w1, end.y - side.y * w1, end.z - side.z * w1,
                    end.x + side.x * w1, end.y + side.y * w1, end.z + side.z * w1,
                ]);
                beamGeo.attributes.position.needsUpdate = true;
            }
        },
        getState() {
            return { gulls: rounds.length, flash: light.flash };
        },
        exportState() {
            return { startle: startle.exportState(), gather: state.gather };
        },
        importState(s) {
            if (!s) return;
            startle.importState(s.startle);
            state.gather = Number.isFinite(s.gather) ? s.gather : 0;
        },
        dispose() {
            gullGeo.dispose();
            gullMat.dispose();
            glowGeo.dispose();
            glowMat.dispose();
            beamGeo.dispose();
            beamMat.dispose();
            gulls.dispose?.();
        },
    };
    part.update(0, 0, null);
    return part;
}

export { clamp, max, mix };
