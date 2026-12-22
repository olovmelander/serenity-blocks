/**
 * Thermal Bloom — the near snags: two or three dead lodgepole pines standing in the runoff close
 * under the overlook, in the corner on the Iris's side (the frame's scale: a trunk a metre thick
 * a few dozen metres off, against the basin a kilometre deep). Real meshes, not cards: each a
 * tapering, leaning trunk snapped off at its top, with broken branch stubs angled up and out,
 * bone-grey weathered wood with its grain running up the trunk and darker checks in it, and a
 * white sinter sock where it stands in the warm water (wet at its foot). Lit by the low sun with a
 * wrap and the sky above; frost feathers the stubs in First Frost and snow caps them in Deep Cold.
 * Still: they are dead.
 *
 * Three Blender skins, one mesh per tree. Place them from the screen anchors
 * [x, y, z, height, heading] and mirror the grouping with the layout.
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    abs,
    attribute,
    clamp,
    dot,
    float,
    length,
    max,
    mix,
    normalize,
    normalWorld,
    positionWorld,
    smoothstep,
    texture,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';
import {
    tbAerial, tbBounce, tbCloudShade,
} from './thermal-bloom-tsl.js';

import snagShapes from './thermal-bloom-snags.json';

// scripts/blender/thermal_bloom_snags.py bakes the editable skins as indexed
// meshes in ten-thousandths of their standing height, Y up.
function snagGeometry(index) {
    const [xyz, indices] = snagShapes[index % snagShapes.length];
    const positions = Float32Array.from(xyz, (v) => v / 10000);
    const ups = new Float32Array(positions.length / 3);
    for (let i = 0; i < ups.length; i++) ups[i] = positions[3 * i + 1];
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aUp', new THREE.BufferAttribute(ups, 1));
    geometry.setIndex(new THREE.Uint16BufferAttribute(indices, 1));
    geometry.computeVertexNormals();
    return geometry;
}

/**
 * The snags: up to `count` trees, each its own mesh under one group (placed and scaled by
 * `place`), sharing one material.
 * @param {object} u     the shared uniforms
 * @param {object} tex   the world's baked textures (the noise atlas)
 * @param {number} count trees
 */
export function createSnags(u, tex, count = 3) {
    const aUp = attribute('aUp', 'float');
    const snagFn = Fn(() => {
        const P = positionWorld.toVar();
        const toCam = u.camPos.sub(P);
        const dist = length(toCam).toVar();
        const V = toCam.div(max(dist, 1e-3));
        const N = normalize(normalWorld).toVar();
        // Height up the tree (0 at the foot … 1 at the snapped top), from the mesh.
        const h = clamp(aUp, 0.0, 1.0);
        // Weathered wood: grain up the trunk (stretched noise), darker checks, bone-grey.
        const grainUV = vec2(P.x.add(P.z).mul(1.6), P.y.mul(0.12));
        const grain = texture(tex.noise, grainUV.div(4.0)).z;
        const checks = smoothstep(0.62, 0.8, texture(tex.noise, vec2(P.x.add(P.z).mul(3.2), P.y.mul(0.5)).div(8.0)).w);
        // (darker than the floor: the corner's silhouettes, silvered only where the sun catches)
        const wood = mix(vec3(0.34, 0.29, 0.24), vec3(0.95, 0.91, 0.82), grain).mul(float(1.0).sub(checks.mul(0.63)));
        // The sinter sock: white silica up the first metre and a half, ragged, wet at the foot.
        const sockTop = float(1.4).add(texture(tex.noise, vec2(P.x.add(P.z).mul(0.7), 0.37)).x.mul(0.6));
        // (metres above the ground it stands on: the trees stand on the near floor, near y = 0)
        const footY = P.y;
        const sock = float(1.0).sub(smoothstep(sockTop.sub(0.15), sockTop, footY));
        const albedo = mix(wood, vec3(0.86, 0.84, 0.78), sock).toVar();
        // Frost on the stubs and the trunk's sun side in First Frost; snow caps in Deep Cold.
        const upFacing = smoothstep(0.2, 0.7, N.y);
        albedo.assign(mix(albedo, vec3(0.86, 0.88, 0.9), u.frost.mul(0.45).mul(smoothstep(0.3, 0.8, h))));
        albedo.assign(mix(albedo, vec3(0.9, 0.92, 0.95), u.snow.mul(upFacing).mul(0.9)));
        // Light: the low sun with a wrap (a trunk is round), the sky above, the warm ground below.
        const ndl = dot(N, u.sunDir);
        const lit = clamp(ndl.add(0.2).div(1.2), 0.0, 1.0);
        const sky = mix(u.haze, u.zenith, 0.55).mul(N.y.mul(0.2).add(0.34));
        // (silvered where the low sun catches the weathered grain: a warm, bright flank)
        const sheen = smoothstep(0.35, 0.9, ndl).mul(0.35);
        const col = albedo.mul(u.sunColor.mul(lit.mul(1.22).add(sheen).mul(tbCloudShade(u, P).mul(0.6).add(0.4))))
            .add(albedo.mul(sky.add(tbBounce(u, N))))
            .toVar();
        // Exposed cambium catches a warm grazing light on the thin limbs.
        const silver = smoothstep(0.42, 0.91, abs(dot(N, V)).oneMinus());
        col.addAssign(u.sunColor.mul(silver).mul(grain.mul(0.28).add(0.09)));
        // A wet sheen at the foot where the roots stand in the runoff.
        const wetFoot = float(1.0).sub(smoothstep(0.1, 0.6, footY));
        col.mulAssign(float(1.0).sub(wetFoot.mul(0.3)));
        col.addAssign(mix(u.haze, u.zenith, 0.5).mul(wetFoot.mul(abs(dot(N, V)).oneMinus().mul(0.4))));
        const out = tbAerial(u, col, dist, V.negate());
        return vec4(max(out, vec3(0.0)), 1.0);
    });
    const material = new THREE.MeshBasicNodeMaterial({ depthTest: true, depthWrite: true });
    material.name = 'ThermalBloomSnags';
    material.fog = false;
    material.colorNode = snagFn();
    const group = new THREE.Group();
    group.name = 'ThermalBloomSnags';
    const meshes = [];
    for (let i = 0; i < count; i++) {
        const mesh = new THREE.Mesh(snagGeometry(i), material);
        mesh.name = `ThermalBloomSnag${i}`;
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false;
        mesh.renderOrder = 12;
        mesh.visible = false;
        group.add(mesh);
        meshes.push(mesh);
    }
    const part = {
        mesh: group,
        material,
        geometry: { dispose: () => meshes.forEach((m) => m.geometry.dispose()) },
    };
    /**
     * Stand the trees: `points` [x, y, z, height, heading] (world metres, radians), at most
     * `count`; an empty list hides them.
     */
    part.place = (points = []) => {
        meshes.forEach((mesh, i) => {
            const p = points[i];
            mesh.visible = Boolean(p);
            if (!p) return;
            mesh.position.set(p[0], p[1], p[2]);
            mesh.rotation.set(0, p[4] || 0, 0);
            mesh.scale.setScalar(p[3]);
            mesh.updateMatrix();
            mesh.updateMatrixWorld(true);
        });
    };
    return part;
}
