/**
 * Golden Forest — the lake's authored assets.
 *
 * Conifers, needle sprays and shore props are generated in Blender by
 * scripts/blender/golden_forest_assets.py and written as compact GLBs: quantised bark
 * meshes plus a point cloud of foliage sites (where each spray attaches, how the wind may
 * move it, how much sky it sees). The flying birds share one common crane
 * (scripts/blender/golden_forest/crane.py) in a near and a far level of detail, its wings
 * weighted to the two hinges the theme folds them about. This module loads them and turns them
 * into plain geometry and typed arrays the forest can instance.
 */
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import manifest from './assets/asset-manifest.json';
// Reads a (possibly normalised integer) attribute as floats, bit-identical to the getters.
import { attributeFloats as floats } from '../shared/attribute-floats.js';
import { loadDecodedTexture } from '../shared/decoded-texture.js';

export const GOLDEN_FOREST_TREE_URLS = Object.freeze({
    'spruce-hero': new URL('./assets/spruce-hero.glb', import.meta.url).href,
    'pine-hero': new URL('./assets/pine-hero.glb', import.meta.url).href,
    'spruce-grove-a': new URL('./assets/spruce-grove-a.glb', import.meta.url).href,
    'spruce-grove-b': new URL('./assets/spruce-grove-b.glb', import.meta.url).href,
    'spruce-grove-c': new URL('./assets/spruce-grove-c.glb', import.meta.url).href,
    'spruce-grove-d': new URL('./assets/spruce-grove-d.glb', import.meta.url).href,
    'pine-grove-a': new URL('./assets/pine-grove-a.glb', import.meta.url).href,
    'pine-grove-b': new URL('./assets/pine-grove-b.glb', import.meta.url).href,
});
export const GOLDEN_FOREST_FOLIAGE_URL = new URL('./assets/golden-forest-foliage.glb', import.meta.url).href;
export const GOLDEN_FOREST_PROPS_URL = new URL('./assets/golden-forest-props.glb', import.meta.url).href;
export const GOLDEN_FOREST_IMPOSTOR_URL = new URL('./assets/golden-forest-impostors.png', import.meta.url).href;
export const GOLDEN_FOREST_CLOUD_URL = new URL('./assets/golden-forest-clouds.png', import.meta.url).href;
export const GOLDEN_FOREST_CRANE_URL = new URL('./assets/golden-forest-crane.glb', import.meta.url).href;
export const GOLDEN_FOREST_ASSET_SCHEMA = 1;

/** Quantised positions decode through the node's scale and translation. */
function worldPositions(object) {
    const source = object.geometry.attributes.position;
    const out = floats(source, 3);
    const { position, scale } = object;
    for (let i = 0; i < out.length; i += 3) {
        out[i] = out[i] * scale.x + position.x;
        out[i + 1] = out[i + 1] * scale.y + position.y;
        out[i + 2] = out[i + 2] * scale.z + position.z;
    }
    return out;
}

/** A renderable geometry in metres that keeps the compact normal/colour encodings. */
function meshGeometry(object) {
    const source = object.geometry;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(worldPositions(object), 3));
    ['normal', 'uv', 'color'].forEach((name) => {
        if (source.attributes[name]) geometry.setAttribute(name, source.attributes[name]);
    });
    if (source.index) geometry.setIndex(source.index);
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
    geometry.name = object.name;
    return geometry;
}

function child(root, name) {
    const found = root.children.find((entry) => entry.name === name);
    if (!found?.geometry) throw new Error(`[GoldenForest] Asset is missing its "${name}" primitive.`);
    return found;
}

function checkSchema(root, label) {
    const version = root.userData?.schemaVersion;
    if (version !== GOLDEN_FOREST_ASSET_SCHEMA) {
        throw new Error(`[GoldenForest] ${label} has asset schema ${version}; expected ${GOLDEN_FOREST_ASSET_SCHEMA}.`);
    }
}

