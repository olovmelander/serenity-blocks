/**
 * Sakura Twilight — turning the director's emitters into things that happen.
 *
 * The world uses perform() to place the selected cue beside the measured
 * board, including its second beat where applicable. Ripple brightness
 * falls with the energy left by previous waves. A live cue never feeds the
 * raw emitters into the petal simulation: it throws a small flight of petals
 * of its own (SAKURA_FLIGHTS), and only while it holds the stage.
 *
 * The lower-level emitter and field controls are still available to the
 * standalone simulation. Both paths use the same camera and surface tests.
 */
import * as THREE from 'three/webgpu';
import { SAKURA_STAGE_DEPTH } from './sakura-stage.js';

const REFERENCE_PETALS = 6000;
const CLEAR_WINDOW = 0.5;
const SHOWER_WINDOW = 1.6;
/** Wind fronts the light rig can bend the garden under at once (SakuraReactions' slots). */
const FRONTS = 3;
/** The pool the flights below are counted for (High's); the other tiers throw in proportion. */
const FLIGHT_PETALS = 2200;
/** The petals lately thrown that halve the next flight, and how long they count (seconds). */
const FLIGHT_CROWD = 90;
const FLIGHT_MEMORY = 2.6;

const flight = (petals, seconds, speed, from = 'side', spread = 0.08) => Object.freeze({
    petals, seconds, speed, from, spread,
});

/**
 * The petals each cue sends flying: how many, over how many seconds (0: at once), how fast they
 * leave (m/s), where from and how far up and down the card from the event's row (0..1).
 *   side    out past the card's edge on the event's side
 *   both    past both edges by turns
 *   curl    wound up off the grass round the twist's helix
 *   garden  past both edges, and every third let go by the cherries in view
 * An accent beside the cue's own effect, never a second one. Game over has none: the air is still.
 */
export const SAKURA_FLIGHTS = Object.freeze({
    lock: flight(7, 0, 3.2),
    drop: flight(16, 0, 4.6, 'side', 0.12),
    skip: flight(6, 0, 3.6),
    clear: flight(26, 0.3, 5.2, 'both', 0.05),
    double: flight(36, 0.5, 5.6, 'both', 0.08),
    triple: flight(48, 0.8, 5.8, 'both', 0.14),
    quad: flight(84, 1, 5.4, 'garden', 0.4),
    turn: flight(14, 0.24, 2.6, 'curl'),
    spin: flight(38, 0.7, 3.4, 'curl'),
    combo: flight(34, 0.9, 4.4, 'both', 0.3),
    streak: flight(30, 1.2, 4.2, 'garden', 0.3),
    b2b: flight(44, 0.7, 6, 'both', 0.35),
    level: flight(40, 2, 3.8, 'garden', 0.35),
    perfect: flight(120, 2.4, 6, 'garden', 0.45),
    fever: flight(30, 0.9, 5, 'both', 0.35),
});

