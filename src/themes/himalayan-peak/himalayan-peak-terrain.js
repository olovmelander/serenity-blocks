/**
 * Himalayan Peak — the massif.
 *
 * One mesh of what the eye can see of the baked amphitheatre (himalayan-peak-field.js cuts it),
 * shaded per pixel from the field's textures: the big forms come from the baked normal, the
 * small ones are drawn on. Every steep face is divided, down its fall line, into snowfields and
 * rock buttresses a few hundred metres wide (they wander, so no two are alike); the buttresses
 * carry strong ribs and the snowfields only fine flutings; bands of rock cross the snow at a few
 * heights; snow lies where the ground is gentle or hollow and is scoured off the ribs. The sun is one direction and one lookup: the horizon map says whether the rest of the
 * mountain stands in its way, for whatever elevation the chain has raised it to.
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    abs,
    cameraPosition,
    clamp,
    dot,
    float,
    fwidth,
    max,
    mix,
    normalize,
    positionLocal,
    smoothstep,
    sqrt,
    texture,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';
import { buildMassifMesh } from './himalayan-peak-field.js';
import {
    hpAtmosphere, hpGroundLight, hpPart, hpPow4, hpSolidMaterial, hpSq, hpWaveLight,
} from './himalayan-peak-tsl.js';

/** Rock, from the darkest slate to the pale band high on the hero (scene-linear). */
const ROCK_DARK = [0.062, 0.054, 0.058];
const ROCK_BROWN = [0.15, 0.115, 0.095];
const ROCK_PALE = [0.27, 0.235, 0.2];
const ROCK_OCHRE = [0.36, 0.24, 0.11];
const SNOW = [0.84, 0.88, 0.95];
const ICE = [0.34, 0.66, 0.82];

/**
 * @param {object} u       shared uniforms
 * @param {object} field   the derived field (heights, size)
 * @param {object} options
 * @param {number} options.stride  grid cells per mesh cell
 * @param {number} options.air     shadow samples through the haze
 */
