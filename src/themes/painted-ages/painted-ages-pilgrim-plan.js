/* eslint-disable max-classes-per-file -- one person's errand, and the walk they are all on */
/**
 * Painted Ages — the pilgrims' day: who is on the walk, in whose company, where they stop, and
 * what they do there.
 *
 * People come up from below the overlook, some alone, some two by two. Most climb all the way to
 * the temple, pray at its door (and some walk once round it), and come home again; some only go as
 * far as the wayside shrine near the eye. Everyone keeps to the right, makes room for the others
 * and looks about on the way; an elder goes slowly with a staff, a girl hurries at her mother's
 * hand. This module moves them along their paths and writes the poses their acts ask for; the
 * bodies (painted-ages-pilgrim-body.js) do the rest.
 *
 * Deterministic: a seed and a time give the same people in the same places. No three.js.
 */
import {
    TAU, clamp, lerp, mulberry32, smooth,
} from './painted-ages-core.js';
import { Body, freshPose, planSteps } from './painted-ages-pilgrim-body.js';
import {
    Path, SHRINE_SPOTS, TEMPLE_SPOTS, WALK, alongWalk, fromShrine, fromTemple, roundTemple, shrineGate, toShrine, toTemple,
    walkAt, walkScale,
} from './painted-ages-walk.js';
import { drainSteps } from '../shared/build-steps.js';

/**
 * How each of the cast carries themselves: easy speed (metres a second at life size) and step (a
 * share of their height), the arms' swing, the stoop, what each hand does on the way out and on
 * the way home, and how they pray: `kneels` down to the floor, or bow standing. `wide`: the
 * room their load or their parasol takes beyond their shoulders (metres).
 */
export const MANNER = Object.freeze({
    monk: {
        speed: 0.86, step: 0.35, swing: 0.20, stoop: 0.05, left: 'beads', right: 'swing', kneels: 3,
    },
    novice: {
        speed: 0.94, step: 0.37, swing: 0.34, left: 'bowl', right: 'bowl', homeLeft: 'swing', homeRight: 'swing', kneels: 3, bounce: 1.2,
    },
    grandmother: {
        speed: 0.56, step: 0.27, swing: 0.16, stoop: 0.25, sway: 1.35, left: 'swing', right: 'staff', kneels: 0,
    },
    wayfarer: {
        speed: 0.98, step: 0.38, swing: 0.32, left: 'crook', right: 'swing', homeLeft: 'swing', kneels: 1,
    },
    porter: {
        speed: 0.82, step: 0.34, swing: 0, stoop: 0.17, sway: 1.25, left: 'strap', right: 'strap', kneels: 0, wide: 0.12,
    },
    scholar: {
        speed: 0.84, step: 0.35, swing: 0.18, left: 'crook', right: 'behind', homeLeft: 'sleeves', homeRight: 'sleeves', kneels: 1,
    },
    herder: {
        speed: 1.02, step: 0.38, swing: 0.36, sway: 1.15, left: 'crook', right: 'swing', homeLeft: 'swing', kneels: 3,
    },
    grandfather: {
        speed: 0.62, step: 0.29, swing: 0.1, stoop: 0.17, sway: 1.2, left: 'behind', right: 'pole', kneels: 0,
    },
    mother: {
        speed: 0.84, step: 0.35, swing: 0.24, left: 'crook', right: 'swing', homeLeft: 'swing', kneels: 1,
    },
    girl: {
        speed: 0.90, step: 0.42, swing: 0.44, bounce: 1.7, sway: 0.9, left: 'swing', right: 'toy', kneels: 1, lively: 1,
    },
    lady: {
        speed: 0.76, step: 0.31, swing: 0.16, sway: 1.1, bend: 0.3, left: 'swing', right: 'parasol', kneels: 0, wide: 0.2,
    },
    pathfinder: {
        speed: 1.12, step: 0.42, swing: 0.4, left: 'swing', right: 'staff', kneels: 1,
    },
});

/**
 * The people of the walk by company: each a cast name and a colourway. `beside` puts the second at
 * the first one's side (and `hands` lets them hold hands); otherwise they follow a few steps behind.
 * In the order they are taken on: a lower tier has the first few.
 */
export const COMPANIES = Object.freeze([
    { who: [['mother', 0], ['girl', 0]], beside: 1, hands: 1 },
    { who: [['monk', 0], ['novice', 0]] },
    { who: [['lady', 0]] },
    { who: [['porter', 0]] },
    { who: [['grandmother', 0]] },
    { who: [['wayfarer', 0]] },
    { who: [['pathfinder', 0]] },
    { who: [['scholar', 0]] },
    { who: [['grandfather', 0]] },
    { who: [['herder', 0]] },
    { who: [['wayfarer', 1], ['lady', 1]], beside: 1 },
    { who: [['novice', 1], ['monk', 1]] },
    { who: [['pathfinder', 1]] },
    { who: [['herder', 1]] },
]);

/** The rows a tier draws: whole companies, up to `count` people. */
export function rowsFor(count) {
    const rows = [];
    COMPANIES.forEach((company, c) => {
        if (rows.length + company.who.length > count) return;
        company.who.forEach(([name, colour], place) => rows.push({
            name, colour, company: c, place,
        }));
    });
    return rows;
}

const ease = (t) => smooth(0, 1, t);
/** Up, held, and down again over 0..1. */
const swell = (t, up = 0.34, down = 0.64) => smooth(0, up, t) * (1 - smooth(down, 1, t));

/**
 * What people do when they stand still. Each writes the pose at `t` (0..1 through it) from where
 * it was when the act began (`was`).
 */
