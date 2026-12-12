/**
 * Drive the isolated Ocean with the effects tray's actual steps. Each timestamp is a
 * simulation tick. Flush it together, including the lock and any cascade or bonus.
 */
import { buildEffect, createEffectContext } from '../ui/serenity-mode/serenity-effects.js';
import { OceanDirector } from '../themes/ocean/ocean-director.js';
import { OCEAN_TETROMINOS } from '../themes/ocean/ocean-tetrominos.js';

export function oceanReplay(world, id, level = 1) {
    const context = createEffectContext({ colorFor: (k) => OCEAN_TETROMINOS.colors[k] });
    context.level = level;
    const steps = buildEffect(id, context);
    if (!steps) throw new RangeError(`Unknown Serenity effect: ${id}`);
    const director = new OceanDirector({
        sink: {
            lock: (event) => world.onLock(event),
            clear: (event) => world.onClear(event),
            combo: (n) => world.onCombo(n),
            perfect: () => world.onPerfect(),
            spin: () => world.onSpin(),
            levelUp: (n) => world.levelUp(n),
        },
    });
    let cursor = 0;
    return {
        reset() {
            director.reset();
            cursor = 0;
        },
        play(age, beforeTick = null) {
            while (cursor < steps.length && steps[cursor].at <= age * 1000 + 1e-6) {
                const { at } = steps[cursor];
                beforeTick?.(at / 1000);
                do {
                    const { type, payload } = steps[cursor++];
                    const handler = type === 'b2b' ? 'onB2B' : `on${type[0].toUpperCase()}${type.slice(1)}`;
                    director[handler](payload);
                } while (cursor < steps.length && steps[cursor].at === at);
                director.flush();
            }
        },
    };
}
