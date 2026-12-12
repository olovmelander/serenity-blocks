/**
 * Verdant Hills — the sky.
 *
 * Fair-weather cumulus, marched as volumes: flat bases at one height, towers above them,
 * lit by the sun through their own depth, standing in ranks to the horizon. The march runs
 * at reduced resolution into its own target once a frame (the sky is the only thing behind
 * it, so nothing has to be composited by depth) and the dome draws it over the sky's
 * gradient. The density it marches is the light rig's `cloudDensity()`, the same field
 * that shades the hills, so every shadow on the grass belongs to a cloud overhead.
 *
 * On the lowest tier the moving field casts a thin veil over the same banks on the dome.
 *
 * The march is the dearest single thing the theme draws, and its picture hardly changes from one
 * frame to the next: the clouds drift a hundredth of a pixel. So it is taken MARCH_HZ times a
 * second, not once a frame, and the dome looks each of its directions up in the picture last
 * taken, in that picture's own lens. A lens that leans or turns a little between two marches
 * therefore still shows every cloud where it stands; a lens that cuts or turns far takes a new
 * picture at once. At a display rate up to MARCH_HZ this is a march a frame, as it always was.
 */
import * as THREE from 'three/webgpu';
import {
    Break, Fn, If, Loop, asin, atan, cameraPosition, dot, exp, float, floor, fract, hash, length, max, min, mix,
    normalize, positionWorld, pow, saturate, screenCoordinate, sin, smoothstep, texture, uniform, uv, vec2, vec3,
    vec4,
} from 'three/tsl';
import {
    VERDANT_HILLS_CLOUD_BASE, VERDANT_HILLS_CLOUD_START, VERDANT_HILLS_CLOUD_TILE, VERDANT_HILLS_CLOUD_TOP,
} from './verdant-hills-light.js';

/** Clouds further than this are in the haze of the horizon anyway. */
const MARCH_RANGE = 34500;
/**
 * Extinction of the sun's ray through full cloud, per metre. A kilometre-deep cumulus must shade
 * its own far side: at 0.0062 half the sunlight crossed a whole cloud, so every cloud seen against
 * the sun was as white as one seen with it. Now the faces turned from the sun are grey and its
 * light shows at their edges (a silver lining), as fair-weather cumulus look toward the sun.
 */
const SIGMA_SUN = 0.014;
const DOME_RADIUS = 21000;
/** How often the cumulus are marched, times a second (see the file header). */
const MARCH_HZ = 75;
/**
 * How far the lens may turn (the cosine of a quarter of a degree) or move (metres, squared) and
 * still be served by the last march: past either it takes a new one in the same frame. The
 * mouse's whole lean is less than both.
 */
const MARCH_TURN = Math.cos(THREE.MathUtils.degToRad(0.25));
const MARCH_REACH_SQ = 4;

export class VerdantHillsSky {
    constructor({ light, tier, towers = null }) {
        this.towers = towers;
        this.light = light;
        this.tier = tier;
        this.group = new THREE.Group();
        this.group.name = 'VerdantHillsSky';
        this.owned = [];
        this.steps = Math.max(0, Math.floor(tier.cloudSteps));
        this.scale = tier.cloudScale;
        this.uEye = uniform(new THREE.Vector3(0, 60, 0));
        this.uForward = uniform(new THREE.Vector3(0, 0, -1));
        // Scaled by the tangents of the half field of view, so `forward + right·x + up·y`
        // is the ray through a pixel.
        this.uRight = uniform(new THREE.Vector3(1, 0, 0));
        this.uUp = uniform(new THREE.Vector3(0, 1, 0));
        // The same two turned inside out (each over its length squared), for the dome: a direction
        // d lies at (d·uRightBack, d·uUpBack) / d·uForward in the picture the march took.
        this.uRightBack = uniform(new THREE.Vector3(1, 0, 0));
        this.uUpBack = uniform(new THREE.Vector3(0, 1, 0));
        this.uTexel = uniform(new THREE.Vector2(1 / 640, 1 / 360));
        // Extinction of the view ray through full cloud per metre, how fast distance dissolves a
        // cloud into the horizon's air, and how dark a cloud's own shade is.
        this.uSigma = uniform(0.008);
        this.uVeil = uniform(0.000047);
        this.uShade = uniform(1);
        this.size = { width: 0, height: 0 };
        /** Marches taken (not frames drawn). */
        this.frame = 0;
        this.drawing = new THREE.Vector2();
        /** Milliseconds, for the march's pace (a test hands in its own). */
        this.clock = () => performance.now();
        this.marchedAt = -Infinity;
        this.aim = {
            eye: new THREE.Vector3(), forward: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(),
        };
    }