export const ACTS = Object.freeze({
    still() {},
    look(t, pose, was, agent, act) {
        const w = swell(t, 0.2, 0.8);
        pose.lookYaw = act.yaw * w;
        pose.lookPitch = (act.pitch || 0) * w;
    },
    palms(t, pose, was) { pose.palms = lerp(was.palms, 1, ease(t)); pose.lookPitch = lerp(was.lookPitch, -0.14, ease(t)); },
    pray(t, pose, was, agent, act) {
        // Quiet, the head a little bowed; the lips would be moving.
        pose.palms = 1;
        pose.lookPitch = -0.14 - 0.16 * swell(t, 0.15, 0.85) - 0.02 * Math.sin(t * act.dur * 1.3);
    },
    bow(t, pose, was, agent, act) {
        pose.raise = swell(t, 0.2, 0.36);
        pose.bow = (act.deep ?? 0.8) * swell(clamp((t - 0.2) / 0.8, 0, 1), 0.36, 0.6);
    },
    kneel(t, pose, was) { pose.kneel = lerp(was.kneel, 1, t); pose.raise = was.raise * (1 - ease(t)); },
    prostrate(t, pose) {
        // The palms to the brow, then down until the brow is on the floor, and back up.
        pose.kneel = 1;
        pose.palms = 1;
        pose.raise = swell(t, 0.16, 0.34);
        pose.fold = swell(clamp((t - 0.14) / 0.86, 0, 1), 0.36, 0.60);
    },
    rise(t, pose, was) { pose.kneel = was.kneel * (1 - t); },
    lower(t, pose, was) { pose.palms = was.palms * (1 - ease(t)); pose.raise = 0; pose.lookPitch = was.lookPitch * (1 - ease(t)); },
    give(t, pose, was, agent) {
        // Leans in, lays it down, and lets go.
        pose.reach = swell(t, 0.34, 0.66);
        pose.bow = 0.42 * swell(t, 0.4, 0.62);
        pose.lookPitch = -0.3 * swell(t, 0.3, 0.7);
        if (t > 0.5) agent.who.carry = 0;
    },
    greet(t, pose) { pose.bow = 0.22 * swell(t); },
    wave(t, pose) { pose.wave = swell(t, 0.2, 0.8); pose.lookPitch = 0.18 * swell(t, 0.2, 0.8); },
});

/** What leads up to each act, for someone staged in the middle of it. */
const STAGED = Object.freeze({
    still: [['still', 1]],
    pray: [['palms', 1.2], ['pray', 4]],
    raise: [['palms', 1.2], ['bow', 3.5, { deep: 0.85, hold: 0.44 }]],
    bow: [['palms', 1.2], ['bow', 3.5, { deep: 0.85 }]],
    kneeling: [['palms', 1.2], ['kneel', 2.6]],
    kneel: [['palms', 1.2], ['kneel', 2.6], ['pray', 4]],
    floor: [['palms', 1.2], ['kneel', 2.6], ['prostrate', 4.6]],
    give: [['still', 0.6], ['give', 3.4]],
});

const wrap = (a) => a - TAU * Math.round(a / TAU);
const _at = {};
const _bt = {};

/** One of the people: their body, their errand and where they are on it. */
class Agent {
    constructor(row, rig, index) {
        this.row = row;
        this.index = index;
        this.manner = MANNER[row.name];
        this.rig = rig;
        this.body = new Body(rig, { ...this.manner, seed: index * 1.7 });
        this.on = false;
        this.items = [];
        this.pose = freshPose();
        this.was = freshPose();
        this.who = {
            x: 0,
            y: 0,
            z: 0,
            yaw: 0,
            yawTo: 0,
            k: 1,
            grade: 0,
            pace: 0,
            moving: false,
            path: null,
            steps: null,
            p: 0,
            dev: 0,
            pose: this.pose,
            wind: { x: 0, z: 0 },
            hand: null,
            carry: 1,
        };
        this.d = 0;
        this.v = 0;
        this.s = 0;
        this.aside = 0;
        this.slipX = 0;
        this.slipZ = 0;
        this.dir = 1;
        this.glance = {
            at: 0, from: 0, until: 0, yaw: 0, pitch: 0,
        };
        this.mate = null;
    }
}

/** How far behind the first of a company the second walks, where they do not go side by side (metres, at life size). */
const FOLLOW = 2.4;
/** The slowest anyone walks (metres a second, at life size): slower, a foot would hang in the air. */
const SLOW = 0.3;
/** How far off someone coming the other way must be before anyone starts to pass (metres, at life size). */
const CLEAR = 13;
/** How far before its open end a path is carried on (metres), at life size. */
const CARRY_ON = 7;

/** How far to the right of the lane's middle someone walks (metres, at life size): beside the other of two, or a step aside of the one in front. */
function besideOf(a) {
    if (a.company.beside) return a.mate ? 0.31 : -0.24;
    return a.mate ? -0.2 : 0;
}

export class Crowd {
    /**
     * @param walk planWalk()
     * @param rigs Map name → Rig
     * @param options { count: people drawn, busy: how many are out at once, seed }
     */
    constructor(walk, rigs, { count = 12, busy = count, seed = 0x5eed } = {}) {
        this.walk = walk;
        this.seed = seed;
        this.busy = busy;
        this.rows = rowsFor(count);
        this.agents = this.rows.map((row, i) => new Agent(row, rigs.get(row.name), i));
        this.companies = [];
        this.agents.forEach((a) => {
            let c = this.companies.find((q) => q.id === a.row.company);
            if (!c) {
                c = {
                    id: a.row.company, ...COMPANIES[a.row.company], people: [], rest: 0,
                };
                this.companies.push(c);
            }
            c.people.push(a);
            a.company = c;
            a.mate = c.people[0] === a ? null : c.people[0];
        });
        this.shrine = SHRINE_SPOTS.map(() => null);
        this.temple = TEMPLE_SPOTS.map(() => null);
        this.time = 0;
        this.wind = { x: 0, z: 0 };
        this.staged = false;
        this.start();
    }

    /** The first moment: people already here and there along the way. */
    start(turn = 0) {
        this.random = mulberry32((this.seed + turn * 7919) >>> 0);
        this.nextIn = 14;
        this.shrine.fill(null);
        this.temple.fill(null);
        for (const a of this.agents) this.leave(a);
        const { length } = this.walk;
        // Someone is always near at the start: a couple going up, one about to stop at the shrine,
        // one coming home; the others are spread over the way.
        const near = [[17, 1], [-6, 1, 'shrine'], [44, -1], [66, 1], [27, -1], [96, -1]];
        let out = 0;
        this.companies.forEach((c, i) => {
            c.rest = 20 + this.random() * 60;
            if (out + c.people.length > this.busy) return;
            out += c.people.length;
            const [s, dir, stop] = near[(i + turn) % Math.max(near.length, 1)] && i < near.length
                ? near[i] : [lerp(110, length - 12, this.random()), this.random() < 0.55 ? 1 : -1];
            this.send(c, s, dir, stop);
        });
    }

