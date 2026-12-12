/**
 * Sakura Twilight — one material for everything people made.
 *
 * Stone, lacquer, vermilion and lit paper all come from the Blender pack with the same
 * vertex layout (colour = surface colour and baked occlusion, uv = glow weight and the
 * height inside the lit part), so the lanterns, the torii, the bridge, the pagoda, the
 * boulders and the lanterns the game sets afloat share this node graph.
 */
import * as THREE from 'three/webgpu';
import {
    attribute, cameraPosition, dot, exp, float, mix, normalWorld, normalize, positionGeometry, positionLocal,
    positionWorld, pow, saturate, sin, smoothstep, uv, varying, vec2, vec3, vec4,
} from 'three/tsl';

const TAU = Math.PI * 2;

/**
 * `look`    optional per-instance vec4 node (flicker phase, red paper, glow strength, -)
 * `hung`    the piece swings from its origin in the wind (paper lanterns)
 * `place`   optional ({ local }) => vec3 node: where a vertex goes instead of where the
 *           instance matrix put it (floating and rising lanterns)
 * `glow`    scales the light of its paper; `tint` its surface colour
 * `ember`   optional float node: how much the piece itself glows (the gate, when it wakes)
 */
export function createSakuraPropMaterial(light, name, {
    look = null, hung = false, place = null, glow = 1, tint = 1, shadowed = true, ember = null,
} = {}) {
    const material = new THREE.MeshBasicNodeMaterial({ fog: false });
    material.name = name;
    const paint = attribute('color', 'vec4'); // surface colour, occlusion
    const paper = uv(); // glow weight, height within the lit part
    const phase = look ? look.x : float(0.37);
    const t = light.uTime;
    if (place) {
        material.positionNode = place({ local: positionGeometry });
    } else if (hung) {
        // A lantern swings from its hook: the further below it, the further it moves.
        const force = light.uWind.add(light.uGust.mul(1.4));
        const swing = sin(t.mul(1.25).add(phase.mul(TAU))).mul(0.05)
            .add(sin(t.mul(2.9).add(phase.mul(19))).mul(0.018)).mul(force.add(0.25));
        const drop = positionGeometry.y.negate();
        material.positionNode = positionLocal.add(vec3(light.uWindDir.x, 0, light.uWindDir.z).mul(swing.mul(drop)));
    }
    const world = positionWorld;
    const normal = normalize(normalWorld);
    const view = normalize(cameraPosition.sub(world));
    const lacquer = name.endsWith('torii') || name.endsWith('bridge');
    const stone = /stone_lantern|snow_lantern|rock_/.test(name);
    // Granite flecking and wet moss collect on the upturned faces of the eaves.
    let finish = paint.rgb.mul(tint);
    if (stone) {
        const grain = light.noise(world.xz.add(world.y.mul(vec2(0.47, 0.81))).mul(0.74));
        const moss = smoothstep(0.42, 0.83, grain.r.mul(0.7).add(grain.b.mul(0.3)))
            .mul(saturate(normal.y)).mul(paper.x.oneMinus());
        finish = mix(finish, finish.mul(vec3(0.36, 0.64, 0.32)), moss)
            .mul(grain.b.mul(0.46).add(grain.a.mul(0.38)).add(0.53));
    }
    const albedo = finish;
    const occlusion = paint.a.mul(0.85).add(0.15);
    const facing = saturate(dot(normal, light.uMoonDir));
    const rim = pow(saturate(dot(normal, view)).oneMinus(), 3)
        .mul(saturate(dot(view, light.uMoonDir).negate().mul(0.6).add(0.5)));
    const lamp = varying(light.lamps(positionWorld, normalize(normalWorld)));
    const ring = varying(light.rings(positionWorld.xz).band);
    // The flame sits low in the paper and breathes.
    const flicker = sin(t.mul(7.3).add(phase.mul(TAU))).mul(sin(t.mul(3.1).add(phase.mul(11)))).mul(0.08).add(0.92);
    // A pool of flame behind translucent silk, with a redder rim and bound ribs.
    const facingEye = saturate(dot(normal, view));
    const hot = exp(paper.y.sub(0.38).pow2().mul(-8)).mul(facingEye.mul(0.72).add(0.28));
    const rib = hung ? smoothstep(0.51, 0.99, sin(paper.y.mul(TAU * 10))).mul(0.39).oneMinus() : float(1);
    const flame = hot.mul(1.16).add(0.28).mul(rib);
    const tintRed = look ? look.y : float(0);
    const silk = mix(vec3(2.05, 0.46, 0.084), vec3(2.1, 0.095, 0.026), tintRed);
    const paperColour = mix(silk, vec3(4.5, 2.22, 0.67), hot.mul(tintRed.mul(-0.4).add(0.91)));
    const strength = look ? look.z : float(1);
    // A front of wind crossing the garden fans every flame it passes.
    const fanned = varying(light.front(positionWorld.x)).mul(0.45).add(1);
    const lantern = paperColour.mul(paper.x).mul(flame).mul(flicker).mul(strength)
        .mul(glow)
        .mul(light.uLampGain.mul(0.5).add(0.5))
        .mul(fanned);
    const moon = shadowed ? light.moonlight() : float(1);
    // Warm edge reflection on vermilion, with cool specular glints on the bent rails.
    const gleam = lacquer ? albedo.mul(vec3(0.54, 0.22, 0.13)).mul(occlusion)
        .add(vec3(0.65, 0.36, 0.18).mul(pow(saturate(normal.y), 4)).mul(facing.mul(0.75).add(0.25)))
        : vec3(0);
    const lit = albedo.mul(light.uMoonColor).mul(facing.mul(1.1).add(rim.mul(0.8))).mul(moon)
        .add(albedo.mul(light.ambient(normal)).mul(occlusion).mul(1.5))
        .add(albedo.mul(lamp).mul(occlusion).mul(paper.x.oneMinus()))
        .add(albedo.mul(vec3(1.0, 0.62, 0.76)).mul(ring).mul(0.7))
        .mul(paper.x.mul(0.7).oneMinus())
        .add(lantern)
        .add(gleam)
        // (Lit from within: its own colour, hot, and a rim of gold.)
        .add(ember ? albedo.mul(vec3(3.2, 1.5, 0.9)).add(vec3(0.5, 0.2, 0.08).mul(rim)).mul(ember) : vec3(0));
    // fragmentNode, not colorNode: these cast into the moon's shadow map, and the shadow
    // pass would otherwise sample that map while drawing it (see sakura-forest.js).
    material.fragmentNode = vec4(light.haze(lit, { world, strength: lacquer ? 0.44 : 0.84 }), 1);
    return material;
}