    own(resource) {
        this.owned.push(resource);
        return resource;
    }

    build() {
        if (this.steps > 0) this.buildMarch();
        this.buildDome();
        return this;
    }

    /**
     * What the sun and the sky make of a cloud sample `rise` of the way up its heap, `open` as
     * open to the sky as it is (1 on the flat layer), and `fold` 1 on the crown of a lobe and 0 in
     * the crease beside it (0.57 leaves the sun as it is).
     */
    cloudLight(direction, sunDepth, rise, open = float(1), fold = float(0.57)) {
        const { light } = this;
        const cosine = dot(direction, light.uSunDir);
        // Forward scattering gilds the edges of a cloud that stands toward the sun.
        const forward = min(float(0.36).div(pow(float(1.64).sub(cosine.mul(1.6)), 1.5)), 4);
        const phase = forward.mul(0.34).add(0.7);
        // Light that has scattered many times goes deeper and still finds its way through, softer
        // at every order: a lobe turned from the sun is grey, not black, and its shading rounds it.
        const through = exp(sunDepth.negate()).add(exp(sunDepth.mul(-0.25)).mul(0.3))
            .add(exp(sunDepth.mul(-0.06)).mul(0.08)).div(1.38);
        // A lobe's crown takes the sun a little more fully than the crease it rises from.
        const sun = light.uSunColor.mul(through).mul(phase).mul(fold.mul(0.55).add(0.72)).mul(0.46);
        // Skylight reaches a heap's flanks and top; its flat base sees only the dim ground, so the
        // base is a clear grey and the heap brightens all the way up, and less of it gets into the
        // creases between lobes. (The weather sets both colours: verdant-hills-moods.js.)
        const ambient = mix(light.uCloudBase, light.uCloudTop, smoothstep(0.1, 0.84, rise))
            .mul(this.uShade).mul(light.uWarmth.mul(0.1).add(1)).mul(open);
        return sun.add(ambient);
    }

