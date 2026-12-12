/**
 * Forest — the eagle owl, drawn.
 *
 * The model is the theme's own, modelled and rigged in Blender (assets/owl.glb;
 * scripts/blender/forest_owl.py, packed by scripts/forest/pack-owl.mjs): a soft body and a vane for
 * every feather, a bone for every flight feather. There are no clips: the mind (forest-owl-mind.js)
 * says where the owl is and what it is doing, the rig (forest-owl-rig.js) turns that into a turn for
 * every bone, and this module writes them to the skeleton and lights the bird.
 *
 * It is lit as the old wood is (forest-light.js): the moon stands behind it, so the side the eye sees
 * is its shaded side, edged in silver where its outline catches the moon, and its wings glow through
 * when it crosses the light, the bars of its flight feathers dark in them. The sky and the moonlit
 * ride fill its face; the forest's own light (a wave, a passing firefly) shows its true colour. Its
 * plumage is drawn in the shader from codes each vertex carries (`_plumage`): the kind of feather or
 * part, where on a vane it is, and a seed.
 *
 * It sits on dead limbs grown into the elders (forest-owl-perches.js): the trees draw them, with their
 * own bark.
 */

import * as THREE from 'three/webgpu';
import {
    Fn, abs, atan, attribute, cameraPosition, dot, float, floor, fract, frontFacing, fwidth, hash, length,
    mix, normalLocal, normalWorld, normalize, positionGeometry, positionLocal, positionWorld, reflect, saturate,
    select, sin, smoothstep, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import {
    OWL_BONES, OWL_DRAWN_SCALE, OWL_ROOT_HEIGHT, createOwlFrame, poseOwl,
} from './forest-owl-rig.js';

/** How much larger than life the owl is drawn (forest-owl-rig.js). */
export const FOREST_OWL_SCALE = OWL_DRAWN_SCALE;

// Plumage kinds (model.py KIND).
const K = {
    body: 0,
    face: 1,
    eye: 2,
    bill: 3,
    claw: 4,
    primary: 5,
    secondary: 6,
    covert: 7,
    under: 8,
    rectrix: 9,
    tuft: 10,
    lid: 11,
    foot: 12,
    arm: 13,
    scapular: 14,
    down: 15,
    ruff: 16,
};
/** Where the left eye sits in the rest pose (model.py EYE), and the way it looks. */
const EYE = [0.035, 0.481, 0.0935];
const EYE_LOOK = (() => {
    const v = [0.16, -0.02, 1];
    const l = Math.hypot(...v);
    return v.map((c) => c / l);
})();

export const FOREST_OWL_EYE = Object.freeze({ centre: EYE, look: EYE_LOOK });

const isKind = (kind, k) => float(1).sub(saturate(abs(kind.sub(k)).mul(2)));

/**
 * The plumage. COLOR_0 = linear albedo + the sky the vertex sees; _plumage = (kind / 16, along, across,
 * seed): for a vane, how far along it and across it (0 inner edge, 1 outer); for the body, how much it
 * wears the breast's bold streaks and the belly's fine bars, drawn from the rest position.
 */
function createOwlMaterial(light, u) {
    const material = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
    material.name = 'ForestOwlPlumage';
    // The feather roots follow the skin. A rouse travels down the breast, lifting just
    // the free ends, with the smaller facial feathers following at half the amplitude.
    material.positionNode = Fn(() => {
        const code = attribute('_plumage', 'vec4');
        const kind = floor(code.x.mul(16).add(0.5));
        const lift = isKind(kind, K.down).add(isKind(kind, K.ruff).mul(0.45));
        const wave = sin(positionGeometry.y.mul(23).add(light.uTime.mul(9)).add(code.w.mul(1.7)));
        const amount = wave.mul(0.35).add(0.85).mul(u.rouse).mul(code.y.mul(code.y))
            .mul(lift);
        return positionLocal.add(normalLocal.mul(amount.mul(0.016)));
    })();
    material.fragmentNode = Fn(() => {
        // Pinned before any branch (three's normal vars are assigned where first built).
        const N = normalize(normalWorld).toVar();
        const world = positionWorld.toVar();
        const V = normalize(cameraPosition.sub(world)).toVar();
        const paint = attribute('color', 'vec4');
        const code = attribute('_plumage', 'vec4');
        const rest = positionGeometry.toVar();
        const kind = floor(code.x.mul(16).add(0.5)).toVar();
        const along = code.y.toVar();
        const across = code.z.mul(2).sub(1).toVar();
        const seed = code.w.toVar();
        const sky = paint.a.toVar();
        const base = paint.rgb.toVar();
        const dorsal = select(frontFacing, float(1), float(0)).toVar();

        const flight = isKind(kind, K.primary).add(isKind(kind, K.secondary)).add(isKind(kind, K.rectrix)).toVar();
        const covert = isKind(kind, K.covert).add(isKind(kind, K.scapular)).toVar();
        const arm = isKind(kind, K.arm).toVar();
        const under = isKind(kind, K.under).toVar();
        const tuft = isKind(kind, K.tuft).toVar();
        const vane = saturate(flight.add(covert).add(under).add(tuft)).toVar();
        // (the wing's leading edge, kind arm, is soft like the body)
        const body = isKind(kind, K.body).add(isKind(kind, K.foot)).toVar();
        const face = isKind(kind, K.face).add(isKind(kind, K.lid)).toVar();
        const eye = isKind(kind, K.eye).toVar();
        const horn = isKind(kind, K.bill).add(isKind(kind, K.claw)).toVar();
        const down = isKind(kind, K.down).toVar();
        const ruff = isKind(kind, K.ruff).toVar();

        // Colours are the forest's (a night forest's albedos are dark: bark is a few hundredths), an
        // eagle owl a little paler than the bark it sits on.
        // -- flight feathers: soft wavy dark bars across a buff ground, the shaft paler, the outer vane
        // darker on top; underneath paler with fainter bars. The bars fade to their mean as they grow
        // finer than a pixel, so a far wing never shimmers.
        const bars = float(5.5).add(seed.mul(1.6)).toVar();
        const phase = along.mul(bars).add(across.mul(0.3)).add(sin(across.mul(5).add(seed.mul(17))).mul(0.12))
            .add(seed.mul(3.1))
            .toVar();
        const wave = sin(phase.mul(Math.PI * 2)).toVar();
        const fine = saturate(fwidth(phase).mul(1.6)).toVar();
        const barDark = mix(smoothstep(-0.35, 0.75, wave), float(0.45), fine).toVar();
        const shaft = smoothstep(0.07, 0.0, abs(across)).mul(smoothstep(0.02, 0.12, along)).toVar();
        const outerVane = smoothstep(0.0, 0.25, across).mul(0.35).mul(isKind(kind, K.primary));
        const tipDark = smoothstep(0.8, 1.0, along).mul(0.3);
        const top = mix(
            vec3(0.075, 0.048, 0.024),
            vec3(0.02, 0.013, 0.008),
            saturate(barDark.mul(0.85).add(outerVane).add(tipDark)),
        ).toVar();
        const bottom = mix(vec3(0.15, 0.125, 0.09), vec3(0.06, 0.044, 0.028), barDark.mul(0.7)).toVar();
        const flightCol = mix(mix(bottom, top, dorsal), vec3(0.13, 0.11, 0.08), shaft.mul(0.35)).toVar();

        // -- the mottled upperparts (mantle, scapulars, coverts): every feather dark down its middle, its
        // edges tawny, a buff spot here and there. On a vane drawn from where on it a point lies; on the
        // soft back from a lattice of feather-sized cells in the rest pose.
        const fur = light.noise(vec2(rest.x.add(rest.z.mul(0.44)), rest.y)
            .mul(vec2(19, 5.6))).toVar();
        const cellUV = vec2(rest.x.div(0.017).add(rest.z.div(0.03)), rest.y.div(0.022))
            .add(fur.rg.mul(0.85)).add(64).toVar();
        const row = floor(cellUV.y).toVar();
        const cellX = cellUV.x.add(row.mul(0.5)).toVar();
        const cell = hash(floor(cellX).add(row.mul(131))).toVar();
        const inCell = vec2(fract(cellX).sub(0.5), fract(cellUV.y).sub(0.5)).toVar();
        const backStreak = smoothstep(0.24, 0.08, abs(inCell.x)).mul(smoothstep(-0.55, 0.15, inCell.y)).toVar();
        const backSpot = smoothstep(0.22, 0.08, length(inCell.sub(vec2(0.18, -0.2)))).mul(step01(cell.sub(0.6)))
            .toVar();
        const featherDark = vec3(0.016, 0.011, 0.007);
        const featherEdge = vec3(0.07, 0.044, 0.022);
        const featherSpot = vec3(0.12, 0.085, 0.05);
        const backCol = mix(mix(featherEdge, featherDark, backStreak.mul(0.85)), featherSpot, backSpot.mul(0.8))
            .mul(cell.mul(0.35).add(0.8)).toVar();
        // On a covert vane: the same feather, drawn by its own coordinates.
        const vaneStreak = smoothstep(0.55, 0.15, abs(across)).mul(smoothstep(0.95, 0.5, along)).toVar();
        const vaneSpot = smoothstep(0.24, 0.08, length(vec2(across.sub(0.25), along.sub(0.7))))
            .mul(step01(seed.sub(0.55))).toVar();
        const covertTop = mix(mix(featherEdge, featherDark, vaneStreak.mul(0.85)), featherSpot, vaneSpot.mul(0.8))
            .mul(seed.mul(0.3).add(0.85));
        const covertCol = mix(vec3(0.11, 0.09, 0.065), covertTop, dorsal).toVar();
        // -- under coverts: pale, a dark streak down the shaft.
        const underCol = mix(
            vec3(0.15, 0.125, 0.09),
            vec3(0.045, 0.032, 0.02),
            smoothstep(0.2, 0.05, abs(across)).mul(0.6),
        ).toVar();
        // -- ear tufts: near black, their outer edge buff.
        const tuftCol = mix(vec3(0.01, 0.007, 0.005), vec3(0.06, 0.04, 0.02), smoothstep(0.4, 0.95, across)).toVar();

        // -- the soft body: the breast's bold dark streaks, the belly's fine wavy bars; elsewhere (the
        // back, the crown, the nape) the mottled upperparts.
        const tone = base.mul(0.48).toVar();
        const streakCell = rest.x.div(0.021).add(sin(rest.y.mul(52).add(rest.x.mul(29))).mul(0.16)).add(64).toVar();
        const cellId = floor(streakCell).toVar();
        const jitter = hash(cellId.add(floor(rest.y.div(0.05).add(8)).mul(37))).toVar();
        const cx = fract(streakCell).sub(0.5).sub(jitter.sub(0.5).mul(0.3)).toVar();
        // Each streak a drop that tapers to nothing at its cell's ends (so rows never seam), its width
        // its own: bold on the upper breast, finer below.
        const lengthwise = fract(rest.y.div(0.05).add(hash(cellId))).toVar();
        const boldness = hash(cellId.mul(7.3).add(floor(rest.y.div(0.05).add(8)).mul(53))).mul(0.8).add(0.55).toVar();
        const streakWidth = float(0.2).mul(sin(lengthwise.mul(Math.PI))).mul(boldness)
            .mul(smoothstep(0.12, 0.3, rest.y).mul(0.6).add(0.4))
            .add(0.008)
            .toVar();
        const streak = smoothstep(streakWidth, streakWidth.mul(0.4), abs(cx)).mul(code.y).toVar();
        const barPhase = rest.y.div(0.0075).add(sin(rest.x.mul(90).add(rest.z.mul(40))).mul(0.7)).toVar();
        const barLine = smoothstep(0.3, 0.95, sin(barPhase.mul(Math.PI * 2)))
            .mul(float(1).sub(saturate(fwidth(barPhase).mul(1.5)))).mul(code.z).toVar();
        const underparts = saturate(code.y.add(code.z).mul(3)).toVar();
        const breastCol = tone.mul(float(1).sub(streak.mul(0.8)).sub(barLine.mul(0.45))).toVar();
        const bodyCol = mix(mix(backCol, tone, 0.35), breastCol, underparts).toVar();
        // -- the facial disc: fine lines radiating from the eyes.
        const toEye = rest.sub(vec3(select(rest.x.greaterThan(0), float(EYE[0]), float(-EYE[0])), EYE[1], EYE[2]))
            .toVar();
        const radial = sin(atan(toEye.y, toEye.x).mul(26)).mul(0.5).add(0.5).toVar();
        // (A shade paler than the body: the disc is what the face is read by.)
        const faceCol = base.mul(0.82).mul(float(0.88).add(radial.mul(0.18))).toVar();

        // Fine barbs run up either side of the rachis. An irregular umber mark
        // follows the vane rather than lining up in rows across the whole bird.
        const offset = abs(across).toVar();
        const comb = along.mul(17).sub(offset.mul(5)).add(seed.mul(4.7)).add(fur.g.mul(2))
            .toVar();
        const detail = float(1).sub(smoothstep(0.16, 0.65, fwidth(comb))).toVar();
        const barb = sin(comb.mul(6.283)).mul(0.12).mul(detail).toVar();
        const mark = smoothstep(0.6, 0.04, offset.add(barb).add(fur.b.sub(0.5).mul(0.6)))
            .mul(smoothstep(0.94, 0.43, along)).mul(seed.mul(0.45).add(0.45));
        const fringe = smoothstep(0.59, 1, along.add(barb.mul(0.42)));
        const downCol = mix(base.mul(0.47), vec3(0.029, 0.016, 0.01), mark)
            .mul(fringe.mul(0.13).add(0.92)).mul(barb.add(1));
        const ruffCol = base.mul(seed.mul(0.32).add(0.69)).mul(barb.add(1))
            .mul(fringe.mul(0.16).add(0.9));

        // -- the eyes: a black pupil, an orange iris deepening toward it, wet.
        const eyeAxis = vec3(
            select(rest.x.greaterThan(0), float(EYE_LOOK[0]), float(-EYE_LOOK[0])),
            EYE_LOOK[1],
            EYE_LOOK[2],
        );
        const eyeCos = dot(normalize(toEye), eyeAxis).toVar();
        const eyeAngle = float(1).sub(eyeCos).toVar(); // 0 at the pupil's centre
        const pupilEdge = float(0.092).mul(u.pupil).toVar();
        const irisEdge = float(0.41).toVar();
        const pupil = smoothstep(pupilEdge.add(0.012), pupilEdge, eyeAngle).toVar();
        const iris = smoothstep(irisEdge.add(0.02), irisEdge, eyeAngle).toVar();
        const irisCol = mix(vec3(1, 0.57, 0.095), vec3(0.62, 0.145, 0.014), smoothstep(irisEdge, pupilEdge, eyeAngle))
            .mul(float(0.93).add(sin(atan(toEye.y, toEye.x).mul(56).add(eyeAngle.mul(5))).mul(0.07)))
            .mul(smoothstep(0.413, 0.32, eyeAngle).mul(0.73).add(0.27));
        const eyeCol = mix(mix(vec3(0.02, 0.012, 0.008), irisCol, iris), vec3(0.002), pupil).toVar();

        const albedo = vec3(0).toVar();
        albedo.assign(bodyCol.mul(body));
        albedo.addAssign(faceCol.mul(face));
        albedo.addAssign(flightCol.mul(flight));
        albedo.addAssign(covertCol.mul(covert));
        albedo.addAssign(backCol.mul(arm));
        albedo.addAssign(underCol.mul(under));
        albedo.addAssign(tuftCol.mul(tuft));
        albedo.addAssign(eyeCol.mul(eye));
        albedo.addAssign(base.mul(0.5).mul(horn));
        albedo.addAssign(downCol.mul(down));
        albedo.addAssign(ruffCol.mul(ruff));
        // Long, fine streaks on the guard feathers, fixed in bind space. Mips
        // return them to their mean at branch distance, so they don't sparkle.
        const fibres = fur.a.mul(0.52).add(fur.b.mul(0.46)).add(0.51);
        albedo.mulAssign(mix(fibres, float(1), saturate(eye.add(horn).add(flight))));

        // -- light
        const L = light.uMoonDir;
        const moon = light.moonlight().toVar();
        const ndl = dot(N, L).toVar();
        const facing = saturate(ndl).toVar();
        const cool = light.night(albedo).toVar();
        // The moon behind it edges the outline in silver (the soft body's outline most).
        const edge = float(1).sub(saturate(dot(N, V))).toVar();
        const edge3 = edge.mul(edge).mul(edge).toVar();
        const behind = saturate(dot(V, L).negate()).toVar();
        const rimLight = edge.mul(edge).mul(behind.mul(0.65).add(0.35))
            .mul(float(1).sub(vane.mul(0.42))).mul(float(1).sub(eye))
            .toVar();
        // Through a thin vane lit from its far side: warmer than it went in, the bars dark in it.
        const thinness = flight.mul(0.9).add(covert.mul(0.35)).add(tuft.mul(0.5)).add(under.mul(0.6))
            .toVar();
        // Only near the moon's own line does a vane glow (forward scatter); elsewhere a trace.
        const behind2 = behind.mul(behind).toVar();
        const behind8 = behind2.mul(behind2).mul(behind2).mul(behind2).toVar();
        const transmit = saturate(ndl.negate()).mul(behind8.mul(0.85).add(0.15)).mul(thinness)
            .mul(float(1).sub(barDark.mul(0.75).mul(flight)))
            .toVar();
        const throughCol = vec3(0.6, 0.42, 0.22).mul(transmit).mul(0.19);
        const ambient = light.ambient(N).mul(sky.mul(0.8).add(0.2)).toVar();
        const glow = light.glow(world).toVar();
        // Soft light from the clearing reveals the warm discs, including when a
        // bough shades the face. Keep the line of the bill and eye sockets dark.
        const fill = saturate(dot(N, vec3(0.36, 0.53, 0.76))).mul(0.32).add(0.15)
            .mul(sky.mul(0.67).add(0.33))
            .mul(light.uMoonGain.mul(0.36).add(0.64));
        // Even in a tree's shadow the sky lights the soft edges of the
        // primaries and the down beneath the guard feathers.
        const skylight = flight.mul(0.42).add(covert.mul(0.22)).add(under.mul(0.3))
            .mul(barDark.mul(-0.49).add(1))
            .mul(smoothstep(0.2, 1, along).add(offset.mul(0.3)))
            .add(ruff.mul(0.34).add(down.mul(0.12)).mul(fibres));
        const lit = cool.mul(light.moonColour()).mul(facing.mul(0.78).add(rimLight.mul(0.92))).mul(moon)
            .add(light.moonColour().mul(throughCol).mul(moon))
            // The fringe of the plumage catches the moon behind it whatever its colour: a silver edge
            // (and a trace of it from the sky when the moon is elsewhere, so it never melts into a trunk).
            .add(light.moonColour().mul(rimLight.mul(0.095)).mul(moon.mul(0.75).add(0.25)))
            .add(cool.mul(ambient).mul(1.32))
            .add(vec3(0.047, 0.076, 0.11).mul(skylight).mul(light.uMoonGain))
            .add(albedo.mul(fill).mul(float(1).sub(eye)).mul(vec3(0.91, 0.95, 1.1)))
            .add(albedo.mul(1.5).add(0.004).mul(glow).mul(sky.mul(0.6).add(0.4)))
            .toVar();
        // The eyes: a wet glint of the moon and the bright sky, and a little of the light they gather.
        const R = reflect(V.negate(), N).toVar();
        const glint = saturate(dot(R, L)).toVar();
        const glint2 = glint.mul(glint).toVar();
        const glint8 = glint2.mul(glint2).mul(glint2).mul(glint2).toVar();
        // A small sharp catchlight of the moon, the sky only at the cornea's grazing rim, and an iris that
        // holds a little light of its own and takes the forest's light (a wave, a firefly) as an ember.
        const irisLit = irisCol.mul(iris.mul(float(1).sub(pupil)));
        // Eyeshine: an owl's eye throws back the light it gathers, straight along the way it came.
        // Looked at head on its irises burn amber; turned away they go out. From across the glade
        // that is two embers in a dark face whenever it looks at the board.
        const square = saturate(dot(N, V)).toVar();
        const square2 = square.mul(square).toVar();
        const shine = square2.mul(square2).mul(square2).toVar();
        // A small, stable reflection of the clearing above the pupil, and the moon
        // itself at grazing incidence. Both travel over the curved cornea as it turns.
        const gleam = saturate(dot(R, vec3(-0.385, 0.57, 0.726))).toVar();
        const skySpot = smoothstep(0.958, 0.998, gleam).mul(2.7)
            .add(smoothstep(0.74, 1, gleam).mul(0.17));
        const wet = light.moonColour().mul(glint8.mul(glint8).mul(1.75).mul(moon.mul(0.7).add(0.3)))
            .add(vec3(0.85, 0.97, 1.15).mul(skySpot))
            .add(light.sky(R).mul(edge3.mul(0.45).add(0.015)))
            .add(irisLit.mul(u.eyeLight.add(glow.length().mul(2.2)).add(shine.mul(u.eyeShine))));
        lit.addAssign(wet.mul(eye));
        // A little of a hard drop's or a wave's light catches the horn and the eyes the same way.
        lit.addAssign(vec3(0.6).mul(glint8).mul(horn).mul(0.15));
        return vec4(light.haze(lit, { world, glow, strength: 0.36 }), 1);
    })();
    return material;
}

function step01(x) {
    return saturate(x.mul(1e4));
}

/**
 * The owl in the scene: its model, and the pose written each frame.
 */
export class ForestOwl {
    constructor({ light, gltf, scale = FOREST_OWL_SCALE }) {
        this.light = light;
        this.gltf = gltf;
        this.scale = scale;
        this.group = new THREE.Group();
        this.group.name = 'ForestOwl';
        // The pupil's width, the light an iris holds by itself, and how brightly it shines back at the eye.
        this.uniforms = {
            pupil: uniform(1.6), eyeLight: uniform(0.21), eyeShine: uniform(1.15), rouse: uniform(0),
        };
        this.frame = createOwlFrame();
        this.built = false;
        this.stats = { owlTriangles: 0, owlBones: 0 };
    }

    build() {
        if (this.built) return this;
        this.built = true;
        const { gltf, light } = this;
        if (!gltf) return this;
        this.material = createOwlMaterial(light, this.uniforms);
        // Each world its own copy of the skeleton (a forest rebuilt for another tier gets a fresh one);
        // the geometry is shared and belongs to the asset pack.
        const model = cloneSkinned(gltf.scene);
        model.name = 'ForestOwlModel';
        model.traverse((child) => {
            if (!child.isMesh) return;
            child.material = this.material;
            child.frustumCulled = false;
            child.castShadow = false;
            child.receiveShadow = false;
            if (child.isSkinnedMesh) this.body = child;
            this.stats.owlTriangles += child.geometry.index ? child.geometry.index.count / 3 : 0;
        });
        this.bones = OWL_BONES.map((name) => model.getObjectByName(name) || null);
        this.stats.owlBones = this.bones.filter(Boolean).length;
        this.rest = this.bones.map((bone) => (bone ? bone.position.clone() : null));
        this.restScale = this.bones.map((bone) => (bone ? bone.scale.clone() : null));
        this.model = model;
        this.pivot = new THREE.Group();
        this.pivot.name = 'ForestOwlPivot';
        this.pivot.scale.setScalar(this.scale);
        this.pivot.add(model);
        this.group.add(this.pivot);
        return this;
    }

    /**
     * Write a placement and a pose: `place` = { x, y, z, heading (radians about y) } is where the model's
     * origin stands (the perch under its feet), `pose` the rig's numbers.
     */
    apply(place, pose) {
        if (!this.model) return;
        this.uniforms.rouse.value = pose.ruffle;
        this.pivot.position.set(place.x, place.y, place.z);
        this.pivot.rotation.set(0, place.heading, 0);
        const frame = poseOwl(pose, this.frame);
        const { bones, rest } = this;
        for (let i = 0; i < bones.length; i += 1) {
            const bone = bones[i];
            if (!bone) continue;
            const q = frame.rotations[i];
            bone.quaternion.set(q[0], q[1], q[2], q[3]);
        }
        const root = bones[0];
        if (root) root.position.copy(rest[0]).add({ x: frame.root[0], y: frame.root[1], z: frame.root[2] });
        Object.entries(frame.scales).forEach(([name, s]) => {
            const bone = bones[OWL_BONES.indexOf(name)];
            if (bone) bone.scale.set(s[0], s[1], s[2]);
        });
    }

    /** The world point of the owl's body centre for a placement (the root joint, at rest). */
    static bodyCentre(place, out = new THREE.Vector3()) {
        return out.set(place.x, place.y + OWL_ROOT_HEIGHT * FOREST_OWL_SCALE, place.z);
    }

    dispose() {
        this.material?.dispose();
        this.model?.traverse((child) => {
            if (child.isSkinnedMesh) child.skeleton?.dispose?.();
        });
        this.group.removeFromParent();
        this.group.clear();
        this.model = null;
    }
}
