/**
 * Painted Ages — the people on the walk to the temple: the figures' file and how it is read, the
 * paths they take, how they walk them (feet that hold, room for each other, a place of one's own to
 * pray) and the part that draws them. No GPU: the walk is simulated as it runs in the game.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
    beforeAll, describe, expect, it, vi,
} from 'vitest';
import * as THREE from 'three/webgpu';
import { FIELDS, FIELD_ORDER } from '../../src/themes/painted-ages/painted-ages-core.js';
import { decodeField } from '../../src/themes/painted-ages/painted-ages-field.js';
import { BONE, BONE_COUNT, planSteps } from '../../src/themes/painted-ages/painted-ages-pilgrim-body.js';
import {
    PAPER_SLOT, layPilgrimsSteps, loadPilgrims, readPilgrims,
} from '../../src/themes/painted-ages/painted-ages-pilgrim-model.js';
import {
    COMPANIES, Crowd, MANNER, rowsFor,
} from '../../src/themes/painted-ages/painted-ages-pilgrim-plan.js';
import { SHADES } from '../../src/themes/painted-ages/painted-ages-pilgrim-shade.js';
import { tierFor } from '../../src/themes/painted-ages/painted-ages-quality.js';
import {
    Path, SHRINE_SPOTS, TEMPLE_SPOTS, WALK, alongWalk, fromShrine, fromTemple, planWalk, roundTemple, shrineGate, toShrine, toTemple,
    walkAt, walkScale,
} from '../../src/themes/painted-ages/painted-ages-walk.js';
import { PaintedAgesWorld } from '../../src/themes/painted-ages/painted-ages-world.js';
import { drainSteps } from '../../src/themes/shared/build-steps.js';
import { decodePng } from '../../scripts/painted-ages/png.mjs';

vi.setConfig({ testTimeout: 60_000 });

const TIERS = ['Minimal', 'Low', 'Medium', 'High', 'Ultra', 'Extreme'];
const assets = new URL('../../src/themes/painted-ages/assets/', import.meta.url);
const TICK = 1 / 60;
let fields;
let file;
let people;
let walk;
let rigs;

beforeAll(() => {
    fields = {};
    for (const name of FIELD_ORDER) {
        const { rgba } = decodePng(readFileSync(new URL(`badlands-${name}.png`, assets)));
        fields[name] = { ...decodeField(rgba, FIELDS[name]), size: FIELDS[name].size, source: 'asset' };
    }
    fields.source = 'asset';
    file = readFileSync(new URL('pilgrims.glb', assets));
    people = readPilgrims(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
    walk = planWalk(fields);
    rigs = new Map(Array.from(people, ([name, { rig }]) => [name, rig]));
});

const crowdOf = (tier = 'Extreme') => new Crowd(walk, rigs, { count: tierFor(tier).pilgrims, busy: tierFor(tier).pilgrimsOut });

describe('Painted Ages pilgrims: the figures', () => {
    it('are the file the Blender script wrote, as its manifest says', () => {
        const manifest = JSON.parse(readFileSync(new URL('pilgrims-manifest.json', assets), 'utf8'));
        const [asset] = manifest.assets;
        expect(asset.file).toBe('pilgrims.glb');
        expect(asset.generator).toBe('scripts/blender/painted_ages_pilgrims.py');
        expect(asset.bytes).toBe(file.byteLength);
        expect(asset.sha256).toBe(createHash('sha256').update(file).digest('hex'));
        expect(file.byteLength).toBeLessThan(4.2 * 1024 * 1024);
        expect(asset.people.map((p) => p.name).sort()).toEqual([...people.keys()].sort());
        for (const p of asset.people) {
            expect(people.get(p.name).near.vertices, p.name).toBe(p.near.vertices);
            expect(people.get(p.name).far.index.length / 3, p.name).toBe(p.far.triangles);
        }
    });

    it('are twelve people, each with their own manner and at least one way of dressing', () => {
        expect(people.size).toBe(12);
        expect([...people.keys()].sort()).toEqual(Object.keys(MANNER).sort());
        for (const { who } of COMPANIES) {
            for (const [name, colour] of who) expect(people.get(name).palettes.length, `${name} ${colour}`).toBeGreaterThan(colour);
        }
        // No two alike on the walk at once.
        const drawn = rowsFor(tierFor('Extreme').pilgrims).map((row) => `${row.name}${row.colour}`);
        expect(new Set(drawn).size).toBe(drawn.length);
    });

    it('are whole: every vertex held by bones of the rig, every triangle by vertices of its own', () => {
        for (const [name, person] of people) {
            for (const detail of ['near', 'far']) {
                const part = person[detail];
                const label = `${name}.${detail}`;
                expect(part.index.length % 3, label).toBe(0);
                expect(Math.max(...part.index), label).toBeLessThan(part.vertices);
                let light = 0;
                let stray = 0;
                for (let i = 0; i < part.vertices * 4; i += 4) {
                    const sum = part.weights[i] + part.weights[i + 1] + part.weights[i + 2] + part.weights[i + 3];
                    if (sum !== 255) light += 1;
                    for (let c = 0; c < 4; c++) if (part.joints[i + c] >= BONE_COUNT) stray += 1;
                }
                expect(light, `${label}: weights that do not add up`).toBe(0);
                expect(stray, `${label}: bones that are not there`).toBe(0);
            }
            expect(person.far.index.length, name).toBeLessThan(person.near.index.length * 0.45);
        }
    });

    it('carry their row, and tell a lantern that burns from a parasol the sun shines through', () => {
        const rows = [{ name: 'grandfather', colour: 0 }, { name: 'lady', colour: 1 }, { name: 'monk', colour: 0 }];
        const laid = drainSteps(layPilgrimsSteps(people, rows));
        const paper = rows.map(() => new Set());
        for (let i = 0; i < laid.vertices; i++) paper[laid.position[i * 4 + 3]].add(laid.normal[i * 4 + 3]);
        expect([...paper[0]].sort((a, b) => a - b)).toEqual([0, 127]);
        expect([...paper[1]].sort((a, b) => a - b)).toEqual([0, 64]);
        expect([...paper[2]]).toEqual([0]);
        expect(people.get('lady').near.paint.some((slot, i) => i % 4 === 0 && slot === PAPER_SLOT)).toBe(true);
        // Each person's own triangles, and nobody else's.
        laid.pieces.forEach((piece, r) => {
            for (const detail of ['near', 'far']) {
                expect(piece[detail].every((v) => laid.position[v * 4 + 3] === r), `${rows[r].name} ${detail}`).toBe(true);
            }
        });
    });

    it('leave the walk empty where the file cannot be had, and stop when the start is called off', async () => {
        vi.stubGlobal('document', {});
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404 })));
        await expect(loadPilgrims()).resolves.toBeNull();
        expect(warn).toHaveBeenCalledTimes(1);
        const off = new AbortController();
        off.abort();
        vi.stubGlobal('fetch', vi.fn(async () => { throw new DOMException('off', 'AbortError'); }));
        await expect(loadPilgrims({ signal: off.signal })).rejects.toThrow();
        vi.unstubAllGlobals();
        warn.mockRestore();
    });
});

describe('Painted Ages pilgrims: the ways they go', () => {
    /** A path without a gap, a corner or a hole in it. */
    const sound = (path, label) => {
        path.finish();
        const k = Math.max(...path.k);
        const way = (i) => Math.atan2(path.x[i] - path.x[i - 1], path.z[i] - path.z[i - 1]);
        for (let i = 1; i < path.d.length; i++) {
            if (i > 1) expect(Math.abs(Math.atan2(Math.sin(way(i) - way(i - 1)), Math.cos(way(i) - way(i - 1)))), `${label}: a kink at ${path.d[i]}`).toBeLessThan(0.5);
            expect(path.d[i], label).toBeGreaterThan(path.d[i - 1]);
            expect(path.d[i] - path.d[i - 1], `${label}: a gap at ${path.d[i]}`).toBeLessThan(1.2 * k);
            expect(path.hx[i] * path.hx[i - 1] + path.hz[i] * path.hz[i - 1], `${label}: a corner at ${path.d[i]}`).toBeGreaterThan(0.9);
        }
        expect(path.hx.length, label).toBe(path.d.length);
        for (let i = 0; i < path.treads.length; i++) {
            expect(path.treads[i][1], label).toBeGreaterThan(path.treads[i][0]);
            if (i) expect(path.treads[i][0], label).toBeGreaterThanOrEqual(path.treads[i - 1][1] - 1e-6);
        }
        return path;
    };

    it('run from under the overlook to every place of prayer and home again without a break', () => {
        for (let i = 0; i < TEMPLE_SPOTS.length; i++) {
            const up = alongWalk(walk, new Path(), walk.start + 1, walk.length);
            sound(toTemple(walk, up, i), `up to ${i}`);
            const last = up.d.length - 1;
            const place = walk.temple.at(TEMPLE_SPOTS[i].x, TEMPLE_SPOTS[i].z, {});
            expect(Math.hypot(up.x[last] - place.x, up.z[last] - place.z)).toBeLessThan(0.05);
            sound(alongWalk(walk, fromTemple(walk, new Path(), i), walk.length, walk.start + 1), `home from ${i}`);
        }
        for (const dir of [1, -1]) {
            for (let i = 0; i < SHRINE_SPOTS.length; i++) {
                const gate = shrineGate(walk, dir, false);
                sound(toShrine(walk, alongWalk(walk, new Path(), gate - 9 * dir, gate), i, dir), `to the shrine ${dir} ${i}`);
                const on = shrineGate(walk, dir, true);
                sound(alongWalk(walk, fromShrine(walk, new Path(), i, dir), on, on + 9 * dir), `from the shrine ${dir} ${i}`);
            }
        }
        for (const [from, to] of [[3, 3], [4, 3], [4, 5]]) {
            sound(roundTemple(walk, new Path(), TEMPLE_SPOTS[from], TEMPLE_SPOTS[to]), `round from ${from} to ${to}`);
        }
    });

    it('keep to their right on the deck, inside its rails', () => {
        const at = {};
        for (const dir of [1, -1]) {
            const path = alongWalk(walk, new Path(), dir > 0 ? 0 : walk.length, dir > 0 ? walk.length : 0);
            path.finish();
            for (let i = 0; i < path.d.length; i++) {
                walkAt(walk, path.s[i], at);
                const side = (path.x[i] - at.x) * at.sx + (path.z[i] - at.z) * at.sz;
                expect(side * dir).toBeGreaterThan(0.3 * walkScale(path.s[i]));
                expect(side * dir).toBeLessThan((WALK.width / 2) * walkScale(path.s[i]));
            }
        }
    });

    it('put every step of a flight whole on a tread', () => {
        const path = alongWalk(walk, new Path(), 0, walk.length).finish();
        for (const name of ['girl', 'pathfinder', 'grandmother']) {
            const rig = rigs.get(name);
            const steps = planSteps(path, { step: MANNER[name].step * rig.height, foot: rig.foot });
            let over = 0;
            let on = 0;
            for (let i = 2; i < steps.F.length - 2; i++) {
                const tread = path.treads.find(([d0, d1]) => steps.F[i] > d0 && steps.F[i] < d1);
                if (!tread) continue;
                on += 1;
                expect(steps.Y[i]).toBeCloseTo(tread[2], 6);
                const room = Math.min(steps.F[i] - tread[0], tread[1] - steps.F[i]);
                if (room < Math.min(0.24 * rig.foot, 0.3 * (tread[1] - tread[0]))) over += 1;
            }
            expect(on, name).toBeGreaterThan(200);
            expect(over / on, `${name}: over a nosing`).toBeLessThan(0.02);
        }
    });
});

