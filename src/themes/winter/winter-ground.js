/**
 * Winter — the snow, the lake's ice and the fells: one fan of ground, one material.
 *
 *  - Snow is lit by the moon from ahead and to the right, so every drift shows its lee side and
 *    the trees' shadows come toward the viewer, blue with the sky's light; the twilight along
 *    the horizon puts rose on whatever is turned to it.
 *  - It sparkles. The sparkle is laid out on a grid that is even ON SCREEN (bearing × the
 *    reciprocal of distance, measured from the resting eye), so a glint is a few pixels at any
 *    range, yet it is fixed to the ground. Most of it lies in the moon's path.
 *  - Where the wind has swept the lake clean the ice shows: dark, and a mirror for the sky, the
 *    moon's glitter and the fires. Snow snakes run over it when the wind rises.
 *  - Rings of lifted powder from a locking piece run over it and fire the sparkle as they pass.
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    If,
    abs,
    attribute,
    cameraPosition,
    clamp,
    dot,
    exp,
    float,
    floor,
    fract,
    length,
    max,
    mix,
    normalLocal,
    normalize,
    positionLocal,
    reflect,
    smoothstep,
    step,
    varying,
    vec2,
    vec3,
} from 'three/tsl';
import {
    EYE, LOOK, wAir, wAurora, wGust, wHash23, wIceSwept, wMoonShadow, wPart, wPow4, wRingLight, wSky, wSolidMaterial,
    wSq,
} from './winter-tsl.js';
import { buildGroundFan } from './winter-field.js';
import { BEAR_SCALE } from './winter-bear-rig.js';

/**
 * The sparkle's cell for a world point: vec3(cell id x, cell id y, distance from the glint's
 * centre in cells). The grid is bearing × height-over-distance from the resting eye.
 */
export const glintCell = (P, density) => {
    const flat = max(length(P.xz.sub(vec2(EYE.x, EYE.z))), 0.5);
    const gp = vec2(P.x.sub(EYE.x).div(max(float(EYE.z).sub(P.z), 0.5)), float(EYE.y).sub(P.y).div(flat)).mul(density);
    return gp;
};

/**
 * Sparkle at a point: how bright a glint is here (0 where there is none). `lobe` is how nearly
 * the surface mirrors the moon to the eye (0..1); `extra` forces more glints alight (a ring
 * passing). Returns vec2(glint, its random 0..1).
 */
export const snowGlint = (u, P, lobe, extra) => {
    const gp = glintCell(P, u.glintGrid);
    const cell = floor(gp);
    const h = wHash23(cell);
    const d = length(fract(gp).sub(0.5).sub(h.xy.sub(0.5).mul(0.55)));
    // Each crystal turns a face to the light for a moment of its own cycle.
    const beat = fract(h.z.mul(17.0).add(u.time.mul(h.x.mul(0.7).add(0.25))));
    const lit = smoothstep(0.0, 0.07, beat).mul(float(1.0).sub(smoothstep(0.1, 0.24, beat)));
    const chosen = step(h.y, lobe.mul(0.29).add(0.019).add(extra));
    const spot = exp(wSq(d.div(0.145)).negate()).mul(smoothstep(0.38, 0.17, d));
    return vec2(spot.mul(lit).mul(chosen), h.x);
};

/**
 * @param {object} u
 * @param {object} o
 * @param {[number, number]} o.ground  [rings, columns]
 * @param {boolean} o.glints
 * @param {boolean} o.mirror   the ice mirrors the fires
 * @param {object} [o.fan]     a fan already built (buildGroundFan), to spare building it here
 */
