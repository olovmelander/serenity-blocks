import { isOdysseyTallBoard } from '../../core/odyssey/odyssey-board-shape.js';
import { waitForAnimationFrames } from './odyssey-cover-paint.js';

/** Odyssey gameplay opts into the shared solo well; the mode owns its observers. */
const layouts = new WeakMap();

/** The latest layout swap on each stage: an earlier one's timer does not end a later one's. */
const swaps = new WeakMap();

/**
 * Change the stage's layout attributes with every transition inside it off (`data-layout-swap`,
 * keystone-solo.css) until the change has been styled.
 *
 * The attributes go on and come off under a gate, on a card nobody sees, and the card's own
 * `transition: all 0.4s` still ran every property they change (22 of them, its padding and gaps
 * among them): for 0.4 s the hidden well was laid out again every frame and the queue's
 * canvases were resized and redrawn every frame. On the way back from an orb those were the
 * frames of the gate's opening (traced 2026-12-09).
 * @param {HTMLElement} stage
 * @param {() => void} change
 */
function swapLayout(stage, change) {
    const turn = (swaps.get(stage) || 0) + 1;
    swaps.set(stage, turn);
    stage.toggleAttribute('data-layout-swap', true);
    change();
    // Two frames: the style pass that sees the change has to see the attribute beside it.
    waitForAnimationFrames(2, { timeoutMs: 250 }).then(() => {
        if (swaps.get(stage) === turn) stage.removeAttribute('data-layout-swap');
    });
}

const noLayout = () => ({ update() {}, cleanup() {} });

/**
 * Own only the presentation attributes on the shared gameplay stage. Danger comes
 * from draw.updateStats and off-floor from InfinityMinimap, as in the solo modes.
 * @param {object} options
 * @returns {{ update: Function, cleanup: Function }}
 */
export function mountOdysseyBoardLayout({
    stage = globalThis.document?.querySelector('.single-player-stage'),
    container = globalThis.document?.getElementById('single-player-container'),
    levelConfig = null,
    mechanics = levelConfig?.mechanics,
} = {}) {
    if (!stage) return noLayout();
    layouts.get(stage)?.cleanup();
    let disposed = false;
    let configuration = mechanics || {};
    let layout;
    const ownsStage = () => !disposed && layouts.get(stage) === layout;
    const update = (options = {}) => {
        if (!ownsStage()) return;
        if (options.mechanics || options.levelConfig) {
            configuration = options.mechanics || options.levelConfig.mechanics || {};
        }
        const tall = isOdysseyTallBoard(configuration.board?.rows);
        let flavor = tall ? 'tower' : 'standard';
        if (configuration.versus) flavor = 'duel';
        const { dataset } = stage;
        if (dataset.board !== 'well' || dataset.odysseyBoard !== flavor || dataset.odysseyPreviews !== '3') {
            swapLayout(stage, () => {
                dataset.board = 'well';
                dataset.odysseyBoard = flavor;
                dataset.odysseyPreviews = '3';
            });
        }
        if (typeof options.danger === 'boolean') stage.toggleAttribute('data-danger', options.danger);
        if (typeof options.offFloor === 'boolean') container?.toggleAttribute('data-off-floor', options.offFloor);
    };
    const cleanup = () => {
        if (!ownsStage()) return;
        disposed = true;
        layouts.delete(stage);
        swapLayout(stage, () => {
            delete stage.dataset.odysseyBoard;
            delete stage.dataset.odysseyPreviews;
            if (stage.dataset.board === 'well') delete stage.dataset.board;
        });
        stage.removeAttribute('data-danger');
        container?.removeAttribute('data-off-floor');
    };
    layout = { update, cleanup };
    layouts.set(stage, layout);
    stage.removeAttribute('data-danger');
    container?.removeAttribute('data-off-floor');
    update();
    return layout;
}
