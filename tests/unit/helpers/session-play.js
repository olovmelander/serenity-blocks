import { UnifiedMultiplayerLoop } from '../../../src/core/multiplayer/unified-game-loop.js';
import { step } from './session-wire.js';

/** Flush serialized messages after each frame, including a final partial step. */
export async function advanceFrames(vi, wire, ms) {
    const remainder = ms % 16;
    await step(vi, wire, ms - remainder, 16);
    if (remainder) await step(vi, wire, remainder, remainder);
}

/** Replace SessionWire's lightweight clocks with one independent production loop per endpoint. */
export async function startPlaying(vi, session, config, seed = 1630) {
    const { host, peers, wire } = session;
    for (const game of [host, ...peers]) {
        clearInterval(game._sessionFrameTimer);
        delete game.startGameLoop;
        delete game.stopGameLoop;
        game.unifiedLoop = new UnifiedMultiplayerLoop();
    }
    Object.assign(host.matchConfig, config);
    host.startMatch(seed);
    wire.drain();
    await advanceFrames(vi, wire, 6200);
}

/** Move from the current spawn by real inputs and hard-drop. */
export function dropAtColumn(game, column) {
    const { currentPiece } = game.players.get(game.localPlayerId).gameState;
    const dx = column - currentPiece.x;
    for (let i = 0; i < Math.abs(dx); i += 1) game.sendInput('move', { direction: Math.sign(dx) });
    game.sendInput('drop', { type: 'hard' });
}