    /** Send a company out from `s`, going up (1) or already on the way home (-1). */
    send(company, s, dir, stop = null) {
        const r = this.random;
        const errand = {
            shrineUp: stop === 'shrine' || r() < 0.5,
            shrineHome: r() < 0.5,
            only: stop === 'visit' || (stop !== 'shrine' && dir > 0 && s < 0 && r() < 0.3),
            round: r() < 0.4,
        };
        if (errand.only) errand.shrineUp = true;
        company.errand = errand;
        company.meet = 0;
        company.people.forEach((a, i) => {
            const back = company.beside ? 0 : i * FOLLOW;
            this.enter(a, s - back * dir, dir);
        });
    }

    enter(a, s, dir) {
        const { walk } = this;
        a.on = true;
        a.placed = false;
        a.items = [];
        a.waits = null;
        a.next = null;
        a.meets = 0;
        a.dir = dir;
        a.s = s;
        a.v = 0;
        a.who.carry = dir > 0 ? 1 : 0;
        a.who.dev = besideOf(a) * walkScale(s);
        a.aside = a.who.dev;
        a.slipX = 0;
        a.slipZ = 0;
        a.who.hand = null;
        a.cheer = null;
        Object.assign(a.pose, freshPose());
        a.body.reset();
        const at = walkAt(walk, s, _at);
        // side (sx, sz) is the right hand of someone going up; ahead is that turned a quarter left.
        a.who.yaw = Math.atan2(dir * at.sz, dir * -at.sx);
        a.glance.at = this.time + 2 + this.random() * 6;
        if (dir > 0) this.goUp(a, s);
        else this.goHome(a, s);
        a.v = a.manner.speed;
    }

    leave(a) {
        a.on = false;
        a.who.moving = false;
        a.items = [];
        a.act = null;
        this.free(a);
    }

    free(a) {
        for (const list of [this.shrine, this.temple]) list.forEach((who, i) => { if (who === a) list[i] = null; });
    }

    /** Whether there is a place for the whole company (once the first has theirs, the second may have one). */
    roomFor(a, list) {
        const open = list.filter((who) => who === null).length;
        return a.mate ? list.includes(a.mate) && open > 0 : open >= a.company.people.length;
    }

    take(a, list, among) {
        const open = among.filter((i) => list[i] === null);
        if (!open.length) return -1;
        // Beside the mate if there is room.
        const i = open[a.mate ? 0 : Math.floor(this.random() * open.length)];
        list[i] = a;
        return i;
    }

    // ── Errands: each leg is made when the last one is done ───────────────────────

    /** Up the walk from s: to the shrine first, or on toward the temple. */
    goUp(a, s) {
        const { walk } = this;
        const path = new Path();
        a.dir = 1;
        const gate = shrineGate(walk, 1, false);
        if (a.company.errand.shrineUp && s < gate - 4.2 && this.roomFor(a, this.shrine)) {
            const i = this.take(a, this.shrine, [0, 1]);
            if (i >= 0) {
                alongWalk(walk, path, s, gate - 3.2);
                this.follow(a, path, () => this.crossTo(a, path, {
                    near: gate - 3.2,
                    gate,
                    line: 1.25,
                    place: () => i,
                    route: (way) => toShrine(walk, way, i, 1),
                    arrive: () => this.atShrine(a, i, 1),
                }));
                return;
            }
        }
        this.upFrom(a, path, s);
    }

    upFrom(a, path, s) {
        const { walk } = this;
        const near = walk.length - 12;
        alongWalk(walk, path, s, near);
        this.follow(a, path, () => this.crossTo(a, path, {
            near,
            gate: walk.length,
            line: 2.6,
            place: () => this.place(a),
            route: (way, i) => toTemple(walk, way, i),
            arrive: (i) => this.atTemple(a, i),
        }));
    }

    /**
     * The last of the way to a place of prayer, off the walk at `gate`, for someone whose path runs
     * to `near` so far. If a place is free and nobody comes across the way there they go straight
     * to it; or else they stop where the walk is left, one behind the other (`line` metres), and
     * let the others by first.
     */
    crossTo(a, path, {
        near, gate, line, place, route, arrive,
    }) {
        const { walk } = this;
        let i = place();
        if (i >= 0 && this.clear(a, route(new Path(), i).finish(), (path.length + gate - near - a.d) / Math.max(0.3, a.v))) {
            alongWalk(walk, path, near, gate);
            route(path, i);
            a.then = () => arrive(i);
            return;
        }
        const stop = gate - 0.4 * line - line * this.agents.filter((b) => b.on && b.waits === gate).length;
        a.waits = gate;
        alongWalk(walk, path, near, stop);
        let way = null;
        this.once(a, () => {
            if (i < 0) i = place();
            if (i < 0) return false;
            way ||= route(alongWalk(walk, new Path(), stop, gate), i).finish();
            return this.clear(a, way);
        }, () => {
            a.waits = null;
            if (i < 0) {
                // Nobody made room in all that time: they bow from where they are, and turn back.
                a.items.push({ name: 'palms', dur: 1 }, { name: 'bow', dur: 3, deep: 0.7 }, { name: 'lower', dur: 1 });
                a.then = () => this.goHome(a, stop);
                return;
            }
            this.follow(a, way);
            a.then = () => arrive(i);
        }, 60);
    }

    /** A place at the temple: where they like to pray, or any that is left (-1: none). */
    place(a) {
        for (const spots of [a.company.errand.round ? [4, 3] : [], a.manner.kneels ? [0, 1, 2, 3, 4] : [3, 4, 5, 6], [5, 6, 3, 4, 0, 1, 2]]) {
            const i = this.take(a, this.temple, spots);
            if (i >= 0) return i;
        }
        return -1;
    }

