/**
 * Crystal Cave — the rock.
 *
 * The cavern is unlit geometry that carries its own light: eight scalars per vertex,
 * baked with bounces in Blender — how much each mineral family, the pool and the skylight
 * reach that point, and how open it is. The shader multiplies each by the source's
 * current colour and level, so a family that flares in play flares on the stone around
 * it too, with correct soft shadows, at no lighting cost. Fine relief is lit from the
 * baked dominant direction.
 *
 * The stone carries what a wet limestone cave has: flowstone flutes running down its walls and
 * stalactites, thin calcite veins that catch the crystals' light, crevices that hold their dark
 * (the baked occlusion shades every light, not the ambient alone), and a wet sheen.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, abs, attribute, cameraPosition, clamp, cross, dFdx, dFdy, dot, exp, float, fract, fwidth, length, max,
    min, mix, normalWorld, normalize, positionWorld, pow, sign, sin, smoothstep, texture, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { FAMILY_COUNT } from './crystal-cave-light.js';

/** Travelling shells of light at once (one per wave the reactions keep in flight). */
export const CAVE_WAVE_SLOTS = 4;
const WAVE_COMPONENTS = ['x', 'y', 'z', 'w'];

/**
 * @param {object} options
 * @param {object} options.light shared cave light
 * @param {THREE.BufferGeometry} options.geometry the cavern
 * @param {number[]} options.lightScale decode scale of the eight baked channels
 * @param {number} options.poolLevel
 * @param {boolean} [options.relief] light the fine relief (off on the lowest tiers)
 */