    buildMarch() {
        const { light, steps } = this;
        const target = this.own(new THREE.RenderTarget(16, 16, {
            type: THREE.HalfFloatType,
            format: THREE.RGBAFormat,
            depthBuffer: false,
            stencilBuffer: false,
            samples: 0,
        }));
        target.texture.name = 'Verdant Hills — cumulus';
        target.texture.minFilter = THREE.LinearFilter;
        target.texture.magFilter = THREE.LinearFilter;
        target.texture.generateMipmaps = false;
        this.target = target;
        const material = this.own(new THREE.NodeMaterial());
        material.name = 'Verdant Hills — cumulus march';
        material.depthTest = false;
        material.depthWrite = false;
        material.fragmentNode = Fn(() => {
            const st = uv();
            // The quad's v runs down the target, as the screen's does.
            const direction = normalize(this.uForward.add(this.uRight.mul(st.x.mul(2).sub(1)))
                .add(this.uUp.mul(float(1).sub(st.y.mul(2))))).toVar();
            const colour = vec3(0).toVar();
            const clear = float(1).toVar();
            // The atmospheric fade below this line would discard every sample.
            const base = this.towers ? mix(
                float(0.196),
                float(0.094),
                smoothstep(0.22, 0.38, light.uCloudCover),
            ) : float(0.108);
            If(direction.y.greaterThan(base), () => {
                const origin = this.uEye;
                const near = float(VERDANT_HILLS_CLOUD_BASE).sub(origin.y).div(direction.y);
                const far = min(float(VERDANT_HILLS_CLOUD_TOP).sub(origin.y).div(direction.y), MARCH_RANGE);
                // Short strides in and near a cloud, long ones through the clear air between, as long
                // as the nearest heap allows. (One even stride was some 400 m toward the horizon,
                // wider than the lobes it had to draw, and their edges came out in streaks.)
                const even = far.sub(near).div(steps);
                const stride = even.mul(0.4).max(12).toVar();
                const leap = even.mul(2.5).toVar();
                const margin = light.cloudMargin().add(light.uCloudSoft).toVar();
                // Each pixel starts its march a random part of a stride in. (The interleaved gradient
                // pattern used before printed its own lattice into the flat bases, as ribbing.)
                const pixel = floor(screenCoordinate.xy);
                const reach = near.add(stride.mul(hash(pixel.x.add(pixel.y.mul(8192))))).toVar();
                // Distance dissolves a cloud into the air in front of it: the sky's own colour along
                // the ray. (Melted into the milk of the horizon instead, every cloud went the same
                // pale grey and their shading with it.)
                const air = light.sky(normalize(vec3(direction.x, max(direction.y, 0.02), direction.z))).toVar();
                Loop(steps, () => {
                    If(clear.lessThan(0.02).or(reach.greaterThan(far)), () => {
                        Break();
                    });
                    const point = origin.add(direction.mul(reach)).toVar();
                    const heap = light.cloudHeap(point);
                    const known = {
                        heap: heap.heap.toVar(), top: heap.top.toVar(), above: heap.above.toVar(), at: heap.at.toVar(),
                    };
                    // How far the nearest skin the lobes could push out still is (not a true
                    // distance across the field, so only most of it is trusted).
                    const clearAhead = known.heap.add(margin).negate().toVar();
                    const step = stride.toVar();
                    If(clearAhead.greaterThan(0), () => {
                        step.assign(clearAhead.mul(0.7).clamp(stride, leap));
                    }).Else(() => {
                        const cloud = light.cloudSample(point, { range: reach, heap: known });
                        const density = cloud.density.toVar();
                        If(density.greaterThan(0.003), () => {
                            // Toward the sun: a near sample that sees the lobes, so each one shades
                            // the next, and a far one for the bulk of the heap.
                            const first = light.cloudDensity(point.add(light.uSunDir.mul(130)), { range: reach });
                            const second = light.cloudDensity(point.add(light.uSunDir.mul(520)), { detail: false });
                            const sunDepth = first.mul(230).add(second.mul(420)).add(density.mul(40)).mul(SIGMA_SUN);
                            // How much sky a point sees: less in the crease between two lobes than on
                            // either's crown, and less under its neighbours (the near sample again).
                            // So every billow is drawn by its own shading, on the face turned from the
                            // sun as well, and the heap reads as a cauliflower, not a flat grey card.
                            const fold = smoothstep(0.23, 0.81, cloud.crown);
                            const open = fold.mul(0.92).add(0.52).mul(first.mul(-0.34).add(1));
                            const lit = this.cloudLight(direction, sunDepth, cloud.rise, open, fold);
                            const veil = exp(reach.mul(this.uVeil).negate());
                            const sample = mix(air, lit, veil);
                            const cover = float(1).sub(exp(density.mul(stride).mul(this.uSigma).negate()));
                            colour.addAssign(sample.mul(cover).mul(clear));
                            clear.mulAssign(cover.oneMinus());
                        });
                    });
                    reach.addAssign(step);
                });
                // No hard start at the horizon line.
                const rise = smoothstep(base, base.add(0.15), direction.y);
                colour.mulAssign(rise);
                clear.assign(mix(float(1), clear, rise));
            });
            return vec4(colour, clear);
        })();
        this.marchMaterial = material;
        this.quad = new THREE.QuadMesh(material);
        this.quad.name = 'Verdant Hills — cumulus march quad';
    }