describe('Painted Ages pilgrims: the walk as it runs', () => {
    it('comes in whole companies, more of them the higher the tier, never more than have a shadow', () => {
        let before = 0;
        for (const tier of TIERS) {
            const { pilgrims, pilgrimsOut } = tierFor(tier);
            const rows = rowsFor(pilgrims);
            expect(rows.length, tier).toBe(pilgrims);
            expect(pilgrims, tier).toBeGreaterThanOrEqual(before);
            expect(pilgrimsOut, tier).toBeLessThanOrEqual(Math.min(pilgrims, SHADES));
            for (const c of new Set(rows.map((r) => r.company))) {
                expect(rows.filter((r) => r.company === c).length, tier).toBe(COMPANIES[c].who.length);
            }
            before = pilgrims;
        }
    });

    it('is the same for the same moment, and another at another', () => {
        const where = (crowd) => crowd.agents.map((a) => (a.on ? [a.who.x, a.who.z, a.who.yaw, a.s] : null));
        const a = crowdOf('High').seek(137.5);
        const b = crowdOf('High').seek(137.5);
        expect(where(a)).toEqual(where(b));
        expect(where(crowdOf('High').seek(20))).not.toEqual(where(a));
        // Noticing something draws nothing from what decides who comes next.
        a.notice(0, 0, 0.3, { long: 3, wave: 1 });
        for (let i = 0; i < 600; i++) { a.update(TICK); b.update(TICK); }
        expect(where(a)).toEqual(where(b));
    });

    /** Every fault a walk could show, over `seconds` of it from `from`. */
    const watch = (from, seconds, bodies) => {
        const crowd = crowdOf('Extreme').seek(from);
        const last = new Map();
        const out = {
            slide: 0, reach: 0, squat: 9, nan: 0, joint: 0, jump: 0, empty: 0, bare: 0, meet: 9, meetNear: 9, shared: 0, acts: new Set(), up: 0, home: 0,
        };
        for (let i = 0; i < seconds / TICK; i++) {
            crowd.update(TICK);
            if (bodies) crowd.solve(TICK);
            const on = crowd.agents.filter((a) => a.on);
            out.bare = on.some((a) => a.s < 60 && a.s > -10) ? 0 : out.bare + TICK;
            out.empty = Math.max(out.empty, out.bare);
            for (const list of [crowd.shrine, crowd.temple]) {
                const there = list.filter((a) => a && !a.who.moving && !a.next).map((a) => a);
                for (const a of there) if (there.some((b) => b !== a && Math.hypot(a.who.x - b.who.x, a.who.z - b.who.z) < 0.6 * a.who.k)) out.shared += 1;
            }
            for (const a of on) {
                const { who, body } = a;
                const { k } = who;
                out.acts.add(who.moving ? 'walk' : a.items[0]?.name);
                if (who.moving) out[a.dir > 0 ? 'up' : 'home'] += 1;
                const l = last.get(a) || {};
                if (l.i === i - 1) out.jump = Math.max(out.jump, Math.hypot(who.x - l.x, who.z - l.z) / k / TICK);
                const now = {
                    i, x: who.x, z: who.z, feet: [], joints: [],
                };
                if (bodies) {
                    for (let q = 0; q < BONE_COUNT; q++) if (!Number.isFinite(body.p[q].x + body.p[q].y + body.p[q].z + body.q[q].w)) out.nan += 1;
                    for (const q of [BONE.pelvis, BONE.head, BONE.handL, BONE.handR, BONE.footL, BONE.footR]) {
                        const p = body.p[q];
                        const w = l.i === i - 1 ? l.joints[now.joints.length] : null;
                        if (w) out.joint = Math.max(out.joint, Math.hypot(p.x - w.x, p.y - w.y, p.z - w.z) / k / TICK);
                        now.joints.push({ x: p.x, y: p.y, z: p.z });
                    }
                    for (let s = 0; s < 2; s++) {
                        const f = body.feet[s];
                        const w = l.i === i - 1 ? l.feet[s] : null;
                        if (who.moving && w && w.n === f.n && w.path === who.path) out.slide = Math.max(out.slide, Math.hypot(f.x - w.x, f.z - w.z) / k);
                        now.feet.push({
                            n: f.n, x: f.x, z: f.z, path: who.path,
                        });
                        const [thigh, foot] = s ? [BONE.thighR, BONE.footR] : [BONE.thighL, BONE.footL];
                        const p = body.p[thigh];
                        const q = body.p[foot];
                        out.reach = Math.max(out.reach, Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) / k / a.rig.leg);
                    }
                    if (!a.pose.kneel) out.squat = Math.min(out.squat, (body.p[BONE.pelvis].y - who.y) / k / a.rig.leg);
                }
                last.set(a, now);
            }
            for (let p = 0; p < on.length; p++) {
                for (let q = p + 1; q < on.length; q++) {
                    if (on[p].company === on[q].company) continue;
                    const A = on[p].who;
                    const B = on[q].who;
                    const d = Math.hypot(A.x - B.x, A.z - B.z) / A.k;
                    out.meet = Math.min(out.meet, d);
                    if (on[p].s < 60 && on[p].s > -14) out.meetNear = Math.min(out.meetNear, d);
                }
            }
        }
        return out;
    };

    it.each([0, 300])('moves people as people move: from %i s, feet hold, legs reach, nobody jumps', (from) => {
        const seen = watch(from, 75, true);
        expect(seen.nan).toBe(0);
        expect(seen.slide, 'a planted foot slid (m a tick)').toBeLessThan(1e-6);
        expect(seen.reach, 'a leg was pulled long').toBeLessThan(1.002);
        expect(seen.squat, 'the hips sank').toBeGreaterThan(0.8);
        expect(seen.joint, 'a joint flew (m/s)').toBeLessThan(6.5);
        expect(seen.jump, 'someone jumped (m/s)').toBeLessThan(2.2);
    });

    it.each([0, 900, 2400])('leaves each their room: from %i s, over ten minutes', (from) => {
        const seen = watch(from, 600, false);
        expect(seen.empty, 'the near stretch was empty (s)').toBeLessThan(15);
        expect(seen.meetNear, 'strangers by the eye').toBeGreaterThan(0.5);
        expect(seen.meet, 'strangers anywhere').toBeGreaterThan(0.25);
        expect(seen.shared, 'two at one place of prayer').toBe(0);
        // People go up and come home, and pray in more ways than one.
        expect(seen.up).toBeGreaterThan(0);
        expect(seen.home).toBeGreaterThan(0);
        for (const act of ['walk', 'turn', 'palms', 'pray', 'bow', 'kneel', 'prostrate', 'rise', 'lower', 'give', 'look']) expect(seen.acts, act).toContain(act);
    });

    it('holds an act asked for: standing, bowing, on their knees, brow to the floor', () => {
        const crowd = crowdOf('Extreme');
        const pelvis = {};
        const head = {};
        for (const [act, who] of [['still', 'scholar'], ['bow', 'scholar'], ['kneel', 'scholar'], ['floor', 'monk']]) {
            crowd.stage([{
                who, colour: 0, shrine: 0, act, hold: act === 'floor' ? 0.5 : 1,
            }]);
            const [a] = crowd.agents.filter((q) => q.on);
            expect(a.row.name).toBe(who);
            pelvis[act] = (a.body.p[BONE.pelvis].y - a.who.y) / a.rig.leg;
            head[act] = (a.body.p[BONE.head].y - a.who.y) / a.rig.height;
        }
        expect(pelvis.still).toBeGreaterThan(1);
        expect(pelvis.kneel).toBeLessThan(0.75);
        expect(head.kneel).toBeLessThan(head.still * 0.8);
        expect(head.floor).toBeLessThan(0.25);
    });

    it('keeps a long robe about the legs of whoever kneels, its hem down on the boards', () => {
        const crowd = crowdOf('Extreme');
        const long = [...rigs].filter(([name, rig]) => rig.long && MANNER[name].kneels).map(([name]) => name);
        expect(long.length).toBeGreaterThan(4);
        for (const who of long) {
            for (const [act, hold] of [['kneeling', 0.5], ['kneeling', 0.8], ['kneel', 1], ['floor', 0.2], ['floor', 0.5]]) {
                crowd.stage([{
                    who, colour: 0, shrine: 0, act, hold,
                }]);
                const [a] = crowd.agents.filter((q) => q.on);
                const { c } = a.body;
                const chains = a.rig.la.length;
                const hems = Array.from({ length: chains }, (_, i) => c[(chains + i) * 3 + 1] - a.who.y);
                // Never folded up and inside out: the hem hangs below the knee's height of its fold.
                hems.forEach((y, i) => expect(y, `${who} ${act} ${hold}: fold ${i}`).toBeLessThan(c[i * 3 + 1] - a.who.y + 0.02));
                if (a.who.pose.kneel < 1) continue;
                // On the boards before and at the sides; behind, over the calves.
                hems.forEach((y, i) => expect(y, `${who} ${act}: hem ${i}`).toBeLessThan(a.rig.out[i].z < -0.5 ? 0.3 : 0.06));
            }
        }
    });

    it('looks up at what play does, and waves with a free hand only', () => {
        const crowd = crowdOf('Extreme').seek(40);
        crowd.notice(0, -900, 0.4, { long: 5, wave: 1 });
        const looking = crowd.agents.filter((a) => a.on && a.glance.pitch === 0.4);
        expect(looking.length).toBeGreaterThan(2);
        for (const a of crowd.agents.filter((q) => q.cheer)) {
            const left = (a.who.carry <= 0 && a.manner.homeLeft) || a.manner.left;
            expect(left, a.row.name).toBe('swing');
        }
    });
});