/** Turn one parsed tree GLB into bark geometry and foliage-site arrays. */
export function parseGoldenForestTree(gltf, name = '') {
    const root = gltf.scene;
    const meta = root.userData || {};
    checkSchema(root, `Tree "${name}"`);
    const points = child(root, 'sites');
    const { attributes } = points.geometry;
    const { count } = attributes.position;
    const params = floats(attributes._params, 4);
    const bent = floats(attributes._bent, 4);
    const kind = attributes._kind;
    const sites = {
        count,
        position: worldPositions(points),
        rotation: floats(attributes._rot, 4),
        scale: new Float32Array(count),
        sky: new Float32Array(count),
        sway: new Float32Array(count),
        phase: new Float32Array(count),
        bent: new Float32Array(count * 3),
        hue: new Float32Array(count),
        variant: new Uint8Array(count),
    };
    for (let i = 0; i < count; i += 1) {
        sites.scale[i] = params[i * 4] * (meta.scaleRange || 2.5);
        sites.sky[i] = params[i * 4 + 1];
        sites.sway[i] = params[i * 4 + 2];
        sites.phase[i] = params[i * 4 + 3];
        sites.bent.set([bent[i * 4], bent[i * 4 + 1], bent[i * 4 + 2]], i * 3);
        sites.hue[i] = bent[i * 4 + 3] * 0.5 + 0.5;
        sites.variant[i] = kind.getX(i);
    }
    return {
        name: meta.name || name,
        species: meta.species,
        role: meta.role,
        foliage: meta.foliage,
        height: meta.height,
        trunkRadius: meta.trunkRadius,
        crownBase: meta.crownBase,
        bark: meshGeometry(child(root, 'bark')),
        // Limbs are last in the index buffer; a tier may stop drawing here.
        barkCoreIndices: meta.barkCoreIndices,
        sites,
    };
}

/** Every mesh of a GLB (sprays, props), keyed by name. */
export function parseGoldenForestMeshes(gltf, label) {
    const root = gltf.scene;
    checkSchema(root, label);
    const meshes = {};
    root.children.forEach((object) => {
        if (object.geometry) meshes[object.name] = meshGeometry(object);
    });
    return { variants: root.userData.variants || 2, meshes };
}

const isPoint = (value) => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);

/** The crane's attributes: the mesh's own and its hinge weights. */
const CRANE_ATTRIBUTES = Object.freeze(['position', 'normal', 'color', '_wing']);

function craneGeometry(object) {
    CRANE_ATTRIBUTES.forEach((name) => {
        if (!object.geometry.attributes[name]) {
            throw new Error(`[GoldenForest] Crane "${object.name}" is missing its "${name}" attribute.`);
        }
    });
    const geometry = meshGeometry(object);
    geometry.setAttribute('_wing', object.geometry.attributes._wing);
    return geometry;
}

/**
 * The birds' common crane: two geometries (`near`, `far`) in metres at real size in the bird's
 * frame (x its left, y up, z forward) with position, normal, colour (scene-linear plumage; alpha
 * the thin feathers) and `_wing` (how far the shoulder, the wrist and the fingers move each
 * vertex, and the head and neck's share), and the rig it was built on (the hinge pivots and the
 * authored poses).
 */
export function parseGoldenForestCrane(gltf) {
    const root = gltf.scene;
    checkSchema(root, 'Crane');
    const { rig } = root.userData;
    if (!isPoint(rig?.shoulder) || !isPoint(rig?.wrist) || !rig?.poses) {
        throw new Error('[GoldenForest] Crane is missing its rig.');
    }
    const near = craneGeometry(child(root, 'crane'));
    const farObject = root.children.find((entry) => entry.name === 'crane_far' && entry.geometry);
    const far = farObject ? craneGeometry(farObject) : null;
    return { near, far, rig };
}

/** The crane is a nicety: a failed download leaves the sky without birds, not the lake. */
async function loadCrane(loader) {
    try {
        return await loader.loadAsync(GOLDEN_FOREST_CRANE_URL);
    } catch (error) {
        console.warn('[GoldenForest] The crane could not be loaded; the sky goes without birds.', error);
        return null;
    }
}

function adoptCrane(gltf) {
    try {
        return parseGoldenForestCrane(gltf);
    } catch (error) {
        console.warn('[GoldenForest] The crane could not be read; the sky goes without birds.', error);
        return null;
    }
}

/** GLTFLoader keeps its own parsed geometry; release what the forest did not adopt. */
function releaseGltf(gltf) {
    gltf.scene.traverse((object) => {
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => material?.dispose?.());
    });
}

export function disposeGoldenForestAssets(assets) {
    if (!assets) return;
    Object.values(assets.foliage?.meshes || {}).forEach((geometry) => geometry.dispose());
    Object.values(assets.props?.meshes || {}).forEach((geometry) => geometry.dispose());
    Object.values(assets.trees || {}).forEach((tree) => tree.bark?.dispose());
    assets.crane?.near?.dispose();
    assets.crane?.far?.dispose();
    assets.impostors?.texture?.dispose();
    assets.clouds?.dispose();
}

