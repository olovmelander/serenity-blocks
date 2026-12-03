/**
 * First Light — the sky, drawn along the view ray on a sphere round the eye.
 *
 * A near-black void overhead and a deep night at eye level, and in it:
 *   - the light rising from below: an abyssal glow under the eye line (deep violet on the left,
 *     abyssal teal ahead, sea-green to the right), broken into wisps by soft grain projected on a
 *     plane far below the eye, so it reads as a sea of light seen from above and not a gradient.
 *     (No shafts or rays stand up out of it: the owner disliked light pillars from the foot of
 *     the frame, 2026-12-02. Its light swells and breathes instead.)
 *   - a river of stars: a faint band of star cloud across the upper sky, with dark lanes through
 *     it, where the stars stand thicker;
 *   - the stars themselves in three depths, sized in pixels so they are points on any screen:
 *     a fine dust, a middle field and a few bright ones with a soft glint;
 *   - a cool halo where the title stands.
 * The opening wakes it: a front of light leaves the title (`u.sky.x`, an angle from it), and
 * behind the front the stars and the river come up to their full light, glittering as it passes.
 *
 * It is drawn after the opaque pieces (renderOrder) with the depth test on and no depth write.
 * A tier drops a part in JavaScript: no grain means no wisps, no river cloud, an even spread of
 * stars and no fine dust among them (two depths, not three).
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    abs,
    cameraPosition,
    clamp,
    dot,
    exp,
    float,
    floor,
    fract,
    max,
    mix,
    normalize,
    positionWorld,
    sin,
    smoothstep,
    sqrt,
    step,
    texture,
    vec2,
    vec3,
} from 'three/tsl';
import { flHash33, flLuma } from './intro-world-tsl.js';

/** The river of stars: the normal of its great circle, and the way along it (left to right). */
const RIVER_NORMAL = new THREE.Vector3(0.36, 1, 0.21).normalize();
const RIVER_ALONG = new THREE.Vector3(RIVER_NORMAL.y, -RIVER_NORMAL.x, 0).normalize();

/**
 * @param {object} u shared uniforms: time, haloDir, light (breath, haze, halo, stars), sky (the
 *   wake's front as an angle from the title, the river's gain, one pixel's angle), tint (the
 *   current mode's light, and how much of it the glow takes)
 * @param {THREE.Texture} grainTex
 * @param {{ grain?: boolean, glints?: boolean, radius?: number }} [options]
 */
