import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// The benchmark owns its process globals. Exercise it as a CLI, outside Vitest's clocks.
function play(...flags) {
    const output = execFileSync(process.execPath, [
        '--single-threaded', 'scripts/bench-board-frames.mjs',
        '--cases', 'solo1,local4', '--hz', '60', '--warm', '1', '--seconds', '1',
        '--repeats', '2', ...flags,
    ], { cwd: fileURLToPath(new URL('../..', import.meta.url)), encoding: 'utf8' });
    return output.trim().split('\n').map((line) => JSON.parse(line));
}

describe('offline Phaser command traces', () => {
    it('repeats deterministically and notices a change in the other seats at identical frame counts', () => {
        const [solo, local, again, repeat] = play('--digest');
        const [alignedSolo, alignedLocal] = play('--digest', '--sync');
        expect(solo.digest).not.toBe(2166136261); // Empty initial accumulator
        expect(solo.digest).toBe(again.digest);
        expect(local.digest).toBe(repeat.digest);
        expect(solo.digest).toBe(alignedSolo.digest);
        expect(local.frames).toBe(alignedLocal.frames);
        expect(local.digest).not.toBe(alignedLocal.digest);
        expect(local.digest).not.toBe(solo.digest);
        expect(solo.commandWords).toBeGreaterThan(0);
        expect(local.commandWords).toBeGreaterThan(solo.commandWords);
    });

    it('keeps command serialization out of timing runs', () => {
        for (const sample of play()) {
            expect(sample.frames).toBe(60);
            expect(sample).not.toHaveProperty('commandWords');
            expect(sample).not.toHaveProperty('digest');
        }
    });
});