/** Tile layout of the far-shore sprite sheet, as written by the Blender bake. */
export function goldenForestImpostorLayout() {
    const record = manifest.assets.find((entry) => entry.kind === 'impostors');
    if (!record) return null;
    return { atlasWidth: record.atlasWidth, atlasHeight: record.atlasHeight, tiles: record.tiles };
}

/** The sprite sheet stores shading data, not colour: keep it linear and mip-mapped. */
export function prepareGoldenForestImpostors(texture) {
    const prepared = texture;
    prepared.colorSpace = THREE.NoColorSpace;
    prepared.wrapS = THREE.ClampToEdgeWrapping;
    prepared.wrapT = THREE.ClampToEdgeWrapping;
    prepared.minFilter = THREE.LinearMipmapLinearFilter;
    prepared.magFilter = THREE.LinearFilter;
    prepared.generateMipmaps = true;
    prepared.anisotropy = 4;
    prepared.name = 'GoldenForestFarShoreSprites';
    prepared.needsUpdate = true;
    return prepared;
}

/** The cloud field repeats along the horizon. Clamping vertically keeps its foot out of the zenith. */
async function loadClouds(loader) {
    if (!loader) return null;
    try {
        const map = await loadDecodedTexture(GOLDEN_FOREST_CLOUD_URL, loader);
        map.colorSpace = THREE.NoColorSpace;
        map.wrapS = THREE.RepeatWrapping;
        map.wrapT = THREE.ClampToEdgeWrapping;
        map.minFilter = THREE.LinearMipmapLinearFilter;
        map.generateMipmaps = true;
        map.name = 'GoldenForestCloudLight';
        map.needsUpdate = true;
        return map;
    } catch (error) {
        console.warn('[GoldenForest] The cloud bank could not load. The high clouds remain.', error);
        return null;
    }
}

/**
 * Load every authored asset. `isCurrent` lets a superseded theme start abandon the
 * work: nothing is retained by the module, so a stale load simply disposes its results.
 * The crane (`crane: false` skips it) is optional: without it the sky goes without birds.
 */
export async function loadGoldenForestAssets({
    trees = Object.keys(GOLDEN_FOREST_TREE_URLS), crane = true, loader = new GLTFLoader(),
    textureLoader = new THREE.TextureLoader(), isCurrent = () => true,
} = {}) {
    const names = [...new Set(trees)];
    const layout = goldenForestImpostorLayout();
    for (const name of names) {
        if (!GOLDEN_FOREST_TREE_URLS[name]) throw new Error(`[GoldenForest] Unknown tree asset "${name}".`);
    }
    const maps = [
        layout && textureLoader ? loadDecodedTexture(GOLDEN_FOREST_IMPOSTOR_URL, textureLoader) : null,
        loadClouds(textureLoader),
    ];
    try {
        const [impostorTexture, clouds, foliageGltf, propsGltf, craneGltf, ...treeGltfs] = await Promise.all([
            ...maps,
            loader.loadAsync(GOLDEN_FOREST_FOLIAGE_URL),
            loader.loadAsync(GOLDEN_FOREST_PROPS_URL),
            crane ? loadCrane(loader) : null,
            ...names.map((name) => loader.loadAsync(GOLDEN_FOREST_TREE_URLS[name])),
        ]);
        const assets = {
            foliage: parseGoldenForestMeshes(foliageGltf, 'Foliage'),
            props: parseGoldenForestMeshes(propsGltf, 'Props'),
            trees: {},
            impostors: null,
            clouds,
            crane: craneGltf ? adoptCrane(craneGltf) : null,
        };
        names.forEach((name, index) => {
            assets.trees[name] = parseGoldenForestTree(treeGltfs[index], name);
        });
        if (impostorTexture) assets.impostors = { ...layout, texture: prepareGoldenForestImpostors(impostorTexture) };
        [foliageGltf, propsGltf, craneGltf, ...treeGltfs].filter(Boolean).forEach(releaseGltf);
        if (!isCurrent()) {
            disposeGoldenForestAssets(assets);
            return null;
        }
        return assets;
    } catch (error) {
        // A failed model can leave a bitmap decoding after this load has already rejected.
        Promise.allSettled(maps).then((results) => {
            for (const result of results) {
                if (result.status === 'fulfilled') result.value?.dispose();
            }
        });
        throw error;
    }
}