export function createGround(u, {
    ground = [230, 200], glints = true, mirror = true, fan: built = null,
} = {}) {
    const fan = built || buildGroundFan(ground);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(fan.positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(fan.normals, 3));
    geometry.setAttribute('aGround', new THREE.BufferAttribute(fan.ground, 4));
    geometry.setIndex(new THREE.BufferAttribute(fan.indices, 1));

    const material = wSolidMaterial('WinterGround');
    const vGround = varying(attribute('aGround', 'vec4'), 'wGround');
    const vNormal = varying(normalLocal, 'wGroundN');
    material.colorNode = Fn(() => {
        const P = positionLocal.toVar();
        const toEye = cameraPosition.sub(P);
        const dist = length(toEye);
        const V = toEye.div(max(dist, 1e-3)).toVar();
        const lake = clamp(vGround.x, 0.0, 1.0).toVar();
        const wood = clamp(vGround.y, 0.0, 1.0);
        const N0 = normalize(vNormal).toVar();

        // ── The wind's work: long sastrugi across the wind, and the grain on them ──
        const drift = u.noise(vec2(P.x.mul(0.043), P.z.mul(0.17))).toVar();
        const grain = u.noise(P.xz.mul(0.83)).toVar();
        const near = float(1.0).sub(smoothstep(60.0, 320.0, dist));
        // Broad swells the wind has heaped (the moon finds their slopes) and a faint long ripple:
        // at full strength the ripple read as wavelets on water.
        const swell = u.noise(P.xz.mul(LOOK.snowSwellScale).add(vec2(0.17, 0.41)));
        const bump = vec3(
            drift.g.mul(0.5 * LOOK.snowRipple).add(grain.g.mul(0.2)).add(swell.g.mul(LOOK.snowSwell)),
            0.0,
            drift.b.mul(1.5 * LOOK.snowRipple).add(grain.b.mul(0.2)).add(swell.b.mul(LOOK.snowSwell)),
        ).mul(near);
        // Far off the fells have relief of their own: shoulders and gullies a kilometre across,
        // and the breaks in them. The moon rakes across it; without it a fell is a smooth dune.
        const far = smoothstep(150.0, 500.0, dist).toVar();
        const relief = u.noise(P.xz.mul(0.00115));
        const stands = u.noise(P.xz.mul(0.008));
        const farBump = vec3(
            relief.g.mul(1.1).add(stands.g.mul(0.14)),
            0.0,
            relief.b.mul(1.1).add(stands.b.mul(0.14)),
        ).mul(far.mul(LOOK.fellRelief));
        const N = normalize(N0.sub(bump).sub(farBump)).toVar();

        // ── Light ──
        // (Under cloud the moon's light is spread: the trees' shadows soften toward nothing.)
        const shadow = mix(wMoonShadow(u, P.xz), 1.0, u.weather.y.mul(0.32)).toVar();
        const ndl = dot(N, u.moonDir);
        const moonLit = u.moonCol.mul(max(ndl, 0.0).mul(0.96).add(0.016)).mul(shadow).mul(0.81);
        const skyFill = u.shade.mul(N.y.mul(0.25).add(0.6)).add(u.zenith.mul(max(N.y, 0.0)).mul(0.45)).add(u.band.mul(0.1));
        const toGlow = normalize(vec3(u.glowDir.x, 0.3, u.glowDir.y));
        const rose = u.glow.mul(max(dot(N, toGlow), 0.0).mul(0.38).add(0.032));
        // The fires light the snow from above, in their own colour.
        const burning = u.curtains.x.add(u.curtains.y).add(u.curtains.z).add(u.curtains.w);
        const pool = u.noise(P.xz.mul(0.009).add(u.auroraRun.mul(0.004))).r;
        const fireLight = mix(u.fire, u.crown, pool).mul(burning.mul(0.035)).mul(max(N.y, 0.0)).mul(u.breath);
        // (Moonlit snow is blue: near white here, three white lights on it were one grey.)
        const albedo = vec3(0.77, 0.86, 1.0);
        const snow = albedo.mul(moonLit.add(skyFill.mul(0.75)).add(rose).add(fireLight))
            .mul(mix(float(0.8), float(1.0), shadow)).toVar();

        // The moon's path: snow turned to mirror it glows, and that is where it sparkles.
        const R = reflect(V.negate(), N);
        const mirrored = max(dot(R, u.moonDir), 0.0);
        const lobe = wPow4(mirrored);
        snow.addAssign(u.moonCol.mul(wPow4(lobe).mul(LOOK.snowSheen).add(lobe.mul(LOOK.snowSheenBroad))).mul(shadow));

        // ── Rock and wood on the fells ──
        const steep = float(1.0).sub(smoothstep(0.72, 0.9, N0.y));
        const rock = vec3(0.04, 0.05, 0.075).add(u.shade.mul(0.1)).add(u.moonCol.mul(max(ndl, 0.0)).mul(0.04));
        const outcrop = steep.mul(smoothstep(0.42, 0.62, relief.r)).mul(far);
        const alt = smoothstep(25.0, 260.0, P.y.add(relief.a.sub(0.5).mul(135.0)));
        const grove = stands.a.add(relief.r.mul(0.4)).add(wood.mul(0.17)).sub(alt.mul(0.45));
        const stand = smoothstep(0.5, 0.73, grove).mul(far);
        const woodCol = vec3(0.006, 0.018, 0.04).add(u.shade.mul(0.14)).add(snow.mul(0.08));
        const cloud = u.noise(P.xz.mul(0.00029).add(u.weather2.yz.mul(2.2))).a;
        const upland = mix(snow, rock, outcrop.mul(0.75))
            .mul(cloud.mul(0.78).add(0.53))
            .mul(mix(vec3(0.13, 0.26, 0.43), vec3(0.64, 0.8, 0.94), alt));
        snow.assign(mix(mix(snow, upland, far), woodCol, stand.mul(0.94)));

        // Only lake fragments trace a reflection. The bear reads the same ice mask.
        const ice = lake.mul(wIceSwept(u, P, drift.r)).toVar();
        const iceCol = vec3(0.0).toVar();
        If(ice.greaterThan(0.001), () => {
            const polish = u.noise(vec2(P.x.mul(0.019), P.z.mul(0.005))).level(1.0);
            const iceN = normalize(vec3(polish.g.mul(0.018), 1.0, polish.b.mul(0.025)));
            const Ri = reflect(V.negate(), iceN).toVar();
            const lifted = normalize(vec3(Ri.x, Ri.y.mul(3.45).add(0.068), Ri.z)).toVar();
            const grazing = float(1.0).sub(clamp(V.y, 0.0, 1.0));
            const fresnel = wPow4(grazing).mul(grazing).mul(0.94).add(0.06);
            const mirrorSky = wSky(u, lifted).mul(0.49).toVar();
            if (mirror) mirrorSky.addAssign(wAurora(u, lifted, { count: 2, fine: false }).mul(0.82));
            // The dark underside of the far bank gives way to the sky in long
            // pools of clear ice. Only a narrow path mirrors the moon directly.
            const shore = smoothstep(0.008, 0.05, Ri.y.add(drift.r.sub(0.5).mul(0.012)));
            const path = Ri.x.mul(u.moonDir.z).sub(Ri.z.mul(u.moonDir.x));
            const glitter = exp(wSq(path.div(0.026)).negate()).mul(grain.r.mul(1.7).add(0.08))
                .add(exp(wSq(path.div(0.105)).negate()).mul(0.14)).mul(shore)
                .mul(shadow);
            const fault = u.noise(P.xz.mul(vec2(0.008, 0.002)).add(polish.gb.mul(0.004))).level(0.8);
            const cracks = smoothstep(0.023, 0.002, abs(fault.r.sub(0.53))).mul(fault.a)
                .add(smoothstep(0.016, 0.0, abs(fault.a.sub(0.42))).mul(0.3));
            const singing = u.heat.y.mul(0.5).add(u.heat.z.mul(1.1)).add(u.power.mul(0.28));
            const deep = vec3(0.006, 0.033, 0.063).add(u.shade.mul(0.09));
            const reflected = mix(deep, mirrorSky, fresnel.mul(shore).mul(0.72));
            iceCol.assign(reflected.add(u.moonCol.mul(glitter))
                .add(mix(u.fire, u.crown, 0.48).mul(cracks.mul(singing.mul(0.56).add(0.09)))));
        });

        // ── Snow on the move: snakes of spindrift, and the gusts that drive them ──
        const gust = wGust(u, P);
        const run = P.xz.sub(u.windRun.mul(1.0)).sub(gust.xy.mul(2.0));
        const snake = u.noise(vec2(run.x.mul(0.016), run.y.mul(0.1))).r;
        const fray = u.noise(vec2(run.x.mul(0.05).add(0.3), run.y.mul(0.27))).a;
        const moving = smoothstep(0.5, 0.72, snake).mul(fray.mul(0.8).add(0.3))
            .mul(clamp(u.gale.mul(0.55).add(gust.z.mul(1.1)), 0.0, 1.2)).mul(near);
        const powder = albedo.mul(u.moonCol.mul(0.34).mul(shadow.mul(0.7).add(0.3)).add(skyFill).add(rose));
        const col = mix(mix(snow, iceCol, ice), powder, clamp(moving, 0.0, 0.85)).toVar();

        // ── Rings of lifted powder, and the fox's own light ──
        const ringNow = wRingLight(u, P);
        col.addAssign(ringNow.rgb.mul(float(1.0).sub(ice.mul(0.5))).mul(0.8));
        // The fox stands on the snow: the moon lays its shadow toward the viewer.
        const offset = P.xz.sub(u.foxPos.xz);
        const down = dot(offset, u.foxAxis);
        const across = dot(offset, vec2(u.foxAxis.y, u.foxAxis.x.negate()));
        const contact = exp(wSq(down.div(0.73)).add(wSq(across.div(0.38))).negate());
        const cast = offset.add(u.moonDir.xz.mul(0.74));
        const reach = dot(cast, u.moonDir.xz);
        const spread = dot(cast, vec2(u.moonDir.z, u.moonDir.x.negate()));
        const castShade = exp(wSq(reach.div(1.04)).add(wSq(spread.div(0.49))).negate());
        col.mulAssign(float(1.0).sub(contact.mul(0.49).mul(u.foxGround)).sub(castShade.mul(0.35)));
        const foxFar = length(P.sub(u.foxPos));
        col.addAssign(mix(u.fire, vec3(1.0), 0.15).mul(u.foxGlow).mul(exp(wSq(foxFar.div(1.5)).negate())).mul(0.5));
        // The bear on the ice: the moon lays its shadow away from it, long and soft (an ellipse
        // along the moon's bearing, as long and as wide as the world reckons the bear's is).
        const moonFlat = normalize(u.moonDir.xz);
        const toBear = P.xz.sub(u.bearShadow.xy);
        const alongMoon = dot(toBear, moonFlat).div(u.bearShadow.z);
        const acrossMoon = dot(toBear, vec2(moonFlat.y.negate(), moonFlat.x)).div(u.bearShadow.w);
        col.mulAssign(float(1.0).sub(exp(wSq(alongMoon).add(wSq(acrossMoon)).mul(-1.6)).mul(LOOK.bearShadow)));
        // ...and under its body the ice sees less of the sky: a soft shade the length of it.
        const underBear = P.xz.sub(u.bearContact.xy);
        const alongBear = dot(underBear, u.bearContact.zw).div(BEAR_SCALE * 1.15);
        const acrossBear = dot(underBear, vec2(u.bearContact.w, u.bearContact.z.negate())).div(BEAR_SCALE * 0.5);
        col.mulAssign(float(1.0).sub(exp(wSq(alongBear).add(wSq(acrossBear)).mul(-1.4)).mul(LOOK.bearContact)));

        const cub = P.xz.sub(u.cubContact.xy);
        col.mulAssign(float(1.0).sub(exp(dot(cub, cub).mul(-1.6)).mul(u.cubContact.z)));
        // ── Sparkle ──
        if (glints) {
            // (The hotter play runs, the more of the snowfield glitters, in the fires' colours.)
            const glint = snowGlint(u, P, lobe.mul(shadow), ringNow.a.mul(0.45).add(u.heat.x.mul(0.055)));
            const lit = mix(u.moonCol, mix(u.fire, u.crown, glint.y).mul(1.3), u.heat.y.mul(0.45));
            const fired = mix(lit, ringNow.rgb.div(max(ringNow.a, 0.05)).mul(1.4), clamp(ringNow.a.mul(1.6), 0.0, 1.0));
            col.addAssign(fired.mul(glint.x).mul(glint.y.mul(4.0).add(1.0))
                .mul(shadow.mul(0.85).add(0.15).add(ringNow.a)).mul(float(1.0).sub(ice.mul(0.7)))
                .mul(near)
                .mul(u.breath));
        }
        return wAir(u, col, P);
    })();
    const part = wPart('WinterGround', geometry, material, 2);
    part.vertices = fan.positions.length / 3;
    return part;
}