    /** Home down the walk from s, perhaps by the shrine. */
    goHome(a, s, path = new Path()) {
        const { walk } = this;
        a.dir = -1;
        const gate = shrineGate(walk, -1, false);
        if (a.company.errand.shrineHome && s > gate + 24) {
            alongWalk(walk, path, s, gate + 12);
            this.follow(a, path, () => {
                const i = this.roomFor(a, this.shrine) ? this.take(a, this.shrine, [1, 0]) : -1;
                if (i < 0) {
                    this.out(a, path, gate + 12);
                    return;
                }
                alongWalk(walk, path, gate + 12, gate);
                toShrine(walk, path, i, -1);
                a.then = () => this.atShrine(a, i, -1);
            });
            return;
        }
        this.out(a, path, s);
        this.follow(a, path);
    }

    /** The last of the way, down under the eye and out of sight. */
    out(a, path, s) {
        alongWalk(this.walk, path, s, this.walk.start + 1);
        a.then = () => {
            this.leave(a);
            a.company.rest = 12 + this.random() * 50;
        };
    }

    atShrine(a, i, dir) {
        const { walk } = this;
        const face = Math.atan2(walk.shrine.ox, walk.shrine.oz);
        this.worship(a, face, dir > 0 && a.who.carry > 0 && this.random() < 0.3, 0.8);
        this.meet(a);
        a.then = () => {
            const on = dir > 0 && !a.company.errand.only ? 1 : -1;
            const path = new Path();
            fromShrine(walk, path, i, on);
            const s = shrineGate(walk, on, true);
            const go = () => {
                this.free(a);
                if (on > 0) this.upFrom(a, path, s);
                else {
                    this.out(a, path, s);
                    this.follow(a, path);
                }
            };
            // Out onto the walk once those going by have gone by.
            path.finish();
            this.once(a, () => this.clear(a, path, 1.6), () => {
                this.turnTo(a, path);
                a.then = go;
            });
        };
    }

    /** Someone stands where they are until `ready` (or they lose patience), and then does `go`. */
    once(a, ready, go, patience = 26) {
        let waits = 0;
        const wait = () => {
            waits++;
            if (waits > patience || ready()) {
                go();
                return;
            }
            a.items.push({ name: 'still', dur: 0.6 });
            a.then = wait;
        };
        a.then = wait;
    }

    atTemple(a, i) {
        const { walk } = this;
        const face = walk.temple.yaw + Math.PI;
        this.worship(a, face, a.who.carry > 0, 1.25);
        // Round the pavilion, back to the place they left or to one across the steps that is free.
        const to = i === 3 ? 3 : [3, 5].find((n) => this.temple[n] === null);
        const round = a.company.errand.round && (i === 3 || i === 4) && to !== undefined;
        if (round) this.temple[to] = a;
        const down = (from) => {
            this.meet(a);
            a.then = () => {
                const path = new Path();
                fromTemple(walk, path, from).finish();
                this.once(a, () => this.clear(a, path, 1.6), () => {
                    this.turnTo(a, path);
                    a.then = () => {
                        this.free(a);
                        this.goHome(a, walk.length, path);
                    };
                });
            };
        };
        if (!round) {
            down(i);
            return;
        }
        a.then = () => {
            const path = new Path();
            roundTemple(walk, path, TEMPLE_SPOTS[i], TEMPLE_SPOTS[to]).finish();
            this.once(a, () => this.clear(a, path, 1.6), () => {
                this.turnTo(a, path);
                a.then = () => {
                    this.follow(a, path);
                    a.then = () => {
                        a.items.push({ name: 'turn', yaw: face }, { name: 'palms', dur: 1 }, { name: 'bow', dur: 3, deep: 0.7 }, { name: 'lower', dur: 1 });
                        down(to);
                    };
                };
            });
        };
    }

    /** Someone's prayers, facing `face`; `gives` lays down what they brought. */
    worship(a, face, wants, long) {
        const r = this.random;
        const { items, manner } = a;
        const brings = a.rig.uses.has('propB') && a.who.carry > 0;
        const gives = wants && brings;
        const say = (name, dur, more) => items.push({ name, dur, ...more });
        items.push({ name: 'turn', yaw: face });
        say('still', 0.5 + r() * 0.8);
        if (gives) {
            say('give', 3.4);
            say('still', 0.4 + r() * 0.5);
        }
        say('palms', 1.1 + r() * 0.3);
        const deep = manner.stoop > 0.15 ? 0.52 : 0.85;
        // Who keeps what they carry for the temple prays standing.
        if (manner.kneels && (gives || !brings) && r() < 0.82) {
            say('bow', 3.2, { deep: 0.6 });
            say('kneel', 2.5 + r() * 0.4);
            say('pray', (3 + r() * 5) * long);
            const times = manner.lively ? 1 : manner.kneels;
            // With a hand on a staff or a parasol one prays kneeling, without going to the floor.
            if (!a.body.busy(1)) for (let n = 0; n < times; n++) say('prostrate', 4.4 + r() * 0.6);
            say('pray', (3 + r() * 4) * long);
            say('rise', 2.6);
        } else {
            say('pray', (3 + r() * 4) * long);
            const times = manner.lively ? 1 : 3;
            for (let n = 0; n < times; n++) say('bow', 3.5 + r() * 0.5, { deep });
            say('pray', (2 + r() * 4) * long);
        }
        say('bow', 3, { deep: deep * 0.6 });
        say('lower', 1.2);
        if (r() < 0.5) say('look', 3 + r() * 3, { yaw: (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.5), pitch: 0.08 });
    }

    /** Wait here until the others of the company are done too. */
    meet(a) {
        if (a.company.people.length > 1) {
            a.meets += 1;
            a.items.push({ name: 'meet', n: a.meets, dur: 40 });
        }
    }

    turnTo(a, path) {
        a.next = path; // (the others see them turn, and which way they will go)
        a.items.push({ name: 'turn', yaw: Math.atan2(path.hx[0], path.hz[0]) });
    }

