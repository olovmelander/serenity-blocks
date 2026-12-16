/**
 * High Coast — the sky dome.
 *
 * The hour's sky (high-coast-light skyColour: zenith, the horizon band, the aureole and disc), a
 * deck of fair-weather cumulus at the height the cloud shadows come from (the same two noise
 * reads, so every shadow on the islands and the water belongs to a cloud overhead), lit from the
 * sun's side and glowing at the edges against it; high cirrus above; a few stars in the light
 * night. The heaped banks on the horizon are their own part (high-coast-cumulus.js).
 *
 * Drawn LAST among the opaque parts with the depth test on and no depth write, so it is shaded
 * only where the sky shows.
 */
import * as THREE from 'three/webgpu';
import {
    Fn,
    If,
    clamp,
    dot,
    exp,
    float,
    floor,
    length,
    mix,
    normalize,
    positionWorld,
    sin,
    smoothstep,
    texture,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';
import { CLOUD_BASE, skyColour, sunGlow } from './high-coast-light.js';
import { createHalo } from './high-coast-halo.js';
import { hcHash21, hcHash22 } from './high-coast-tsl.js';

export const SKY_RADIUS = 60000;

/** A cumulus field's density at a deck point (metres), as the cloud shadows read it. */
function deckDensity(u, noise, p) {
    const a = texture(noise, p.div(14000.0)).r;
    const b = texture(noise, p.div(5200.0).add(vec2(0.37, 0.61))).g;
    const cover = a.mul(0.65).add(b.mul(0.35));
    const lo = float(1.0).sub(u.cloudCover);
    return smoothstep(lo, lo.add(0.22), cover);
}

export function createSky(u, t, tier) {
    const geometry = new THREE.SphereGeometry(SKY_RADIUS, 48, 24);
    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'HighCoastSky';
    material.side = THREE.BackSide;
    material.depthWrite = false;
    material.fog = false;
    material.colorNode = Fn(() => {
        const dir = normalize(positionWorld.sub(u.eye)).toVar();
        const sky = skyColour(u, dir).toVar();
        const mu = dot(dir, u.sunDir).toVar();

        // A cooler vault over a warm belt. With the low sun, long blue shadows
        // travel up into the cloud deck as the fire retreats to the horizon.
        const lift = smoothstep(0.012, 0.32, dir.y);
        const low = smoothstep(0.02, 0.38, u.sunDir.y).oneMinus();
        const clear = smoothstep(0.977, 0.9998, mu).oneMinus();
        sky.assign(mix(sky, u.zenith.mul(1.28), lift.mul(low).mul(clear).mul(0.91)));
        const gold = exp(dir.y.sub(0.035).abs().mul(-20.0)).mul(low);
        sky.addAssign(u.glow.mul(gold).mul(0.25));

        // ── Stars in the light night: only the brightest show through the summer twilight ──
        If(u.stars.greaterThan(0.01).and(dir.y.greaterThan(-0.02)), () => {
            const q = dir.mul(182.0);
            const cell = floor(q);
            const h = hcHash21(cell.xy.add(cell.z.mul(17.31)));
            const jitter = vec3(hcHash22(cell.xz.add(3.7)), h).mul(0.56).add(0.22);
            const d = length(q.sub(cell.add(jitter)));
            const bright = smoothstep(0.87, 1.0, h).mul(exp(d.mul(d).mul(-31.0)));
            const height = smoothstep(0.025, 0.19, dir.y);
            sky.addAssign(vec3(0.9, 0.92, 1.0).mul(bright).mul(u.stars).mul(height)
                .mul(2.25));
        });

        // ── Noctilucent cloud: the light night's own sky. Ice at the edge of space still stands
        // in the sun that has set for the ground: fine electric-blue billows and bands low over
        // the glow, rippling slowly. ──
        If(u.nightShine.greaterThan(0.01).and(dir.y.greaterThan(0.015)), () => {
            const q = dir.xz.div(dir.y.add(0.16)).mul(2.6).add(vec2(u.time.mul(0.0035), u.time.mul(-0.0012))).toVar();
            // Sheets a few tens of degrees across, each combed into long fibres that lie along
            // the horizon (a noise read stretched one way: no two alike, so no lattice), and in
            // patches of them a train of fine billows running aslant, bent by a slow warp.
            const broad = texture(t.noise, q.mul(0.04).add(vec2(0.21, 0.4))).r;
            const flow = texture(t.noise, q.mul(0.03).add(vec2(0.6, 0.15))).g.toVar();
            const bent = q.add(vec2(flow.sub(0.5).mul(1.6), flow.sub(0.5).mul(2.6))).toVar();
            const fibre = texture(t.noise, vec2(bent.x.mul(0.04), bent.y.mul(0.25))).b;
            const fine = texture(t.noise, vec2(bent.x.mul(0.09), bent.y.mul(0.5)).add(vec2(0.37, 0.11))).a;
            const patch = smoothstep(0.45, 0.7, texture(t.noise, q.mul(0.11).add(vec2(0.8, 0.3))).g);
            const billow = sin(bent.x.mul(17.0).add(bent.y.mul(21.0)).add(flow.mul(30.0))).mul(0.5).add(0.5);
            const sheet = smoothstep(0.4, 0.74, broad)
                .mul(smoothstep(0.2, 0.9, fibre.mul(0.65).add(fine.mul(0.35))))
                .mul(mix(float(1.0), billow.mul(0.85).add(0.3), patch));
            // Low over where the sun went down: a window in height and in bearing.
            const window = smoothstep(0.012, 0.06, dir.y).mul(float(1.0).sub(smoothstep(0.2, 0.5, dir.y)))
                .mul(smoothstep(-0.35, 0.75, dot(normalize(dir.xz), normalize(u.sunDir.xz.add(vec2(1e-4, 0.0))))));
            // Silver-blue over the rose of the afterglow: it takes the sky's place, it is not a
            // light added to it (added, it turned the pink to white).
            const shine = sheet.mul(window).mul(u.nightShine).clamp(0.0, 1.0);
            sky.assign(mix(sky, vec3(0.3, 0.52, 0.86).mul(u.fill.y.mul(4.0).add(0.45)), shine.mul(0.55)));
        });

        // The formations along the horizon are seen side-on. The plane
        // belongs high in the sky, where it has room to show its underside.
        if (tier.clouds > 0) {
            If(dir.y.greaterThan(0.13), () => {
                const ray = float(CLOUD_BASE).sub(u.eye.y).div(dir.y);
                const p = u.eye.xz.add(dir.xz.mul(ray)).add(u.wind).toVar();
                const dens = deckDensity(u, t.noise, p).toVar();
                const w = texture(t.noise, p.div(7100).add(vec2(0.32, 0.83))).gb;
                const eddy = p.add(w.sub(0.5).mul(240)).toVar();
                const fine = texture(t.noise, eddy.div(3660).add(vec2(0.13, 0.71))).ba;
                const cut = w.x.mul(0.42).add(fine.x.mul(0.33)).add(fine.y.mul(0.25));
                const depth = smoothstep(0.23, 1.0, dens.add(cut.sub(0.59).mul(0.93))).toVar();
                const toward = normalize(u.sunDir.xz.add(vec2(1e-4, 0.0)));
                const near = deckDensity(u, t.noise, eddy.add(toward.mul(355.0)));
                const far = deckDensity(u, t.noise, eddy.add(toward.mul(1250.0)));
                const shadow = clamp(near.mul(0.47).add(far.mul(0.36)).add(depth.mul(0.17)), 0, 1);
                const lit = mix(u.cloudShade.mul(0.66), u.cloudLit, shadow.oneMinus().mul(0.85));
                const rim = sunGlow(mu).mul(depth.oneMinus()).mul(u.glow).mul(0.76);
                const fade = smoothstep(0.13, 0.46, dir.y).mul(0.78);
                sky.assign(mix(sky, lit.add(rim), depth.mul(fade)));
            });
        }

        // Sheared ice fibres high above the banks. Near the horizon a
        // direction on the sky is better conditioned than a plane at infinity.
        if (tier.clouds > 1) {
            If(dir.y.greaterThan(0.035), () => {
                const advection = u.wind.mul(0.000064).add(u.time.mul(0.00043)).mul(u.motion);
                const q = dir.xy.div(dir.z.negate().max(0.48)).add(advection).toVar();
                const bend = texture(t.noise, q.mul(vec2(0.31, 0.63)).add(0.23)).rg.sub(0.5).toVar();
                const sweep = q.y.add(q.x.mul(0.095)).add(bend.x.mul(0.126)).add(bend.y.mul(0.031));
                const plume = vec2(q.x.add(bend.y.mul(0.067)), sweep).toVar();
                const sheet = texture(t.noise, plume.mul(vec2(0.35, 1.72))).rg;
                const fibre = texture(t.noise, plume.mul(vec2(0.45, 3.48)).sub(advection)).gb;
                // The falling crystals fan out across the wind. Break up the ends
                // of the tails at a much finer scale than the parent sheet.
                const curl = sweep.add(sheet.y.sub(0.5).mul(0.042)).add(fibre.x.sub(0.5).mul(0.012));
                const comb = texture(t.noise, vec2(plume.x.mul(0.89), curl.mul(6.4)).add(0.53)).ba;
                const band = sheet.x.mul(0.49).add(sheet.y.mul(0.19)).add(fibre.x.mul(0.2)).add(fibre.y.mul(0.12));
                const crystal = comb.x.mul(0.64).add(comb.y.mul(0.36));
                const tail = smoothstep(0.28, 0.81, crystal.add(band.sub(0.5).mul(1.3)));
                const streak = smoothstep(0.396, 0.76, band).mul(tail.mul(0.73).add(0.22))
                    .mul(smoothstep(0.041, 0.21, dir.y));
                const haze = mix(u.cloudShade.mul(1.38), u.cloudLit, 0.71).add(u.glow.mul(sunGlow(mu)).mul(0.44));
                sky.assign(mix(sky, haze, streak.mul(u.day).mul(0.49)));
            });
        }
        return vec4(sky, 1.0);
    })();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'HighCoastSky';
    mesh.frustumCulled = false;
    mesh.renderOrder = 10;
    const halo = createHalo(u, t);
    return {
        mesh,
        meshes: [mesh, halo],
        update() {},
        dispose() {
            halo.geometry.dispose();
            halo.material.dispose();
            geometry.dispose();
            material.dispose();
        },
    };
}