export class SakuraPetalDirector {
    /**
     * `effects` are the garden's one-shot hooks, each optional:
     *   ring(x, z, strength), flash(x, y, z, strength), star(strength),
     *   floatLantern(x, z, vx, vz, power), skyLantern(x, y, z, delay),
     *   splash(x, z, strength), helix(x, y, z, side, strength, height), gate(strength),
     *   spirit(strength)
     */
    constructor({
        stage, sim, tier, rng = Math.random, crownPoints = null, surface = () => 0, effects = {},
    }) {
        this.stage = stage;
        this.sim = sim;
        this.rng = rng;
        this.surface = surface;
        this.effects = effects;
        this.tier = tier;
        this.scale = Math.max(0.2, tier.petals / REFERENCE_PETALS);
        // Crowns close enough to the board for their falling petals to be seen.
        this.shedPoints = [];
        if (crownPoints) {
            for (let i = 0; i < crownPoints.length; i += 4) {
                if (Math.abs(crownPoints[i]) < 30 && crownPoints[i + 2] > -40) {
                    this.shedPoints.push(crownPoints[i], crownPoints[i + 1], crownPoints[i + 2]);
                }
            }
        }
        this.fields = [];
        this.serials = new Map();
        this.emitted = new Map();
        this.vortexFeed = 0;
        this.point = new THREE.Vector3();
        this.foot = new THREE.Vector3();
        this.front = {
            x: 0, width: 9, strength: 0, direction: 1,
        };
        /** Every front crossing, in world x (the first FRONTS of `frame.fronts`). */
        this.fronts = Array.from({ length: FRONTS }, () => ({
            x: 0, width: 9, strength: 0, direction: 1,
        }));
        /** How gentle this frame's rings and glints are (1 at rest; see the header). */
        this.calm = 1;
        /**
         * The light a new event petal carries: a little less as play runs hot, when they fill the
         * air, so the storm reads as petals and not as one pink glow.
         */
        this.glow = 1;
        /** How far the fireflies have risen for three lines (0 on the grass .. 1). */
        this.swarm = 0;
        this.env = {
            windX: 1, windZ: 0, breeze: 0, gust: 0, front: null, fronts: [], fields: this.fields, fall: 1, swarm: 0,
        };
        /** The light the last rings left on the lake (it falls away over a second or so). */
        this.ringLoad = 0;
        this.phrase = 0;
        this.beat = 0;
        /** The flight under way (how many petals, how many are out) and those lately thrown. */
        this.flight = { size: 0, thrown: 0 };
        this.crowd = 0;
    }

    /**
     * Send a ring out over the lake from (x, z). A ring that follows hard on others is fainter:
     * the first of a run is whole, a lock every half second settles near two fifths.
     */
    ripple(x, z, strength) {
        if (!(strength > 0)) return;
        const sent = strength / (1 + 1.3 * this.ringLoad);
        this.ringLoad += sent;
        this.effects.ring?.(x, z, sent);
    }

    reset() {
        this.serials.clear();
        this.emitted.clear();
        this.fields.length = 0;
        this.vortexFeed = 0;
        this.ringLoad = 0;
        this.phrase = 0;
        this.beat = 0;
        this.flight.size = 0;
        this.flight.thrown = 0;
        this.crowd = 0;
    }

    random() {
        const value = this.rng();
        return Number.isFinite(value) ? Math.max(0, Math.min(0.999999, value)) : 0.5;
    }

    /** A spawn height kept clear of the ground: the lowest board rows sit below the knoll. */
    above(x, y, z) {
        return Math.max(y, this.surface(x, z) + 0.2);
    }

    /** How many petals an emitter may release this frame to stay on its schedule. */
    due(emitter, total, window) {
        const target = total * Math.min(1, emitter.age / window);
        const done = this.emitted.get(emitter.id) || 0;
        const count = Math.max(0, Math.floor(target - done));
        this.emitted.set(emitter.id, done + count);
        return count;
    }

    lock(emitter, fresh) {
        const { stage, sim } = this;
        const { side, strength } = emitter;
        const edge = stage.edge(side, emitter.row, SAKURA_STAGE_DEPTH, this.point, 0.012);
        if (fresh) {
            const count = Math.round((24 + 64 * strength) * this.scale);
            for (let i = 0; i < count; i += 1) {
                const speed = (2.0 + 4.2 * this.random()) * (0.6 + strength);
                const x = edge.x + side * this.random() * 0.3;
                const z = edge.z + (this.random() - 0.5) * 1.2;
                sim.spawn(
                    x,
                    this.above(x, edge.y + (this.random() - 0.5) * 0.9, z),
                    z,
                    side * speed,
                    0.5 + 2.6 * this.random(),
                    (this.random() - 0.5) * 3,
                    (0.7 + 0.3 * strength) * this.glow,
                );
            }
            this.effects.flash?.(
                edge.x + side * 0.25,
                this.above(edge.x, edge.y, edge.z),
                edge.z,
                (0.55 + strength * 0.7) * this.glints(),
            );
            // The piece seems to fall through the card into the lake behind it.
            const drop = stage.lake(emitter.column, 24 + 10 * this.random(), this.foot);
            this.ripple(drop.x, drop.z, (0.45 + strength * 0.9) * this.calm);
        }
        if (emitter.age < 0.28) {
            this.fields.push({
                kind: 'burst', x: edge.x - side * 0.4, y: edge.y - 0.3, z: edge.z, radius: 4.2, power: 20 * strength + 5, up: 6,
            });
        }
        if (emitter.age < 0.2) {
            // The thump also lifts whatever lies on the grass beside the board.
            const foot = stage.edge(side, 0, SAKURA_STAGE_DEPTH, this.foot);
            const x = foot.x + side * 1.4;
            const z = foot.z - 1.5;
            this.fields.push({
                kind: 'burst', x, y: this.surface(x, z) - 0.3, z, radius: 3.6, power: 12 * strength + 4, up: 9,
            });
        }
    }

