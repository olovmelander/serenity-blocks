/** The compact bind pose written by scripts/blender/wolfhour/wolf.py. All wolves
 * share a geometry and a material. Only the small skinning palettes are per wolf. */
import * as THREE from 'three/webgpu';
import {
    Fn, attribute, clamp, dot, float, int, ivec2, max, mix, normalLocal, positionGeometry,
    smoothstep, texture, textureLoad, uniform, vec2, vec3, varying,
} from 'three/tsl';
import { WOLF_BIND, WOLF_BONES, boneFrames } from './wolfhour-bones.js';
import { WOLF_TEXELS } from './wolfhour-wolf-material.js';

const URL_WOLF = new URL('./assets/winter-wolf.bin', import.meta.url).href;
const INVERSES = WOLF_BIND.map((mat) => mat.clone().invert());

// WLF1, four little-endian uint32 counts, 16 bytes per point, uint16 indices.
// The low-detail body is a prefix of each stream, before the guard hairs.
function readHeader(bytes) {
    if (bytes.byteLength < 20) throw new Error('Truncated Wolfhour bind pose');
    const view = new DataView(bytes);
    const total = view.getUint32(4, true);
    const faces = view.getUint32(8, true);
    const base = view.getUint32(12, true);
    const body = view.getUint32(16, true);
    if (view.getUint32(0) !== 0x574c4631 || base < 1 || base > total || body < 1 || body > faces
        || total > 65535 || bytes.byteLength !== 20 + total * 16 + faces * 6) {
        throw new Error('Invalid Wolfhour bind pose');
    }
    return {
        view, total, faces, base, body,
    };
}

export function winterWolfGeometry(bytes, lean = false) {
    const {
        view, total, faces, base, body,
    } = readHeader(bytes);
    const n = lean ? base : total;
    const count = 3 * (lean ? body : faces);
    const p = new Float32Array(n * 3);
    const normal = new Float32Array(n * 3);
    const masks = new Float32Array(n * 3);
    const bones = new Uint16Array(n * 4);
    const weights = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
        const j = 20 + i * 16;
        for (let k = 0; k < 3; k++) {
            p[i * 3 + k] = view.getInt16(j + k * 2, true) / 512;
            normal[i * 3 + k] = view.getInt8(j + 6 + k) / 127;
        }
        masks[i * 3] = view.getUint8(j + 9) / 255;
        masks[i * 3 + 1] = view.getUint8(j + 10);
        masks[i * 3 + 2] = view.getUint8(j + 11) / 255;
        bones[i * 4] = view.getUint8(j + 12);
        bones[i * 4 + 1] = view.getUint8(j + 13);
        weights[i * 4 + 1] = view.getUint8(j + 14) / 255;
        weights[i * 4] = 1 - weights[i * 4 + 1];
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(p, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    geometry.setAttribute('coat', new THREE.BufferAttribute(masks, 3));
    geometry.setAttribute('skinIndex', new THREE.BufferAttribute(bones, 4));
    geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
    geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes, 20 + total * 16, count), 1));
    return geometry;
}

export async function fetchWinterWolf() {
    try {
        const response = await fetch(URL_WOLF);
        if (!response.ok) throw new Error(response.statusText);
        const bytes = await response.arrayBuffer();
        // Packaged file URLs and a development server's fallback page can
        // resolve successfully even if the asset is absent.
        readHeader(bytes);
        return bytes;
    } catch (error) {
        console.warn('[Wolfhour] Keeping the silhouette wolves', error);
        return null;
    }
}

export function winterWolfMaterial(table, noise, night) {
    const rowIndex = uniform(0).onObjectUpdate(({ object }) => object.userData.wolfRow);
    const row = int(rowIndex.add(0.5));
    const read = (key) => textureLoad(table, ivec2(WOLF_TEXELS[key], row));
    const mat = new THREE.MeshBasicNodeMaterial({
        name: 'Wolfhour • winter coat',
        side: THREE.DoubleSide,
        transparent: true,
        depthWrite: true,
        forceSinglePass: true,
    });
    const normals = varying(normalLocal, 'winterNormal');
    mat.colorNode = Fn(() => {
        const dark = read('dark').toVar();
        const mid = read('mid').rgb;
        const pale = read('pale').rgb;
        const info = read('eye2').toVar();
        const shake = read('shake').toVar();
        const coat = attribute('coat', 'vec3').toVar();
        // Grain in bind space stays attached during the big strides and head turns.
        const p = positionGeometry;
        const grain = texture(noise, vec2(
            p.x.mul(0.024).add(p.z.mul(0.03)),
            p.y.sub(p.x.mul(0.34)).mul(0.16),
        ).add(shake.xy)).g;
        const mask = clamp(coat.x.add(grain.sub(0.5).mul(0.34)), 0, 1).toVar();
        const albedo = mix(mix(dark.rgb, mid, mask.mul(2).min(1)), pale, mask.mul(2).sub(1).max(0));
        const n = normals.div(max(normals.length(), 0.0001)).toVar();
        const facing = dot(n, vec3(info.w.mul(-0.57), 0.8, 0.15)).toVar();
        const key = facing.mul(0.83).add(0.17).max(0);
        const edge = float(1).sub(n.z.abs()).max(0);
        const light = vec3(0.41, 0.51, 0.7).mul(night.uMoon).mul(key.pow2())
            .add(vec3(0.061, 0.088, 0.157).mul(night.uShade).mul(n.y.mul(0.26).add(1)));
        const rim = edge.pow2().add(coat.z.mul(0.45)).mul(smoothstep(-0.2, 0.84, facing));
        const fur = albedo.mul(light).add(vec3(0.33, 0.48, 0.81).mul(night.uMoon).mul(rim))
            .mul(smoothstep(-3, 2, p.z).mul(0.38).add(0.62));
        const amber = vec3(1.7, 0.84, 0.22).mul(dark.a).mul(info.z.max(read('eye').z));
        const features = mix(vec3(0.002, 0.003, 0.006), amber, smoothstep(1.5, 2, coat.y));
        return mix(fur, features.mul(coat.y.sub(1).max(1)), smoothstep(0.5, 1, coat.y));
    })();
    mat.opacityNode = read('eye').w;
    return mat;
}

export function skinWolf(entry, geometry, material) {
    const mesh = new THREE.SkinnedMesh(geometry, material);
    const bones = WOLF_BONES.map((name) => {
        const bone = new THREE.Bone();
        bone.name = name;
        return bone;
    });
    // The IK solver provides absolute transforms in wolf space. Detached mode
    // keeps terrain stretch, mirroring and the pack's parallax out of the bones.
    mesh.bindMode = THREE.DetachedBindMode;
    mesh.bind(new THREE.Skeleton(bones, INVERSES), new THREE.Matrix4());
    const frames = bones.map((bone) => bone.matrixWorld);
    entry.deform = (rig) => boneFrames(rig, entry.shape, frames);
    return mesh;
}
