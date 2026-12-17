import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { OdysseyHUD } from '../../src/ui/odyssey/OdysseyHUD.js';
import { GameplayHybridEngine } from '../../src/core/odyssey/GameplayHybridEngine.js';
import { OdysseyBotMatch } from '../../src/core/odyssey/OdysseyBotMatch.js';
import { VictoryConditionEvaluator } from '../../src/core/odyssey/VictoryConditionEvaluator.js';
import {
    hudBonusAnnouncement, hudBonusStatus, hudStarAnnouncement, hudStarGoal, hudTimeWarning,
} from '../../src/ui/odyssey/odyssey-hud-goals.js';
import { LEVEL_CONFIGS, getLevelById } from '../../src/core/odyssey/data/levels.js';
import {
    formatOdysseyBonusObjective, getOdysseyLevelGuide,
} from '../../src/ui/odyssey/objective-copy.js';

function classes() {
    const values = new Set();
    return {
        add: (...names) => names.forEach((name) => values.add(name)),
        contains: (name) => values.has(name),
        toggle: (name, value) => (value ? values.add(name) : values.delete(name)),
        remove: (...names) => names.forEach((name) => values.delete(name)),
    };
}

function hudFixture() {
    const hud = Object.create(OdysseyHUD.prototype);
    hud.metrics = {
        lines: 0, score: 0, frags: 0, bonuses: 0, deaths: 0,
    };
    hud.completedBonuses = new Set();
    hud.elapsedTime = 0;
    hud.levelConfig = {
        victory: { primary: { type: 'lines', target: 20 } },
        stars: { one: { lines: 20 }, two: { lines: 25 }, three: { lines: 30, bonuses: 1 } },
    };
    hud.progressValue = { textContent: '' };
    hud.progressBar = { style: {}, classList: classes() };
    hud.progressTrack = {};
    hud.timeDisplay = { textContent: '', classList: classes() };
    hud.starRows = Array.from({ length: 3 }, () => ({ classList: classes() }));
    hud.starsDisplay = { querySelectorAll: () => hud.starRows };
    hud.bonusItem = { classList: classes() };
    hud.bonusesDisplay = { querySelector: () => hud.bonusItem };
    return hud;
}

function node() {
    const styles = new Map();
    const element = {
        children: [],
        parentElement: null,
        dataset: {},
        classList: classes(),
        style: {
            getPropertyValue: (name) => styles.get(name) || '',
            setProperty: vi.fn((name, value) => styles.set(name, value)),
        },
        appendChild: vi.fn((child) => {
            child.parentElement?.removeChild(child);
            element.children.push(child);
            child.parentElement = element;
            return child;
        }),
        removeChild: vi.fn((child) => {
            element.children.splice(element.children.indexOf(child), 1);
            child.parentElement = null;
            return child;
        }),
        remove: vi.fn(() => element.parentElement?.removeChild(element)),
        replaceChildren: vi.fn(() => { element.children = []; }),
    };
    return element;
}

function liveHud(orb) {
    const hud = hudFixture();
    vi.stubGlobal('document', { createElement: node });
    hud.container = node();
    hud.timeLabel = node();
    hud.goalLabel = node();
    hud.objectiveDisplay = node();
    hud.bonusesDisplay = node();
    hud.bonusesSection = node();
    hud.bonusLabel = node();
    hud.starViews = hud.starRows.map((row) => ({
        row, icon: node(), goal: node(), detail: node(),
    }));
    hud.levelConfig = getLevelById(orb);
    hud._updateObjectiveDisplay();
    hud._updateStarRequirements();
    hud._updateBonusesDisplay();
    hud.resetMetrics();
    return hud;
}