    /** One flat layer of the same field, for the tier that cannot afford the march. */
    flatClouds(direction) {
        const { light } = this;
        const lift = max(direction.y, 0.02);
        const plane = cameraPosition.xz.add(direction.xz.mul(float(VERDANT_HILLS_CLOUD_BASE + 350).div(lift)));
        const at = (xz) => xz.div(VERDANT_HILLS_CLOUD_TILE).add(light.uCloudOffset);
        const above = (xz) => texture(light.cloudTexture, at(xz)).r.sub(light.uCloudEdge).div(light.uCloudSpan);
        const field = above(plane);
        const billow = texture(light.cloudTexture, at(plane).mul(7)).g;
        const shape = smoothstep(-0.075, 0.34, field.sub(billow.mul(0.22)));
        const lit = above(plane.add(light.uSunDir.xz.mul(520)));
        const sunDepth = saturate(lit.mul(2.4)).mul(2.6);
        const colour = this.cloudLight(direction, sunDepth, saturate(field.sub(lit).mul(3).add(0.5)));
        const range = float(VERDANT_HILLS_CLOUD_BASE).div(lift);
        const veil = exp(range.mul(this.uVeil).negate());
        const horizon = light.sky(normalize(vec3(direction.x, 0.02, direction.z)));
        const cover = shape.mul(smoothstep(0.14, 0.39, direction.y)).mul(this.towers ? 0.17 : 0.63);
        return vec4(mix(horizon, colour, veil).mul(cover), cover.oneMinus());
    }

    /**
     * The stars that come out as the day goes down: the dome as a grid of cells a degree and a
     * half across, at most one star in each, a few bright and most faint, each twinkling on its
     * own beat. Behind a branch on the night itself, so by day the sky pays nothing for them.
     */
    stars(direction) {
        const { light } = this;
        return Fn(() => {
            const lit = vec3(0).toVar();
            If(light.uNight.greaterThan(0.02), () => {
                // Cells shifted positive: a hash wants whole, non-negative numbers.
                const at = vec2(atan(direction.x, direction.z.negate()), asin(direction.y.clamp(-1, 1)))
                    .div(0.027).add(vec2(400, 200)).toVar();
                const cell = floor(at).toVar();
                const seed = cell.x.add(cell.y.mul(1024)).toVar();
                const here = vec2(hash(seed.add(11)), hash(seed.add(23))).mul(0.6).add(0.2);
                const away = length(fract(at).sub(here));
                // Two cells in three are empty sky; of the rest most are faint.
                const born = smoothstep(0.66, 0.7, hash(seed.add(37)));
                const size = hash(seed.add(53));
                const bright = size.mul(size).mul(size).mul(0.9).add(0.1);
                const twinkle = sin(light.uTime.mul(size.mul(2.5).add(1.6)).add(seed)).mul(0.28).add(0.78);
                const point = exp(away.mul(away).mul(-900)).mul(born).mul(bright).mul(twinkle);
                // A star or two in ten is warm, another blue-white.
                const tint = mix(vec3(1.0, 0.86, 0.7), vec3(0.78, 0.88, 1.0), hash(seed.add(71)));
                const high = smoothstep(0.03, 0.3, direction.y);
                lit.assign(tint.mul(point).mul(high).mul(light.uNight.mul(light.uNight)).mul(4.5));
            });
            return lit;
        })();
    }