    /** Set out along a path; `more` carries it on before its end is reached. */
    follow(a, path, more = null) {
        path.finish();
        // (Someone who stops with a hand still up lets it down first.)
        a.pose.wave = 0;
        a.next = null;
        a.path = path;
        a.d = 0;
        a.more = more;
        a.steps = this.steps(a, path);
        const { who } = a;
        who.path = path;
        who.steps = a.steps;
        who.p = a.steps.phase(0);
        who.moving = true;
        if (!a.placed) {
            // Just come in: they are where the path begins.
            path.at(0, _at);
            Object.assign(who, {
                x: _at.x - _at.hz * who.dev, y: a.steps.Y[0], z: _at.z + _at.hx * who.dev, k: _at.k, grade: 0, pace: 1,
            });
            a.placed = true;
            return;
        }
        // From where they stand: so much beside the new way, and what is left before or behind.
        path.at(0, _at);
        const dx = who.x - _at.x;
        const dz = who.z - _at.z;
        who.dev = clamp(dz * _at.hx - dx * _at.hz, -0.5 * _at.k, 0.5 * _at.k);
        a.aside = who.dev;
        a.slipX = dx + _at.hz * who.dev;
        a.slipZ = dz - _at.hx * who.dev;
    }

    steps(a, path) {
        return planSteps(path, { step: a.manner.step * a.rig.height, foot: a.rig.foot });
    }

    // ── Every tick ────────────────────────────────────────────────────────────────

    /** Move everyone on by dt seconds (no bodies: `solve` does those). */
    update(dt) {
        this.time += dt;
        for (const a of this.agents) if (a.on) this.advance(a, dt);
        if (!this.staged) this.invite(dt);
    }

    /** New people come up as others go home. */
    invite(dt) {
        this.nextIn -= dt;
        for (const c of this.companies) if (!c.people.some((a) => a.on)) c.rest -= dt;
        // The near stretch is never left empty for long: with everyone far up (or all but gone home),
        // someone comes just to the shrine, and not the slowest of them.
        const empty = this.agents.reduce((n, a) => n + (a.on && a.s < 60 && (a.dir > 0 || a.s > 9) ? 1 : 0), 0) < 2;
        if (empty) this.nextIn = Math.min(this.nextIn, 2.5);
        if (this.nextIn > 0) return;
        const out = this.agents.reduce((n, a) => n + (a.on ? 1 : 0), 0);
        const most = empty ? this.agents.length : this.busy;
        const ready = this.companies.filter((c) => c.rest <= (empty ? 25 : 0) && !c.people.some((a) => a.on) && out + c.people.length <= most);
        const start = this.walk.start + 3;
        const clear = this.agents.every((a) => !a.on || a.dir < 0 || a.s > start + 7);
        if (ready.length && clear) {
            // The one that has rested longest.
            const pace = (c) => Math.min(0.8, ...c.people.map((a) => a.manner.speed));
            ready.sort((p, q) => (empty ? pace(q) - pace(p) : 0) || p.rest - q.rest);
            this.send(ready[0], start, 1, out + ready[0].people.length > this.busy ? 'visit' : null);
            this.nextIn = 9 + this.random() * 16;
        } else this.nextIn = 2.5;
    }

    advance(a, dt) {
        const { who } = a;
        if (who.moving) this.stride(a, dt);
        else this.perform(a, dt);
        this.glances(a, dt);
        who.wind.x = this.wind.x;
        who.wind.z = this.wind.z;
    }

    perform(a, dt) {
        const { who, pose, was } = a;
        a.v = 0;
        who.pace = Math.max(0, who.pace - dt * 3.2);

        const act = a.items[0];
        if (!act) {
            const { then } = a;
            a.then = null;
            if (then) then();
            return;
        }
        if (!act.on) {
            act.on = true;
            act.t = 0;
            Object.assign(was, pose);
            if (act.name === 'turn') {
                act.from = who.yaw;
                act.by = wrap(act.yaw - who.yaw);
                act.dur = 0.35 + Math.abs(act.by) / (1.45 + 0.35 * (a.manner.lively || 0) - (a.manner.stoop > 0.15 ? 0.45 : 0));
            }
        }
        act.t += dt;
        if (act.hold !== undefined) act.t = Math.min(act.t, act.hold * act.dur);
        const t = clamp(act.t / act.dur, 0, 1);
        if (act.name === 'turn') {
            who.yawTo = act.yaw;
            who.yaw = act.from + act.by * smooth(0, 1, t);
            // The head goes first.
            pose.lookYaw = clamp(act.by * (smooth(0, 0.3, t) - smooth(0.1, 1, t)), -0.9, 0.9);
        } else if (act.name === 'meet') {
            a.company.met = a.company.met || {};
            a.atMeet = act.n;
            if (a.company.people.every((q) => !q.on || (q.atMeet || 0) >= act.n) || act.t > act.dur) act.t = act.dur;
        } else {
            ACTS[act.name](t, pose, was, a, act);
        }
        if (act.t >= act.dur) {
            if (act.name === 'turn') who.yaw = act.yaw;
            a.items.shift();
        }
    }