export function createSky(u, grainTex, { grain = true, glints = true, radius = 420 } = {}) {
    const geometry = new THREE.SphereGeometry(radius, 48, 24);
    const material = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide });
    material.name = 'FirstLightSky';
    material.depthWrite = false;
    material.depthTest = true;
    material.fog = false;

    const riverN = vec3(RIVER_NORMAL.x, RIVER_NORMAL.y, RIVER_NORMAL.z);
    const riverA = vec3(RIVER_ALONG.x, RIVER_ALONG.y, RIVER_ALONG.z);

    material.colorNode = Fn(() => {
        const d = normalize(positionWorld.sub(cameraPosition)).toVar();
        const e = d.y.toVar();
        const t = u.time;
        const breath = u.light.x;
        const px = u.sky.z;

        // ── The void ──
        const ink = vec3(0.0009, 0.0012, 0.003);
        const night = vec3(0.0021, 0.003, 0.0085);
        const violet = vec3(0.0137, 0.008, 0.063);
        const sky = mix(night, ink, smoothstep(-0.08, 0.5, e)).toVar();

        // ── The wake: how far the opening's front has come to this part of the sky ──
        const cosA = clamp(dot(d, u.haloDir), -1.0, 1.0).toVar();
        const a2 = float(1.0).sub(cosA).mul(2.0).toVar();
        const away = sqrt(a2).toVar();
        const front = u.sky.x;
        const awake = float(1.0).sub(smoothstep(front.sub(0.16), front, away)).toVar();
        const crest = exp(away.sub(front).add(0.05).div(0.07).pow2()
            .negate()).toVar();

        // ── Grain: wisps for the glow, on a plane below the eye ──
        const wisp = float(0.5).toVar();
        if (grain) {
            const down = max(e.negate().add(0.07), 0.07);
            const drift = vec2(t.mul(0.0042), t.mul(-0.0023));
            const st = d.xz.div(down).mul(0.085).add(drift);
            const a = texture(grainTex, st).level(1.0).r;
            const b = texture(grainTex, st.mul(2.37).add(vec2(0.31, 0.77)).sub(drift.mul(1.6))).level(1.0).r;
            const shaped = smoothstep(0.22, 0.78, a.mul(0.62).add(b.mul(0.38)));
            wisp.assign(mix(float(0.5), shaped, float(1.0).sub(smoothstep(-0.22, 0.08, e))));
        }
        // A violet nebula lifting just above the glow, broken into wisps.
        sky.assign(mix(sky, violet, exp(e.add(0.16).mul(e.add(0.16)).mul(-70.0)).mul(0.4).mul(wisp.mul(1.3).add(0.15))));

        // ── The river of stars ──
        const across = dot(d, riverN).toVar();
        const wide = exp(across.div(0.13).pow2().negate()).toVar();
        if (grain) {
            const along = dot(d, riverA).toVar();
            const flow = t.mul(0.0009);
            const c1 = texture(grainTex, vec2(along.mul(0.55).add(flow), across.mul(1.9).add(0.37))).level(0.0).r.toVar();
            const c2 = texture(grainTex, vec2(along.mul(1.7).sub(flow.mul(1.7)).add(c1.mul(0.22)), across.mul(4.6).add(0.11))).level(0.0).r;
            const lanes = texture(grainTex, vec2(along.mul(0.9).add(0.53), across.mul(3.1).add(c1.mul(0.3)).add(0.62))).level(0.0).r;
            const core = exp(across.div(0.05).pow2().negate());
            const cloud = smoothstep(0.18, 0.8, c1).mul(0.7).add(0.3).mul(c2.mul(0.9).add(0.5));
            const dust = smoothstep(0.44, 0.66, lanes).mul(core.mul(0.7).add(wide.mul(0.3)));
            const body = wide.mul(0.22).add(core.mul(0.5)).mul(cloud).mul(float(1.0).sub(dust.mul(0.92)));
            // Indigo in its body, a lavender-white where the cloud is thick, a breath of rose in its heart.
            const riverCol = mix(vec3(0.012, 0.016, 0.062), vec3(0.05, 0.06, 0.115), smoothstep(0.05, 0.5, body))
                .add(vec3(0.03, 0.012, 0.024).mul(core.mul(cloud)));
            const high = smoothstep(-0.12, 0.1, e);
            sky.addAssign(riverCol.mul(body).mul(high).mul(u.sky.y).mul(awake.mul(0.85).add(0.15)));
        }

        // ── The light from below ──
        const az = d.x.toVar();
        const toTeal = smoothstep(-0.75, 0.05, az).toVar();
        const toSea = smoothstep(0.2, 0.95, az).toVar();
        const deep = mix(mix(violet, vec3(0.0027, 0.0356, 0.0545), toTeal), vec3(0.002, 0.04, 0.042), toSea);
        const glow = mix(
            mix(vec3(0.0232, 0.013, 0.1329), vec3(0.0, 0.1946, 0.2622), toTeal),
            vec3(0.0, 0.1946, 0.1878),
            toSea,
        ).toVar();
        const band = exp(e.add(0.3).div(0.12).pow2().negate());
        const core = exp(e.add(0.4).div(0.085).pow2().negate());
        const breathe = breath.mul(0.32).add(0.78).toVar();
        const haze = deep.mul(band.mul(0.85)).add(glow.mul(core.mul(0.55))).mul(breathe).mul(u.light.y)
            .toVar();
        haze.mulAssign(wisp.mul(1.4).add(0.1));
        // The current mode lends the glow its light, as it lends the page.
        const lent = u.tint.rgb.mul(flLuma(haze).mul(2.4));
        haze.assign(mix(haze, lent, u.tint.w));
        sky.addAssign(haze);

        // ── The halo where the title stands ──
        const halo = exp(a2.mul(-110.0)).mul(0.06).add(exp(a2.mul(-30.0)).mul(0.008));
        const haloCol = mix(vec3(0.254, 0.147, 1.0), vec3(0.62, 0.76, 1.0), exp(a2.mul(-200.0)));
        sky.addAssign(haloCol.mul(halo).mul(breath.mul(0.45).add(0.7)).mul(u.light.z));

        // ── Stars: one per cell of a lattice on the plane ahead (the eye looks down -z, so they
        // are round on the screen and none is cut by its cell), a point a pixel or so wide ──
        const dark = float(1.0).sub(smoothstep(0.008, 0.07, flLuma(haze)));
        const plane = d.xy.div(max(d.z.negate(), 0.3)).toVar();
        const starLayer = (cells, sigma, power, gain, rate, base, seed, glint) => {
            const p = plane.mul(cells).add(96.0).toVar();
            const cell = floor(p).toVar();
            const h = flHash33(vec3(cell, seed)).toVar();
            const centre = cell.add(h.xy.mul(0.5).add(0.25)).toVar();
            const off = p.sub(centre).div(cells).toVar();
            let rarity = float(1.0 - base);
            if (grain) {
                // They stand thicker along the river (judged where the star is, so none is cut).
                const where = normalize(vec3(centre.sub(96.0).div(cells), -1.0));
                rarity = rarity.sub(exp(dot(where, riverN).div(0.11).pow2().negate()).mul(0.4));
            }
            const present = step(rarity, fract(h.z.mul(13.7)));
            const bright = h.z.pow(power).toVar();
            const sig = px.mul(sigma).mul(bright.mul(0.45).add(0.85)).toVar();
            const r2 = dot(off, off).toVar();
            const point = exp(r2.div(sig.mul(sig).mul(2.0)).negate()).toVar();
            if (glint) {
                // The brightest wear a soft glow and a four-point glint, gone before the cell's edge.
                const lens = bright.mul(bright).mul(float(1.0).sub(smoothstep(0.1, 0.24, sqrt(r2).mul(cells))));
                const wideSig = sig.mul(4.0);
                point.addAssign(exp(r2.div(wideSig.mul(wideSig).mul(2.0)).negate()).mul(0.06).mul(lens));
                const ray = (along, cross) => exp(abs(along).div(sig.mul(6.0)).negate())
                    .mul(exp(cross.div(sig.mul(0.7)).pow2().negate()));
                point.addAssign(ray(off.x, off.y).add(ray(off.y, off.x)).mul(0.14).mul(lens));
            }
            const twinkle = sin(t.mul(fract(h.z.mul(31.3)).mul(rate).add(0.4)).add(h.x.mul(40.0))).mul(0.24).add(0.76);
            const warm = fract(h.z.mul(7.31));
            const tint = mix(
                mix(vec3(1.0, 0.8, 0.62), vec3(1.0, 0.95, 0.9), smoothstep(0.0, 0.3, warm)),
                vec3(0.72, 0.83, 1.0),
                smoothstep(0.45, 1.0, warm),
            );
            return tint.mul(point.mul(bright).mul(present).mul(twinkle).mul(gain));
        };
        // The middle field and the few bright ones; on the tiers with grain, a fine dust under
        // them (the leanest tier has a few more middle stars instead).
        let stars = starLayer(60.0, 0.95, 9.0, 2.5, 2.0, grain ? 0.36 : 0.5, 11.0, false)
            .add(starLayer(11.0, 1.15, 2.6, 3.6, 1.3, 0.3, 23.0, glints));
        if (grain) stars = stars.add(starLayer(150.0, 0.8, 6.0, 0.62, 2.6, 0.5, 3.0, false));
        // (Ahead of the front they are already out, as on the loading screen that opens onto
        // this sky: dimmer there, the sky dipped dark between the two.)
        const lit = awake.mul(0.42).add(0.58).add(crest.mul(awake.oneMinus().add(0.4)).mul(1.6));
        sky.addAssign(stars.mul(dark).mul(u.light.w).mul(smoothstep(-0.35, 0.05, e)).mul(lit));
        return max(sky, vec3(0.0));
    })();

    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'FirstLightSky';
    mesh.frustumCulled = false;
    mesh.renderOrder = 50;
    return {
        mesh,
        /** Keep the sphere round the eye. */
        follow(camera) {
            mesh.position.copy(camera.position);
            mesh.updateMatrixWorld();
        },
        dispose() {
            mesh.removeFromParent();
            geometry.dispose();
            material.dispose();
        },
    };
}