describe('Painted Ages pilgrims: the part that draws them', () => {
    const build = (quality, cast = people) => {
        const world = new PaintedAgesWorld({
            scene: new THREE.Scene(), quality, capture: true, prepared: PaintedAgesWorld.prepareSync(quality, fields, cast),
        }).build();
        const camera = new THREE.PerspectiveCamera(40, 16 / 9, 1.5, 60000);
        world.bindCamera(camera);
        world.setViewport(1600, 900, 16 / 9);
        world.seek(10);
        const frame = (time, delta = 1 / 60) => {
            world.updateCamera(camera, { time, delta });
            world.update({ time, delta }, camera);
        };
        frame(10, 0);
        return { world, frame, part: world.parts.pilgrims };
    };

    it('is one draw and one shadow map, a few of the nearest in full detail', () => {
        const { world, frame, part } = build('High');
        expect(part.meshes).toHaveLength(1);
        expect(Object.keys(part.mesh.geometry.attributes).length).toBeLessThanOrEqual(8);
        const state = part.state();
        expect(state.drawn).toBeGreaterThan(2);
        expect(state.near).toBeGreaterThan(0);
        expect(state.near).toBeLessThan(state.drawn);
        expect(state.triangles).toBeGreaterThan(10_000);
        expect(state.triangles).toBeLessThan(110_000);
        expect(state.shades).toBeGreaterThan(0);
        // The list of triangles is uploaded when who is drawn changes, not every frame.
        const { version } = part.mesh.geometry.index;
        for (let i = 1; i <= 30; i++) frame(10 + i / 60);
        expect(part.mesh.geometry.index.version - version).toBeLessThanOrEqual(2);
        // A frame between two ticks of the people's clock uploads nothing at all.
        const bones = part.bones.version;
        frame(10.5001, 0.0001);
        expect(part.bones.version).toBe(bones);
        world.dispose();
    });

    it('stands still when time does, and is not there without its file', () => {
        const { world, frame, part } = build('Low');
        const at = () => part.crowd.agents.map((a) => a.who.x);
        const before = at();
        frame(10, 0);
        frame(10, 0);
        expect(at()).toEqual(before);
        world.dispose();
        const bare = build('Low', null);
        expect(bare.part.state()).toMatchObject({ people: 0, drawn: 0, triangles: 0 });
        bare.frame(11);
        bare.world.parts.pilgrims.notice(0, 0, 0.2);
        bare.world.seek(400);
        bare.world.dispose();
    });
});