    stride(a, dt) {
        const { who, path, manner } = a;
        a.atMeet = a.meets;
        const at = path.at(a.d, _at);
        const { k } = at;
        a.s = Number.isFinite(at.s) ? at.s : a.s;
        a.onWalk = Number.isFinite(at.s);
        // Short steps on narrow treads, and a slope, slow a person down.
        const step = a.steps.length(who.p) / (manner.step * a.rig.height * k);
        let want = manner.speed * k * clamp(step, 0.45, 1.05) ** 0.75 * (1 - 0.25 * Math.max(0, who.grade));
        // Company keeps together.
        if (a.mate && a.mate.on && a.mate.who.moving && a.mate.dir === a.dir && a.onWalk && a.mate.onWalk) {
            // (Side by side; one behind the other while they pass someone.)
            const file = Math.min(who.dev, a.mate.who.dev) < -0.5 * k ? 1.2 * k : 0;
            const gap = (a.mate.s - a.s) * a.dir - (a.company.beside ? file : FOLLOW * k);
            want = Math.max(0.5 * manner.speed * k, a.mate.v + clamp(gap * 0.9, -0.5 * k, 0.45 * k));
        }
        // Beside one's company, or a step aside of the one in front.
        const line = a.onWalk ? besideOf(a) * k : 0;
        const room = this.makeRoom(a, at, line);
        want = Math.min(want, room.cap);
        // Round a bend, easier.
        const { hx, hz } = path.at(Math.min(path.length, a.d + 0.7 * k), _bt);
        want *= 1 - 0.45 * smooth(0.04, 0.8, 1 - (hx * at.hx + hz * at.hz));
        // Easing up to a stop.
        const left = path.length - a.d;
        if (!a.more) want = Math.min(want, Math.sqrt(2 * 0.42 * k * left) + 0.05 * k);
        const push = 0.75 * k;
        a.v += clamp(want - a.v, -push * 1.8 * dt, push * dt);
        a.v = Math.max(a.v, 0.04 * k);
        a.d = Math.min(path.length, a.d + a.v * dt);
        const side = a.more ? 1 : clamp((left - 0.4 * k) / (2.4 * k), 0, 1);
        // (Eased twice: a step aside begins as gently as it ends.)
        a.aside += (room.dev * side - a.aside) * (1 - Math.exp(-dt * 3.2));
        // No faster sideways than the feet can take it as they walk.
        const drift = clamp((a.aside - who.dev) * (1 - Math.exp(-dt * 1.7)), -0.36 * a.v * dt, 0.36 * a.v * dt);
        who.dev += drift;

        path.at(a.d, at);
        who.p = a.steps.phase(a.d);
        who.k = at.k;
        const slip = Math.exp(-dt * 2.2);
        a.slipX *= slip;
        a.slipZ *= slip;
        who.x = at.x - at.hz * who.dev + a.slipX;
        who.z = at.z + at.hx * who.dev + a.slipZ;
        const n = Math.max(0, Math.floor(who.p));
        const { Y } = a.steps;
        const last = Y.length - 1;
        // Climbing, the body rises over the foot that has landed; going down, it is let down onto it.
        const from = Y[Math.min(n + 1, last)];
        const to = Y[Math.min(n + 2, last)];
        const over = who.p < 0 ? 0 : who.p - n;
        who.y = lerp(from, to, to > from ? smooth(0.22, 1, over) : smooth(0, 0.7, over));
        const span = 0.7 * k;
        const ahead = path.at(Math.min(path.length, a.d + span), _bt).y;
        const behind = path.at(Math.max(0, a.d - span), _bt).y;
        const grade = clamp((ahead - behind) / (2 * span), -0.7, 0.7);
        who.grade += (grade - who.grade) * (1 - Math.exp(-dt * 3));
        const yaw = Math.atan2(at.hx, at.hz) - 0.8 * Math.atan2(drift, a.v * dt);
        who.yaw += wrap(yaw - who.yaw) * (1 - Math.exp(-dt * 6));
        who.yawTo = yaw;
        const pace = a.v / (manner.speed * k);
        who.pace += (pace - who.pace) * (1 - Math.exp(-dt * 5));

        if (a.more && left < CARRY_ON * k) {
            const { more } = a;
            a.more = null;
            more();
            path.finish();
            a.steps = this.steps(a, path);
            who.steps = a.steps;
        }
        if (a.d >= path.length - 1e-4) {
            who.moving = false;
            who.yaw = yaw;
            const { then } = a;
            a.then = null;
            if (then) then();
        }
    }

    /**
     * The manners of a narrow walk: `dev`, how far right of their own line someone keeps (they
     * would like `line`), and `cap`, how fast they may go. Everyone keeps right. A slower one is
     * passed on the inside, once nobody is coming, and not cut off after; until then one waits
     * behind them. (Whoever crosses the walk has looked first: `clear`.)
     */
    makeRoom(a, at, line) {
        const out = this._room || (this._room = { dev: 0, cap: Infinity });
        out.cap = Infinity;
        const { k } = at;
        const { who } = a;
        let lo = -Infinity;
        let hi = Infinity;
        let beside = Infinity;
        let mateLo = -Infinity;
        let fall = null;
        let coming = false;
        let slow = null;
        let slowAt = Infinity;
        for (const b of this.agents) {
            if (b === a || !b.on) continue;
            const mate = b.company === a.company;
            const dx = b.who.x - who.x;
            const dz = b.who.z - who.z;
            const ahead = dx * at.hx + dz * at.hz;
            if (ahead < -2 * k || ahead > CLEAR * k) continue;
            const right = -dx * at.hz + dz * at.hx + who.dev; // where they are from this one's own line
            const gap = (mate ? 0.52 : 0.8 + (a.manner.wide || 0) + (b.manner.wide || 0)) * k;
            const near = Math.min(1 - smooth(1.5 * k, 4.6 * k, ahead), smooth(-1.9 * k, -0.9 * k, ahead));
            const facing = b.who.moving ? Math.cos(b.who.yaw - who.yaw) : 0;
            if (facing > 0.3 && Math.abs(ahead) < 0.9 * k) {
                // Side by side: the one on the left keeps left, the one on the right keeps right,
                // and of two in the same place one falls behind.
                const over = right - who.dev;
                if (over > 0) {
                    beside = Math.min(beside, lerp(line, right - gap, near));
                    hi = Math.min(hi, beside);
                } else {
                    if (right + gap > line) lo = Math.max(lo, lerp(line, right + gap, near));
                    if (mate) mateLo = lo;
                    else coming = true;
                }
                const second = Math.abs(ahead) < 0.08 * k ? a.index > b.index : ahead > 0;
                if (mate) {
                    // The second of two goes on the first one's right; to change sides, they fall behind.
                    if (a.mate && (Math.abs(over) < 0.4 * k || (a.company.beside && over > 0))) fall = b;
                } else if (second && Math.abs(over) < 0.55 * k) fall = b;
            } else if (facing > 0.3) {
                if (mate) continue;
                if (right < line - 0.25 * k && b.who.dev < -0.3 * k) {
                    // They are passing: a little room for them, and nobody goes three abreast.
                    if (right + gap > line) lo = Math.max(lo, lerp(line, right + gap, near));
                    if (ahead < 2.6 * k) coming = true;
                } else if (ahead > 0 ? a.manner.speed * k > b.v + 0.06 * k : who.dev < right - 0.3 * k) {
                    hi = Math.min(hi, lerp(line, Math.min(line, right - gap), near));
                    if (ahead > 0 && ahead < slowAt) {
                        slow = b;
                        slowAt = ahead;
                    }
                }
            } else if (b.who.moving) {
                if (ahead > 0 && b.onWalk && !mate) coming = true;
                const soon = Math.min(1 - smooth(3 * k, 8 * k, ahead), smooth(-1.6 * k, -0.6 * k, ahead));
                if (right + gap > line) lo = Math.max(lo, lerp(line, right + gap, soon));
            } else if (Math.abs(right - line) < gap) {
                if (right < line) lo = Math.max(lo, lerp(line, right + gap, near));
                else hi = Math.min(hi, lerp(line, right - gap, near));
            }
        }
        // Nor does anyone pass where the walk ends.
        if (a.onWalk && a.dir > 0 && this.walk.length - a.s < 17 * k) coming = true;
        if (slow && coming && who.dev > -0.35 * k) {
            hi = beside;
            out.cap = Math.min(out.cap, Math.max(SLOW * k, slow.v + 0.7 * (slowAt - 1.7 * k)));
        } else if (slow && slowAt < 1.9 * k && slow.who.dev - who.dev < 0.45 * k) {
            // Not aside yet: no closer.
            out.cap = Math.min(out.cap, Math.max(SLOW * k, slow.v + 0.7 * (slowAt - 1.4 * k)));
        }
        if (a.mate && hi < mateLo) {
            // Aside for someone, but not through the one at their side.
            hi = mateLo;
            fall = a.mate;
        }
        if (fall) out.cap = Math.min(out.cap, Math.max(SLOW * k, 0.6 * fall.v));
        out.dev = clamp(lo > hi ? (lo + hi) / 2 : clamp(line, lo, hi), (a.onWalk ? -1.3 : -0.5) * k, (a.onWalk ? 0.42 : 0.3) * k);
        return out;
    }

