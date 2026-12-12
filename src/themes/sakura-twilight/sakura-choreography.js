/**
 * The reaction frame is a score of everything the player earned. Decide what to
 * actually perform BEFORE any consumer (including the worker and the post) sees it.
 * One foreground cue, one pending accent. A cue gives up the stage by fading out.
 * Never re-emit its launch, even when a whole cascade resolves on one frame.
 */
const cue = (priority, rise, hold, fade) => Object.freeze({
    priority, rise, hold, fade, duration: rise + hold + fade,
});

export const SAKURA_CUES = Object.freeze({
    lock: cue(1, 0.09, 0.04, 0.28),
    drop: cue(2, 0.16, 0.08, 0.62),
    skip: cue(2, 0.09, 0, 0.27),
    clear: cue(3, 0.4, 0.12, 0.7),
    double: cue(4, 0.29, 0.34, 0.96),
    triple: cue(6, 0.94, 0.26, 1.28),
    quad: cue(9, 0.76, 0.32, 1.4),
    turn: cue(4, 0.24, 0.12, 0.63),
    spin: cue(7, 0.5, 0.48, 1.24),
    combo: cue(5, 0.64, 0.56, 1.07),
    streak: cue(5, 1.36, 0.65, 1.24),
    b2b: cue(10, 0.56, 0.37, 1.6),
    level: cue(8, 1.28, 1.85, 2.45),
    perfect: cue(12, 0.45, 2.62, 1.95),
    fever: cue(5, 0.56, 0.86, 1.06),
    over: cue(13, 1.8, 0.8, 1.7),
});

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const ease = (v) => {
    const x = clamp01(v);
    return x * x * (3 - 2 * x);
};
const LINES = [null, 'clear', 'double', 'triple', 'quad'];
const HANDOFF = 0.2;

export class SakuraChoreography {
    constructor() {
        this.reset();
    }

    reset() {
        this.now = 0;
        this.read = -1;
        this.serial = 0;
        this.active = null;
        this.next = null;
        this.lastDrop = -Infinity;
        this.lastFever = -Infinity;
        this.lastClear = -Infinity;
        this.leaps = 0;
        this.over = false;
    }

    // One slot. A higher accent wins, a tie keeps the freshest location.
    offer(name, event = null) {
        const plan = SAKURA_CUES[name];
        if (!plan || (this.next && this.next.plan.priority > plan.priority)) return;
        this.serial += 1;
        this.next = {
            name, event: event && { ...event }, plan, age: 0, exit: null, serial: this.serial,
        };
    }

    collect(frame, over) {
        if (over) {
            for (const e of frame.emitters) {
                if (e.active) this.read = Math.max(this.read, e.serial);
            }
            if (!this.over) this.offer('over');
            this.over = true;
            return;
        }
        if (this.over) {
            this.active = null;
            this.next = null;
            this.lastDrop = -Infinity;
            this.over = false;
        }
        let serial = this.read;
        for (const e of frame.emitters) {
            if (!e.active || e.serial <= this.read) continue;
            serial = Math.max(serial, e.serial);
            switch (e.kind) {
            case 'lock': this.offer('lock', e); break;
            case 'splash':
                this.offer(this.now - this.lastDrop < 0.68 ? 'skip' : 'drop', e);
                this.lastDrop = this.now;
                break;
            case 'floats':
                this.lastClear = this.now;
                this.offer(LINES[e.lines], e);
                // A streak counts successive pieces. A combo counts waves of one piece.
                if (frame.streak === 2 || (frame.streak >= 5 && frame.streak % 5 === 0)) {
                    this.offer('streak', e);
                }
                break;
            case 'combo': this.offer('combo', e); break;
            case 'spin': this.offer(e.strength < 0.6 ? 'turn' : 'spin', e); break;
            case 'gate': this.offer('b2b', e); break;
            case 'lanterns': if (e.lines === 2) this.offer('level', e); break;
            case 'spirit': this.offer('perfect', e); break;
            default: break;
            }
        }
        this.read = serial;
        // The meteor pair is a short phrase in sustained hot play, never a loop of launches.
        const justCleared = this.now - this.lastClear < 0.75;
        if (justCleared && frame.fever > 0.52 && this.now - this.lastFever > 8) this.offer('fever');
    }

    advance(dt, frame, over = false) {
        const step = Number.isFinite(dt) ? Math.max(0, dt) : 0;
        this.now += step;
        this.collect(frame, over);
        const live = this.active;
        if (live) {
            live.age += step;
            if (live.exit !== null) live.exit += step;
            if (live.age >= live.plan.duration || live.exit >= HANDOFF) this.active = null;
        }
        if (this.active && this.next && live.exit === null) {
            const { name, plan } = this.next;
            const remaining = live.plan.duration - live.age;
            const urgent = plan.priority > live.plan.priority;
            if (live.name === name && name === 'combo') {
                // Add steps to the same flame climb. Never restart its clock.
                live.event = this.next.event;
                this.next = null;
            } else if (name === 'skip' && live.name === 'drop') {
                live.exit = 0;
            } else if (urgent && (live.age >= 0.22 || name === 'perfect' || name === 'over')) {
                live.exit = 0;
            } else if (!urgent && (remaining > 0.32 || plan.priority < 3)) {
                if (name !== 'level' || remaining > 1.6) this.next = null;
            }
        }
        if (!this.active && this.next) {
            this.active = this.next;
            this.next = null;
            const { name } = this.active;
            if (name === 'quad') this.leaps += 1;
            if (name === 'fever') this.lastFever = this.now;
        }
        return this.present(frame);
    }

    present(frame) {
        const live = this.active;
        const {
            name, event, plan, age, exit,
        } = live || {};
        const attack = live ? ease(age / plan.rise) : 0;
        const release = live ? ease((plan.duration - age) / plan.fade)
            * (exit === null ? 1 : 1 - ease(exit / HANDOFF)) : 0;
        const power = attack * release;
        const { motion } = frame;
        const quad = name === 'quad' ? power : 0;
        const perfect = name === 'perfect' ? power : 0;
        const group = name === 'combo';
        const chart = name === 'streak';
        const high = Math.max(quad, perfect, name === 'level' ? power * 0.32 : 0);
        const envelope = name === 'over' ? 0 : power;
        // A little residual warmth, never enough to wake a second population.
        const level = Math.min(0.23, frame.level * 0.23) * (1 - frame.hush);
        return {
            lead: name || null,
            serial: live?.serial ?? 0,
            age: age || 0,
            power,
            release,
            event,
            motion,
            level,
            hush: frame.hush,
            streak: frame.streak,
            leap: this.leaps,
            glow: high * 0.43,
            lanterns: name === 'level' ? power * 0.52 : envelope * 0.036,
            moon: perfect * 0.5 + quad * 0.2,
            crown: perfect * 0.58,
            corona: name === 'b2b' ? power * (0.82 + 0.48 * Math.min(1, frame.corona)) : 0,
            gust: quad * 0.38 * motion,
            sway: quad * 0.39 * motion,
            blizzard: quad,
            spirit: group || chart ? power * 0.55 : perfect,
            foxfire: group ? Math.min(6, Math.max(1, event.lines - 1)) * power : 0,
            constellation: chart ? attack * Math.min(1, 0.49 + frame.streak * 0.08) : 0,
            figures: chart ? power * 0.88 : 0,
            emitters: [],
            fronts: [],
        };
    }
}