export function createCaveRock({
    light, geometry, lightScale, poolLevel, relief = true, caustics = null,
}) {
    const u = light.uniforms;
    const controls = {
        /** Overall strength of crystal light on rock. */
        gain: uniform(0.85),
        poolGain: uniform(0.22),
        skyGain: uniform(2.4),
        ambient: uniform(0.016),
        /**
         * Travelling shells of light, one per wave in flight: origin xyz and radius per slot, and
         * each slot's strength in one vec4 (set by the reactions). Waves cross side by side; a new
         * one never re-centres or restarts another.
         */
        waves: Array.from({ length: CAVE_WAVE_SLOTS }, () => uniform(new THREE.Vector4(0, poolLevel, -20, -100))),
        waveStrengths: uniform(new THREE.Vector4(0, 0, 0, 0)),
        waveColor: uniform(new THREE.Color(0xffffff)),
    };
    /**
     * Inline TSL: the light of every shell at `point`, falling off as exp(-falloff · distance).
     * Where shells cross they light the stone little more than one strong wave would (capped), so
     * a cascade fills the hall with rings instead of washing the rock out.
     */
    controls.shell = (point, falloff) => {
        const sum = controls.waves.reduce((total, wave, slot) => {
            const one = exp(abs(length(point.sub(wave.xyz)).sub(wave.w)).mul(-falloff))
                .mul(controls.waveStrengths[WAVE_COMPONENTS[slot]]);
            return total ? total.add(one) : one;
        }, null);
        return min(sum, 1.1);
    };

    const shade = Fn(() => {
        const point = positionWorld.toVar();
        const surface = normalize(normalWorld).toVar();
        const stored0 = attribute('aLight0', 'vec4').toVar();
        const stored1 = attribute('aLight1', 'vec4').toVar();
        // Stored as sqrt(light / scale): square to decode.
        const lit0 = stored0.mul(stored0);
        const lit1 = stored1.mul(stored1);
        const occlusion = stored1.w;
        const toLight = normalize(attribute('aLightDir', 'vec3')).toVar();

        // ---- stone -------------------------------------------------------------
        const weight = pow(abs(surface), vec3(4)).toVar();
        weight.divAssign(weight.x.add(weight.y).add(weight.z));
        const planar = (scale) => texture(light.noise, point.zy.mul(scale)).mul(weight.x)
            .add(texture(light.noise, point.xz.mul(scale)).mul(weight.y))
            .add(texture(light.noise, point.xy.mul(scale)).mul(weight.z));
        const coarse = planar(0.021).toVar();
        const fine = planar(0.115).toVar();
        const bedding = texture(light.noise, vec2(point.x.add(point.z).mul(0.004), point.y.mul(0.045)
            .add(coarse.r.mul(0.35)))).g;
        const depthBelow = max(float(poolLevel).sub(point.y), 0).toVar();
        const damp = smoothstep(poolLevel + 2.6, poolLevel + 0.1, point.y).toVar();
        const steep = float(1).sub(smoothstep(0.5, 0.85, abs(surface.y))).toVar();
        const slate = mix(vec3(0.074, 0.092, 0.17), vec3(0.31, 0.3, 0.39), coarse.r);
        const warm = mix(slate, vec3(0.4, 0.31, 0.27), smoothstep(0.55, 0.85, coarse.a).mul(0.55));
        const albedo = warm.mul(bedding.mul(0.5).add(0.62)).mul(fine.g.mul(0.35).add(0.8))
            .mul(mix(float(1), float(0.5), damp)).toVar();
        // Calcite veins: thin pale lines where a broad field crosses its middle, only in places.
        const veinField = coarse;
        const veinWidth = max(fwidth(veinField.r).mul(1.2), 0.012);
        const vein = float(1).sub(smoothstep(veinWidth.mul(0.5), veinWidth.mul(1.5), abs(veinField.r.sub(0.5))))
            .mul(smoothstep(0.6, 0.78, coarse.a)).mul(steep.mul(0.7).add(0.3))
            .mul(float(1).sub(damp))
            .toVar();
        albedo.assign(mix(albedo, vec3(0.6, 0.64, 0.68), vein.mul(0.55)));

        // Folded limestone exposes pale spar and a warm iron contact in the same bed.
        // Broad folds remain legible behind the small crystals. Let the seams disappear
        // in recesses and damp deposits, with a pixel footprint at the far end of the hall.
        const layer = point.y.mul(0.39).add(point.x.mul(0.065)).sub(point.z.mul(0.026))
            .add(sin(point.z.mul(0.12).add(coarse.a.mul(3.4))).mul(0.55))
            .add(coarse.r.mul(2.35))
            .add(fine.r.mul(0.12))
            .toVar();
        const phase = fract(layer);
        const aa = fwidth(layer).clamp(0.008, 0.23);
        const band = abs(phase.sub(0.46));
        const seam = float(1).sub(smoothstep(0.022, aa.add(0.06), band));
        const apron = float(1).sub(smoothstep(0.055, aa.add(0.22), abs(phase.sub(0.57))));
        const deposit = smoothstep(0.34, 0.64, coarse.a).mul(steep).mul(float(1).sub(damp.mul(0.72)))
            .mul(smoothstep(0.1, 0.65, occlusion))
            .toVar();
        albedo.assign(mix(albedo, albedo.mul(vec3(1.35, 0.85, 0.74)), apron.mul(deposit).mul(0.8)));
        albedo.assign(mix(albedo, vec3(0.68, 0.69, 0.73), seam.mul(deposit).mul(0.72)));

        // ---- relief lit from the baked direction ---------------------------------
        // Flowstone flutes: grooves running down every steep face (stalactites, walls), read
        // along the face's horizontal run and stretched far downward.
        const fluteX = texture(light.noise, vec2(point.z.mul(0.32), point.y.mul(0.028))).g;
        const fluteZ = texture(light.noise, vec2(point.x.mul(0.32), point.y.mul(0.028))).g;
        const flute = fluteX.mul(weight.x).add(fluteZ.mul(weight.z)).div(max(weight.x.add(weight.z), 1e-3));
        const height = coarse.g.mul(0.6).add(fine.r.mul(0.4)).add(apron.mul(deposit).mul(0.15))
            .add(flute.mul(steep).mul(smoothstep(0.3, 0.7, coarse.r).mul(0.5).add(0.1)))
            .toVar();
        const shaped = surface.toVar();
        if (relief) {
            const dpdx = dFdx(point);
            const dpdy = dFdy(point);
            const r1 = cross(dpdy, surface);
            const r2 = cross(surface, dpdx);
            const det = dot(dpdx, r1);
            const gradient = r1.mul(dFdx(height)).add(r2.mul(dFdy(height))).mul(sign(det));
            shaped.assign(normalize(surface.mul(abs(det)).sub(gradient.mul(1.35))));
        }
        const facing = clamp(dot(shaped, toLight).div(max(dot(surface, toLight), 0.3)), 0.15, 2.2);
        const directional = mix(float(1), facing, 0.78).toVar();

        // ---- light ----------------------------------------------------------------
        const crystals = vec3(0).toVar();
        const stored = [lit0.x, lit0.y, lit0.z, lit0.w, lit1.x];
        for (let family = 0; family < FAMILY_COUNT; family += 1) {
            crystals.addAssign(vec3(u.familyColor.element(family))
                .mul(stored[family].mul(lightScale[family]).mul(u.familyLevel.element(family))));
        }
        // Light that left the pool carries its moving caustic net onto the stone.
        const net = point.xz.add(vec2(point.y.mul(0.31), point.y.mul(-0.23)));
        const caustic = (caustics ? light.waterLight(caustics, net) : coarse.g).toVar();
        const lapHeight = exp(max(point.y.sub(poolLevel + 1.2), 0).mul(-0.26));
        const poolLight = vec3(0.12, 0.68, 0.76).mul(lit1.y.mul(lightScale[5]))
            .mul(mix(float(0.56), caustic.mul(1.35).add(0.26), lapHeight)).mul(controls.poolGain);
        // (The hour above the cave tints the light that came down the chimney.)
        const skyLight = vec3(0.66, 0.82, 1.0).mul(u.skyTint).mul(lit1.z.mul(lightScale[6])).mul(controls.skyGain);
        // Waves of light crossing the cave.
        const shell = controls.shell(point, 0.42).toVar();
        const irradiance = crystals.mul(controls.gain).mul(shell.mul(1.6).add(1))
            .add(poolLight).add(skyLight)
            .toVar();
        // Crevices hold their dark: the baked occlusion shades every light, not the ambient alone.
        const hollow = mix(float(0.42), float(1), smoothstep(0.1, 0.85, occlusion)).toVar();
        const lightColour = irradiance.mul(directional).mul(hollow)
            .add(vec3(0.3, 0.38, 0.6).mul(controls.ambient).mul(occlusion));

        // ---- wet stone and mineral glitter --------------------------------------
        const view = normalize(cameraPosition.sub(point)).toVar();
        const halfway = normalize(toLight.add(view));
        const wet = mix(float(0.3), float(0.85), max(damp, steep.mul(0.35))).mul(fine.a.mul(0.6).add(0.4));
        const gloss = pow(max(dot(shaped, halfway), 0), mix(float(22), float(70), damp)).mul(wet);
        const fleck = smoothstep(0.86, 0.97, texture(light.noise, point.xy.add(point.z.mul(0.7)).mul(0.9)
            .add(view.xy.mul(0.55))).b).mul(smoothstep(0.25, 1.2, length(irradiance)));
        // Spar beds catch raking light at different heights as the opening turns.
        // Echo the travelling clear on the same inclusions, including above the player.
        const sheet = light.shaftSlice(point).toVar();
        const spar = seam.mul(deposit).add(vein.mul(0.52)).add(apron.mul(deposit).mul(0.16));
        const mineral = mix(u.sheetTint, u.skyTint, 0.18)
            .mul(sheet.mul(0.36).add(shell.mul(u.flashScale).mul(0.68)))
            .mul(spar.add(fleck).add(gloss.mul(0.26))).mul(hollow);
        const colour = albedo.mul(lightColour).add(mineral)
            .add(irradiance.mul(gloss.mul(0.9).add(fleck.mul(0.5)).add(vein.mul(0.12))).mul(hollow))
            .add(controls.waveColor.mul(shell).mul(albedo).mul(0.35))
            .toVar();

        // ---- under the pool: water takes the red and the caustics dance -----------
        const sunk = smoothstep(0, 0.35, depthBelow);
        const absorbed = colour.mul(exp(vec3(0.95, 0.3, 0.24).mul(depthBelow).negate()));
        const bedLight = vec3(0.022, 0.21, 0.28).add(light.focusedLight(point.xz).mul(1.8))
            .mul(caustic.pow2().mul(0.65).add(0.055))
            .mul(exp(depthBelow.mul(-0.2)))
            .mul(albedo)
            .mul(u.energy.mul(1.2).add(1));
        colour.assign(mix(colour, absorbed.add(bedLight), sunk));

        const distance = length(point.sub(cameraPosition));
        return vec4(light.haze(colour, distance, point.y), 1);
    });

    const material = new THREE.MeshBasicNodeMaterial({ fog: false });
    material.name = 'Crystal Cave — lit stone';
    material.fragmentNode = shade();

    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'Crystal Cave — cavern';
    mesh.matrixAutoUpdate = false;

    let disposed = false;
    return {
        mesh,
        material,
        controls,
        dispose() {
            if (disposed) return;
            disposed = true;
            mesh.removeFromParent();
            material.dispose();
        },
    };
}
