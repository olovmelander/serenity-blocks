/**
 * Short flights that need to read in the two strips of garden outside the well.
 * Positions are in metres, so the shoots, reeds and moths can pass in front.
 * Reuse the seed/pollen draw and reserve the rest of the pool for normal play.
 */
import {
    TAU, clamp01, lerp, smooth,
} from './moonlit-greenhouse-core.js';

const CHAMPAGNE = [1, 0.72, 0.26];
const DEW = [0.48, 0.92, 1];
const ORCHID = [1, 0.23, 0.53];
const PEARL = [1, 0.94, 0.83];
const SIDES = [-1, 1];
const part = (x) => x - Math.floor(x);
const arc = (u) => 4 * u * (1 - u);
const life = (u) => smooth(0, 0.15, u) * (1 - smooth(0.52, 1, u));
const petal = (angle) => 4 + part(angle);

// The water and its spray must agree on which bank, the distance and the delay.
const bankCount = (depth) => (depth > 1 ? Math.min(5, depth + 1) : 1);
const bankZ = (depth, k) => (depth > 1 ? -3.2 + k * 0.72 : -1.4);
const bankSide = (side, k) => (k % 2 ? -side : side);
const BANK_DELAY = 0.245;
const CASCADE_SPAN = 2.45;

export class GreenhousePollen {
    constructor(tier) {
        this.limit = Math.min(230, Math.floor(tier.glows * 0.26));
        this.flights = [];
        this.serial = 0;
    }

    reset() {
        this.flights.length = 0;
        this.serial = 0;
    }

    emit(kind, at, span, strength = 1, side = 1) {
        if (this.flights.length === 14) this.flights.shift();
        this.serial += 1;
        this.flights.push({
            kind, at, span, strength, side, phase: part(this.serial * 0.618034),
        });
    }

    splash(world, depth, side) {
        this.emit(depth > 1 ? 'cascade' : 'single', world.clock, depth > 1 ? CASCADE_SPAN : 1.35, depth, side);
        for (let k = 0; k < bankCount(depth); k += 1) {
            const at = world.clock + 0.12 + k * BANK_DELAY;
            world.addRing(bankSide(side, k) * 1.56, bankZ(depth, k), at, 0.76, world.light.glow, 0.9);
        }
    }

    dot(x, y, z, size, colour, power, shape) {
        if (power < 0.012 || this.left <= 0) return;
        this.left -= 1;
        const k = this.gain * power;
        this.pool.push(x * this.width, y, z, size, k * colour[0], k * colour[1], k * colour[2], shape);
    }

    draw(world) {
        const { U, clock, light } = world;
        this.pool = world.parts.glows;
        this.width = Math.min(1, world.aspect * 0.96);
        // Shorter paths put the same lights closer together. Ease their combined brightness.
        this.motion = U.garden.value.w;
        this.gain = (1 - U.hush.value * 0.92) * (0.32 + 0.68 * U.cueLight.value)
            * (0.62 + this.width * 0.38) * (0.45 + this.motion * 0.55);
        this.left = Math.min(this.limit, this.pool.capacity - this.pool.count);
        for (let i = this.flights.length - 1; i >= 0; i -= 1) {
            const flight = this.flights[i];
            const u = (clock - flight.at) / flight.span;
            if (u >= 1) this.flights.splice(i, 1);
            else if (u > 0 && this.left) {
                switch (flight.kind) {
                case 'single':
                case 'cascade':
                    this.fountain(flight, u, light.glow);
                    break;
                case 'spin':
                case 'twist':
                    this.spiral(flight, u, light.glow);
                    break;
                case 'break':
                case 'level':
                    this.petalFall(flight, u, light.glow);
                    break;
                default:
                    break;
                }
            }
        }
        // A short courtship flight over the two stands of reeds after a clearing.
        // Each strand has a different period and follows the breeze across the bank.
        const { x: rain, y: clear, z: flower } = U.garden.value;
        const duet = clear * smooth(0.27, 0.81, flower) * this.motion;
        if (duet > 0.04) {
            for (const side of SIDES) {
                for (let i = 0; i < 17; i += 1) {
                    const u = i / 17;
                    const t = clock - u * 1.1;
                    const a = t * (1.51 + side * 0.32);
                    this.dot(
                        side * (2.12 + Math.cos(a) * 0.43),
                        1.24 + Math.sin(a * 1.64) * 0.37 + Math.sin(a) * 0.21,
                        -0.75 + Math.sin(a) * 0.36,
                        i ? 0.035 : 0.11,
                        i ? light.firefly : CHAMPAGNE,
                        duet * (1 - u) ** 2 * (i ? 0.91 : 1.9),
                        i ? 2 : 6,
                    );
                }
            }
        }
        // Rare beads loosen under the eaves. Hard drops keep their own full curtain.
        if (rain > 0.04) {
            for (let i = 0; i < 34; i += 1) {
                const f = part(clock * (0.42 + part(i * 0.731) * 0.28) + i * 0.324);
                this.dot(
                    (i % 2 ? 1 : -1) * (1.81 + part(i * 1.39) * 1.28),
                    5.3 - f * f * 5.1,
                    -part(i * 0.572) * 4.5,
                    0.044,
                    DEW,
                    life(f) * rain * this.motion * 0.58,
                    6,
                );
            }
        }
        this.pool = null;
    }