    /**
     * The crown of spray where a hard-dropped piece went into the lake: on the water just past
     * the card's edge on the piece's side, where it can be seen. (It sends no ring of its own: the
     * lock's ring is already crossing the lake, and two to a piece under fast play lay a pale
     * veil over the grass.)
     */
    splash(emitter) {
        const { stage } = this;
        const { side, strength } = emitter;
        for (let attempt = 0; attempt < 5; attempt += 1) {
            const column = side < 0 ? -0.16 - this.random() * 0.55 : 1.16 + this.random() * 0.55;
            const water = stage.lake(column, 21 + attempt * 5 + this.random() * 6, this.foot);
            // (Only on open water: the banks reach in under the card's corners.)
            if (this.surface(water.x, water.z) <= 0.001) {
                this.effects.splash?.(water.x, water.z, strength);
                return true;
            }
        }
        return false;
    }

    clear(emitter, fresh) {
        const { stage, sim } = this;
        const { side, strength } = emitter;
        const lines = Math.max(1, emitter.lines);
        const edge = stage.edge(side, emitter.row, SAKURA_STAGE_DEPTH, this.point, 0.02);
        const count = this.due(emitter, (46 + 54 * lines) * this.scale, CLEAR_WINDOW);
        for (let i = 0; i < count; i += 1) {
            const speed = (4.5 + 7 * this.random()) * (0.7 + 0.5 * strength);
            const z = edge.z + (this.random() - 0.5) * 1.6;
            sim.spawn(
                edge.x,
                this.above(edge.x, edge.y + (this.random() - 0.5) * (0.7 + 0.5 * lines), z),
                z,
                side * speed,
                -0.3 + 2.8 * this.random(),
                (this.random() - 0.5) * 4.4,
                (0.7 + 0.3 * strength) * this.glow,
            );
        }
        if (emitter.age < 0.75) {
            this.fields.push({
                kind: 'jet', x: edge.x + side * 1.5, y: edge.y, z: edge.z, dx: side, dy: 0.12, dz: 0, radius: 5.2, power: 18 * strength,
            });
        }
        if (fresh) {
            this.effects.flash?.(
                edge.x + side * 0.4,
                this.above(edge.x, edge.y, edge.z),
                edge.z,
                (0.9 + lines * 0.22) * this.glints(),
            );
        }
        if (fresh && side < 0) {
            // One ring for the whole clear, wide and bright, from the middle of the lake.
            const drop = stage.lake(0.5, 30, this.foot);
            this.ripple(drop.x, drop.z, (0.7 + lines * 0.22) * this.calm);
        }
    }

    /** Hanafubuki: the crowns let go all at once. */
    shower(emitter) {
        const { sim, shedPoints } = this;
        const count = this.due(emitter, 900 * this.scale * emitter.strength, SHOWER_WINDOW);
        for (let i = 0; i < count; i += 1) {
            let x = (this.random() * 2 - 1) * 20;
            let y = 7 + this.random() * 6;
            let z = 8 - this.random() * 30;
            if (shedPoints.length) {
                const pick = Math.floor(this.random() * (shedPoints.length / 3)) * 3;
                x = shedPoints[pick] + (this.random() - 0.5) * 2;
                y = shedPoints[pick + 1] - this.random() * 0.8;
                z = shedPoints[pick + 2] + (this.random() - 0.5) * 2;
            }
            sim.spawn(
                x,
                y,
                z,
                (this.random() - 0.5) * 2.4,
                -0.6 - 1.8 * this.random(),
                (this.random() - 0.5) * 2.4,
                0.35 + 0.4 * this.random(),
            );
        }
    }

