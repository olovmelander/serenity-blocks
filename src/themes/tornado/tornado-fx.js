/**
 * Tornado — the lights of play: the sparks a locked piece feeds the funnel, and lightning.
 *
 * SPARKS. A locked piece throws a handful of sparks in its own colour from the card's edge, at
 * the piece's height. They are flown in the vertex stage: out over the field on a curve, into
 * the foot of the funnel, then wound up it and gone. Nothing is simulated: each spark's place
 * is a function of the flight's start time, so a frozen clock replays it exactly.
 *
 * LIGHTNING. A clear calls channels down from the cloud base. A channel is a strip of quads that
 * faces the eye. Each channel stores its light, leader progress, tint and whether it can light
 * the ground. A CRAWLER uses the same strip laid out along
 * under the cloud base instead of down to the ground: lightning that runs through the deck.
 */
import * as THREE from 'three/webgpu';
import {
    attribute,
    cameraPosition,
    clamp,
    cos,
    cross,
    exp,
    float,
    int,
    length,
    max,
    mix,
    normalize,
    positionGeometry,
    sin,
    smoothstep,
    step,
    uv,
    varying,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';
import {
    TAU, WORLD, boltPath, crawlerPath,
} from './tornado-core.js';
import {
    BOLTS, FLIGHTS, funnelCentreNode, funnelRadiusNode,
} from './tornado-tsl.js';

function createMotes({ u, tier }) {
    const base = new THREE.PlaneGeometry(1, 1);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = base.index;
    geometry.setAttribute('position', base.attributes.position);
    geometry.setAttribute('uv', base.attributes.uv);
    const per = tier.motes;
    const count = per * FLIGHTS;
    const data = new Float32Array(count * 4);
    let seed = 99;
    const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
    };
    for (let i = 0; i < count; i += 1) {
        data[i * 4] = Math.floor(i / per);
        data[i * 4 + 1] = rand();
        data[i * 4 + 2] = rand();
        data[i * 4 + 3] = rand();
    }
    geometry.setAttribute('aMote', new THREE.InstancedBufferAttribute(data, 4));
    geometry.instanceCount = count;

    const material = new THREE.MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending,
        premultipliedAlpha: true,
        side: THREE.DoubleSide,
        fog: false,
    });
    const m = attribute('aMote', 'vec4');
    const slot = int(m.x.mul(2.0).add(0.5));
    const flight = u.flights.element(slot); // (origin, start)
    const paint = u.flights.element(slot.add(1)); // (rgb, power)
    const hard = step(1.4, paint.w);
    const age = u.time.sub(flight.w).sub(m.y.mul(0.42));
    const span = m.z.mul(0.5).add(1.08).sub(hard.mul(0.12));
    // Where it meets the funnel: low on the stem, somewhere round it.
    const meetH = m.w.mul(0.09).add(0.015);
    const meetAng = m.y.add(u.spin).mul(TAU);
    const meet = funnelCentreNode(u, meetH)
        .add(vec3(cos(meetAng), 0.0, sin(meetAng)).mul(funnelRadiusNode(u, meetH).mul(1.06)));
    const origin = flight.xyz;
    const sideways = normalize(cross(vec3(0.0, 1.0, 0.0), meet.sub(origin)));
    const fork = step(0.5, m.w).mul(2.0).sub(1.0);
    const high = mix(origin, meet, 0.4)
        .add(vec3(0.0, m.z.mul(17.0).add(9.0).add(hard.mul(fork.mul(27.0).add(40.0))), 0.0))
        .add(sideways.mul(m.w.sub(0.5).mul(43.0).add(fork.mul(hard).mul(42.0))));
    /** The spark's place `back` seconds ago: out over the field, then wound up the stem. */
    const placeAt = (back) => {
        const at = age.sub(back);
        const f = clamp(at.div(span), 0.0, 1.0);
        const eased = f.mul(f.mul(0.82).add(0.18));
        const flying = mix(mix(origin, high, eased), mix(high, meet, eased), eased);
        const wound = clamp(at.sub(span).div(2.4), 0.0, 1.0);
        const woundH = meetH.add(wound.mul(0.55));
        const woundAng = meetAng.add(wound.mul(m.z.mul(5.0).add(5.0)));
        const riding = funnelCentreNode(u, woundH)
            .add(vec3(cos(woundAng), 0.0, sin(woundAng)).mul(funnelRadiusNode(u, woundH).mul(1.04)));
        return mix(flying, riding, step(span, at));
    };
    // A streak from where it was a moment ago to where it is.
    const head = placeAt(float(0.0));
    const tail = placeAt(m.w.mul(0.045).add(0.032));
    const alive = step(0.0, age)
        .mul(smoothstep(span.add(1.5), span.add(2.4), age).oneMinus())
        .mul(step(0.001, paint.w));
    const pixels = m.z.mul(0.92).add(1.13).mul(hard.mul(0.23).add(1.0));
    const centre = mix(tail, head, positionGeometry.x.add(0.5));
    const toEye = cameraPosition.sub(centre);
    const run = head.sub(tail).add(vec3(0.0, 1e-4, 0.0));
    const runDir = normalize(run);
    const aside = normalize(cross(runDir, toEye).add(vec3(1e-5, 0, 0)));
    const width = length(toEye).mul(u.pixelAngle).mul(pixels).mul(alive);
    material.positionNode = centre
        .add(runDir.mul(positionGeometry.x.mul(2.0)).mul(width))
        .add(aside.mul(positionGeometry.y.mul(2.0)).mul(width));

    const light = varying(vec4(paint.rgb.mul(paint.w), alive.mul(smoothstep(0.0, 0.1, age))));
    const twinkle = varying(sin(u.time.mul(m.w.mul(20.0).add(14.0)).add(m.y.mul(40.0))).mul(0.3).add(0.85));
    const along = clamp(uv().x, 0.0, 1.0);
    const across = clamp(uv().y.sub(0.5).mul(2.0), -1.0, 1.0);
    const flare = along.sub(0.78);
    const core = exp(across.mul(across).mul(-6.5).div(along.add(0.14))).mul(along)
        .mul(smoothstep(0.0, 0.18, along.oneMinus()));
    const ember = mix(light.rgb, vec3(1, 0.88, 0.64), exp(flare.mul(flare).mul(-82.0)).mul(0.46));
    material.outputNode = vec4(ember.mul(core).mul(twinkle).mul(light.a).mul(3.6), 0.0);
    material.colorNode = vec4(0.0, 0.0, 0.0, 1.0);

    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 60;
    mesh.name = 'tornado-motes';
    return { mesh, base };
}