    /**
     * The foothills of the sky, beyond the shadow-casting deck. The map stores two
     * light integrals through billows, not their colour. Feet drift with the field,
     * heads shear across it. An independent slow swell builds towers between weathers.
     */
    horizonBank(direction, sky) {
        if (!this.towers) return sky;
        const { light } = this;
        return Fn(() => {
            const bearing = atan(direction.x, direction.z.negate()).toVar();
            const drift = light.uCloudOffset.y.sub(VERDANT_HILLS_CLOUD_START[1]).toVar();
            const build = sin(bearing.mul(5.2).sub(drift.mul(72))).mul(0.17)
                .add(sin(drift.mul(159).add(bearing.mul(11))).mul(0.09));
            const height = light.uCloudCover.mul(0.73).add(0.097).mul(build.add(1));
            const y = direction.y.sub(0.053).div(height).toVar();
            const x = bearing.mul(0.38).add(0.507).sub(drift.mul(0.62))
                .add(y.mul(sin(drift.mul(39)).mul(0.011)));
            const uvw = vec2(x, y).toVar();
            const curl = light.noise(uvw.mul(vec2(8, 0.88)).sub(vec2(drift, drift.mul(3)))).rg.sub(0.5);
            const bank = texture(this.towers, uvw.add(curl.mul(vec2(0.004, 0.032)))).rgb.toVar();
            const sunward = saturate(dot(direction, light.uSunDir));
            // Smaller, slower clouds sit in the gaps just above the ridge.
            const far = texture(this.towers, vec2(
                bearing.mul(0.91).add(0.38).sub(drift.mul(0.37)),
                y.mul(3.1).add(0.07),
            ).add(curl.mul(vec2(0.003, 0.025)))).rgb.toVar();
            const milk = light.uCloudBase.mul(far.b).add(light.uCloudTop.mul(far.g.mul(0.72)))
                .add(light.uSunColor.mul(far.r).mul(0.5));
            const rim = sky.mul(far.b.mul(0.65).oneMinus()).add(milk.mul(0.65));
            const air = smoothstep(0.02, 0.145, direction.y).mul(0.46).add(0.5);
            // The last rays touch the upper lobes as mist gathers along the skirt.
            const scatter = light.uCloudBase.mul(bank.b).mul(vec3(0.64, 0.76, 0.94))
                .add(light.uCloudTop.mul(bank.g.mul(0.77)))
                .add(light.uSunColor.mul(bank.r).mul(sunward.mul(0.58).add(0.31)));
            return rim.mul(bank.b.mul(air).oneMinus()).add(scatter.mul(air));
        })();
    }

    buildDome() {
        const { light } = this;
        const material = this.own(new THREE.MeshBasicNodeMaterial({
            side: THREE.BackSide, fog: false, depthWrite: false,
        }));
        material.name = 'VerdantHillsSkyDome';
        const direction = normalize(positionWorld.sub(cameraPosition));
        let sky = light.sky(direction);
        // High cirrus: long streaks far above the cumulus, combed by a wind of their own.
        const lift = max(direction.y, 0.0).add(0.07);
        const plane = direction.xz.div(lift);
        const streaks = light.noise(plane.mul(vec2(0.021, 0.2)).add(light.uCloudOffset.mul(0.6)));
        const streak = streaks.b.mul(0.6).add(streaks.a.mul(0.4));
        const wisp = light.noise(plane.mul(vec2(0.9, 0.31)).add(light.uCloudOffset.mul(2.1))).g;
        const cirrus = smoothstep(0.5, 0.86, streak.mul(0.72).add(wisp.mul(0.28)))
            .mul(smoothstep(0.05, 0.3, direction.y)).mul(0.21);
        sky = mix(sky, light.uCirrus.mul(light.uWarmth.mul(0.08).add(1)), cirrus);
        // The first stars of the afterglow: behind the cirrus's veil and behind every cumulus.
        sky = sky.add(this.stars(direction).mul(cirrus.mul(2.2).oneMinus()));
        sky = this.horizonBank(direction, sky);
        let clouds;
        if (this.target) {
            // Where this direction lies in the picture the march last took (render()): the dome's
            // own pixel while the lens has not turned since.
            const along = max(dot(direction, this.uForward), 0.0001);
            const at = vec2(
                dot(direction, this.uRightBack).div(along).mul(0.5).add(0.5),
                dot(direction, this.uUpBack).div(along).mul(-0.5).add(0.5),
            );
            // Four taps a half-texel apart: a tent that takes the march's grain out.
            const tap = (x, y) => texture(this.target.texture, at.add(this.uTexel.mul(vec2(x, y))));
            clouds = tap(-0.29, -0.29).add(tap(0.29, -0.29)).add(tap(-0.29, 0.29)).add(tap(0.29, 0.29))
                .mul(0.25);
        } else clouds = this.flatClouds(direction);
        material.colorNode = sky.mul(clouds.a).add(clouds.rgb);
        const dome = new THREE.Mesh(this.own(new THREE.SphereGeometry(DOME_RADIUS, 48, 24)), material);
        dome.name = 'VerdantHillsSky';
        // Drawn after the land, so it is shaded only where the sky shows.
        dome.renderOrder = 40;
        dome.frustumCulled = false;
        dome.matrixAutoUpdate = false;
        this.dome = dome;
        this.group.add(dome);
    }