/** The external well remains alive when an attempt's HUD is hidden or replaced. */
function duelHudFixture({ stage = node(), well = node() } = {}) {
    const hud = hudFixture();
    hud.container = node();
    hud.objectiveDisplay = {};
    hud.guide = {};
    hud.guideText = {};
    hud.pauseHint = {};
    hud.isPaused = false;
    hud.isVisible = false;
    hud.opponentBoard = { update: vi.fn(), setPaused: vi.fn(), dispose: vi.fn() };
    ['playerFragsDisplay', 'botFragsDisplay', 'duelRoundDisplay', 'playerGarbageDisplay', 'botGarbageDisplay']
        .forEach((key) => { hud[key] = node(); });
    hud.duelScoreboard = { querySelector: () => ({}) };
    hud.duelPanel = node();
    hud.duelPanel.querySelector = () => ({});
    hud.botGarbageTrack = node();
    hud.duelPanel.appendChild(hud.botGarbageTrack);
    stage.querySelector = () => well;
    vi.stubGlobal('document', {
        querySelector: () => stage,
        createElement: () => node(),
    });
    hud.setDuel({ botName: 'Challenger', difficulty: 2 });
    return { hud, stage, well };
}

beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe('Odyssey orb-level objective presentation', () => {
    it('keeps all 60 sets of star targets and distinguishes a clean start from a secured bonus', () => {
        const evaluator = new VictoryConditionEvaluator();
        const original = structuredClone(LEVEL_CONFIGS);
        const temporary = new Set();
        for (const level of LEVEL_CONFIGS) {
            for (const index of [0, 1, 2]) {
                const text = hudStarGoal(level, index);
                expect(text).toBeTruthy();
                expect(text).not.toMatch(/\.\.\.|undefined|NaN/);
            }
            const { bonuses } = level.victory;
            const results = evaluator.evaluateBonuses(bonuses);
            bonuses.forEach((bonus, i) => {
                const status = hudBonusStatus(bonus, results[i], false);
                expect(status).toBe(results[i] ? 'tracking' : 'pending');
                if (status === 'tracking') temporary.add(level.id);
            });
        }
        expect(temporary.size).toBe(16);
        expect(LEVEL_CONFIGS).toEqual(original);
        expect(hudStarGoal(getLevelById(32), 1)).toContain('18+ cascades');
        expect(hudStarGoal(getLevelById(55), 2)).toContain('5-wave chain');
        expect(hudStarGoal(getLevelById(55), 2)).toContain('26+ cascades');
    });

    it('shows the remaining path to three stars after the piece limit slips away', () => {
        const hud = liveHud(30);
        const evaluator = new VictoryConditionEvaluator();
        const advance = (piecesPlaced, maxCascadeDepth) => {
            Object.assign(evaluator.trackedMetrics, { piecesPlaced, maxCascadeDepth });
            hud.updateMetrics({
                ...evaluator.getMetrics(), bonusResults: evaluator.evaluateBonuses(hud.levelConfig.victory.bonuses),
            });
        };
        expect(hud.starViews[2].goal.textContent).toBe('Two stars + 1 bonus');
        expect(hud.bonusLabel.textContent).toBe('Earn either bonus');
        advance(70, 2);
        expect(hud.bonusViews[1].status).toBe('tracking');
        expect(hud.bonusViews[1].detail.textContent).toContain('70/70');
        expect(hud.bonusViews[1].row.classList.contains('is-complete')).toBe(false);
        expect(hud.starViews[1].detail.textContent).toBe('2/3');
        expect(hud.starViews[2].detail.textContent).toBe('');
        advance(71, 3);
        expect(hud.bonusViews[1].status).toBe('missed');
        expect(hud.starViews[2].status).toBe('pending');
        advance(72, 4);
        expect(hud.bonusViews[0].status).toBe('earned');
        hud.updateMetrics({ cascades: 10 });
        hud.markGoalReached({ stars: 3 });
        expect(hud.starViews[2].status).toBe('earned');
    });

    it('keeps star and failure clocks separate, including the last fraction, reset and the final award', () => {
        const hud = liveHud(1);
        hud.timeLimit = 130;
        hud.updateMetrics({ lines: 12, bonusResults: [true] });
        hud.updateTime(48000);
        expect(hud.timeDisplay.textContent).toBe('1:22');
        expect(hud.starViews[1].detail.textContent).toBe('0:37 left');
        expect(hud.starViews[2].detail.textContent).toBe('0:17 left');
        hud.updateTime(65000);
        expect(hud.starViews[2].status).toBe('pending');
        hud.updateTime(65001);
        expect(hud.starViews[2].status).toBe('missed');
        expect(hud.starViews[1].status).toBe('pending');
        hud.resetMetrics();
        expect(hud.starViews[2].detail.textContent).toBe('1:05 left');
        hud.updateMetrics({ lines: 20, bonusResults: [true] });
        hud.markGoalReached({ stars: 2 });
        expect(hud.bonusViews[0].status).toBe('earned');
        expect(hud.starViews[2].status).toBe('missed');
    });

    it('keeps a duel win possible after a top-out and shows the remaining star ceiling', () => {
        const hud = liveHud(34);
        hud.updateMetrics({ deaths: 1 });
        expect(hud.starViews.map((view) => view.status)).toEqual(['pending', 'pending', 'missed']);
        hud.updateMetrics({ deaths: 2 });
        expect(hud.starViews.map((view) => view.status)).toEqual(['pending', 'missed', 'missed']);
    });

    it('shows orb 52, the chain test (pass 2), as one 4-wave chain', () => {
        const hud = hudFixture();
        const condition = getLevelById(52).stars.three;
        const text = hud._formatStarCondition(condition, 2);
        expect(condition).toEqual({ combo: 4, bonuses: 2 });
        expect(text).toContain('4-wave chain');
        expect(text.match(/-wave chain/g)).toHaveLength(1);
        expect(text).not.toContain('x combo');
    });

    it.each([
        [55, 5], [59, 5],
    ])('shows orb %i mastery as one effective %i-wave chain without changing its conditions', (levelId, waves) => {
        const hud = hudFixture();
        const condition = getLevelById(levelId).stars.three;
        const original = structuredClone(condition);
        const text = hud._formatStarCondition(condition, 2);
        expect(text).toContain(`${waves}-wave chain`);
        expect(text.match(/-wave chain/g)).toHaveLength(1);
        expect(text).not.toContain('x combo');
        expect(condition).toEqual(original);
        expect(condition.combo).toBeUndefined();
        if (levelId === 55) expect(condition).toMatchObject({ maxCascadeDepth: 5, cascades: 26, score: 270000 });
        if (levelId === 59) expect(condition).toMatchObject({ maxCascadeDepth: 5, cascades: 18, score: 140000 });
    });

    it('keeps the stronger chain requirement regardless of condition field order', () => {
        const hud = hudFixture();
        expect(hud._formatStarCondition({ combo: 8, maxCascadeDepth: 10 }, 2)).toBe('10-wave chain');
        expect(hud._formatStarCondition({ maxCascadeDepth: 10, combo: 8 }, 2)).toBe('10-wave chain');
    });

    it('renders chain bonus and primary labels consistently with the evaluated metric', () => {
        const hud = hudFixture();
        const level = getLevelById(55);
        const original = structuredClone(level.victory.bonuses);
        hud.levelConfig = level;
        hud.bonusesDisplay = node();
        hud.bonusesSection = {};
        hud.bonusLabel = {};
        vi.stubGlobal('document', { createElement: () => node() });
        hud._updateBonusesDisplay();
        const labels = hud.bonusesDisplay.children.map((item) => item.children[1].textContent);
        expect(labels).toContain('Reach a 5-wave chain');
        expect(labels.filter((label) => label.includes('chain'))).toHaveLength(1);
        expect(labels).toContain('Trigger 26 cascades');
        expect(level.victory.bonuses).toEqual(original);

        hud.levelConfig = { victory: { primary: { type: 'combo', target: 8 } } };
        hud.objectiveDisplay = {};
        hud._updateObjectiveDisplay();
        expect(hud.objectiveDisplay.textContent).toBe('Trigger a chain of at least 8 waves');
    });

    it('explains chains, score streaks and the complete final cascade in the normal guide', () => {
        const hud = hudFixture();
        ['chapterDisplay', 'levelNameDisplay', 'levelBadge', 'guideText', 'guide', 'timeLabel']
            .forEach((name) => { hud[name] = {}; });
        hud.levelRules = node();
        vi.stubGlobal('document', { createElement: () => node() });
        ['_updateObjectiveDisplay', '_updateBonusesDisplay', '_updateStarRequirements', 'resetMetrics']
            .forEach((name) => { hud[name] = vi.fn(); });
        // Orb 17: a score goal with the multiplier and a chain ask on a normal (non-showcase) orb.
        hud.setLevel(17);
        const text = hud.guideText.textContent;
        expect(text).toContain(getLevelById(17).metadata.tip);
        expect(text).toContain('all clear waves from one locked piece, including the first clear');
        expect(text).toContain('consecutive pieces raise the score multiplier separately');
        expect(text).toContain('ends automatically at the goal, after the full cascade settles');
        expect(text).toContain('Every wave of that final cascade counts toward your stars');
        expect(text).not.toContain('keep playing');
        expect(hud.guide.hidden).toBe(false);
    });

    it('keeps current rules and a separate deadline visible without opening the guide, then clears retired rules', () => {
        const hud = hudFixture();
        ['chapterDisplay', 'levelNameDisplay', 'levelBadge', 'guideText', 'guide', 'timeLabel']
            .forEach((name) => { hud[name] = {}; });
        hud.levelRules = node();
        ['_updateObjectiveDisplay', '_updateBonusesDisplay', '_updateStarRequirements', 'resetMetrics']
            .forEach((name) => { hud[name] = vi.fn(); });
        vi.stubGlobal('document', { createElement: () => node() });

        hud.setLevel(15);
        expect(hud.levelRules.children.map((item) => item.textContent))
            .toEqual(['Reach the goal within 4:30.']);
        expect(hud.levelRules.hidden).toBe(false);
        expect(hud.guide.open).not.toBe(true);
        expect(hud.timeLimit).toBe(270);
        expect(hud.timeLabel.textContent).toBe('Time left');

        hud.setLevel(7);
        expect(hud.levelRules.children.map((item) => item.textContent)).toEqual([
            'A cascade counts when falling blocks clear again.',
            '28-row well · 8 rows to dig through.',
        ]);
        expect(hud.timeLimit).toBeNull();

        hud.setLevel(1);
        expect(hud.levelRules.children.map((item) => item.textContent))
            .toEqual(['Pieces fall faster after every 15 lines you clear.']);
        expect(hud.levelRules.hidden).toBe(false);

        hud.setLevel(11);
        expect(hud.levelRules.children).toEqual([]);
        expect(hud.levelRules.hidden).toBe(true);
    });

    it('retires the timed-failure reminder and countdown when a showcase goal has been secured', () => {
        const hud = hudFixture();
        hud.levelConfig = getLevelById(55);
        hud.timeLimit = 600;
        hud.container = node();
        hud.levelRules = node();
        hud.objectiveDisplay = {};
        hud.timeLabel = {};
        vi.stubGlobal('document', { createElement: () => node() });

        hud.updateTime(590000);
        hud._updateLevelRules();
        expect(hud.timeDisplay.textContent).toBe('0:10');
        expect(hud.timeDisplay.classList.contains('is-danger')).toBe(true);
        expect(hud.levelRules.children[0].textContent).toBe('Reach the goal within 10:00.');

        hud.enterVictoryLap();
        expect(hud.timeLabel.textContent).toBe('Elapsed');
        expect(hud.timeDisplay.textContent).toBe('9:50');
        expect(hud.timeDisplay.classList.contains('is-danger')).toBe(false);
        expect(hud.levelRules.children.map((item) => item.textContent)).toEqual([
            '100-row well · 30 rows to dig through.',
            'Clears on consecutive pieces raise your score multiplier.',
        ]);

        hud.exitVictoryLap();
        expect(hud.timeLabel.textContent).toBe('Time left');
        expect(hud.timeDisplay.textContent).toBe('0:10');
        expect(hud.levelRules.children[0].textContent).toBe('Reach the goal within 10:00.');
    });

    it.each([55, 59])('explains orb %i acquisition timing and optional showcase continuation', (levelId) => {
        const text = getOdysseyLevelGuide(getLevelById(levelId));
        // Pass 2: orb 59 races the rising tide instead of a clock, so only orb 55 names a time limit.
        if (levelId === 55) expect(text).toContain('Reach the goal within the time limit.');
        else expect(text).not.toContain('time limit');
        expect(text).toContain('After the goal, keep playing for stars until you choose Finish orb or top out.');
        expect(text).not.toContain('ends automatically');
    });

    it('keeps duel instructions and all authored goals, stars and bonuses intact', () => {
        const original = structuredClone(LEVEL_CONFIGS);
        const hud = hudFixture();
        for (const level of LEVEL_CONFIGS) {
            getOdysseyLevelGuide(level);
            Object.values(level.stars).forEach((condition, index) => (
                hud._formatStarCondition(condition, index)
            ));
            level.victory.bonuses.forEach((bonus) => formatOdysseyBonusObjective(bonus));
            if (level.mechanics.versus) expect(getOdysseyLevelGuide(level)).toBe(level.metadata.tip);
        }
        expect(LEVEL_CONFIGS).toEqual(original);
    });

    it('shows higher line targets instead of silently dropping them from star requirements', () => {
        const hud = hudFixture();
        expect(hud._formatStarCondition({ lines: 25, time: 150 }, 1)).toBe('25 lines + Under 2:30');
        expect(hud._formatStarCondition({ frags: 7, maxDeaths: 0 }, 2)).toBe('Win the match + No top-outs');
        expect(hud._formatStarCondition({ maxDeaths: 1 }, 2)).toBe('At most 1 top-out');
    });

    it('requires an actual bonus and retracts its star preview when the bonus is lost', () => {
        const hud = hudFixture();
        hud.updateMetrics({ lines: 30, bonusResults: [false] });
        expect(hud.starRows.map((row) => row.classList.contains('earned'))).toEqual([true, true, false]);
        hud.updateMetrics({ bonusResults: [true] });
        expect(hud.starRows[2].classList.contains('earned')).toBe(true);
        hud.updateMetrics({ bonusResults: [false] });
        expect(hud.starRows[2].classList.contains('earned')).toBe(false);
        expect(hud.metrics.bonuses).toBe(0);
    });

    it('honors maximum knockouts for duel stars, and reports frag progress accessibly', () => {
        const hud = hudFixture();
        hud.levelConfig.victory.primary = { type: 'frags', target: 7 };
        hud.levelConfig.stars = { one: { frags: 7 }, two: { frags: 7, maxDeaths: 3 }, three: { frags: 7, maxDeaths: 0 } };
        hud.updateMetrics({ frags: 7, deaths: 4 });
        expect(hud.progressValue.textContent).toBe('7 / 7');
        expect(hud.progressTrack.ariaValueNow).toBe('7');
        expect(hud.starRows.map((row) => row.classList.contains('earned'))).toEqual([true, false, false]);
    });

    it('advances survival progress and timed star previews when time updates without a line clear', () => {
        const hud = hudFixture();
        hud.levelConfig.victory.primary = { type: 'time', target: 60 };
        hud.levelConfig.stars = { one: { lines: 20 }, two: { lines: 20, time: 60 }, three: { lines: 20, time: 30 } };
        hud.updateMetrics({ lines: 20 });
        hud.updateTime(61000);
        expect(hud.progressValue.textContent).toBe('61 / 60');
        expect(hud.progressBar.style.width).toBe('100%');
        expect(hud.starRows.map((row) => row.classList.contains('earned'))).toEqual([true, false, false]);
    });

    it('uses the exact timed-star cutoff and supports combo and quad progress', () => {
        const hud = hudFixture();
        hud.elapsedTime = 60001;
        expect(hud._meetsCondition({ time: 60 })).toBe(false);
        hud.levelConfig.victory.primary = { type: 'combo', target: 4 };
        hud.updateMetrics({ combo: 3 });
        expect(hud.progressValue.textContent).toBe('3 / 4');
        hud.levelConfig.victory.primary = { type: 'quads', target: 3 };
        hud.updateMetrics({ quads: 2 });
        expect(hud.progressValue.textContent).toBe('2 / 3');
    });

    it('counts an unattributed self-knockout in duel star previews without inventing a bot frag', () => {
        const hud = hudFixture();
        hud.duel = { botName: 'Challenger', targetFrags: 7 };
        hud.duelScoreboard = {};
        ['playerFragsDisplay', 'botFragsDisplay', 'duelRoundDisplay', 'playerGarbageDisplay', 'botGarbageDisplay']
            .forEach((key) => { hud[key] = { textContent: '', classList: classes() }; });
        hud.setPaused = vi.fn();
        hud.updateDuel({ playerFrags: 7, botFrags: 0, deaths: 1 });
        expect(hud.metrics.deaths).toBe(1);
        expect(hud.botFragsDisplay.textContent).toBe('0');
        expect(hud._meetsCondition({ frags: 7, maxDeaths: 0 })).toBe(false);
    });
});

