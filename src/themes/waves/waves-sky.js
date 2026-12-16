/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * The horizon inside the barrel. Heaped trade-wind cumulus stand in front of a high wind-sheared
 * veil; their lit edges and undersides change with the hour. The dome is tested against the
 * opaque water first so only the opening and the lip's torn edge shade these layers.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, If, Loop, abs, atan, cameraViewMatrix, clamp, dot, exp, float, floor, fract, length, max, mix, normalize,
    positionGeometry, sin,
    smoothstep, texture, texture3D, vec2, vec3, vec4,
} from 'three/tsl';
import { createCloudStrip, createVapour, wavesSky } from './waves-tsl.js';

// March the moist layer from front to back. At each depth, test the same moving
// field a little nearer the sun. A growing lobe can dim the face directly behind
// it. Accumulate light and extinction before applying the colours of the hour.
function traceBillows(volume, origin, toLight, humidity) {
    const light = float(0).toVar();
    const opacity = float(0).toVar();
    const path = float(0).toVar();
    If(humidity.greaterThan(0.38), () => {
        Loop(7, ({ i }) => {
            const z = float(i).sub(3).mul(0.30).toVar();
            const p = origin.add(vec3(0, 0, z.mul(0.185))).toVar();
            const cell = texture3D(volume, p).level(0).r.toVar();
            const ahead = texture3D(volume, p.add(toLight)).level(0).r;
            const density = humidity.add(cell.mul(1.18)).sub(1.442).sub(z.pow2().mul(0.39));
            const mist = smoothstep(-0.015, 0.165, density).toVar();
            const weight = mist.mul(0.86).mul(float(1).sub(opacity)).toVar();
            const beam = clamp(cell.sub(ahead).mul(2.12).add(0.49).sub(density.mul(0.59)), 0, 1);
            path.addAssign(mist);
            light.addAssign(beam.mul(weight));
            opacity.addAssign(weight);
        });
    });
    return { alpha: opacity, light: light.div(max(opacity, 0.001)), depth: path.mul(0.162) };
}