/** The burst where a lock's sparks leave the card: a soft heart and a ring that opens. */
function createLaunch({ u }) {
    const base = new THREE.PlaneGeometry(1, 1);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = base.index;
    geometry.setAttribute('position', base.attributes.position);
    geometry.setAttribute('uv', base.attributes.uv);
    const slots = new Float32Array(FLIGHTS);
    for (let i = 0; i < FLIGHTS; i += 1) slots[i] = i;
    geometry.setAttribute('aLaunch', new THREE.InstancedBufferAttribute(slots, 1));
    geometry.instanceCount = FLIGHTS;
    const material = new THREE.MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending,
        premultipliedAlpha: true,
        side: THREE.DoubleSide,
        fog: false,
    });
    const slot = int(attribute('aLaunch', 'float').mul(2.0).add(0.5));
    const flight = u.flights.element(slot);
    const paint = u.flights.element(slot.add(1));
    const age = u.time.sub(flight.w);
    const live = step(0.0, age).mul(step(age, 0.7)).mul(step(0.001, paint.w));
    const pixels = age.mul(150.0).add(26.0).mul(paint.w.mul(0.3).add(0.8));
    const size = length(flight.xyz.sub(cameraPosition)).mul(u.pixelAngle).mul(pixels).mul(live);
    material.positionNode = flight.xyz
        .add(u.camRight.mul(positionGeometry.x).add(u.camUp.mul(positionGeometry.y)).mul(size));
    const light = varying(vec4(paint.rgb, exp(age.mul(-6.5)).mul(live).mul(paint.w)));
    const away = uv().sub(0.5).mul(2.0);
    const r = clamp(away.dot(away), 0.0, 1.0).sqrt();
    const heart = exp(r.mul(r).mul(-7.0));
    const impact = varying(step(1.4, paint.w));
    const ring = exp(r.sub(0.74).mul(r.sub(0.74)).mul(-196.0));
    const spray = exp(away.y.mul(away.y).mul(-115.0)).mul(impact);
    const shape = heart.add(ring.mul(0.64)).add(spray).mul(smoothstep(0.81, 1.0, r).oneMinus());
    material.outputNode = vec4(light.rgb.mul(shape).mul(light.a).mul(2.6), 0.0);
    material.colorNode = vec4(0.0, 0.0, 0.0, 1.0);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 61;
    mesh.name = 'tornado-launch';
    return { mesh, base };
}

/** A branching leader, its travel written into the same strip as its core. */
const TRUNK = 64;
const BRANCH = 17;
const FORKS = 5;
const PATH_POINTS = TRUNK + BRANCH * FORKS;
const POINTS = PATH_POINTS + 4; // two pairs for each terminal's glow