describe('Odyssey orb-level announcements: decisive changes, said once', () => {
    /** A live panel with the region a screen reader hears; its words land a microtask later. */
    function spokenHud(orb) {
        const hud = liveHud(orb);
        hud.statusLive = { textContent: '' };
        hud.resetMetrics();
        return hud;
    }
    const heard = async (hud) => {
        await Promise.resolve();
        return hud.statusLive.textContent;
    };

    it('words a star or a bonus that play has decided, and nothing while it is pending', () => {
        expect(hudStarAnnouncement(1, 'missed', 'Finish by 1:25')).toBe('Two stars missed: Finish by 1:25');
        expect(hudStarAnnouncement(2, 'earned', 'Finish by 1:05 + 1 bonus')).toBe('Three stars earned');
        expect(hudStarAnnouncement(0, 'missed')).toBe('One star missed');
        expect(hudStarAnnouncement(1, 'pending', 'Finish by 1:25')).toBe('');
        const chain = { type: 'max-cascade-depth', target: 4 };
        expect(hudBonusAnnouncement(chain, 'earned')).toBe('Bonus achieved: Reach a 4-wave chain');
        expect(hudBonusAnnouncement({ type: 'pieces', target: 70 }, 'missed')).toBe('Bonus missed: Finish within 70 pieces');
        expect(hudBonusAnnouncement(chain, 'pending')).toBe('');
        expect(hudBonusAnnouncement({ type: 'pieces', target: 70 }, 'tracking')).toBe('');
    });

    it('reads the failure clock at a minute, thirty seconds and ten, not on every tick', () => {
        expect(hudTimeWarning(61000, 60000)).toBe('1 minute left');
        expect(hudTimeWarning(60000, 59000)).toBe('');
        expect(hudTimeWarning(31000, 29500)).toBe('30 seconds left');
        expect(hudTimeWarning(10400, 9900)).toBe('10 seconds left');
        // A long stall that passes two marks says the nearer one.
        expect(hudTimeWarning(65000, 25000)).toBe('30 seconds left');
        // Nothing on the first reading, on time bought back (Long Breath), or when it has run out.
        expect(hudTimeWarning(null, 45000)).toBe('');
        expect(hudTimeWarning(20000, 50000)).toBe('');
        expect(hudTimeWarning(900, 0)).toBe('');
        const spoken = [];
        for (let left = 150000, before = null; left >= 0; before = left, left -= 500) {
            const words = hudTimeWarning(before, left);
            if (words) spoken.push(words);
        }
        expect(spoken).toEqual(['1 minute left', '30 seconds left', '10 seconds left']);
    });

    it('says a missed star deadline once, with the goal it missed (Ashen Dawn)', async () => {
        const hud = spokenHud(1);
        expect(await heard(hud)).toBe('');
        hud.updateTime(64000);
        expect(await heard(hud)).toBe('');
        // Past 1:05 the third star is gone; past 1:25 the second.
        hud.updateTime(66000);
        expect(await heard(hud)).toBe('Three stars missed: Finish by 1:05 + 1 bonus');
        hud.statusLive.textContent = '';
        hud.updateTime(70000);
        expect(await heard(hud)).toBe('');
        hud.updateTime(85500);
        expect(await heard(hud)).toBe('Two stars missed: Finish by 1:25');
    });

    it('says a bonus the attempt has lost, and the stars that go with it, in one sentence (Nimbus Veil)', async () => {
        const hud = spokenHud(30);
        // Past 70 pieces the piece bonus is gone; the chain bonus can still earn the third star.
        hud.updateMetrics({ piecesPlaced: 71, bonusResults: [false, false] });
        expect(await heard(hud)).toBe('Bonus missed: Finish within 70 pieces');
        hud.statusLive.textContent = '';
        hud.updateMetrics({ maxCascadeDepth: 4, bonusResults: [true, false] });
        expect(await heard(hud)).toBe('Bonus achieved: Reach a 4-wave chain');
    });

    it('speaks the failure clock’s marks on an orb with a time limit, and starts each attempt silent', async () => {
        const hud = spokenHud(31);
        hud.timeLimit = 150;
        hud.resetMetrics();
        hud.updateTime(1000);
        expect(await heard(hud)).toBe('');
        // The Turning Suns' stars ask for 1:10 and 0:50: by 1:30 both are gone, and the clock has a minute.
        hud.updateTime(90000);
        expect(await heard(hud)).toContain('1 minute left');
        hud.statusLive.textContent = '';
        hud.updateTime(120500);
        expect(await heard(hud)).toBe('30 seconds left');
        hud.updateTime(140200);
        expect(await heard(hud)).toBe('10 seconds left');
        // A retry: nothing is said until something is decided again.
        hud.resetMetrics();
        expect(await heard(hud)).toBe('');
        hud.updateTime(2000);
        expect(await heard(hud)).toBe('');
    });

    it('falls silent once the attempt is over: the outcome sheet tells the whole result', async () => {
        const hud = spokenHud(1);
        hud.updateMetrics({ lines: 20 });
        hud.statusLive.textContent = '';
        await Promise.resolve();
        hud.statusLive.textContent = '';
        hud.markGoalReached({ stars: 1 });
        expect(await heard(hud)).toBe('');
        // A panel without the region (an older fixture) changes nothing and does not throw.
        const plain = liveHud(1);
        expect(() => plain.updateTime(90000)).not.toThrow();
    });
});