    /** Throw a ring of petals into the orbit around the board. */
    ring(count, energy) {
        const { stage, sim } = this;
        const centre = stage.centre(SAKURA_STAGE_DEPTH, this.point);
        const floor = this.surface(centre.x, centre.z);
        for (let i = 0; i < count; i += 1) {
            const angle = this.random() * Math.PI * 2;
            const radius = 2.6 + this.random();
            const speed = 3.6 + 3 * this.random() + energy * 3;
            sim.spawn(
                centre.x + Math.cos(angle) * radius,
                floor + 0.2 + this.random() * 2.4,
                centre.z + Math.sin(angle) * radius,
                -Math.sin(angle) * speed,
                0.4 + this.random() * 1.2,
                Math.cos(angle) * speed,
                (0.6 + 0.4 * energy) * this.glow,
            );
        }
    }

    spin(emitter, fresh) {
        const { stage, sim } = this;
        const { side } = emitter;
        const edge = stage.edge(side, emitter.row, SAKURA_STAGE_DEPTH, this.point, 0.01);
        const x = edge.x + side * 2;
        if (fresh) {
            // The twist's own: a double helix of lit petals winds up from the grass beside the
            // board to above where the piece turned.
            const foot = this.surface(x, edge.z) + 0.15;
            this.effects.helix?.(x, foot, edge.z, side, emitter.strength / 0.8, Math.max(3.2, edge.y + 2.4 - foot));
            // (A few real petals are caught up in it; the helix itself is light.)
            const count = Math.round(34 * this.scale);
            for (let i = 0; i < count; i += 1) {
                const angle = i * 0.7;
                const speed = 3 + 0.06 * i;
                sim.spawn(
                    x,
                    this.above(x, edge.y + (this.random() - 0.5) * 0.6, edge.z),
                    edge.z,
                    Math.cos(angle) * speed * 0.8 + side * 2,
                    Math.sin(angle) * speed * 0.6 + 1.5,
                    Math.sin(angle) * 1.5,
                    0.95 * this.glow,
                );
            }
        }
        if (emitter.age < 1.1) {
            this.fields.push({
                kind: 'vortex', x, z: edge.z, radius: 1.2, reach: 2.6, top: edge.y + 2.5, spin: 7, turn: side, grip: 3, pull: 3, lift: 2,
            });
        }
    }

    /** The fallen petals around the board are breathed up off the grass and the water. */
    rise(emitter) {
        const centre = this.stage.centre(SAKURA_STAGE_DEPTH, this.point);
        if (emitter.age < 1.3) {
            this.fields.push({
                kind: 'lift', x: centre.x, z: centre.z - 6, radius: 26, top: this.surface(centre.x, centre.z) + 7, power: 6.5 * emitter.strength, swirl: 2.2,
            });
        }
    }

    /** Lanterns pushed out from the bank on either side of the board. */
    floats(emitter) {
        const { stage } = this;
        const count = Math.max(1, Math.round(emitter.lines));
        for (let i = 0; i < count; i += 1) {
            const side = (i + emitter.serial) % 2 === 0 ? -1 : 1;
            const shore = stage.lake(side < 0 ? -0.9 - this.random() : 1.9 + this.random(), 19 + this.random() * 7, this.foot);
            this.effects.floatLantern?.(
                shore.x,
                shore.z,
                -side * (0.04 + this.random() * 0.1),
                -0.16 - this.random() * 0.2,
                1 + emitter.strength * 0.5,
            );
        }
    }

    /** How bright a lock's or clear's glint is as play runs hot (gentler, like the rings). */
    glints() {
        return this.calm;
    }