export function createSky({ tier, noise, U }) {
    const clouds = createCloudStrip();
    const volume = tier.clouds >= 3 ? createVapour() : null;
    const material = new THREE.MeshBasicNodeMaterial({
        side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false,
    });
    material.name = 'waves-sky';
    material.colorNode = Fn(() => {
        const dir = normalize(positionGeometry).toVar();
        const { sun, light, time } = U;
        const night = smoothstep(0.35, 0.96, U.stars).toVar();
        const bearing = atan(dir.x, dir.z.negate()).toVar();
        const altitude = max(dir.y, 0);
        const alignment = clamp(dot(dir, sun), -1, 1).toVar();
        const sunRight = vec2(sun.z.negate(), sun.x).div(max(length(sun.xz), 0.001));
        const skyPos = vec2(dot(dir.xz, sunRight), dir.y.sub(sun.y)).toVar();
        const sunDist = length(skyPos).toVar();
        // The water's mirror needs a soft specular lobe. On the dome the surface of the
        // luminary is resolved independently of the glow around it.
        const skyLight = {
            ...light,
            disc: vec3(0),
            aureole: light.aureole.mul(mix(0.76, 0.34, night)),
            glare: light.glare.mul(mix(0.49, 0.16, night)),
        };
        const base = wavesSky(dir, sun, float(1), U.warm, skyLight).toVar();
        const highAir = smoothstep(0.1, 0.32, altitude).mul(smoothstep(0.045, 0.25, sunDist)).mul(0.53);
        const sky = mix(base, mix(light.beltFar, light.barFar, 0.42), highAir).toVar();
        const lowSun = float(1).sub(smoothstep(0.03, 0.22, sun.y));
        const radius = mix(lowSun.mul(0.005).add(0.021), 0.024, night).toVar();
        // Diverging light in the gaps between cloud streets. Read in sun
        // coordinates so the fan follows the descending disc into the sea.
        if (tier.clouds >= 2) {
            const axis = skyPos.div(max(sunDist, 0.006)).toVar();
            const rifts = texture(noise, axis.mul(0.31).add(vec2(time.mul(0.004), 0.7))).toVar();
            const distance = smoothstep(0.018, 0.12, sunDist).mul(float(1).sub(smoothstep(0.19, 0.47, sunDist)));
            const shafts = smoothstep(0.26, 0.75, rifts.b.add(rifts.a.sub(0.5).mul(0.32)))
                .mul(distance).mul(smoothstep(0.01, 0.13, altitude)).mul(U.weather.x.mul(0.67).add(0.33));
            sky.addAssign(light.shaft.mul(shafts).mul(mix(0.15, 0.043, night).add(U.daybreak.mul(0.93))));
        }
        const amber = exp(sunDist.mul(-13)).mul(lowSun.mul(0.4).add(0.6));
        const dusk = mix(vec3(1.0, 0.68, 0.52), vec3(1), night);
        sky.mulAssign(mix(vec3(1), dusk, smoothstep(0.03, 0.12, sunDist).mul(lowSun).mul(0.5)));
        sky.addAssign(light.aureole.mul(amber).mul(U.daybreak.mul(0.62).add(0.36)));
        // Measure the disc on a plane parallel to the sensor through the
        // light. The steep portrait camera would otherwise stretch the moon.
        const ray = cameraViewMatrix.mul(vec4(dir, 0)).xyz.toVar();
        const source = cameraViewMatrix.mul(vec4(sun, 0)).xyz.toVar();
        const delta = ray.xy.mul(source.z.negate().div(max(ray.z.negate(), 0.01))).sub(source.xy).toVar();
        const radial = length(delta).toVar();
        const disc = float(1).sub(smoothstep(radius.sub(0.0013), radius.add(0.0013), radial));
        If(alignment.greaterThan(0.997), () => {
            const height = clamp(delta.y.div(radius).mul(0.5).add(0.5), 0, 1);
            const limb = smoothstep(0.74, 1.0, radial.div(radius));
            const sunBody = mix(vec3(6.3, 2.25, 0.51), vec3(13.5, 9.3, 5.8), height)
                .mul(mix(vec3(1), vec3(0.77, 0.49, 0.24), limb)).mul(light.disc);
            const maria = texture(noise, delta.mul(9.8).add(vec2(0.28, 0.73))).level(1).b;
            const moonBody = vec3(0.91, 1.03, 1.24).mul(maria.mul(0.63).add(0.79))
                .mul(float(1).sub(smoothstep(0.015, 0.024, radial).mul(0.32)));
            sky.assign(mix(sky, mix(sunBody, moonBody, night), disc));
        });

        // A perfect clear puts a diffraction corona in the mist round the sun. The ring is
        // a few degrees across, is partly hidden by the clouds and follows the moon at night.
        If(U.crown.greaterThan(0.001), () => {
            const crown = clamp(U.crown, 0, 1);
            const offset = radial.sub(crown.mul(0.043).add(0.064));
            const ring = exp(offset.pow2().mul(-3800)).mul(crown).mul(smoothstep(0.96, 0.987, alignment));
            const echo = exp(offset.add(0.027).pow2().mul(-17200)).mul(crown.mul(0.31));
            const mist = texture(noise, skyPos.mul(2.95).add(time.mul(0.013))).level(1).a;
            const spectrum = mix(vec3(0.18, 0.84, 1.67), vec3(2.06, 0.41, 0.09), smoothstep(-0.012, 0.012, offset));
            const hue = mix(spectrum, vec3(0.34, 0.59, 0.95), night.mul(0.69));
            const corona = hue.mul(ring).mul(mist.mul(1.34).add(0.45)).add(vec3(1.16, 0.71, 0.38).mul(echo));
            sky.addAssign(corona.mul(mix(1, 0.33, night)));
        });

        // High streaks of ice shear across the view. Their shape has a separate clock from
        // the cumulus below, so the openings change even during a long stretch of one hour.
        const { cloudTime } = U;
        const wind = U.sea.y.mul(0.55).add(U.weather.y.mul(0.45));
        const curve = sin(bearing.mul(4.9).sub(cloudTime.mul(0.019))).mul(0.029).add(bearing.mul(0.20));
        const sheared = vec2(bearing.mul(0.65).sub(cloudTime.mul(0.0016)), altitude.sub(curve).mul(2.95));
        const high = texture(noise, sheared.add(vec2(0.67, 0.22))).toVar();
        const fire = mix(light.cloudGlow, light.cloudFire, smoothstep(0.55, 1, alignment)).toVar();
        const shade = mix(light.cloudFar, light.cloudShade, smoothstep(0.4, 1, alignment)).toVar();
        const fibre = tier.clouds >= 3
            ? texture(noise, vec2(sheared.x.mul(2.32), sheared.y.mul(3.1).add(high.b.mul(0.53)))
                .add(vec2(0.39, cloudTime.mul(0.0032)))).a
            : high.b;
        const fray = tier.clouds >= 3
            ? texture(noise, vec2(
                sheared.x.mul(5.1).add(cloudTime.mul(0.002)),
                sheared.y.mul(7.4).add(high.a.mul(1.65)).add(fibre.mul(0.19)),
            )).b
            : high.a;
        const veil = high.a.mul(0.56).add(0.24).mul(fibre.mul(0.78).add(0.09))
            .mul(fray.mul(0.84).add(0.19))
            .mul(smoothstep(0.07, 0.18, altitude))
            .mul(wind.mul(0.78).add(1.2))
            .mul(mix(1.0, 0.74, night))
            .mul(smoothstep(0.018, 0.070, sunDist))
            .toVar();
        const veilLight = mix(shade.mul(0.54), fire.mul(vec3(1.25, 0.86, 0.97)), smoothstep(0.3, 0.74, high.b));
        sky.assign(mix(sky, veilLight, veil));
        if (tier.clouds >= 2) {
            // Patchy high cloud in lanes across the wind. Sun on the lower
            // fringes, a cooler heart where the air above it is thickest.
            const lanes = vec2(
                sheared.x.mul(4.3).add(high.a.mul(0.45)),
                sheared.y.mul(6.6).add(high.b.mul(0.89)).add(fibre.mul(0.4)).sub(cloudTime.mul(0.004)),
            );
            const flakes = texture(noise, lanes).toVar();
            const puffs = float(1).sub(abs(flakes.b.mul(2).sub(1))).mul(0.23)
                .add(flakes.a.mul(0.28))
                .add(fibre.mul(0.34))
                .add(high.a.mul(0.42))
                .add(fray.mul(0.16))
                .toVar();
            const patch = smoothstep(0.695, 0.97, puffs).mul(smoothstep(0.105, 0.24, altitude))
                .mul(smoothstep(0.06, 0.16, sunDist)).mul(mix(0.6, 0.32, night));
            const rim = mix(shade.mul(0.76), light.barSun, smoothstep(0.23, 0.73, high.b).mul(0.80));
            const pearl = mix(rim, shade.mul(0.47), smoothstep(0.81, 1.12, puffs));
            sky.assign(mix(sky, pearl, patch));
            veil.assign(max(veil, patch));
        }

        // The feet drift with the wind, with separate columns of air rising through
        // them. Advect the broad updrafts, the thin shreds and the high veil at
        // different rates. Little movement reaches the condensation level.
        const drift = cloudTime.mul(0.00142);
        const x = bearing.mul(0.72).add(0.694).sub(drift).toVar();
        const lift = smoothstep(0.025, 0.19, altitude).toVar();
        const eddy = texture(noise, vec2(x.mul(4.5), altitude.mul(4.1).sub(cloudTime.mul(0.0058)))).toVar();
        const grain = tier.clouds >= 2
            ? texture(noise, vec2(
                x.mul(14.7).add(cloudTime.mul(0.005)),
                altitude.mul(14.2).sub(cloudTime.mul(0.012)),
            )).toVar()
            : eddy;
        const warp = eddy.ab.sub(0.5).mul(vec2(0.014, 0.055))
            .add(grain.ba.sub(0.5).mul(vec2(0.0058, 0.028))).toVar();
        const clearing = smoothstep(0.017, 0.145, abs(skyPos.x).add(eddy.b.sub(0.5).mul(0.064))).toVar();
        const air = tier.clouds >= 2
            ? texture(noise, vec2(x.mul(2.17).sub(cloudTime.mul(0.002)), cloudTime.mul(0.0091))).ba.toVar()
            : eddy.ba;
        const updraft = sin(x.mul(61).sub(cloudTime.mul(0.068)).add(air.y.mul(1.26)).add(2.84));
        const plume = air.x.sub(0.5).mul(0.74).add(updraft.mul(0.24)).toVar();
        const rise = altitude.sub(0.033).mul(float(1).sub(clearing).mul(0.38).add(0.904));
        const cloudUV = vec2(
            x.add(warp.x).sub(lift.mul(air.y.mul(0.021).add(0.003))),
            rise.add(0.033).mul(3.52).add(warp.y).sub(plume.mul(lift).mul(0.128)),
        ).toVar();
        const cap = texture(clouds, cloudUV).toVar();
        const side = smoothstep(-0.14, 0.14, skyPos.x).toVar();
        const scatter = exp(sunDist.mul(-6.3)).toVar();
        const silver = mix(1, clamp(scatter.mul(1.64).add(0.05), 0, 1), night).toVar();
        const depth = clamp(cap.b.add(grain.b.sub(0.5).mul(0.13)), 0, 1).toVar();
        // The blue channel stores depth in units of 52 texels. Extinction is 0.17 per texel.
        const opacity = float(1).sub(exp(cap.b.mul(-8.84)));
        const cover = smoothstep(0.045, 1, opacity.add(grain.b.sub(0.5).mul(0.22))).toVar();
        const face = mix(cap.g, cap.r, side).toVar();
        if (volume) {
            const fringe = texture(noise, vec2(
                x.mul(37).sub(cloudTime.mul(0.014)),
                altitude.mul(32).sub(cloudTime.mul(0.029)),
            )).ab.sub(0.5).toVar();
            const humidity = cap.a.add(plume.mul(0.115)).add(eddy.b.sub(0.5).mul(0.18))
                .add(grain.a.sub(0.5).mul(0.19))
                .add(fringe.x.mul(0.10))
                .toVar();
            const flow = vec3(
                cloudUV.x.mul(4.9).sub(cloudTime.mul(0.0018)),
                altitude.mul(3.9).add(warp.y.mul(1.13)).sub(cloudTime.mul(0.011)),
                cloudTime.mul(0.0059).add(air.y.mul(0.10)).add(fringe.y.mul(0.023)),
            ).toVar();
            const probe = vec3(float(0.5).sub(side).mul(0.112), sun.y.mul(0.14).add(0.033), 0.034).toVar();
            const roll = traceBillows(volume, flow, probe, humidity);
            // The outermost cells fray into mist as they leave the moist core.
            const lobe = roll.alpha.mul(smoothstep(0.023, 0.078, altitude))
                .mul(smoothstep(0.47, 0.74, cap.a)).toVar();
            const front = lobe.mul(float(1).sub(depth.mul(0.78))).toVar();
            // The broad shoulder can hide the light from the entire lobe.
            const towardSun = texture(clouds, cloudUV.add(probe.xy.mul(vec2(0.46, 1.63)))).toVar();
            const exposure = cap.a.sub(towardSun.a).mul(0.46)
                .add(cap.b.sub(towardSun.b).mul(0.26))
                .add(fringe.y.mul(0.10));
            face.assign(mix(face, clamp(roll.light.add(exposure), 0, 1), front));
            depth.assign(max(depth, roll.depth.mul(0.78).mul(lobe)).add(lobe.mul(0.065)));
            cover.addAssign(float(1).sub(cover).mul(lobe));
        }
        cover.mulAssign(smoothstep(0.007, 0.033, altitude).mul(smoothstep(0.027, 0.121, sunDist)));

        if (tier.clouds >= 2) {
            // Beyond the towers, a line of more distant clouds shares the
            // horizon haze. Its highlights dissolve into the road of light.
            const far = texture(clouds, vec2(
                bearing.mul(1.67).add(0.19).sub(drift.mul(0.52)),
                altitude.mul(air.y.mul(1.7).add(8.15)),
            ).add(warp.mul(0.48))).toVar();
            const shine = mix(far.g, far.r, side).mul(0.81).add(0.19).sub(far.b.mul(0.39));
            const farLight = mix(shade.mul(0.52), fire, clamp(shine, 0, 1).pow2().mul(silver));
            const farCover = float(1).sub(exp(far.b.mul(-8.84)))
                .mul(smoothstep(0.006, 0.033, altitude))
                .mul(0.72)
                .mul(smoothstep(0.028, 0.093, sunDist));
            sky.assign(mix(sky, farLight, farCover));
        }
        const edge = float(1).sub(smoothstep(0.03, 0.326, depth)).toVar();
        const flank = clamp(face.add(eddy.a.sub(0.5).mul(0.26)).add(grain.b.sub(0.5).mul(0.32)), 0, 1);
        const highFace = lift.mul(0.40).add(0.68).toVar();
        const rim = edge.mul(flank.mul(1.02).add(0.08)).mul(highFace);
        const duskFire = light.barSun.mul(0.33).add(fire.mul(0.67)).toVar();
        const glow = flank.pow2().mul(highFace).mul(0.64).add(rim.mul(1.92))
            .mul(scatter.mul(1.34).add(0.78))
            .mul(silver);
        const heart = mix(shade.mul(0.46), light.zenithFar, depth.mul(0.70));
        const shadow = mix(heart, base.mul(0.38).add(shade.mul(0.13)), night);
        const transmitted = light.barSun.mul(scatter).mul(float(1).sub(depth.mul(0.81))).mul(0.25);
        const lit = mix(duskFire, fire, edge);
        const cloud = shadow.add(transmitted).add(lit.mul(glow)).add(light.shaft.mul(U.daybreak).mul(rim).mul(0.85));
        sky.assign(mix(sky, cloud, cover));

        // Few stars are bright. Clouds in front and the light of the moon reduce their contrast.
        If(U.stars.greaterThan(0.001), () => {
            const nightCloud = smoothstep(0.24, 0.81, eddy.a.add(grain.b.mul(0.27)));
            const arc = altitude.sub(0.24).add(skyPos.x.mul(0.47)).add(high.a.sub(0.5).mul(0.06));
            const dust = exp(arc.mul(arc).mul(-134)).mul(nightCloud).mul(night)
                .mul(float(1).sub(cover))
                .mul(smoothstep(0.05, 0.15, sunDist));
            sky.addAssign(vec3(0.072, 0.048, 0.15).mul(dust));
            const starAt = vec2(bearing, dir.y).mul(64.0).add(256.0);
            const cell = floor(starAt);
            const h1 = fract(sin(dot(cell, vec2(127.1, 311.7))).mul(43758.5453));
            const h2 = fract(sin(dot(cell, vec2(269.5, 183.3))).mul(43758.5453));
            const off = fract(starAt).sub(0.5).sub(vec2(h1, h2).sub(0.5).mul(0.6));
            const bright = h2.mul(h2).mul(h2).mul(smoothstep(0.45, 0.5, h1));
            const twinkle = sin(time.mul(h1.mul(1.6).add(0.7)).add(h2.mul(40))).mul(0.21).add(0.79);
            sky.addAssign(vec3(0.8, 0.9, 1).mul(exp(dot(off, off).mul(-93)).mul(bright).mul(twinkle).mul(3.8))
                .mul(U.stars).mul(smoothstep(0.03, 0.20, dir.y))
                .mul(float(1).sub(max(cover, veil)))
                .mul(smoothstep(0.035, 0.14, sunDist)));
        });

        // The final sliver of sea beyond the water mesh. The haze closes over the finest crests.
        const below = float(1).sub(smoothstep(-0.004, 0, dir.y));
        const down = max(dir.y.negate(), 0.0015);
        const sea = dir.xz.div(down);
        const spark = texture(noise, sea.mul(vec2(0.012, 0.004)).add(vec2(0, time.mul(0.02)))).a;
        const acrossSun = abs(dot(dir.xz, sunRight));
        const road = exp(acrossSun.mul(acrossSun).mul(-67)).mul(smoothstep(0.6, 0.92, alignment));
        const sparks = smoothstep(0.62, 0.9, spark).mul(road).mul(exp(down.mul(-9)));
        const glitter = vec3(6.8, 4.6, 2).mul(light.fireTint).mul(sparks).mul(below);
        return vec4(mix(sky, base, below).add(glitter), 1);
    })();

    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), material);
    mesh.name = 'waves-sky';
    mesh.scale.setScalar(4200);
    mesh.frustumCulled = false;
    mesh.renderOrder = 40;
    return {
        mesh,
        follow(camera) {
            mesh.position.copy(camera.position);
            mesh.updateMatrixWorld();
        },
        dispose() {
            mesh.removeFromParent();
            mesh.geometry.dispose();
            material.dispose();
            clouds.dispose();
            volume?.dispose();
        },
    };
}