    /**
     * Whether nobody's way meets someone's along `path` if they set out on it `soon` seconds from
     * now: both are followed ahead in time (the first ten seconds of it), and the others are given
     * a second either way.
     */
    clear(a, path, soon = 0.3) {
        const { k } = a.who;
        const v = 0.85 * a.manner.speed * k;
        const others = this.agents.filter((b) => b.on && b !== a && (b.who.moving || b.next));
        for (let t = 0; t < 10; t += 0.5) {
            // (And whoever is close behind where it ends.)
            if (v * (t - 2) > path.length) break;
            path.at(Math.min(v * t, path.length), _at);
            for (const b of others) {
                const mate = b.company === a.company;
                const reach = (mate ? 0.55 : 0.95) * k;
                const way = b.who.moving ? b.path : b.next;
                const from = b.who.moving ? b.d : 0;
                const pace = b.who.moving ? Math.max(b.v, (b.d < 2 * k ? 0.85 : 0.5) * b.manner.speed * k) : 0.85 * b.manner.speed * k;
                const late = b.who.moving ? 0 : 1;
                for (let off = mate ? -0.5 : -1; off <= (mate ? 0.5 : 1); off += 0.5) {
                    const at = from + pace * Math.max(0, soon + t + off - late);
                    if (b.who.moving && b.more && at > way.length) {
                        // Their path is not laid to its end yet: they will come on along the walk.
                        const s = clamp(way.s[way.s.length - 1] + b.dir * (at - way.length), 0, this.walk.length);
                        walkAt(this.walk, s, _bt);
                        const lane = b.dir * WALK.lane * walkScale(s);
                        _bt.x += _bt.sx * lane;
                        _bt.z += _bt.sz * lane;
                    } else way.at(clamp(at, 0, way.length), _bt);
                    if (Math.hypot(_bt.x - _at.x, _bt.z - _at.z) < reach) return false;
                }
            }
        }
        return true;
    }

    /** Looking about: the view, the temple ahead, whoever comes by. */
    glances(a) {
        const { glance, pose, who } = a;
        const { time } = this;
        if (!who.moving) return;
        if (time > glance.at) {
            const r = this.random;
            glance.from = time;
            glance.until = time + 1.2 + r() * 2.2;
            glance.at = glance.until + (a.manner.lively ? 1.5 : 4) + r() * (a.manner.lively ? 4 : 11);
            // Someone near is worth a look; otherwise the land (it lies all round) or the way up.
            let seen = null;
            for (const b of this.agents) {
                if (b === a || !b.on) continue;
                const dx = b.who.x - who.x;
                const dz = b.who.z - who.z;
                const d = Math.hypot(dx, dz);
                if (d < 7 * who.k && dx * Math.sin(who.yaw) + dz * Math.cos(who.yaw) > 0) seen = b;
            }
            if (seen && r() < 0.75) {
                glance.yaw = wrap(Math.atan2(seen.who.x - who.x, seen.who.z - who.z) - who.yaw);
                glance.pitch = seen.rig.height > a.rig.height * 1.2 ? 0.25 : -0.02;
                glance.nod = 1;
            } else {
                glance.yaw = (r() < 0.5 ? -1 : 1) * (0.3 + r() * 0.75);
                glance.pitch = r() * 0.24 - 0.06;
                glance.nod = 0;
            }
        }
        const looking = time < glance.until && !(time < glance.from);
        if (a.cheer) {
            const t = (time - a.cheer.at) / a.cheer.dur;
            pose.wave = t > 0 && t < 1 ? swell(t, 0.22, 0.76) : 0;
            if (t >= 1) a.cheer = null;
        }
        pose.lookYaw = looking ? clamp(glance.yaw, -1.15, 1.15) : 0;
        const down = who.grade < -0.12 ? -0.16 : 0;
        pose.lookPitch = looking ? glance.pitch : down + 0.12 * Math.max(0, who.grade);
    }