    /**
     * Size the march's target for a drawing-buffer size in pixels.
     * @returns {boolean} true when the target changed size (its picture is then gone)
     */
    setSize(width, height) {
        if (!this.target || !(width > 0) || !(height > 0)) return false;
        const w = Math.max(16, Math.round(width * this.scale));
        const h = Math.max(16, Math.round(height * this.scale));
        if (w === this.size.width && h === this.size.height) return false;
        this.size = { width: w, height: h };
        this.target.setSize(w, h);
        this.uTexel.value.set(1 / w, 1 / h);
        return true;
    }

    /**
     * True while the last march still serves this lens: taken less than a beat of MARCH_HZ ago,
     * through the same lens (field of view and shape), from nearly the same place and looking
     * nearly the same way. The dome makes up the difference (buildDome()).
     */
    marchHolds(now, {
        eye, forward, right, up,
    }) {
        return now - this.marchedAt < 1000 / MARCH_HZ
            && forward.dot(this.uForward.value) > MARCH_TURN
            && eye.distanceToSquared(this.uEye.value) < MARCH_REACH_SQ
            && Math.abs(right.lengthSq() - this.uRight.value.lengthSq()) < 1e-9
            && Math.abs(up.lengthSq() - this.uUp.value.lengthSq()) < 1e-9;
    }

    /**
     * March the clouds for this frame's camera, unless the last march still serves it. Call before
     * the scene is drawn.
     */
    render(renderer, camera) {
        if (!this.target || !renderer || !camera) return;
        const drawing = renderer.getDrawingBufferSize(this.drawing);
        const resized = this.setSize(drawing.x, drawing.y);
        camera.updateMatrixWorld();
        const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
        const { aim } = this;
        aim.eye.setFromMatrixPosition(camera.matrixWorld);
        aim.right.setFromMatrixColumn(camera.matrixWorld, 0).normalize().multiplyScalar(tanV * camera.aspect);
        aim.up.setFromMatrixColumn(camera.matrixWorld, 1).normalize().multiplyScalar(tanV);
        aim.forward.setFromMatrixColumn(camera.matrixWorld, 2).normalize().negate();
        const now = this.clock();
        if (!resized && this.marchHolds(now, aim)) return;
        this.marchedAt = now;
        this.uEye.value.copy(aim.eye);
        this.uRight.value.copy(aim.right);
        this.uUp.value.copy(aim.up);
        this.uForward.value.copy(aim.forward);
        this.uRightBack.value.copy(aim.right).divideScalar(aim.right.lengthSq());
        this.uUpBack.value.copy(aim.up).divideScalar(aim.up.lengthSq());
        const previous = renderer.getRenderTarget();
        try {
            renderer.setRenderTarget(this.target);
            this.quad.render(renderer);
        } finally {
            renderer.setRenderTarget(previous);
        }
        this.frame += 1;
    }

    getDiagnostics() {
        return {
            cloudSteps: this.steps, cloudTarget: this.target ? [this.size.width, this.size.height] : null,
        };
    }

    dispose() {
        this.owned.forEach((resource) => resource.dispose());
        this.owned.length = 0;
        this.quad = null;
        this.target = null;
        this.group.removeFromParent();
        this.group.clear();
    }
}