export function createMassif(u, field, { stride = 2, air = 4 } = {}) {
    // load() cuts the mesh ahead of the build, between frames; a world built without it cuts it here.
    const built = field.mesh?.stride === stride ? field.mesh : buildMassifMesh(field.heights, field.size, { stride });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(built.positions, 3));
    geometry.setIndex(new THREE.BufferAttribute(built.indices, 1));

    const material = hpSolidMaterial('HimalayanPeakMassif');
    material.colorNode = Fn(() => {
        const P = positionLocal;
        const flat = u.fieldUv(P.xz);
        // The field is read a fraction of a cell off its grid, bent by noise: the cells never show.
        const bend = u.noise(P.xz.mul(1 / 190).add(0.63));
        const st = flat.add(vec2(bend.x, bend.w).sub(0.5).mul(1.6 / field.size));
        const S = texture(u.shadeTex, st);
        const nxz = S.rg.mul(2.0).sub(1.0);
        const ny = sqrt(max(float(1.0).sub(dot(nxz, nxz)), 0.02));
        const N0 = vec3(nxz.x, ny, nxz.y);
        const open = S.b;
        const hollow = S.a.sub(0.5);
        const slope = float(1.0).sub(ny);
        const steep = smoothstep(0.16, 0.5, slope);

        // ── Drawn detail ──
        // Everything is read on whichever upright plane the face is nearer to, stretched tall so
        // it runs down the fall line, and wandered by a slow warp so nothing repeats in step.
        const along = abs(N0.x).div(abs(N0.x).add(abs(N0.z)).add(1e-3));
        const warp = u.noise(P.xz.mul(1 / 2300).add(0.71));
        const wx = P.x.add(warp.x.sub(0.5).mul(1100.0));
        const wz = P.z.add(warp.w.sub(0.5).mul(1100.0));
        const face = (scale, offset, stretch) => mix(
            u.noise(vec2(wx, P.y.mul(stretch)).mul(1 / scale).add(offset)),
            u.noise(vec2(wz, P.y.mul(stretch)).mul(1 / scale).add(offset)),
            along,
        );
        // Buttresses and snowfields: bands a few hundred metres wide down each face.
        const big = face(620, 0.13, 0.2).toVar();
        const buttress = smoothstep(0.49, 0.67, big.x.add(big.w.sub(0.5).mul(0.35))).mul(steep).toVar();
        const stria = face(320, 0.0, 0.13).toVar();
        const flute = face(52, 0.37, 0.16).toVar();
        const grain = u.noise(P.xz.mul(1 / 61)).toVar();
        // The ribs are strong on the buttresses and fade to flutings on the snowfields.
        const ribGain = buttress.mul(0.7).add(0.3);
        const rib = stria.x.sub(0.5).mul(ribGain).mul(1.3)
            .add(0.5)
            .mul(0.62)
            .add(flute.x.mul(0.38))
            .toVar();
        // The striations lean the surface across the face (their gradient along the horizontal).
        // Deep rock has ribs; on soft névé the fine ripples change tone before they change a normal.
        const lean = stria.y.mul(ribGain).mul(0.91).add(flute.y.mul(buttress.mul(0.26).add(0.25))).mul(steep);
        const N = normalize(vec3(
            N0.x.sub(lean.mul(float(1.0).sub(along))).sub(grain.y.mul(0.22)),
            N0.y,
            N0.z.sub(lean.mul(along)).sub(grain.z.mul(0.22)),
        )).toVar();

        // ── Snow and rock ──
        const lee = N0.x.mul(0.5).add(0.5);
        // Bands of rock cross the snowfields at a few heights, tilted with the strata.
        const bedLine = P.y.add(P.x.mul(0.21)).sub(P.z.mul(0.09)).add(grain.x.mul(90.0));
        const crossing = u.noise(vec2(bedLine.mul(1 / 700), big.w.mul(0.6).add(0.19))).toVar();
        const rockBand = smoothstep(0.6, 0.7, crossing.x).mul(smoothstep(0.82, 0.7, crossing.x)).mul(steep);
        // The baked ribs and gullies: on a buttress the ribs are bare and the gullies hold snow;
        // on a snowfield snow plasters the ribs too, so the faces are not striped in step.
        const relief = mix(max(hollow, -0.03).mul(1.6), hollow.mul(2.6), buttress.mul(0.85).add(0.15));
        const cover = float(0.86).sub(slope.mul(1.12))
            .add(relief)
            .sub(buttress.mul(0.75))
            // Ribs scour the buttresses; on the snowfields they only thin the snow a little.
            .sub(rib.sub(0.5).mul(0.42).mul(steep).mul(buttress.mul(0.85).add(0.15)))
            .sub(rockBand.mul(0.55))
            .add(grain.w.sub(0.5).mul(0.3))
            .add(u.noise(P.xz.mul(1 / 1100)).w.sub(0.5).mul(0.42))
            .add(lee.mul(0.1))
            .add(smoothstep(900.0, 2600.0, P.y).mul(0.07))
            // The steepest walls hold nothing.
            .sub(smoothstep(0.55, 0.78, slope).mul(0.7));
        // (The snow line is never thinner than a pixel and a bit: a threshold has no other edge.)
        const blur = fwidth(cover).mul(1.3);
        const powder = smoothstep(float(-0.04).sub(blur), float(0.3).add(blur), cover)
            .mul(smoothstep(-260.0, 120.0, P.y));
        // A tongue of old ice spills from the shelf below the south shoulder. Its margins
        // converge at the snout and split round the exposed ribs at the head of the icefall.
        const down = clamp(P.x.add(3950).div(1570), 0, 1).toVar();
        const centre = float(-6880).add(down.mul(150)).sub(down.mul(float(1).sub(down)).mul(760));
        const acrossIce = P.z.sub(centre).add(big.w.sub(0.5).mul(80));
        const width = smoothstep(0, 0.20, down).mul(smoothstep(1, 0.71, down)).mul(255);
        const glacier = smoothstep(42, -28, abs(acrossIce).sub(width))
            .mul(smoothstep(8, 90, width)).mul(float(1).sub(smoothstep(0.46, 0.79, slope).mul(buttress)))
            .toVar();
        // Ice clings high on the shaded face, broken by the vertical rock ribs.
        const frost = smoothstep(1430, 2890, P.y).mul(smoothstep(0.79, 0.42, slope))
            .mul(smoothstep(0.23, 0.73, rib.add(hollow))).mul(float(1).sub(buttress.mul(0.67)));
        const snow = max(max(powder, glacier), frost.mul(0.79)).toVar();
        // Strata: bands across the rock, tilted, and bent by the grain.
        const bed = P.y.add(P.x.mul(0.21)).sub(P.z.mul(0.09)).add(grain.x.mul(120.0));
        const strata = u.noise(vec2(bed.mul(1 / 1900), 0.31));
        const rock = mix(vec3(...ROCK_DARK), vec3(...ROCK_BROWN), smoothstep(0.34, 0.6, strata.x)).toVar();
        rock.assign(mix(rock, vec3(...ROCK_PALE), smoothstep(0.56, 0.74, strata.w).mul(0.8)));
        // The pale band high on the walls.
        const band = smoothstep(2150.0, 2330.0, bed).mul(smoothstep(2760.0, 2560.0, bed));
        rock.assign(mix(rock, vec3(...ROCK_OCHRE), band.mul(smoothstep(0.35, 0.6, strata.w)).mul(0.85)));
        rock.mulAssign(rib.mul(0.5).add(0.72));
        // The buttresses are darker, cleaner rock; the bands a shade paler.
        rock.mulAssign(float(1.0).sub(buttress.mul(0.22)).add(rockBand.mul(0.18)));
        // Rime and last night's dusting cling to the rock itself.
        rock.assign(mix(rock, vec3(...SNOW).mul(0.82), smoothstep(0.4, 0.8, grain.w).mul(0.26)));
        // Old ice shows blue where the snow hangs steep.
        const oldFirn = smoothstep(0.025, 0.24, hollow).mul(smoothstep(0.32, 0.63, big.w));
        const ice = smoothstep(0.26, 0.55, slope)
            .mul(smoothstep(0.34, 0.68, stria.w).mul(0.44).add(oldFirn.mul(0.5)));
        // Crevasses open across the fall and arch across the stream. Their shaded seams
        // break and disappear under new snow; the ice bridges still take the sunlight.
        const fracture = crossing.x.add(hpSq(clamp(acrossIce.div(255), -1, 1)).mul(0.10));
        const crack = smoothstep(0.073, 0.012, abs(fracture.sub(0.57)))
            .mul(smoothstep(0.33, 0.69, crossing.w)).mul(smoothstep(0.12, 0.49, slope));
        const oldIce = mix(vec3(0.76, 0.85, 0.91), vec3(0.23, 0.49, 0.64), crack);
        const white = mix(mix(vec3(...SNOW), vec3(...ICE), ice), oldIce, glacier);
        const albedo = mix(rock, white, snow);

        // ── Light ──
        const sun = hpGroundLight(u, st);
        const ndl = dot(N, u.sunDir);
        // Snow lets light into itself; rock does not.
        const soft = clamp(ndl.add(0.24).div(1.24), 0.0, 1.0);
        const diffuse = mix(clamp(ndl, 0.0, 1.0), soft, snow);
        // Raking light picks out the ribs: the hollows between them lose it first (on the
        // buttresses most; on the snowfields only the flutings show).
        const rakeGain = steep.mul(buttress.mul(0.35).add(0.3));
        const raked = mix(float(1.0), smoothstep(0.0, 0.8, rib.add(ndl.mul(0.9))), rakeGain);
        let opening = float(1);
        if (air > 0) {
            // Slow, kilometre-wide openings in the cirrus cross the lower faces. The crown
            // keeps its last light as the hollows under it fall in and out of cloud shadow.
            const coverUv = P.xz.sub(vec2(u.windRun.mul(2.4), u.windRun.mul(0.74))).div(14500);
            const gap = smoothstep(0.27, 0.73, u.noise(coverUv).w);
            opening = mix(gap.mul(0.36).add(0.64), float(1), smoothstep(2400, 3400, P.y).mul(0.68));
        }
        const direct = u.sunCol.mul(diffuse.mul(sun).mul(raked)).mul(opening);
        const openSky = open.mul(open);
        const facing = max(dot(normalize(N.xz.add(vec2(1e-4, 0.0))), u.sunFlat), 0.0);
        // Snow in shade stays luminous: it is lit by the whole sky and passes light within itself.
        const skyLit = openSky.mul(0.75).add(0.25).mul(snow.mul(0.55).add(1.0));
        const highSnow = snow.mul(smoothstep(620, 2600, P.y)).mul(openSky.mul(0.68).add(0.32));
        const ambient = u.shade.mul(N.y.mul(0.51).add(0.54)).mul(skyLit)
            .add(u.glow.mul(facing.mul(0.07).mul(openSky)))
            // Powder on the broad intact faces takes the colour of the entire eastern sky.
            // A blue skylight core and a lilac bounce give it thickness against the dark slate.
            .add(u.shade.mul(vec3(1.0, 1.3, 1.03)).add(u.horizon.mul(0.72)).mul(highSnow.mul(0.42)))
            // The cloud sea gives a little of its light back to whatever leans over it.
            .add(u.cloudCol.mul(float(1.0).sub(N.y).mul(0.07)).mul(smoothstep(1500.0, 100.0, P.y)));
        const eye = vec3(cameraPosition.x.div(u.squeeze), cameraPosition.y, cameraPosition.z);
        const V = normalize(eye.sub(P));
        const Hv = normalize(V.add(u.sunDir));
        const sheen = hpPow4(hpSq(clamp(dot(N, Hv), 0.0, 1.0))).mul(snow).mul(sun).mul(0.46);
        const grazing = float(1).sub(clamp(dot(N, V), 0, 1));
        const rime = smoothstep(-0.09, 0.38, ndl).mul(stria.w.mul(0.50).add(0.50)).mul(0.52);
        const cornice = hpPow4(grazing).mul(highSnow).mul(sun).mul(rime);
        // A clear's light running down the mountain.
        // (It follows the ground: sooner down the gullies, later over the ribs.)
        const wave = hpWaveLight(u, P.y.add(grain.x.sub(0.5).mul(240.0)).sub(hollow.mul(380.0)));
        const answered = wave.rgb.mul(1.9).add(u.sunCol.mul(wave.a.mul(0.07))).mul(snow.mul(0.75).add(0.25));
        // Scattered light reaches over the wall before direct sun. A slow sweep across
        // the snowfields picks out successive flutes as the high cloud breaks.
        const rimHeight = P.y.add(ndl.mul(390)).add(stria.w.sub(0.5).mul(320))
            .add(u.weather.w.mul(205)).add(u.weather.x.mul(235));
        const highRim = smoothstep(2440, 3300, rimHeight).mul(smoothstep(-0.2, 0.55, ndl))
            .mul(snow.mul(0.72).add(0.28)).mul(float(1).sub(sun.mul(0.85)));
        const rose = u.sunCol.mul(highRim.mul(0.47)).mul(rib.mul(0.52).add(0.73));
        const cloudShade = mix(float(1), opening, smoothstep(400, 1800, P.y).mul(0.77));
        const faceLight = albedo.mul(direct.add(ambient.mul(cloudShade)).add(answered))
            .add(u.sunCol.mul(sheen.add(cornice)).mul(opening)).add(rose);
        const mistHeight = P.y.add(big.w.mul(380)).sub(u.weather.y.mul(520));
        const mist = smoothstep(1470, 290, mistHeight).mul(u.weather.y.mul(0.29).add(0.14));
        const lit = mix(faceLight, u.cloudCol.mul(0.55).add(u.glow.mul(0.12)), mist);
        return vec4(hpAtmosphere(u, lit.mul(u.breath.mul(0.85).add(0.15)), P, { steps: air }), 1.0);
    })();

    const part = hpPart('HimalayanPeakMassif', geometry, material, 0);
    part.cells = built.kept;
    part.vertices = built.positions.length / 3;
    return part;
}