    /**
     * Something happened over the valley, at (x, z): people on the walk look that way for `long`
     * seconds, one after another, and with `wave` whoever has a hand free may lift it.
     */
    notice(x, z, pitch = 0.2, { long = 2.6, wave = 0 } = {}) {
        // (Its own draws: what play does must not change who comes up the walk after.)
        const r = mulberry32((Math.floor(this.time * 60) ^ 0x2f1d) >>> 0);
        for (const a of this.agents) {
            const { glance, who } = a;
            const late = r() * 0.7;
            const more = r();
            const raise = r() < wave;
            if (!a.on || !who.moving || more > 0.85) continue;
            glance.yaw = wrap(Math.atan2(x - who.x, z - who.z) - who.yaw);
            glance.pitch = pitch;
            glance.nod = 0;
            glance.from = this.time + late;
            glance.until = glance.from + long * (0.8 + 0.5 * more);
            glance.at = glance.until + 3 + 6 * more;
            const held = who.hand && who.hand.side === 0 && who.hand.w > 0.05;
            const mode = (who.carry <= 0 && a.manner.homeLeft) || a.manner.left;
            if (raise && mode === 'swing' && !held && Math.abs(glance.yaw) < 1.9) a.cheer = { at: glance.from + 0.3, dur: 2.2 + more };
        }
    }

    /** Hand in hand, where two walk side by side. */
    hands() {
        for (const c of this.companies) {
            if (!c.hands || c.people.length < 2) continue;
            const [a, b] = c.people;
            const dx = (b.who.x - a.who.x) / a.who.k;
            const dz = (b.who.z - a.who.z) / a.who.k;
            // The child is at her right side (not behind her, nor across).
            const right = dz * Math.sin(a.who.yaw) - dx * Math.cos(a.who.yaw);
            const both = a.on && b.on && a.who.moving && b.who.moving && a.onWalk && b.onWalk
                && Math.hypot(dx, dz) < 0.85 && right > 0.3;
            c.hold = clamp((c.hold || 0) + (both ? 0.02 : -0.05), 0, 1);
            const w = smooth(0, 1, c.hold);
            if (w <= 0) {
                a.who.hand = null;
                b.who.hand = null;
                continue;
            }
            // She holds the child's left hand in her right, at the child's shoulder height or so.
            const { k } = a.who;
            const x = (a.who.x + b.who.x) / 2;
            const z = (a.who.z + b.who.z) / 2;
            const y = (a.who.y + b.who.y) / 2 + (b.rig.height * 0.60 + 0.012 * Math.sin(TAU * a.who.p)) * k;
            const f = 0.03 * k;
            const sx = Math.sin(a.who.yaw) * f;
            const sz = Math.cos(a.who.yaw) * f;
            a.who.hand = {
                side: 1, x: x + sx, y: y + 0.075 * k, z: z + sz, w,
            };
            b.who.hand = {
                side: 0, x: x + sx, y: y + 0.03 * k, z: z + sz, w,
            };
        }
    }

    /** Solve the bodies of those that are out (`which`, or all). */
    solve(dt, which = null) {
        this.hands();
        for (const a of this.agents) if (a.on && (!which || which(a))) a.body.solve(dt, a.who);
    }

    /** The people as they are at `time`: from the start of those five minutes, stepped on. */
    seek(time, options) {
        drainSteps(this.seekSteps(time, options));
        return this;
    }

    /** The same as steps (a world's build breathes between them). */
    * seekSteps(time, { span = 300, step = 0.1 } = {}) {
        const turn = Math.floor(Math.max(0, time) / span);
        this.staged = false;
        this.time = turn * span;
        this.start(turn);
        const left = time - this.time;
        const n = Math.ceil(left / step);
        for (let i = 0; i < n; i++) {
            this.update(left / n);
            if (i % 2000 === 1999) yield 'walk';
        }
        yield* this.settle();
    }

    /** Let the cloth and the hands come to where they belong. */
    * settle() {
        for (const a of this.agents) a.body.reset();
        for (let i = 0; i < 24; i++) {
            this.update(1 / 30);
            this.solve(1 / 30);
            if (i % 5 === 4) yield 'settle';
        }
    }

    /**
     * Set the walk up by hand (a capture, a test): each of `people` is { who, colour, s, dir }, a
     * walker at `s` going up (1) or home (-1), or { who, colour, shrine | temple: spot, act, hold }:
     * someone at that place of prayer, in that act (STAGED), held at a share of it.
     */
    stage(people) {
        this.staged = true;
        for (const a of this.agents) this.leave(a);
        this.shrine.fill(null);
        this.temple.fill(null);
        const { walk } = this;
        for (const it of people) {
            const a = this.agents.find((q) => q.row.name === it.who && q.row.colour === (it.colour || 0) && !q.on);
            if (!a) continue;
            const dir = it.dir || 1;
            a.company.errand = {
                shrineUp: false, shrineHome: false, only: false, round: false,
            };
            this.enter(a, it.s ?? 6, dir);
            const spot = it.shrine ?? it.temple;
            if (spot === undefined) continue;
            const path = new Path();
            const list = it.shrine === undefined ? this.temple : this.shrine;
            list[spot] = a;
            if (it.shrine === undefined) {
                alongWalk(walk, path, walk.length - 2, walk.length);
                toTemple(walk, path, spot);
            } else toShrine(walk, path, spot, dir);
            this.follow(a, path);
            a.d = Math.max(0, path.length - 0.6);
            a.v = 0.3;
            a.then = () => {
                const face = it.shrine === undefined ? walk.temple.yaw + Math.PI : Math.atan2(walk.shrine.ox, walk.shrine.oz);
                a.items.push({ name: 'turn', yaw: face });
                for (const [name, dur, more] of STAGED[it.act] || []) a.items.push({ name, dur, ...more });
                const last = a.items[a.items.length - 1];
                last.hold = it.hold ?? 1;
            };
        }
        drainSteps(this.settle());
        // On to the act asked for (it is held there).
        for (let i = 0; i < 1500; i++) {
            this.update(1 / 60);
            this.solve(1 / 60);
            if (this.agents.every((a) => !a.on || !people.some((it) => it.who === a.row.name && it.act) || (a.items[0]?.hold !== undefined && a.items[0].t >= a.items[0].hold * a.items[0].dur - 0.02))) break;
        }
    }
}

export { WALK };