    /**
     * The fever's festival: a few sky lanterns at a time lift off the lake in view, either side of
     * the board, so through a fever a steady stream of them climbs past the mountain into the night.
     */
    festival(emitter) {
        const count = Math.max(1, Math.min(4, Math.round(emitter.lines) || 2));
        for (let i = 0; i < count; i += 1) {
            const side = (i + emitter.serial) % 2 === 0 ? -1 : 1;
            // Out past the card's edge on its side, from the near water to the far.
            const column = side < 0 ? -1.3 + this.random() * 1.1 : 1.2 + this.random() * 1.1;
            const water = this.stage.lake(column, 20 + this.random() * 34, this.foot);
            const y = Math.max(0, this.surface(water.x, water.z)) + 0.4 + this.random() * 0.6;
            this.effects.skyLantern?.(water.x, y, water.z, this.random() * 0.7);
        }
    }

    /**
     * A flight of sky lanterns, staggered over a few seconds: most lift off the lake where it
     * shows either side of the board, near to far, so the flight is seen whole and stands in the
     * water under it; the rest rise from the banks and the far shore behind them.
     */
    lanterns(emitter) {
        const share = Math.max(3, Math.round(this.tier.skyLanterns * (0.25 + 0.75 * emitter.strength)));
        for (let i = 0; i < share; i += 1) {
            const side = (i + emitter.serial) % 2 === 0 ? -1 : 1;
            let x;
            let z;
            if (this.random() < 0.68) {
                const column = side < 0 ? -1.5 + this.random() * 1.35 : 1.15 + this.random() * 1.35;
                ({ x, z } = this.stage.lake(column, 17 + this.random() ** 1.5 * 70, this.foot));
            } else {
                const near = this.random() < 0.45;
                x = near ? side * (7 + this.random() * 20) : (this.random() * 2 - 1) * 110;
                z = near ? -4 - this.random() * 34 : -60 - this.random() * 100;
            }
            this.effects.skyLantern?.(x, Math.max(0, this.surface(x, z)) + 0.6 + this.random() * 0.8, z, this.random() * 4.5);
        }
    }

    /** Strike the surface in the visible strip between the well and the shore. */
    waterPoint(side, distance, depth) {
        const { board } = this.stage;
        const edge = side < 0 ? board.x0 : board.x1;
        const room = side < 0 ? edge : 1 - edge;
        if (room < 0.06) return null;
        const x = edge + side * Math.min(room * 0.78, distance);
        const point = this.stage.point(x, 0.5, depth, this.foot);
        if (this.surface(point.x, point.z) > 0.001) return null;
        return point.setY(0);
    }

    /**
     * The lead cue's petals, a few each frame while it holds the stage: a cue that is giving way
     * throws no more. Flights that follow hard on one another are smaller, like the rings, so
     * quick play keeps a few petals in the air and never a pink veil.
     */
    scatter(frame, side, first) {
        const plan = SAKURA_FLIGHTS[frame.lead];
        const { flight: out } = this;
        if (first) {
            const share = (this.tier.petals / FLIGHT_PETALS) * (0.32 + 0.68 * frame.motion);
            out.size = plan ? Math.round((plan.petals * share) / (1 + this.crowd / FLIGHT_CROWD)) : 0;
            out.thrown = 0;
        }
        if (!plan || !this.sim || frame.release < 1) return;
        const due = Math.floor(out.size * (plan.seconds > 0 ? Math.min(1, frame.age / plan.seconds) : 1));
        const row = frame.event?.row ?? 0.5;
        for (; out.thrown < due; out.thrown += 1) {
            this.crowd += 1;
            const pace = plan.speed * (0.45 + 0.55 * frame.motion);
            if (plan.from === 'curl') this.curl(side, pace, out.thrown);
            else if (plan.from === 'garden' && out.thrown % 3 === 2) this.shed(pace * 0.3);
            else {
                const turn = plan.from === 'garden' ? out.thrown % 3 : out.thrown % 2;
                const way = plan.from !== 'side' && turn === 1 ? -side : side;
                this.toss(way, row + (this.random() * 2 - 1) * plan.spread, pace);
            }
        }
    }

    /** The open width beside the card on a side, in screen fractions. */
    room(side) {
        const { board } = this.stage;
        return side < 0 ? board.x0 : 1 - board.x1;
    }

