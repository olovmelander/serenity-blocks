/**
 * Grainfields — the sky dome and the storm deck seen from below.
 *
 * A free sky of cirrus, stars and moon drawn behind the cloud march. The flat
 * projection is available for comparing the shadow map with the volume in
 * the playground (cloudSteps=0).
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
    max,
    mix,
    normalize,
    positionWorld,
    screenUV,
    smoothstep,
    texture,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';
import { DECK } from './grainfields-core.js';
import { skyColour, sunGlow } from './grainfields-light.js';
import { createCloudMarch } from './grainfields-clouds.js';
import {
    deckCover, deckPoint, gfCells, gfHash21, gfHash22,
} from './grainfields-tsl.js';

export const SKY_RADIUS = 80000;

export function createSky(u, t, tier) {
    const geometry = new THREE.SphereGeometry(SKY_RADIUS, 48, 24);
    const march = tier.cloudSteps > 0
        ? createCloudMarch(u, t, { steps: tier.cloudSteps, scale: tier.cloudScale }) : null;
    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'GrainfieldsSky';
    material.side = THREE.BackSide;
    material.depthWrite = false;
    material.fog = false;
    material.colorNode = Fn(() => {
        const dir = normalize(positionWorld.sub(u.eye)).toVar();
        const sky = skyColour(u, dir).toVar();
        const mu = dot(dir, u.sunDir).toVar();

        // ── Stars in the twilight, through the gaps ──
        If(u.stars.greaterThan(0.01).and(dir.y.greaterThan(-0.02)), () => {
            // Scatter on the view plane with stable subpixel profiles. Varying
            // the colour and size leaves the bright guide stars well apart.
            const st = dir.xy.div(max(dir.z.abs(), 0.2)).toVar();
            const q = st.mul(53.0).add(320.0).toVar();
            const cell = floor(q);
            const seed = gfHash21(cell);
            const p = q.sub(cell).sub(gfHash22(cell.add(121.0)).mul(0.76)).sub(0.12);
            const radius = max(u.pixelAngle.mul(32.0), float(0.024)).mul(seed.mul(seed).add(0.32));
            const r = dot(p, p).div(radius.mul(radius)).toVar();
            const star = exp(r.negate()).add(exp(r.mul(-0.055)).mul(0.032));
            const blue = mix(vec3(1.0, 0.68, 0.35), vec3(0.56, 0.77, 1.0), gfHash21(cell.add(37.0)));
            const clarity = u.stars.mul(smoothstep(0.08, 0.36, dir.y)).toVar();
            sky.addAssign(blue.mul(star).mul(smoothstep(0.76, 1.0, seed)).mul(clarity).mul(1.6));
            const dust = texture(t.noise, st.mul(0.46).add(0.45)).rgb;
            const y = st.y.sub(st.x.mul(0.39)).sub(0.33).add(dust.r.mul(0.14));
            const arm = exp(y.mul(y).mul(-51.0)).mul(dust.g.mul(0.6).add(dust.b.mul(0.4)));
            sky.addAssign(vec3(0.052, 0.058, 0.135).mul(arm).mul(clarity));
        });

        // The harvest moon hangs above the gate as dusk gives way to blue hour.
        // Put the limb in the image plane so the disc stays round off-axis.
        If(u.moon.w.greaterThan(0.001).and(dot(dir, u.moon.xyz).greaterThan(0.985)), () => {
            const facing = max(dot(u.moon.xyz, u.camFwd), 0.05).toVar();
            const delta = dir.mul(facing.div(max(dot(dir, u.camFwd), 0.05))).sub(u.moon.xyz);
            const p = vec2(dot(delta, u.camRight), dot(delta, u.camUp)).div(0.01).toVar();
            const r2 = dot(p, p).toVar();
            const halo = exp(r2.mul(-0.14)).mul(0.14).add(exp(r2.mul(-0.018)).mul(0.042));
            sky.addAssign(vec3(0.8, 0.67, 0.46).mul(halo).mul(u.moon.w));
            If(r2.lessThan(1.55), () => {
                const edge = u.pixelAngle.mul(facing).div(0.01).clamp(0.025, 0.24);
                const disc = float(1.0).sub(smoothstep(float(1.0).sub(edge), float(1.0).add(edge), r2.sqrt()));
                const depth = float(1.0).sub(r2).max(0.0).sqrt();
                const seas = texture(t.noise, p.mul(0.13).add(vec2(0.37, 0.63))).level(1.5).r;
                const face = smoothstep(0.34, 0.68, seas).mul(0.19).add(0.78)
                    .mul(depth.mul(0.36).add(p.x.mul(0.12)).add(0.61));
                sky.assign(mix(sky, vec3(1.8, 1.42, 0.93).mul(face), disc.mul(u.moon.w)));
            });
        });

        // ── High cirrus through the gaps ──
        if (tier.clouds > 0) {
            If(dir.y.greaterThan(0.075), () => {
                // A sheared sheet of ice high above the towers. Bow the fibres
                // together in long hooks and let their outer ends dissolve.
                const p = dir.xz.div(dir.y.add(0.21)).mul(0.63).add(u.drift.mul(0.000034)).toVar();
                const warp = texture(t.noise, p.mul(0.32)).rg.sub(0.5);
                // Keep shear bounded at long times. Warp once before separating
                // the soft streamers into their much finer ice filaments.
                const q = vec2(p.x.mul(0.26), p.y.add(p.x.mul(0.26)).add(warp.x.mul(0.16))).toVar();
                const veil = texture(t.noise, p.mul(vec2(0.44, 0.63)).add(0.41)).r;
                const plume = texture(t.noise, q.add(warp.mul(0.045))).g;
                const fibre = tier.clouds > 1
                    ? texture(t.noise, q.mul(vec2(2.6, 2.9)).add(warp.mul(0.11))).b : plume;
                const fray = plume.mul(0.44).add(fibre.mul(0.56));
                const c = smoothstep(0.41, 0.76, veil).mul(smoothstep(0.30, 0.93, fray))
                    .mul(smoothstep(0.08, 0.32, dir.y)).mul(u.moon.w.mul(-0.88).add(1.0));
                const col = u.cloudLit.mul(0.65).add(u.glow.mul(sunGlow(mu)).mul(0.36));
                sky.assign(mix(sky, col, c.mul(0.28)));
            });
        }

        // ── The storm deck overhead: the marched volume over the sky behind it ──
        if (march) {
            const clouds = march.sample(screenUV);
            return vec4(sky.mul(clouds.a).add(clouds.rgb), 1.0);
        }
        // ...or, for a zero-step debug override, the deck drawn flat.
        If(dir.y.greaterThan(0.0025), () => {
            const tDeck = float(DECK.base).sub(u.eye.y).div(dir.y).toVar();
            const p = u.eye.xz.add(dir.xz.mul(tDeck)).toVar();
            const dens = deckCover(u, t.noise, p).toVar();
            // The underside's billows: cells with thick round hearts that hang low and thin seams
            // between them, a finer lumpiness over them; their relief fades where they shrink under a
            // pixel toward the horizon.
            const q = deckPoint(u, t.noise, p).toVar();
            const reliefAt = (qq) => {
                const big = gfCells(qq.div(1150.0)).x;
                const small = gfCells(qq.div(430.0).add(vec2(5.3, 1.7))).x;
                const roundBig = float(1.0).sub(smoothstep(0.05, 0.85, big));
                const roundSmall = float(1.0).sub(smoothstep(0.05, 0.8, small));
                return roundBig.mul(0.58).add(roundSmall.mul(0.27)).add(texture(t.noise, qq.div(4200.0)).a.mul(0.15));
            };
            const sharp = exp(tDeck.div(-24000.0)).toVar();
            const r0 = reliefAt(q).toVar();
            const lump = mix(float(0.5), r0, sharp).toVar();
            // The billows hang down by up to HANG metres: their faces turn toward the light.
            const HANG = 420.0;
            const STEP = 110.0;
            const gx = reliefAt(q.add(vec2(STEP, 0.0))).sub(r0).mul(HANG / STEP).mul(sharp);
            const gz = reliefAt(q.add(vec2(0.0, STEP))).sub(r0).mul(HANG / STEP).mul(sharp);
            const Nb = normalize(vec3(gx.negate(), -1.0, gz.negate()));
            // Light under the deck comes in from its far edge on the sun's side (the bright band low
            // on the horizon) and up from the gold fields; the hearts are thick and dark.
            const Lband = normalize(vec3(u.sunDir.x, -0.3, u.sunDir.z));
            const faces = clamp(dot(Nb, Lband), 0.0, 1.0);
            const under = u.cloudShade.mul(mix(float(0.95), float(0.34), lump))
                .add(u.horizon.mul(faces.mul(faces).mul(0.16)).mul(float(1.0).sub(lump.mul(0.5))))
                .add(u.bounce.mul(clamp(Nb.y.negate(), 0.0, 1.0).mul(0.14)))
                .toVar();
            // Thin cloud passes light: the deck brightens where it thins toward a gap, and on the sun's
            // side it glows silver (forward scattering through the thinning edge).
            const thin = float(1.0).sub(dens).mul(smoothstep(0.02, 0.4, dens));
            under.addAssign(u.cloudLit.mul(thin).mul(0.16));
            // A gap's torn edge is thin cloud lit through: a silver lining brighter than the sky
            // behind it toward the sun, a pale rim away from it.
            const rimBand = smoothstep(0.03, 0.3, dens).mul(float(1.0).sub(smoothstep(0.45, 0.95, dens)));
            // A tight lobe round the sun (the glare through thin cloud), a broad faint one.
            const m = clamp(mu, 0.0, 1.0);
            const m2 = m.mul(m);
            const m4 = m2.mul(m2);
            const m8 = m4.mul(m4);
            const forward = m8.mul(m8).mul(m8).mul(2.1).add(m4.mul(0.35));
            under.addAssign(u.cloudLit.mul(thin).mul(forward).mul(u.sunUp).mul(1.1));
            under.addAssign(u.cloudLit.mul(rimBand).mul(forward.mul(1.6).add(0.12)).mul(u.sunUp).mul(lump.oneMinus().mul(0.6).add(0.4)));
            // A torn edge is thin cloud lit through: never darker than the sky behind it, so a gap
            // reads as a tear with a bright frayed rim, not a cut-out with a grey ring round it.
            // In a broken sky (the morning, the golden hour) the cloud's edges are its sunlit sides:
            // white, never the sky's blue.
            const broken = float(1.0).sub(u.cover).max(0.0);
            const edgeLit = max(sky.mul(1.06).add(u.cloudLit.mul(0.04).mul(u.sunUp)), u.cloudLit.mul(u.sunUp).mul(broken).mul(0.85));
            under.assign(mix(under, edgeLit, rimBand.mul(0.85)));
            // ...and a broken sky's clouds are lit through: their bodies pale toward the sun's side.
            const sunward = clamp(mu.mul(0.5).add(0.5), 0.0, 1.0);
            under.addAssign(u.cloudLit.mul(u.sunUp).mul(broken.mul(broken)).mul(lump.oneMinus().mul(0.5).add(0.5))
                .mul(sunward.mul(0.35).add(0.12)));
            // A gap's walls: where the cloud thins toward the sun, its sunlit side faces the eye.
            if (tier.clouds > 0) {
                const toward = normalize(u.sunDir.xz.add(vec2(1e-4, 0.0)));
                const ahead = deckCover(u, t.noise, p.add(toward.mul(tDeck.mul(0.02).add(260.0))));
                const wall = clamp(dens.sub(ahead).mul(3.0), 0.0, 1.0).mul(dens);
                under.addAssign(u.cloudLit.mul(wall).mul(u.sunUp).mul(0.42).mul(sunGlow(mu).mul(2.0).add(0.35)));
            }
            // Far away the deck takes the haze's colour (the air between).
            const hazeFar = float(1.0).sub(exp(tDeck.div(26000.0).negate()));
            under.assign(mix(under, u.haze.mul(0.85).add(u.horizon.mul(0.22)), hazeFar.mul(0.7)));
            // Very low the deck thins out over the horizon band (no dashes at a grazing view).
            const keep = dens.mul(smoothstep(0.0025, 0.03, dir.y));
            sky.assign(mix(sky, under, clamp(keep, 0.0, 1.0)));
        });
        return vec4(sky, 1.0);
    })();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'GrainfieldsSky';
    mesh.frustumCulled = false;
    mesh.renderOrder = 20;
    return {
        mesh,
        meshes: [mesh],
        march,
        update() {},
        /** March the deck for this frame's camera (before the scene is drawn). */
        render(renderer, camera) {
            march?.render(renderer, camera);
        },
        dispose() {
            geometry.dispose();
            material.dispose();
            march?.dispose();
        },
    };
}
