/**
 * Pyrestorm — the anvil: the pyrocumulonimbus the column spreads into, seen from below.
 *
 * The eroded outline widens downwind in world space. A bank of hanging billows moves
 * across its underside, with a second, faster layer on higher tiers. Light from the
 * vents, the sky and individual bolts picks out the folds. A perfect clear sends a
 * wave of sheet lightning out from the column.
 */
import * as THREE from 'three/webgpu';
import {
    Fn,
    abs,
    atan,
    cos,
    exp,
    float,
    length,
    max,
    mix,
    normalize,
    positionWorld,
    sin,
    smoothstep,
    sqrt,
    texture,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';
import {
    ANVIL, CRATER, FISSURE, columnPoint,
} from './pyrestorm-core.js';
import {
    fireLightAt, lightningAt, wideGlowAt,
} from './pyrestorm-tsl.js';
import { cloudBank } from './pyrestorm-clouds.js';
import { skyColour } from './pyrestorm-sky.js';

export function createAnvil(u, t, tier) {
    const span = 1.15;
    const geometry = new THREE.PlaneGeometry(ANVIL.along * 2 * span, ANVIL.across * 2 * span, 96, 56);
    geometry.rotateX(-Math.PI / 2);
    // Into the anvil's frame: along the wind, across it, at its base (a slight rise downwind).
    const pos = geometry.attributes.position;
    const ca = Math.cos(ANVIL.heading);
    const sa = Math.sin(ANVIL.heading);
    for (let i = 0; i < pos.count; i++) {
        const along = pos.getX(i);
        const across = -pos.getZ(i);
        const x = ANVIL.x + ca * along - sa * across;
        const z = ANVIL.z + sa * along + ca * across;
        const y = ANVIL.base + 260 * (along / ANVIL.along) + 300 * (across / ANVIL.across) ** 2;
        pos.setXYZ(i, x, y, z);
    }
    geometry.computeBoundingSphere();
    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'PyrestormAnvil';
    material.transparent = true;
    material.depthWrite = false;
    material.side = THREE.DoubleSide;
    material.blending = THREE.CustomBlending;
    material.blendSrc = THREE.OneFactor;
    material.blendDst = THREE.OneMinusSrcAlphaFactor;
    material.blendSrcAlpha = THREE.OneFactor;
    material.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
    material.fog = false;
    // The head: where the column flattens into the anvil.
    const top = columnPoint(0.95);
    const head = new THREE.Vector2(top[0], top[2]);
    const fissureBearing = Math.atan2(FISSURE.a[0] + FISSURE.b[0], -FISSURE.a[1] - FISSURE.b[1]);
    material.outputNode = Fn(() => {
        const P0 = positionWorld;
        const rel = P0.xz.sub(vec2(ANVIL.x, ANVIL.z));
        // The anvil's frame: along the wind and across it, in half-lengths.
        const al = rel.x.mul(ca).add(rel.y.mul(sa)).div(ANVIL.along);
        const ac = rel.y.mul(ca).sub(rel.x.mul(sa)).div(ANVIL.across);
        // Outline: an ellipse widening downwind, eroded.
        const widen = float(1.25).add(al.mul(0.2)).max(0.8);
        const r = sqrt(al.mul(al).add(ac.div(widen).mul(ac.div(widen))));
        // Project the underside in angles. The three baked directions become
        // the uplight on the descending folds and the light on either flank.
        const dir = normalize(P0.sub(u.eye)).toVar();
        const bearing = atan(dir.x, dir.z.negate()).toVar();
        const run = u.weather.x;
        const coord = vec2(bearing.mul(0.53).sub(run), dir.y.mul(0.78)).toVar();
        const broad = texture(t.noise, coord).toVar();
        const shadow = texture(t.noise, coord.mul(1.73).add(broad.gr.mul(0.075))
            .sub(vec2(run.mul(0.42), run.mul(0.73)))).toVar();
        const shape = broad.r.mul(0.67).add(shadow.r.mul(0.33)).toVar();
        // As the view turns overhead the cloud continues into the roof.
        // Fade out the bank's horizontal foot before it can draw a seam.
        const depth = float(1.075).sub(dir.y.mul(2.18)).sub(u.weather.y.mul(0.038))
            .sub(u.cover.sub(1).mul(0.18))
            .add(shape.sub(0.5).mul(0.17))
            .toVar();
        const cloudUV = vec2(bearing.mul(0.43).add(0.145).sub(run.mul(0.63)), depth);
        const cloud = cloudBank(u, t, cloudUV, tier.anvilDetail)
            .mul(smoothstep(0.105, 0.3, depth)).toVar();
        const edge = r.add(shape.sub(0.5).mul(0.56)).sub(u.cover.sub(1.0).max(0.0).mul(0.3));
        const fromHead = length(P0.xz.sub(vec2(head.x, head.y))).toVar();
        const nearGlow = exp(fromHead.div(-9500.0)).toVar();
        const farGlow = exp(fromHead.div(-24000.0)).toVar();
        const hole = float(1).sub(u.cover).max(0).mul(1.15)
            .sub(0.24);
        const patch = smoothstep(hole, hole.add(0.32), shape.add(nearGlow.mul(0.49)));
        const body = float(1).sub(smoothstep(0.7, 1.05, edge)).mul(patch).toVar();
        const lobe = cloud.a.mul(0.69).add(cloud.g.mul(0.32)).toVar();
        const inner = smoothstep(0.28, 0.68, shape).toVar();
        const veil = smoothstep(0.27, 0.72, shape).mul(0.51).add(0.29);
        const opacity = mix(veil, float(1), cloud.r.max(float(1).sub(smoothstep(0.1, 0.29, depth)))).toVar();
        const thickness = cloud.r.mul(0.66).add(shape.mul(0.55)).clamp(0, 1).toVar();

        const height = float(660).sub(cloud.r.mul(860)).add(shape.mul(440));
        const P = vec3(P0.x, P0.y.add(height), P0.z).toVar();
        const N = normalize(vec3(cloud.b.sub(cloud.g), -0.75, shape.sub(0.5))).toVar();
        const fire = fireLightAt(u, P, N).mul(0.32);
        const lava = wideGlowAt(t, P.xz).mul(0.22).add(0.011);
        const eruption = u.fountain.add(u.burst.mul(0.5)).min(2.6);
        const base = nearGlow.mul(0.36).add(farGlow.mul(0.061)).mul(eruption);
        const facing = exp(bearing.sub(fissureBearing).abs().mul(-4.3)).mul(u.fissure);
        const hot = farGlow.mul(0.79).add(nearGlow.mul(0.78)).mul(eruption)
            .add(facing.mul(0.28))
            .mul(u.activity)
            .mul(u.weather.z);
        const hearth = u.fireColour.mul(vec3(1, 0.53, 0.44)).mul(hot).toVar();
        const ash = u.ambient.mul(0.41).add(u.zenith.mul(0.74));
        const col = ash.mul(float(1.39).sub(thickness.mul(0.68)))
            .add(u.fireColour.mul(base.add(lava).mul(u.activity)).mul(shape.mul(0.27).add(0.06)))
            .add(fire).add(u.zenith.mul(shadow.r).mul(0.77))
            .add(hearth.mul(lobe.mul(lobe.add(0.18))).mul(inner.mul(1.34).add(0.39)))
            .add(u.moon.mul(cloud.b.mul(0.079).add(cloud.a.mul(0.012))))
            .toVar();
        if (tier.anvilDetail > 1 && t.clouds) {
            // Smaller folds pass underneath, darkening the body in pockets.
            const low = float(1.51).sub(dir.y.mul(3.71)).add(broad.r.sub(0.5).mul(0.28))
                .add(shadow.g.sub(0.5).mul(0.093))
                .toVar();
            const curls = vec2(bearing.mul(0.78).add(0.32).sub(run.mul(1.92)), low);
            const curl = texture(t.clouds, curls).level(0.48).mul(smoothstep(0.08, 0.28, low)).toVar();
            const skirt = curl.r.mul(0.68);
            col.assign(col.mul(float(1).sub(skirt)).add(hearth.mul(curl.a.mul(curl.a).mul(0.58)).mul(opacity)));
        }
        // Keep the shadows between the lobes in a flash.
        const rim = cloud.g.add(cloud.a).mul(0.53).add(shadow.g.mul(0.3)).toVar();
        col.addAssign(lightningAt(u, P, N, 1).mul(rim.mul(0.49).add(0.053)));

        // Sheet lightning runs from the column downwind. Air in the same
        // shell as the expanding shock front briefly catches the flash.
        const along01 = al.mul(0.32).add(0.405).add(bearing.mul(0.26))
            .add(shape.sub(0.5).mul(0.25))
            .sub(cloud.a.mul(0.088));
        const lag = u.sheet.x.sub(along01).toVar();
        const sheetBand = exp(lag.mul(lag).mul(-39.0)).add(smoothstep(0, 1, lag).mul(0.25));
        const silver = sheetBand.mul(u.sheet.y).mul(rim.mul(rim).add(0.032)).mul(0.94);
        const ion = u.charge.mul(u.charge).mul(rim).mul(0.095);
        col.addAssign(u.bolt.mul(ion.add(silver)));
        const dShock = length(P.sub(vec3(CRATER.x, CRATER.y, CRATER.z))).sub(u.shock.x).div(380.0);
        const shock = exp(dShock.mul(dShock).negate()).mul(u.shock.y);
        col.addAssign(vec3(0.45, 0.45, 0.5).mul(shock));
        const dist = length(P.sub(u.eye)).toVar();
        const far = smoothstep(29000.0, 68000.0, dist);
        col.assign(mix(col, skyColour(u, t, dir), far.mul(0.36)));
        const lip = smoothstep(0.48, 1.13, max(abs(al), abs(ac)));
        const fringe = float(1).sub(lip).mul(float(1).sub(smoothstep(46000, 69900, dist)));
        const alpha = body.mul(1.24).min(1.0).mul(opacity).mul(fringe)
            .toVar();
        return vec4(col.mul(alpha), alpha);
    })();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'PyrestormAnvil';
    mesh.frustumCulled = false;
    mesh.renderOrder = 20;
    return {
        mesh,
        meshes: [mesh],
        dispose() {
            geometry.dispose();
            material.dispose();
        },
    };
}

export {
    abs, cos, max, sin,
};