function createBolts({ u }) {
    const verts = BOLTS * POINTS * 2;
    const position = new Float32Array(verts * 3);
    const dir = new Float32Array(verts * 3);
    const side = new Float32Array(verts * 3); // (side, thickness, channel)
    const progress = new Float32Array(verts);
    const index = [];
    for (let b = 0; b < BOLTS; b += 1) {
        // Two small quads in the channel's own draw. Negative thickness
        // distinguishes the source (-1) and the impact (-2) from the path.
        for (let end = 0; end < 2; end += 1) {
            const first = (b * POINTS + PATH_POINTS + end * 2) * 2;
            index.push(first, first + 1, first + 2, first + 1, first + 3, first + 2);
            for (let v = 0; v < 4; v += 1) {
                const at = first + v;
                side.set([v % 2 ? 1 : -1, -1 - end, b], at * 3);
                dir.set([0, v < 2 ? -1 : 1, 0], at * 3);
                progress[at] = end;
            }
        }
        const strips = [[0, TRUNK]];
        for (let k = 0; k < FORKS; k += 1) strips.push([TRUNK + BRANCH * k, BRANCH]);
        strips.forEach(([first, n]) => {
            for (let i = 0; i < n; i += 1) {
                const p = b * POINTS + first + i;
                const t = i / (n - 1);
                for (let s = 0; s < 2; s += 1) {
                    const v = p * 2 + s;
                    side[v * 3] = s === 0 ? -1 : 1;
                    side[v * 3 + 1] = first === 0 ? 1 - t * 0.29 : 0.5 * (1 - t * 0.89);
                    side[v * 3 + 2] = b;
                }
                if (i < n - 1) {
                    const o = p * 2;
                    index.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
                }
            }
        });
    }
    const geometry = new THREE.BufferGeometry();
    const positionAttr = new THREE.BufferAttribute(position, 3);
    const dirAttr = new THREE.BufferAttribute(dir, 3);
    positionAttr.setUsage(THREE.DynamicDrawUsage);
    dirAttr.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', positionAttr);
    geometry.setAttribute('aDir', dirAttr);
    geometry.setAttribute('aSide', new THREE.BufferAttribute(side, 3));
    const progressAttr = new THREE.BufferAttribute(progress, 1).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aProgress', progressAttr);
    geometry.setIndex(index);

    const material = new THREE.MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        premultipliedAlpha: true,
        side: THREE.DoubleSide,
        fog: false,
    });
    const aDir = attribute('aDir', 'vec3');
    const aSide = attribute('aSide', 'vec3');
    const toEye = cameraPosition.sub(positionGeometry);
    const aside = normalize(cross(aDir, toEye).add(vec3(1e-5, 0, 0)));
    const channel = u.bolts.element(int(aSide.z.add(0.5)));
    const travel = attribute('aProgress', 'float');
    const leader = smoothstep(travel.sub(0.11), travel, channel.y);
    const light = channel.x.mul(leader);
    // Pixels wide at any range, a little wider while the stroke is at its brightest.
    const width = length(toEye).mul(u.pixelAngle).mul(max(aSide.y, 0.72))
        .mul(float(3.4).add(light.mul(1.4)))
        .mul(step(0.001, light));
    const terminal = step(0, aSide.y).oneMinus();
    const foot = step(1.5, aSide.y.negate()).mul(channel.w);
    const spread = length(toEye).mul(0.088).mul(step(0.001, light));
    const glow = u.camRight.mul(aSide.x).add(u.camUp.mul(aDir.y).mul(foot.mul(-0.74).add(1.0)));
    material.positionNode = positionGeometry.add(mix(aside.mul(aSide.x).mul(width), glow.mul(spread), terminal));
    const acrossV = varying(aSide.x);
    const power = varying(light.mul(max(aSide.y, 0.0).mul(0.95).add(0.05)).mul(terminal.oneMinus()));
    const ends = varying(vec3(aDir.y, light.mul(terminal), foot));
    const tint = varying(channel.z);
    const off = clamp(acrossV, -1.0, 1.0);
    const profile = exp(off.mul(off).mul(-42.0));
    const aura = exp(off.mul(off).mul(-4.2));
    const plasma = mix(vec3(0.26, 0.54, 1.0), vec3(0.67, 0.31, 1.0), tint);
    const stroke = mix(u.bolt, vec3(1.0), profile.mul(0.85)).mul(profile).mul(19.0);
    const q = vec2(off, ends.x);
    const radial = q.dot(q);
    const flash = exp(radial.mul(-4.3)).mul(0.76).add(exp(radial.mul(-96.0)).mul(4.0));
    const contact = mix(plasma, vec3(1.0, 0.61, 0.22), ends.z);
    const corona = contact.mul(flash).mul(ends.y);
    material.outputNode = vec4(stroke.add(plasma.mul(aura).mul(1.42)).mul(power).add(corona), 0.0);
    material.colorNode = vec4(0.0, 0.0, 0.0, 1.0);

    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 62;
    mesh.name = 'tornado-bolts';

    const scratch = new Float32Array(TRUNK * 3);
    const branch = new Float32Array(BRANCH * 3);
    const writeStrip = (first, pts, n, start = 0) => {
        if (n === TRUNK) {
            for (let i = 0; i < 8; i += 1) {
                const k = i < 4 ? 0 : (TRUNK - 1) * 3;
                const v = ((first + PATH_POINTS) * 2 + i) * 3;
                for (let j = 0; j < 3; j += 1) position[v + j] = pts[k + j];
            }
        }
        for (let i = 0; i < n; i += 1) {
            const a = Math.max(0, i - 1);
            const c = Math.min(n - 1, i + 1);
            let dx = pts[c * 3] - pts[a * 3];
            let dy = pts[c * 3 + 1] - pts[a * 3 + 1];
            let dz = pts[c * 3 + 2] - pts[a * 3 + 2];
            const len = Math.hypot(dx, dy, dz) || 1;
            dx /= len;
            dy /= len;
            dz /= len;
            for (let s = 0; s < 2; s += 1) {
                const v = ((first + i) * 2 + s) * 3;
                progress[v / 3] = start + (i / (n - 1)) * (n === TRUNK ? 1 : 0.29);
                position[v] = pts[i * 3];
                position[v + 1] = pts[i * 3 + 1];
                position[v + 2] = pts[i * 3 + 2];
                dir[v] = dx;
                dir[v + 1] = dy;
                dir[v + 2] = dz;
            }
        }
    };

    return {
        mesh,
        /** Write channel `slot` down onto (x, z). */
        strike(slot, x, z, rand) {
            const first = slot * POINTS;
            const top = [x + (rand() - 0.5) * 150, WORLD.cloudBase * 0.99, z + (rand() - 0.5) * 150];
            boltPath(rand, top, [x, 0, z], 6 + rand() * 5, TRUNK, scratch);
            writeStrip(first, scratch, TRUNK);
            for (let k = 0; k < FORKS; k += 1) {
                const at = Math.floor(TRUNK * (0.08 + 0.13 * k + rand() * 0.12));
                const from = [scratch[at * 3], scratch[at * 3 + 1], scratch[at * 3 + 2]];
                const reach = 38 + rand() * 85;
                const turn = (k % 2) * Math.PI + (rand() - 0.5) * 2.4;
                const to = [
                    from[0] + Math.cos(turn) * reach,
                    from[1] * (0.35 + rand() * 0.3),
                    from[2] + Math.sin(turn) * reach,
                ];
                boltPath(rand, from, to, 6, BRANCH, branch);
                writeStrip(first + TRUNK + k * BRANCH, branch, BRANCH, at / (TRUNK - 1));
            }
            progressAttr.needsUpdate = true;
            positionAttr.needsUpdate = true;
            dirAttr.needsUpdate = true;
        },
        /** Write channel `slot` as a crawler: from over (x, z), heading `turn`, `reach` metres long. */
        crawl(slot, x, z, turn, reach, rand) {
            const first = slot * POINTS;
            crawlerPath(rand, [x, WORLD.cloudBase * 0.985, z], turn, reach, 0.55, TRUNK, scratch);
            writeStrip(first, scratch, TRUNK);
            for (let k = 0; k < FORKS; k += 1) {
                const at = Math.floor(TRUNK * (0.075 + k * 0.13 + rand() * 0.13));
                const from = [scratch[at * 3], scratch[at * 3 + 1], scratch[at * 3 + 2]];
                const fork = turn + (k % 2 === 0 ? 1 : -1) * (0.45 + rand() * 0.7);
                crawlerPath(rand, from, fork, reach * (0.28 + rand() * 0.26), 0.75, BRANCH, branch);
                writeStrip(first + TRUNK + k * BRANCH, branch, BRANCH, at / (TRUNK - 1));
            }
            progressAttr.needsUpdate = true;
            positionAttr.needsUpdate = true;
            dirAttr.needsUpdate = true;
        },
        dispose() {
            geometry.dispose();
            material.dispose();
        },
    };
}

export function createFx({ u, tier }) {
    const motes = createMotes({ u, tier });
    const launch = createLaunch({ u });
    const bolts = createBolts({ u });
    // One part: the bursts and the sparks they throw (the order sits on the meshes, not the group).
    const sparks = new THREE.Group();
    sparks.name = 'tornado-sparks';
    sparks.add(motes.mesh, launch.mesh);
    return {
        motes: sparks,
        bolts: bolts.mesh,
        strike: bolts.strike,
        crawl: bolts.crawl,
        dispose() {
            [motes, launch].forEach((part) => {
                part.mesh.geometry.dispose();
                part.base.dispose();
                part.mesh.material.dispose();
            });
            bolts.dispose();
        },
    };
}