describe('Odyssey duel garbage meter ownership', () => {
    it('publishes real pending queues on both wells and clears them at the next round', async () => {
        const { hud } = duelHudFixture();
        const levelConfig = LEVEL_CONFIGS.find((level) => level.mechanics.versus);
        const hybridEngine = new GameplayHybridEngine();
        hybridEngine.configure(levelConfig);
        const session = { levelConfig, hybridEngine, gameState: hybridEngine.createGameState() };
        const match = new OdysseyBotMatch(session, { seed: 1234, isActive: () => true });
        session.duel = match;
        const publish = () => {
            const { playerPendingGarbage, botPendingGarbage, round } = match.getSnapshot();
            hud.updateDuel({ playerPendingGarbage, botPendingGarbage, round });
        };
        try {
            match.multiplayer.garbageQueues[0].enqueue(
                Array.from({ length: 7 }, () => ({ type: 'line', holeMask: 32 })),
            );
            match.multiplayer.garbageQueues[1].enqueue(
                Array.from({ length: 8 }, () => ({ type: 'line', holeMask: 32 })),
            );
            publish();
            expect(hud.playerGarbageTrack.style.getPropertyValue('--garbage-fill')).toBe('0.35');
            expect(hud.botGarbageTrack.style.getPropertyValue('--garbage-fill')).toBe('0.4');
            expect(hud.playerGarbageTrack.dataset.heavy).toBe('false');
            expect(hud.botGarbageTrack.dataset.heavy).toBe('true');
            expect(hud.playerGarbageDisplay.textContent).toBe('Incoming: 7 lines');
            expect(hud.botGarbageDisplay.textContent).toBe('Incoming: 8 lines');

            match.multiplayer.garbageQueues[0].enqueue(
                Array.from({ length: 20 }, () => ({ type: 'line', holeMask: 32 })),
            );
            publish();
            expect(hud.playerGarbageTrack.style.getPropertyValue('--garbage-fill')).toBe('1');
            expect(hud.playerGarbageDisplay.textContent).toBe('Incoming: 27 lines');
            expect(hud.playerGarbageTrack.dataset.heavy).toBe('true');

            match.markTopOut(1);
            match.update(100, 16, {});
            await match.transition;
            for (let frame = 0; frame < 18; frame++) match.update(1000 + frame * 50, 50, {});
            expect(match.round).toBe(2);
            publish();
            [hud.playerGarbageTrack, hud.botGarbageTrack].forEach((meter) => {
                expect(meter.style.getPropertyValue('--garbage-fill')).toBe('0');
                expect(meter.dataset.active).toBe('false');
                expect(meter.dataset.heavy).toBe('false');
            });
            expect(hud.playerGarbageDisplay.textContent).toBe('Incoming: 0 lines');
            expect(hud.botGarbageDisplay.textContent).toBe('Incoming: 0 lines');
        } finally { match.stop(); }
    });

    it('redraws only the rival board on a frame where nothing in the panel changed', () => {
        // Audit 2026-10-18: the whole panel (text, aria, queue, metrics) was rewritten every frame.
        const { hud } = duelHudFixture();
        hud.opponentBoard = { update: vi.fn() };
        hud.updateDuel({ playerPendingGarbage: 2, botPendingGarbage: 1, round: 1 });
        const metrics = vi.spyOn(hud, 'updateMetrics');
        hud.updateDuel({ playerPendingGarbage: 2, botPendingGarbage: 1, round: 1 });
        expect(metrics).not.toHaveBeenCalled();
        expect(hud.opponentBoard.update).toHaveBeenCalledTimes(2);
        hud.updateDuel({ playerPendingGarbage: 3, botPendingGarbage: 1, round: 1 });
        expect(metrics).toHaveBeenCalledOnce();
        expect(hud.playerGarbageDisplay.textContent).toBe('Incoming: 3 lines');
    });

    it('keeps both queues independent as attacks arrive and are consumed', () => {
        const { hud } = duelHudFixture();
        hud.updateDuel({ playerPendingGarbage: 2, botPendingGarbage: 30 });
        expect(hud.playerGarbageTrack.style.getPropertyValue('--garbage-fill')).toBe('0.1');
        expect(hud.botGarbageTrack.style.getPropertyValue('--garbage-fill')).toBe('1');
        expect(hud.playerGarbageTrack.dataset.active).toBe('true');
        expect(hud.botGarbageTrack.dataset.heavy).toBe('true');
        hud.updateDuel({ playerPendingGarbage: 8, botPendingGarbage: 0 });
        expect(hud.playerGarbageTrack.style.getPropertyValue('--garbage-fill')).toBe('0.4');
        expect(hud.playerGarbageTrack.dataset.heavy).toBe('true');
        expect(hud.botGarbageTrack.style.getPropertyValue('--garbage-fill')).toBe('0');
        expect(hud.botGarbageTrack.dataset.active).toBe('false');
        expect(hud.botGarbageTrack.dataset.heavy).toBe('false');
        expect(hud.botGarbageDisplay.classList.contains('has-garbage')).toBe(false);
        expect(hud.playerGarbageDisplay.classList.contains('has-garbage')).toBe(true);
    });

    it('shows one owned human meter in the external well and hides it with the HUD', () => {
        const { hud, well } = duelHudFixture();
        const meter = hud.playerGarbageTrack;
        expect(meter.hidden).toBe(true);
        expect(meter.parentElement).toBeNull();
        hud.show();
        hud.show();
        expect(meter.parentElement).toBe(well);
        expect(well.children).toEqual([meter]);
        expect(meter.hidden).toBe(false);
        expect(meter.ariaHidden).toBe('true');
        hud.hide();
        expect(meter.hidden).toBe(true);
        expect(hud.opponentBoard.setPaused).toHaveBeenLastCalledWith(true);
        hud.show();
        expect(meter.hidden).toBe(false);
        expect(well.children).toEqual([meter]);
        expect(hud.opponentBoard.setPaused).toHaveBeenLastCalledWith(false);
        hud.destroy();
    });

    it('removes the retired meter without touching the shared well or a replacement attempt', () => {
        const first = duelHudFixture();
        const unrelated = node();
        first.well.appendChild(unrelated);
        first.hud.show();
        const retiredMeter = first.hud.playerGarbageTrack;
        const observer = first.hud.opponentBoard;
        first.hud.destroy();
        expect(retiredMeter.parentElement).toBeNull();
        expect(first.hud.playerGarbageTrack).toBeNull();
        expect(observer.dispose).toHaveBeenCalledOnce();
        expect(first.well.children).toEqual([unrelated]);

        const replacement = duelHudFixture({ stage: first.stage, well: first.well });
        replacement.hud.show();
        const activeMeter = replacement.hud.playerGarbageTrack;
        first.hud.destroy();
        expect(first.well.children).toEqual([unrelated, activeMeter]);
        expect(activeMeter.parentElement).toBe(first.well);
        expect(activeMeter.hidden).toBe(false);
        replacement.hud.destroy();
        expect(first.well.children).toEqual([unrelated]);
    });
});