    /** One petal out past the card's edge, up and away over the garden. */
    toss(side, row, speed) {
        if (this.room(side) < 0.06) return;
        const { stage } = this;
        const from = stage.edge(side, row, SAKURA_STAGE_DEPTH + (this.random() - 0.5) * 2.4, this.point, -0.012);
        const away = side * speed * (0.45 + 0.85 * this.random());
        const deep = (this.random() - 0.62) * speed * 0.7;
        this.sim.spawn(
            from.x,
            this.above(from.x, from.y, from.z),
            from.z,
            stage.right.x * away - stage.forward.x * deep,
            0.8 + 2.6 * this.random(),
            stage.right.z * away - stage.forward.z * deep,
            (0.4 + 0.25 * this.random()) * this.glow,
        );
    }

    /** One petal wound up off the grass beside the card, turning the way the helix does. */
    curl(side, speed, index) {
        const room = this.room(side);
        if (room < 0.06) return;
        const { stage } = this;
        const foot = stage.edge(side, 0.21 + this.random() * 0.24, 11, this.point, -Math.min(0.115, room * 0.54));
        const angle = index * 2.4;
        const across = Math.cos(angle);
        const deep = Math.sin(angle);
        const x = foot.x + stage.right.x * across * 0.7 + stage.forward.x * deep * 0.7;
        const z = foot.z + stage.right.z * across * 0.7 + stage.forward.z * deep * 0.7;
        this.sim.spawn(
            x,
            this.above(x, foot.y, z),
            z,
            (stage.right.x * -deep + stage.forward.x * across) * speed * side,
            speed * (0.9 + 0.8 * this.random()),
            (stage.right.z * -deep + stage.forward.z * across) * speed * side,
            (0.5 + 0.25 * this.random()) * this.glow,
        );
    }

    /** One petal let go by a cherry in view (a few tries: most crowns stand out of the frame). */
    shed(speed) {
        const { stage, shedPoints } = this;
        const crowns = shedPoints.length / 3;
        for (let attempt = 0; attempt < 16 && crowns > 0; attempt += 1) {
            const pick = Math.floor(this.random() * crowns) * 3;
            const crown = this.point.set(shedPoints[pick], shedPoints[pick + 1], shedPoints[pick + 2]);
            const depth = this.foot.copy(crown).sub(stage.origin).dot(stage.forward);
            const sx = 0.5 + this.foot.dot(stage.right) / (2 * Math.max(0.1, depth) * stage.tanH);
            const behind = sx > stage.board.x0 && sx < stage.board.x1;
            if (depth > 4 && depth < 34 && sx > -0.04 && sx < 1.04 && !behind) {
                this.sim.spawn(
                    crown.x + (this.random() - 0.5) * 1.6,
                    crown.y - this.random() * 0.8,
                    crown.z + (this.random() - 0.5) * 1.6,
                    (this.random() - 0.5) * 2 * speed,
                    -0.3 - 0.9 * this.random(),
                    (this.random() - 0.5) * 2 * speed,
                    (0.35 + 0.25 * this.random()) * this.glow,
                );
                return;
            }
        }
    }