    fountain(flight, u, glow) {
        const cascade = flight.kind === 'cascade';
        const banks = bankCount(flight.strength);
        for (let k = 0; k < banks; k += 1) {
            const side = bankSide(flight.side, k);
            const age = cascade ? (u - (k * BANK_DELAY) / CASCADE_SPAN) * 1.8 : u;
            if (age <= 0 || age > 1.12) continue;
            const z = bankZ(flight.strength, k);
            for (let i = 0; i < 21; i += 1) {
                const h = part(i * 0.618 + flight.phase);
                const f = clamp01(age - h * 0.12);
                const rise = this.motion * arc(f) * (cascade ? 2.26 : 1.24);
                const x = side * (1.56 + (h - 0.36) * 1.36 * f);
                const y = 0.14 + rise * (0.31 + part(i * 0.2781) * 0.72);
                this.dot(
                    x,
                    y,
                    z + Math.sin(i * 13.72) * f * 0.46,
                    i % 4 ? 0.044 : 0.095,
                    i % 4 ? glow : DEW,
                    life(f) * 1.48,
                    i % 4 ? 0 : 6,
                );
            }
        }
    }

    spiral(flight, u, glow) {
        const twist = flight.kind === 'twist';
        // Sample both complete curves even on a busy frame with few free slots.
        const count = Math.min(twist ? 72 : 54, Math.floor(this.left / 2));
        for (const side of SIDES) {
            for (let i = 0; i < count; i += 1) {
                const s = i / count;
                const f = clamp01(u * 1.42 - s * 0.48);
                const a = flight.side * TAU * f * this.motion * (twist ? 2.85 : 2.16) + side;
                const radius = (twist ? 0.82 : 0.62) * (0.35 + arc(f) * 0.65);
                const y = 1.15 + f * (twist ? 2.65 : 1.31) * this.motion + Math.sin(a) * radius * 0.59;
                const leaf = twist && i % 6 === 0;
                const tint = twist ? glow : CHAMPAGNE;
                const spark = i % 7 ? 0 : 6;
                this.dot(
                    side * (2.1 + Math.cos(a) * radius),
                    y,
                    -0.64 + Math.sin(a) * radius,
                    leaf ? 0.098 : 0.079,
                    leaf ? ORCHID : tint,
                    (1 - s * 0.74) * life(f) * 1.75,
                    leaf ? petal(a / TAU) : spark,
                );
            }
        }
    }

    petalFall(flight, u, glow) {
        const level = flight.kind === 'level';
        const count = level ? 72 : 26;
        for (let i = 0; i < count; i += 1) {
            const h = part(flight.phase + i * 0.618);
            const f = clamp01(u * 1.45 - h * 0.45);
            const a = h * TAU + f * this.motion * 7.8;
            const x = (i % 2 ? 1 : -1) * (1.64 + part(i * 0.316) * 1.41 + Math.cos(a) * 0.32);
            const y = level ? lerp(0.71, 5.1, f * this.motion) : 3.28 - 2.75 * f * f * this.motion;
            const z = -0.37 - (level ? 1 - f : h) * 2.48 + Math.sin(a) * 0.25;
            const tint = i % 3 ? glow : PEARL;
            this.dot(
                x,
                y,
                z,
                0.037 + part(i * 0.76) * 0.069,
                level ? tint : CHAMPAGNE,
                life(f) * (level ? 1.1 : 0.64),
                level && i % 3 === 0 ? 6 : petal(h + f * 1.37),
            );
        }
    }
}