    /** Only the selected cue may launch anything. All other movement is an envelope. */
    perform(frame) {
        const {
            lead, serial, event, motion, age,
        } = frame;
        if (!lead || !serial) return;
        const first = this.phrase !== serial;
        if (first) {
            this.phrase = serial;
            this.beat = 0;
        }
        const { stage, effects } = this;
        const onRight = stage.hud?.x0 >= stage.board.x1;
        const spiral = lead === 'spin' || lead === 'turn';
        const side = spiral && onRight && stage.board.x0 > 0.14 ? -1 : event?.side ?? -1;
        const room = side < 0 ? stage.board.x0 : 1 - stage.board.x1;
        const reach = Math.min(1, room * 3.9);
        const strength = (0.32 + motion * 0.68) * reach;
        this.scatter(frame, side, first);
        // A second crest follows the first. Both rings are on water, clear of the board.
        if (lead === 'double' && (first || (this.beat === 1 && age >= 0.31))) {
            const place = this.waterPoint(first ? side : -side, 0.096, 23);
            if (place) this.ripple(place.x, place.z, 0.88 * strength);
            this.beat += 1;
        }
        if (lead === 'fever' && (first || (this.beat === 1 && age >= 0.72))) {
            effects.star?.((first ? 1 : 0.74) * strength, first ? 1 : 2);
            this.beat += 1;
        }
        if (!first || reach < 0.18) return;
        if (lead === 'lock') {
            const edge = stage.edge(side, event.row, SAKURA_STAGE_DEPTH, this.point, -0.035);
            effects.flash?.(edge.x, this.above(edge.x, edge.y, edge.z), edge.z, 0.34 * strength);
        } else if (lead === 'drop' || lead === 'skip' || lead === 'clear') {
            const water = this.waterPoint(side, 0.058 + Math.abs(event.column - 0.5) * 0.14, 21 + event.seed * 5);
            if (!water) return;
            if (lead === 'drop') effects.splash?.(water.x, water.z, event.strength * strength);
            else if (lead === 'skip') this.ripple(water.x, water.z, 0.48 * strength);
            else effects.floatLantern?.(water.x, water.z, side * 0.08, -0.28, 1.36);
        } else if (lead === 'spin' || lead === 'turn') {
            const small = lead === 'turn';
            const depth = 11;
            const foot = stage.edge(side, 0.21, depth, this.point, -Math.min(0.115, room * 0.54));
            const height = small ? 2.1 : 3.9 + Math.min(2.4, event.row * 3);
            effects.helix?.(
                foot.x,
                this.above(foot.x, foot.y, foot.z),
                foot.z,
                side,
                (small ? 0.64 : 1) * strength,
                height,
            );
        } else if (lead === 'level') {
            // Alternating ascending steps. Each flight is small and the pool is a hard limit.
            const count = Math.min(this.tier.skyLanterns, Math.ceil(8 * strength));
            for (let i = 0; i < count; i += 1) {
                const dir = i % 2 ? -side : side;
                const point = this.waterPoint(dir, 0.06 + ((i * 0.093) % 0.15), 19 + ((i * 7) % 19));
                if (point) effects.skyLantern?.(point.x, 0.48, point.z, i * 0.19);
            }
        } else if (lead === 'b2b') effects.gate?.(event.strength * strength);
        else if (lead === 'perfect') effects.spirit?.(0.62 + 0.38 * motion);
    }

    /** Return the environment for SakuraPetalSim.step() from the current cue and wind. */
    apply(frame = {}, dt = 0, wind = { x: 1, z: 0, strength: 0.3 }) {
        const { fields, stage } = this;
        fields.length = 0;
        if (Number.isFinite(dt) && dt > 0) {
            this.ringLoad *= Math.exp(-dt / 1.2);
            this.crowd *= Math.exp(-dt / FLIGHT_MEMORY);
        }
        const level = Number.isFinite(frame.level) ? Math.max(0, Math.min(1, frame.level)) : 0;
        this.calm = 1 - 0.45 * level;
        this.glow = 1 - 0.35 * level;
        if (frame.lead) this.perform(frame);
        const emitters = frame.emitters || [];
        for (let i = 0; i < emitters.length; i += 1) {
            const emitter = emitters[i];
            const fresh = this.serials.get(emitter.id) !== emitter.serial;
            if (fresh) {
                this.serials.set(emitter.id, emitter.serial);
                this.emitted.set(emitter.id, 0);
            }
            if (emitter.kind === 'lock') this.lock(emitter, fresh);
            else if (emitter.kind === 'splash' && fresh) this.splash(emitter);
            else if (emitter.kind === 'gate' && fresh) this.effects.gate?.(emitter.strength);
            else if (emitter.kind === 'spirit' && fresh) this.effects.spirit?.(emitter.strength);
            else if (emitter.kind === 'clear') this.clear(emitter, fresh);
            else if (emitter.kind === 'shower') this.shower(emitter);
            else if (emitter.kind === 'spin') this.spin(emitter, fresh);
            else if (emitter.kind === 'rise') this.rise(emitter);
            else if (emitter.kind === 'combo' && fresh) {
                this.ring(Math.round((30 + 90 * emitter.strength) * this.scale), emitter.strength);
            } else if (emitter.kind === 'star' && fresh) this.effects.star?.(emitter.strength);
            else if (emitter.kind === 'floats' && fresh) this.floats(emitter);
            else if (emitter.kind === 'lanterns' && fresh) this.lanterns(emitter);
            else if (emitter.kind === 'festival' && fresh) this.festival(emitter);
        }
        // The fireflies' rise: the highest of those still playing (each eases up and sinks back).
        let swarm = 0;
        for (let i = 0; i < emitters.length; i += 1) {
            const emitter = emitters[i];
            if (emitter.kind !== 'swarm') continue;
            const run = Math.max(0, Math.min(1, emitter.age / emitter.duration));
            const strength = Math.max(0, Math.min(1, emitter.strength));
            const risen = strength * Math.sin(Math.PI * run) ** 0.7;
            // (A frame made by hand may carry anything: only a real share counts.)
            if (Number.isFinite(risen)) swarm = Math.max(swarm, risen);
        }
        if (frame.lead === 'triple') swarm = frame.power;
        this.swarm = swarm;
        this.env.swarm = swarm;
        const vortex = Number.isFinite(frame.vortex) ? Math.max(0, Math.min(1, frame.vortex)) : 0;
        // Reduce motion: the stream turns slower (frame.motion, SakuraReactions.setMotion).
        const motion = Number.isFinite(frame.motion) ? Math.max(0, Math.min(1, frame.motion)) : 1;
        if (vortex > 0.03) {
            const centre = stage.centre(SAKURA_STAGE_DEPTH, this.point);
            const floor = this.surface(centre.x, centre.z);
            fields.push({
                kind: 'vortex',
                x: centre.x,
                z: centre.z,
                radius: 2.7 + 0.8 * vortex,
                reach: 4.4 + vortex,
                top: floor + 2.4 + 7.5 * vortex,
                spin: (4.0 + 7.5 * vortex) * (0.4 + 0.6 * motion),
                turn: 1,
                grip: 2.4,
                pull: 2.6,
                lift: 1.2 + 2.6 * vortex,
            });
            // Keep the stream fed while it turns.
            this.vortexFeed += Math.max(0, dt) * (26 + 90 * vortex) * this.scale;
            const feed = Math.floor(this.vortexFeed);
            if (feed > 0) {
                this.vortexFeed -= feed;
                this.ring(feed, vortex);
            }
        } else this.vortexFeed = 0;
        const { env } = this;
        env.windX = wind.x;
        env.windZ = wind.z;
        env.breeze = 0.4 + wind.strength * 2.0;
        env.gust = (Number.isFinite(frame.gust) ? Math.max(0, Math.min(1, frame.gust)) : 0) * 4.5;
        // When the game ends the air goes still.
        const hush = Number.isFinite(frame.hush) ? Math.max(0, Math.min(1, frame.hush)) : 0;
        env.breeze *= 1 - hush * 0.85;
        if (frame.front && frame.front.strength > 0.001) {
            this.front.x = frame.front.position * stage.halfWidth(26);
            this.front.strength = frame.front.strength;
            this.front.direction = frame.front.direction;
            env.front = this.front;
        } else env.front = null;
        // Every front crossing, for the light rig (the trees and grass bend under all of them);
        // the petal simulation feels the strongest.
        env.fronts.length = 0;
        const crossing = Array.isArray(frame.fronts) ? frame.fronts : [];
        for (let i = 0; i < crossing.length && env.fronts.length < FRONTS; i += 1) {
            const source = crossing[i];
            if (!(source?.strength > 0.001) || !Number.isFinite(source.position)) continue;
            const target = this.fronts[env.fronts.length];
            target.x = source.position * stage.halfWidth(26);
            target.strength = source.strength;
            target.direction = source.direction;
            env.fronts.push(target);
            if (!env.front || target.strength > env.front.strength) env.front = target;
        }
        return env;
    }
}
