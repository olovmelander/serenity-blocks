/* eslint-disable no-await-in-loop -- Presence changes restart the visible handoff fade. */
/**
 * A light DOM portal between Odyssey orbs. Gameplay, loading and progression stay
 * with the mode; this view owns only its input, its celebration and its cover.
 *
 * One composition carries the whole handoff. A first-time completion is a reward ceremony
 * (the orb you finished, its stars, then the theme and song it unlocked); the next orb is a
 * teaser beneath it. When the journey moves on, the ceremony departs in place while the same
 * briefing docks over the live world, so attention never restarts on an unrelated screen.
 * Chapters end in an untimed arrival with a breathing companion. A completion names the charm
 * the clear left in the bag, and the first time, the key that uses it.
 *
 * Layouts (data-layout): ceremony → departing → scenic | transit, and chapter.
 * State attributes (variant, world stage, covered, revealing, held) keep their old meanings.
 *
 * An ordinary completion and the opaque transit cover carry the orb's world as art (the orb
 * just cleared, then the orb ahead) inside the portal's orbits. Every action that a key or a
 * pad button really triggers here wears its keycaps: Enter / A for the state's default action
 * (Continue, Begin chapter, Resume, and Pause while travelling), Esc / B for Map.
 */
import {
    appendKeyHint, el, focusOnlyToAnnounce, isSettingsOverSheet,
} from './keystone-sheet.js';
import { createOdysseyCharmPrompt, describeOdysseyCharmsFound } from './odyssey-charm-copy.js';
import { createOdysseyCharmIconNode } from './odyssey-charm-icon-stage.js';
import { getOdysseyLevelBriefing, getOdysseyOrbCardRules } from './odyssey-level-briefing.js';
import {
    ODYSSEY_STAR_SVG, createOdysseyOrbArt, createOdysseyStar, odysseyLevelThemeId,
} from './odyssey-orb-art.js';
import { csIcon } from '../components/cosmic-icons.js';
import { createOdysseyStarNotes } from './odyssey-star-notes.js';
import { describeOdysseyOrbOutcome, odysseyOutcomeInvitesReplay } from './odyssey-outcome-goals.js';
import { createThemeUnlockReward } from './ThemeUnlockReward.js';
import { describeOpenings } from '../effects/breathing/breath-openings.js';
import { breathPosterUrl } from '../effects/breathing/breath-catalogue.js';
import { createChapterBreath, loadBreathPoster, resolveChapterBreathWorld } from './chapter-breath.js';
import { odysseyChapterHorizon } from './odyssey-chapter-horizon.js';
import { odysseyChapterColor } from './odyssey-chapter-look.js';
import { getOdysseyChapterLook } from '../../core/odyssey/data/chapter-looks.js';
import { countWords, getCompletionHoldMs } from './journey-pacing.js';
import { resolveHubThemeThumbnailUrl } from '../serenity-hub/theme-thumbnail-manifest.js';

/** The ceremony fades in place before the briefing docks; the return portal starts beneath it. */
export const DEPARTURE_MS = 340;
/** Fallback waits where Element.getAnimations is unavailable: the dock and the staged ceremony. */
const DOCK_MS = 680;
const CEREMONY_SETTLE_MS = { reward: 2700, brief: 1600 };
/** Entrance motion is short; long or endless animations (the Continue fill, shimmers) never gate. */
const ENTRANCE_ANIMATION_LIMIT_MS = 4000;
/** Let a chapter's title settle before the breathing light starts to move. */
const BREATH_DELAY_MS = 900;
// A first arrival (entrance 'reveal') leaves the world alone this long before its words come in
// (odyssey-flow.css --ody-arrival-room), and its breathing light begins once it has faded in.
const ARRIVAL_ROOM_MS = 1400;
const ARRIVAL_BREATH_MS = 2200;

function formatTally(results) {
    const tally = [];
    if (Number.isFinite(results?.score)) tally.push(`${results.score.toLocaleString()} points`);
    if (Number.isFinite(results?.time) && results.time >= 0) {
        const seconds = Math.floor(results.time);
        tally.push(`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`);
    }
    return tally.join(' · ');
}

/** The orb's stars: Odyssey's one star (odyssey-orb-art.js), earned ones filled in gold. */
function createStarRow(results) {
    if (!Number.isFinite(results?.stars)) return null;
    const stars = Math.max(0, Math.min(3, Math.floor(results.stars)));
    const starRow = el('div', 'ody-flow__stars');
    starRow.role = 'img';
    starRow.ariaLabel = `${stars} of 3 stars earned`;
    for (let index = 0; index < 3; index += 1) {
        const star = el('span', index < stars ? 'sb-ody-star is-earned' : 'sb-ody-star');
        star.innerHTML = ODYSSEY_STAR_SVG;
        star.ariaHidden = 'true';
        star.style.setProperty('--i', String(index));
        starRow.appendChild(star);
    }
    return starRow;
}

function destinationArtwork(level) {
    const themeId = level?.theme?.primary;
    const url = themeId ? resolveHubThemeThumbnailUrl(themeId, undefined, null) : null;
    if (!url) return null;
    const image = el('img', 'ody-flow__dest-art');
    image.src = url;
    image.alt = '';
    image.width = 56;
    image.height = 56;
    image.decoding = 'async';
    image.ariaHidden = 'true';
    image.addEventListener?.('error', () => { image.hidden = true; }, { once: true });
    return image;
}

/** A rival wears VS and a chapter boss its crown, as the map marks them. */
function orbKind(orb) {
    if (orb?.mechanics?.versus) return 'rival';
    return orb?.chapterBoss ? 'boss' : null;
}

/** One orb's world in its rings: `which` names it for the layout ('done' or 'next'). */
function createOrbArt(orb, state, which) {
    if (!orb) return null;
    const art = createOdysseyOrbArt({
        themeId: odysseyLevelThemeId(orb),
        chapter: orb.chapter ?? null,
        state,
        kind: orbKind(orb),
        number: orb.id ?? null,
        className: 'ody-flow__orb',
    });
    if (art?.dataset) art.dataset.orb = which;
    return art;
}

/** Relabel a button without dropping its keycaps (the label is its first text node). */
function setButtonLabel(button, text) {
    const label = button.firstChild;
    if (label && label.nodeType === 3) label.nodeValue = text;
    else button.textContent = text;
}

/**
 * @param {object} options
 * @returns {HTMLElement} Mount before calling cover(). dispose() cancels all waits.
 */
export function createJourneyFlowOverlay({
    variant = 'completion',
    level = null,
    nextLevel = null,
    chapter = null,
    fromChapter = null,
    results = null,
    autoContinue = true,
    reducedMotion = false,
    nowPlaying = false,
    orientation = [],
    destinationPrefix = 'First',
    arrivalEyebrow = null,
    arrivalPrimary = null,
    entrance = 'direct',
    canReplay = false,
    onChoose = () => {},
    onAutoContinueChange = () => {},
} = {}) {
    let transitActive = variant === 'transit';
    let presentationVariant = variant;
    let chooseHandler = onChoose;
    const crossesChapter = Boolean(level && nextLevel && level.chapter !== nextLevel.chapter);
    const modal = el('div', `ody-flow ody-flow--${variant}`);
    modal.id = 'odyssey-flow-overlay';
    modal.dataset.odysseyWheelLock = 'true';
    modal.dataset.variant = variant;
    // 'afterglow': the well just played its showpiece; the scrim dims slowly over its last light.
    modal.dataset.entrance = entrance;
    let arrivalRoomMs = entrance === 'reveal' && !reducedMotion ? ARRIVAL_ROOM_MS : 0;
    if (arrivalRoomMs) modal.style.setProperty('--ody-arrival-room', `${arrivalRoomMs}ms`);
    modal.dataset.reducedMotion = String(reducedMotion);
    modal.dataset.crossesChapter = String(crossesChapter);
    modal.role = 'dialog';
    modal.ariaModal = 'true';
    modal.visibilityGeneration = 0;
    modal.ariaLabel = variant === 'chapter' ? 'A new chapter' : 'Continue your Odyssey';
    const chapterId = chapter?.id || nextLevel?.chapter || level?.chapter || 1;
    // A crossing arrives in the next chapter's breathing world: its picture loads during the ceremony.
    if (crossesChapter) loadBreathPoster(resolveChapterBreathWorld(chapterId)?.poster);
    // The overlay wears a chapter (the one table, chapter-looks.js): its light as the accent
    // colour here, its glass and inks through the stylesheet (data-ody-chapter).
    const wearChapter = (id) => {
        modal.dataset.odyChapter = String(getOdysseyChapterLook(id).id);
        modal.style.setProperty('--ody-flow-color', odysseyChapterColor(id));
    };
    // A chapter's last ceremony keeps its own colour; the next chapter's arrives with the journey.
    wearChapter(variant === 'completion' && crossesChapter ? level.chapter : chapterId);

    // The portal's orbits frame the orb's world: the orb just cleared on an ordinary completion,
    // the orb ahead on the opaque cover. A first-time reward brings its own art instead.
    const hero = el('div', 'ody-flow__art');
    hero.ariaHidden = 'true';
    const portal = el('div', 'ody-flow__portal');
    ['halo', 'orbit', 'orbit ody-flow__orbit--inner', 'trail', 'trail ody-flow__trail--second'].forEach((part) => {
        portal.appendChild(el('span', `ody-flow__${part}`));
    });
    hero.appendChild(portal);
    [
        variant === 'completion' ? createOrbArt(level, 'cleared', 'done') : null,
        createOrbArt(nextLevel, 'next', 'next'),
    ].filter(Boolean).forEach((art) => hero.appendChild(art));

    const content = el('section', 'ody-flow__content');
    content.appendChild(hero);
    const chapterCopy = [];
    const eyebrow = {
        chapter: arrivalEyebrow || `Chapter ${chapterId} · A new horizon`,
        transit: 'Your journey continues',
        completion: `Orb ${level?.id || ''} · Complete`,
    }[variant];
    const recognition = el('p', 'ody-flow__recognition');
    recognition.hidden = true;
    content.appendChild(recognition);
    const eyebrowNode = focusOnlyToAnnounce(el('p', 'ody-flow__eyebrow', eyebrow));
    content.appendChild(eyebrowNode);
    // The orb just finished is the hero of its own completion, not the next destination.
    const achievement = variant === 'completion' && level?.name
        ? el('p', 'ody-flow__achievement', level.name) : null;
    if (achievement) content.appendChild(achievement);
    const starRow = variant === 'completion' ? createStarRow(results) : null;
    const tallyText = variant === 'completion' ? formatTally(results) : '';
    if (starRow || tallyText) {
        const score = el('div', 'ody-flow__score');
        if (starRow) score.appendChild(starRow);
        if (tallyText) score.appendChild(el('p', 'ody-flow__tally', tallyText));
        content.appendChild(score);
    }
    // What the clear did to the save, and the next star with this attempt's shortfall in its
    // own numbers; the results sheet lists every goal (odyssey-star-notes.js).
    const outcomeGoals = variant === 'completion' ? describeOdysseyOrbOutcome(level, results) : null;
    const starNotes = createOdysseyStarNotes(outcomeGoals, { className: 'ody-flow__star-notes' });
    if (starNotes) content.appendChild(starNotes.node);
    const themeReward = variant === 'completion'
        ? createThemeUnlockReward(results?.themeUnlock, { reducedMotion, variant: 'ceremony', nowPlaying }) : null;
    if (themeReward) {
        modal.dataset.themeReward = 'true';
        content.appendChild(themeReward);
    }
    // What the clear left in the bag: one line, and a charm never held before with its lesson.
    const found = variant === 'completion' ? describeOdysseyCharmsFound(results) : null;
    const foundNode = found ? el('p', 'ody-flow__found') : null;
    if (foundNode) {
        // Each charm found as its own icon, then the words; the set's charm (filled: in the bag)
        // only when there is no icon.
        const icons = found.ids.map((id) => createOdysseyCharmIconNode(id)).filter(Boolean);
        const line = el('span', 'ody-flow__found-line');
        icons.forEach((icon) => line.appendChild(icon));
        if (!icons.length) {
            const mark = el('span', 'ody-flow__found-mark');
            mark.ariaHidden = 'true';
            mark.innerHTML = csIcon('charm', 18, 'cs-icon--solid');
            line.appendChild(mark);
        }
        line.appendChild(el('span', '', found.text));
        foundNode.appendChild(line);
        // Its name, what it does and how to use it, in the order of the HUD's tiles.
        found.lessons.forEach((lesson) => {
            const row = el('span', 'ody-flow__lesson');
            if (row.dataset) row.dataset.charm = lesson.id;
            row.appendChild(el('b', 'ody-flow__lesson-name', lesson.name));
            row.appendChild(el('span', 'ody-flow__lesson-rule', lesson.rule));
            const use = el('span', 'ody-flow__lesson-use');
            const prompt = createOdysseyCharmPrompt(lesson);
            if (prompt) use.appendChild(prompt);
            use.appendChild(el('span', '', ' during an orb.'));
            row.appendChild(use);
            foundNode.appendChild(row);
        });
        if (found.lessons.length) foundNode.dataset.lessons = String(found.lessons.length);
        content.appendChild(foundNode);
    }

    // The next orb: a quiet teaser under the ceremony, the briefing during travel.
    const nextBlock = el('div', 'ody-flow__next');
    const nextEyebrowText = crossesChapter
        ? `Chapter ${level?.chapter} complete · Next, Chapter ${nextLevel?.chapter}`
        : `Next · Orb ${nextLevel?.id || ''}`;
    const nextEyebrow = nextLevel ? el('p', 'ody-flow__next-label', nextEyebrowText) : null;
    if (nextEyebrow) nextBlock.appendChild(nextEyebrow);
    // A finished chapter opens a breathing world and the Sukha session that features it: said
    // once, with the next chapter, whose arrival you then breathe in that world.
    const opened = variant === 'completion' && crossesChapter ? describeOpenings(results?.breathUnlock) : null;
    const breathOpening = opened ? el('p', 'ody-flow__breath-opening') : null;
    if (breathOpening) {
        if (opened.worlds[0]) {
            const art = el('i', 'ody-flow__breath-art');
            art.ariaHidden = 'true';
            art.style.backgroundImage = `url("${breathPosterUrl(opened.worlds[0].id)}")`;
            breathOpening.appendChild(art);
        }
        breathOpening.appendChild(el('span', 'ody-flow__breath-label', 'New breath'));
        breathOpening.appendChild(el('span', 'ody-flow__breath-line', opened.line));
        nextBlock.appendChild(breathOpening);
    }
    const destinationArt = nextLevel ? destinationArtwork(nextLevel) : null;
    if (destinationArt) nextBlock.appendChild(destinationArt);
    let title = variant === 'chapter' ? chapter?.name : nextLevel?.name;
    if (variant === 'completion' && crossesChapter && chapter?.name) title = chapter.name;
    const titleNode = focusOnlyToAnnounce(el('h2', 'ody-flow__title', title || 'The journey continues'));
    nextBlock.appendChild(titleNode);
    const writeChapterHeading = () => {
        const name = chapter?.name || 'A new horizon';
        titleNode.textContent = name;
        // Keep the entire name in one focusable heading. Give the
        // second half a quieter line, even on a narrow arrival.
        const cut = name.search(/ & | Encore$/);
        if (cut > 0) {
            titleNode.replaceChildren?.(name.slice(0, cut), el('span', 'ody-flow__qualifier', name.slice(cut)));
        }
        eyebrowNode.textContent = arrivalEyebrow || (chapterId === 1
            ? 'Chapter 1 · A new horizon' : `Chapter ${chapterId}`);
        const drawing = el('span', 'ody-flow__horizon');
        drawing.ariaHidden = 'true';
        drawing.innerHTML = odysseyChapterHorizon(chapterId);
        eyebrowNode.appendChild(drawing);
    };
    if (variant === 'chapter') writeChapterHeading();
    if (chapter) {
        // The chapter's name and its one-line promise. Its scenery is described in the Atlas
        // (odyssey-navigator-model.js), beside the picture; an arrival says what is played next.
        if (chapter?.subtitle) chapterCopy.push(el('p', 'ody-flow__subtitle', chapter.subtitle));
        // A first arrival carries the few things a new traveller needs to know.
        if (orientation.length) {
            const notes = el('ul', 'ody-flow__orientation');
            notes.ariaLabel = 'How the journey works';
            orientation.forEach((line) => notes.appendChild(el('li', '', line)));
            chapterCopy.push(notes);
        }
        chapterCopy.forEach((node) => {
            node.hidden = variant !== 'chapter';
            nextBlock.appendChild(node);
        });
    }
    // The chapter you leave speaks once more while the world carries you out of it.
    const farewell = crossesChapter && fromChapter?.narrative?.outro
        ? el('p', 'ody-flow__farewell', fromChapter.narrative.outro) : null;
    if (farewell) {
        farewell.hidden = true;
        nextBlock.appendChild(farewell);
    }
    let destination = null;
    let destinationLabel = null;
    let briefing = null;
    let changes = null;
    let arrivalRules = null;
    // An arrival briefs the chapter's first orb as it stands, never as a change from the orb
    // before it (a duel, whose "solo play resumes" says nothing on a chapter opened out of
    // order): its time limit first, then what changes the first move, then the rest. The
    // ceremony's list of changes gives way to it when the arrival shows.
    const showArrivalRules = () => {
        if (!arrivalRules) return;
        changes.hidden = true;
        arrivalRules.hidden = arrivalRules.children.length === 0;
    };
    if (nextLevel) {
        briefing = getOdysseyLevelBriefing(nextLevel, level);
        destination = el('p', 'ody-flow__destination');
        const nextLabel = `Next · Orb ${nextLevel.id}${variant === 'chapter' ? ` · ${nextLevel.name}` : ''}`;
        destinationLabel = el('span', 'ody-flow__orb-label', variant === 'chapter'
            ? `${destinationPrefix} · Orb ${nextLevel.id} · ${nextLevel.name}` : nextLabel);
        if (crossesChapter && variant === 'completion') {
            destinationLabel.textContent = `First · Orb ${nextLevel.id} · ${nextLevel.name}`;
        }
        destination.appendChild(destinationLabel);
        destination.appendChild(el('span', 'ody-flow__goal', briefing.goal));
        nextBlock.appendChild(destination);
        changes = el('ul', 'ody-flow__changes');
        changes.ariaLabel = 'What changes next';
        briefing.changes.forEach((change) => changes.appendChild(el('li', '', change)));
        changes.hidden = briefing.changes.length === 0;
        nextBlock.appendChild(changes);
        arrivalRules = el('ul', 'ody-flow__changes');
        arrivalRules.ariaLabel = 'What to know';
        [briefing.deadline, ...getOdysseyOrbCardRules(nextLevel).rules].filter(Boolean).slice(0, 3)
            .forEach((rule) => arrivalRules.appendChild(el('li', '', rule)));
        arrivalRules.hidden = true;
        nextBlock.appendChild(arrivalRules);
        if (variant === 'chapter') showArrivalRules();
    }
    content.appendChild(nextBlock);

    const status = el('p', 'ody-flow__status');
    status.role = 'status';
    status.ariaLive = 'polite';
    content.appendChild(status);
    const progress = el('div', 'ody-flow__progress');
    progress.ariaHidden = 'true';
    progress.appendChild(el('span', 'ody-flow__progress-fill'));
    content.appendChild(progress);

    const actions = el('div', 'ody-flow__actions');
    const primary = el(
        'button',
        'sb-btn sb-btn--primary ody-flow__primary',
        variant === 'chapter' ? (arrivalPrimary || 'Begin chapter') : 'Continue now',
    );
    primary.type = 'button';
    primary.dataset.flowAction = 'next';
    primary.hidden = variant === 'transit';
    // Enter (away from a focused control) and A (on the heading or the primary) choose it.
    appendKeyHint(primary, 'Enter', 'A');
    const resume = el('button', 'sb-btn sb-btn--primary', 'Resume journey');
    resume.type = 'button';
    resume.dataset.flowAction = 'resume';
    resume.hidden = true;
    appendKeyHint(resume, 'Enter', 'A');
    const pause = el('button', 'sb-btn ody-flow__quiet', 'Pause');
    pause.type = 'button';
    pause.dataset.flowAction = 'pause';
    pause.hidden = variant === 'chapter' || (variant === 'completion' && !autoContinue);
    // While travelling Pause is the default action (it holds focus, and Enter or A press it);
    // beside Continue its caps stay hidden (odyssey-flow.css).
    appendKeyHint(pause, 'Enter', 'A');
    // A star still missing from the save: play the orb again from here (R). The flow banks this
    // clear first and restarts through the attempt's own lifecycle (odyssey-journey-flow.js).
    const replay = el('button', 'sb-btn ody-flow__quiet', 'Play again');
    replay.type = 'button';
    replay.dataset.flowAction = 'replay';
    replay.hidden = !canReplay || variant !== 'completion' || !odysseyOutcomeInvitesReplay(outcomeGoals);
    appendKeyHint(replay, 'R');
    const details = el('button', 'sb-btn ody-flow__quiet', 'Results');
    details.type = 'button';
    details.dataset.flowAction = 'details';
    details.hidden = variant !== 'completion';
    const map = el('button', 'sb-btn ody-flow__quiet', 'Map');
    map.type = 'button';
    map.dataset.flowAction = 'map';
    // Escape and B are the way back in every state (sheet-input backSelector).
    appendKeyHint(map, 'Esc', 'B');
    [primary, resume, pause, replay, details, map].forEach((button) => actions.appendChild(button));
    content.appendChild(actions);

    let checkbox = null;
    let preference = null;
    if (variant === 'completion') {
        preference = el('label', 'ody-flow__preference');
        checkbox = el('input');
        checkbox.type = 'checkbox';
        checkbox.checked = Boolean(autoContinue);
        preference.appendChild(checkbox);
        preference.appendChild(el('span', '', 'Flow to the next orb automatically'));
        content.appendChild(preference);
    }
    if (chapter || variant === 'chapter') {
        // Said beside Begin chapter, in the action bar that stays in view however short the window.
        const breath = el('p', 'ody-flow__breath', 'Rest here with the light for as long as you like.');
        breath.hidden = variant !== 'chapter';
        actions.appendChild(breath);
        chapterCopy.push(breath);
    }
    modal.appendChild(content);

    let disposed = false;
    let retained = false;
    let chosen = false;
    let held = false;
    let visibilityHeld = false;
    let scenicStage = null;
    let scenicReadingHeld = false;
    let farewellDropped = false;
    let departing = false;
    let autoTimer = null;
    let breathGuide = null;
    let breathTimer = null;
    const fadingGuides = new Set();
    const timers = new Set();
    const pending = new Set();
    const visibilityWaiters = new Set();
    const listeners = [];
    const autoContinueMs = getCompletionHoldMs({
        hasReward: Boolean(themeReward),
        rewardWords: themeReward?.readingWords || 0,
        briefingWords: countWords(
            nextEyebrow?.textContent,
            breathOpening?.textContent,
            titleNode.textContent,
            briefing?.goal,
            briefing?.changes,
            starNotes?.words,
            found?.words,
        ),
    });
    modal.autoContinueMs = autoContinueMs;
    modal.style.setProperty('--ody-flow-hold', `${autoContinueMs}ms`);
    // (a hold timer can outlive its page in a torn-down window or test: no document, not visible)
    const isVisible = () => typeof document !== 'undefined' && !document.hidden
        && document.hasFocus?.() !== false;
    const transitStatus = () => {
        if (crossesChapter && presentationVariant === 'transit' && !modal.dataset.chapterShown) {
            return {
                emerging: 'The chapter closes behind you…',
                travel: `Crossing into Chapter ${nextLevel?.chapter || chapterId}…`,
                entering: 'Entering the first orb…',
            }[scenicStage] || 'A new horizon is near…';
        }
        return {
            emerging: 'Returning to the journey…',
            travel: 'Following the path to your next orb…',
            entering: 'Entering your next orb…',
        }[scenicStage] || 'Preparing your next orb…';
    };
    const listen = (target, type, handler, capture = false) => {
        target.addEventListener(type, handler, capture);
        listeners.push(() => target.removeEventListener(type, handler, capture));
    };
    const later = (callback, milliseconds) => {
        const timer = setTimeout(() => {
            timers.delete(timer);
            callback();
        }, milliseconds);
        timers.add(timer);
        return timer;
    };
    const wait = (milliseconds) => new Promise((resolve) => {
        if (disposed || retained) { resolve(false); return; }
        pending.add(resolve);
        later(() => { pending.delete(resolve); resolve(!disposed); }, milliseconds);
    });
    const stopAuto = () => {
        clearTimeout(autoTimer);
        timers.delete(autoTimer);
        autoTimer = null;
        modal.dataset.autoRunning = 'false';
        if (modal.dataset.autoState === 'running') modal.dataset.autoState = 'held';
        pause.disabled = !transitActive;
    };
    const stopBreath = ({ fade = false } = {}) => {
        clearTimeout(breathTimer);
        timers.delete(breathTimer);
        breathTimer = null;
        const guide = breathGuide;
        breathGuide = null;
        if (!guide) return;
        if (!fade || reducedMotion) {
            guide.dispose();
            return;
        }
        // A departing chapter lets its light fade with the text before it is removed.
        guide.pause();
        guide.dataset.leaving = 'true';
        fadingGuides.add(guide);
        later(() => {
            fadingGuides.delete(guide);
            guide.dispose();
        }, DEPARTURE_MS);
    };
    const disposeFadingGuides = () => {
        fadingGuides.forEach((guide) => guide.dispose());
        fadingGuides.clear();
    };
    const pauseBreath = () => {
        clearTimeout(breathTimer);
        timers.delete(breathTimer);
        breathTimer = null;
        breathGuide?.pause();
    };
    const resumeBreath = () => {
        if (!breathGuide || presentationVariant !== 'chapter' || disposed || retained || visibilityHeld) return;
        // The light of a first arrival is still out of sight while the world has its moment.
        const room = arrivalRoomMs ? arrivalRoomMs + ARRIVAL_BREATH_MS : 0;
        arrivalRoomMs = 0;
        breathTimer = later(() => {
            breathTimer = null;
            if (presentationVariant === 'chapter' && !visibilityHeld && isVisible()) breathGuide?.start();
        }, BREATH_DELAY_MS + room);
    };
    const mountBreath = () => {
        if (breathGuide || disposed || retained) return;
        const world = resolveChapterBreathWorld(chapterId);
        // The world this chapter just opened is yours from here: the arrival says so.
        const worldOpened = Boolean(world && results?.breathUnlock?.worlds?.includes(world.id));
        breathGuide = createChapterBreath({ reducedMotion, world: world && { ...world, opened: worldOpened } });
        modal.appendChild(breathGuide);
        resumeBreath();
    };
    const hold = () => {
        if (disposed || chosen || transitActive) return;
        themeReward?.suppressCelebration?.();
        held = true;
        stopAuto();
        if (presentationVariant === 'completion') status.textContent = 'Paused. Continue when you’re ready.';
    };
    // The countdown runs only while everything it asks about is in view: the reward, the charm
    // line and the next orb, and every visible control (Continue, Pause, Play again, Results,
    // Map and the preference), so it never carries on while the player cannot reach a way to
    // stop it.
    const isClipped = () => {
        const height = window.innerHeight || document.documentElement?.clientHeight;
        if (!height) return false;
        return [
            themeReward, foundNode, nextBlock, primary, resume, pause, replay, details, map, preference,
        ].some((node) => {
            const bounds = node?.getBoundingClientRect?.();
            return Boolean(bounds && bounds.bottom > bounds.top
                && (bounds.bottom > height - 8 || bounds.top < 0));
        });
    };
    const holdForReading = () => {
        if (!autoTimer || transitActive || disposed || chosen) return;
        if (isClipped()) {
            hold();
            status.textContent = 'Paused to give you time to read. Continue when you’re ready.';
        }
    };
    const choose = (choice) => {
        if (disposed || chosen) return;
        if (choice === 'next' && (visibilityHeld || !isVisible())) {
            hold();
            return;
        }
        chosen = true;
        stopAuto();
        chooseHandler(choice);
    };
    const suspend = () => {
        if (disposed || retained) return;
        themeReward?.suppressCelebration?.();
        modal.visibilityGeneration += 1;
        hold();
        pauseBreath();
        visibilityHeld = true;
        modal.inert = false;
        modal.dataset.visibilityHeld = 'true';
        resume.hidden = false;
        primary.hidden = true;
        pause.hidden = true;
        status.textContent = 'Journey paused. Resume when you’re ready.';
    };
    const resumeVisible = () => {
        if (disposed || !isVisible()) return;
        visibilityHeld = false;
        modal.dataset.visibilityHeld = 'false';
        modal.inert = modal.dataset.revealing === 'true';
        resume.hidden = true;
        primary.hidden = transitActive;
        pause.hidden = !transitActive && (presentationVariant !== 'completion' || !autoContinue);
        status.textContent = transitActive
            ? transitStatus() : 'Continue when you’re ready.';
        if (presentationVariant === 'chapter') status.textContent = '';
        visibilityWaiters.forEach((resolve) => resolve(true));
        visibilityWaiters.clear();
        resumeBreath();
        (transitActive ? pause : primary).focus({ preventScroll: presentationVariant !== 'chapter' });
    };
    const holdScenicForReading = () => {
        if (!scenicStage || scenicReadingHeld || disposed || retained || departing
            || modal.dataset.revealing === 'true') return;
        const clipped = () => {
            const bounds = pause.getBoundingClientRect?.();
            const height = window.innerHeight || document.documentElement?.clientHeight;
            const controlClipped = bounds && height && (bounds.bottom > height - 8 || bounds.top < 0);
            const textClipped = content.clientHeight > 0 && content.scrollHeight > content.clientHeight + 1;
            return Boolean(textClipped || controlClipped);
        };
        if (!clipped()) return;
        // The farewell is flavour (the arrival tells the new story): it gives way on a small
        // screen before the journey would have to stop for reading.
        if (farewell && !farewell.hidden) {
            farewellDropped = true;
            farewell.hidden = true;
            if (!clipped()) return;
        }
        // The player may explicitly resume after reading the scrolling briefing.
        // Further layout checks must not trap that choice in repeated auto-holds.
        scenicReadingHeld = true;
        suspend();
        status.textContent = 'Journey paused to give you time to read. Resume when you’re ready.';
        resume.focus({ preventScroll: true });
    };
    // Reading room is measured once entrance motion has really finished: on a busy frame
    // the animation can start late, so a fixed timer could measure a still-shifted box.
    const afterEntrance = (root, callback, fallbackMs) => {
        if (typeof root.getAnimations !== 'function') {
            later(callback, fallbackMs);
            return;
        }
        later(() => {
            if (disposed || retained) return;
            const entering = root.getAnimations({ subtree: true }).filter((animation) => {
                const end = animation.effect?.getComputedTiming?.().endTime;
                return animation.animationName !== 'ody-flow-fill'
                    && Number.isFinite(end) && end <= ENTRANCE_ANIMATION_LIMIT_MS
                    && animation.playState !== 'finished';
            });
            Promise.all(entering.map((animation) => animation.finished.catch(() => null))).then(() => {
                if (!disposed && !retained) callback();
            });
        }, 0);
    };
    // A departing composition keeps its layout while it fades; the next one takes over after.
    const syncLayout = () => {
        modal.dataset.departing = String(departing);
        if (departing) return;
        let layout = 'transit';
        if (presentationVariant === 'completion') layout = 'ceremony';
        else if (presentationVariant === 'chapter') layout = 'chapter';
        else if (scenicStage) layout = 'scenic';
        const changed = modal.dataset.layout !== layout;
        modal.dataset.layout = layout;
        if (changed && destinationArt) {
            // Carry the same loaded thumbnail from travel to the goal.
            if (layout === 'chapter') destination.appendChild(destinationArt);
            else if (destinationArt.parentNode === destination) nextBlock.insertBefore(destinationArt, titleNode);
        }
        if (farewell) {
            farewell.hidden = farewellDropped || layout !== 'scenic' || !crossesChapter
                || Boolean(modal.dataset.chapterShown);
        }
        // Entrance motion shifts boxes; measure reading room once the new layout has settled.
        if (changed && layout === 'scenic') afterEntrance(content, holdScenicForReading, reducedMotion ? 0 : DOCK_MS);
    };
    // The visible composition fades in place, then the next layout takes over.
    const depart = (onHidden) => {
        if (reducedMotion || departing) {
            onHidden?.();
            syncLayout();
            return;
        }
        departing = true;
        syncLayout();
        later(() => {
            if (disposed || retained || !departing) return;
            departing = false;
            onHidden?.();
            syncLayout();
        }, DEPARTURE_MS);
    };

    modal.hold = () => {
        if (modal.dataset.revealing === 'true') suspend();
        else hold();
    };
    modal.setStatus = (text) => {
        if (!disposed && !retained && !visibilityHeld) status.textContent = text;
    };
    modal.waitUntilVisible = () => {
        if (disposed || retained) return Promise.resolve(false);
        if (!visibilityHeld && isVisible()) return Promise.resolve(true);
        if (!visibilityHeld) suspend();
        return new Promise((resolve) => { visibilityWaiters.add(resolve); });
    };
    modal.dispose = () => {
        if (disposed) return;
        disposed = true;
        themeReward?.dispose?.();
        stopBreath();
        disposeFadingGuides();
        timers.forEach(clearTimeout);
        timers.clear();
        listeners.forEach((remove) => remove());
        pending.forEach((resolve) => resolve(false));
        pending.clear();
        visibilityWaiters.forEach((resolve) => resolve(false));
        visibilityWaiters.clear();
        modal.remove();
    };
    modal.cover = async () => {
        if (disposed || retained) return false;
        modal.dataset.covered = 'true';
        if (scenicStage) modal.dataset.scenicCovered = 'true';
        // A retained completion is already visible and becomes opaque in place.
        // Allow its cover to paint without replaying the separate portal entrance.
        return wait(reducedMotion || modal.dataset.continuation === 'true' ? 100 : 420);
    };
    modal.reveal = async () => {
        if (disposed || retained) return false;
        modal.dataset.revealing = 'true';
        modal.inert = !visibilityHeld;
        while (!disposed && !retained) {
            if (!await modal.waitUntilVisible()) return false;
            const generation = modal.visibilityGeneration;
            if (!await wait(reducedMotion ? 100 : 360)) return false;
            if (!visibilityHeld && isVisible() && generation === modal.visibilityGeneration) break;
        }
        if (disposed || retained) return false;
        // Keep visibility ownership through the caller's ready cue. The caller
        // disposes immediately before gameplay starts; a blurred reveal can still
        // restore this surface and require a deliberate Resume.
        modal.dataset.revealed = 'true';
        return true;
    };
    modal.retainCover = () => {
        if (disposed || retained) return;
        retained = true;
        departing = false;
        themeReward?.suppressCelebration?.();
        themeReward?.dispose?.();
        stopBreath();
        disposeFadingGuides();
        scenicStage = null;
        delete modal.dataset.worldStage;
        delete modal.dataset.scenicCovered;
        chosen = true;
        stopAuto();
        timers.forEach(clearTimeout);
        timers.clear();
        listeners.forEach((remove) => remove());
        pending.forEach((resolve) => resolve(false));
        pending.clear();
        visibilityWaiters.forEach((resolve) => resolve(false));
        visibilityWaiters.clear();
        modal.dataset.covered = 'true';
        modal.dataset.revealing = 'false';
        modal.dataset.revealed = 'false';
        modal.dataset.visibilityHeld = 'false';
        modal.dataset.retained = 'true';
        modal.dataset.layout = 'transit';
        modal.dataset.departing = 'false';
        modal.inert = false;
        [primary, resume, pause, details, map, checkbox].filter(Boolean).forEach((node) => {
            node.disabled = true;
        });
        status.textContent = 'Returning to the map…';
    };
    // Transfer this same composition and presence owner to preparation. Only Map
    // can end this second phase; Pause can hold it until a deliberate Resume.
    modal.beginTransit = ({ onChoose: nextChoose } = {}) => {
        if (disposed || retained || transitActive) return false;
        themeReward?.suppressCelebration?.();
        transitActive = true;
        if (nextChoose) chooseHandler = nextChoose;
        chosen = false;
        stopAuto();
        // The countdown belongs to the ceremony; no later action shows its frozen fill.
        modal.dataset.autoState = 'off';
        const departedFrom = presentationVariant;
        stopBreath({ fade: departedFrom === 'chapter' });
        if (crossesChapter) wearChapter(chapterId);
        const continuation = departedFrom === 'completion';
        presentationVariant = 'transit';
        modal.className = `ody-flow ody-flow--transit${continuation ? ' ody-flow--continuation' : ''}`;
        modal.dataset.continuation = String(continuation);
        modal.dataset.variant = 'transit';
        modal.dataset.covered = 'true';
        modal.dataset.revealing = 'false';
        modal.dataset.revealed = 'false';
        modal.ariaLabel = 'Continue your Odyssey';
        modal.inert = false;
        primary.hidden = true;
        details.hidden = true;
        replay.hidden = true;
        pause.hidden = visibilityHeld;
        if (preference) preference.ariaHidden = 'true';
        if (checkbox) checkbox.disabled = true;
        const writeTravelBrief = () => {
            chapterCopy.forEach((node) => { node.hidden = true; });
            recognition.hidden = true;
            if (!continuation) eyebrowNode.textContent = 'Your journey continues';
            // Before a chapter arrival the briefing names the place ahead; afterwards, the orb.
            const towardChapter = continuation && crossesChapter && chapter?.name;
            titleNode.textContent = towardChapter ? chapter.name : (nextLevel?.name || 'The journey continues');
            if (destinationLabel) {
                destinationLabel.textContent = towardChapter
                    ? `First · Orb ${nextLevel.id} · ${nextLevel.name}` : `Next · Orb ${nextLevel.id}`;
            }
            if (nextEyebrow && !towardChapter) nextEyebrow.textContent = `Next · Orb ${nextLevel?.id || ''}`;
        };
        if (!visibilityHeld) {
            status.textContent = 'Preparing your next orb…';
            pause.focus({ preventScroll: true });
        }
        // Pause and Map take over immediately. Keep the chapter heading,
        // drawing and goal in place until the outgoing light has faded.
        if (departedFrom === 'chapter') depart(writeTravelBrief);
        else {
            writeTravelBrief();
            if (continuation) depart();
            else syncLayout();
        }
        return true;
    };
    // A chapter arrival is the same presence owner with an untimed Begin action.
    // Authored narrative appears only after the caller has settled the new vista.
    modal.showChapter = ({ onChoose: nextChoose, completedChapter = null } = {}) => {
        if (disposed || retained || !transitActive) return false;
        if (themeReward) themeReward.hidden = true;
        if (foundNode) foundNode.hidden = true;
        transitActive = false;
        presentationVariant = 'chapter';
        scenicStage = null;
        departing = false;
        chosen = false;
        if (nextChoose) chooseHandler = nextChoose;
        stopAuto();
        modal.dataset.autoState = 'off';
        modal.className = 'ody-flow ody-flow--chapter';
        modal.dataset.variant = 'chapter';
        modal.dataset.chapterShown = 'true';
        modal.dataset.continuation = 'false';
        modal.dataset.covered = 'false';
        modal.dataset.revealing = 'false';
        modal.dataset.revealed = 'false';
        delete modal.dataset.worldStage;
        delete modal.dataset.scenicCovered;
        modal.ariaLabel = 'A new chapter';
        modal.inert = false;
        if (completedChapter?.id) {
            const counted = Number.isFinite(completedChapter.completed) && Number.isFinite(completedChapter.total);
            // Claim the chapter complete only when the save agrees (orbs can be skipped with unlockAll).
            const complete = !counted || completedChapter.completed >= completedChapter.total;
            const facts = [`Chapter ${completedChapter.id} ${complete ? 'complete' : 'behind you'}`];
            if (counted) facts.push(`${completedChapter.completed} of ${completedChapter.total} orbs`);
            const starred = Number.isFinite(completedChapter.stars) && Number.isFinite(completedChapter.maxStars);
            recognition.textContent = '';
            if (complete) {
                // A chapter complete is marked with the set's check (a CSS ✓ until 2026-11-30).
                const check = el('span', 'ody-flow__recognition-check');
                check.ariaHidden = 'true';
                check.innerHTML = csIcon('check', 14);
                recognition.appendChild(check);
            }
            recognition.appendChild(el('span', '', `${facts.join(' · ')}${starred ? ' · ' : ''}`));
            if (starred) {
                // The stars counted with Odyssey's one star; "stars" is said to readers.
                const tally = el('span', 'ody-flow__recognition-stars');
                const star = createOdysseyStar(true);
                if (star) tally.appendChild(star);
                tally.appendChild(el('span', '', `${completedChapter.stars} of ${completedChapter.maxStars}`));
                tally.appendChild(el('span', 'sb-sr-only', ' stars'));
                recognition.appendChild(tally);
            }
            recognition.dataset.complete = String(complete);
            recognition.hidden = false;
        }
        writeChapterHeading();
        setButtonLabel(primary, 'Begin chapter');
        primary.hidden = visibilityHeld;
        pause.hidden = true;
        details.hidden = true;
        replay.hidden = true;
        if (preference) preference.hidden = true;
        chapterCopy.forEach((node) => { node.hidden = false; });
        if (destinationLabel) destinationLabel.textContent = `First · Orb ${nextLevel.id} · ${nextLevel.name}`;
        showArrivalRules();
        modal.scrollTop = 0;
        content.scrollTop = 0;
        syncLayout();
        mountBreath();
        if (!visibilityHeld) {
            status.textContent = '';
            titleNode.focus({ preventScroll: true });
        }
        return true;
    };
    // Scenic travel keeps the same goal, controls and presence owner over the
    // real world. It is independent of reveal(), which hands off to live play.
    modal.setScenic = (stage) => {
        if (disposed || retained || !transitActive) return false;
        if (stage !== false && !['emerging', 'travel', 'entering'].includes(stage)) return false;
        scenicStage = stage || null;
        const settled = modal.dataset.layout === 'scenic' && !departing;
        if (scenicStage) {
            modal.dataset.worldStage = scenicStage;
            modal.dataset.revealing = 'false';
            modal.dataset.revealed = 'false';
            modal.inert = false;
            if (settled) later(holdScenicForReading, 0);
        } else {
            delete modal.dataset.worldStage;
            delete modal.dataset.scenicCovered;
        }
        syncLayout();
        if (!visibilityHeld) status.textContent = transitStatus();
        return true;
    };

    listen(primary, 'click', () => choose('next'));
    listen(resume, 'click', resumeVisible);
    const pauseJourney = () => {
        if (transitActive) {
            suspend();
            resume.focus({ preventScroll: true });
        } else {
            hold();
            primary.focus({ preventScroll: true });
        }
    };
    listen(pause, 'click', pauseJourney);
    listen(replay, 'click', () => choose('replay'));
    listen(details, 'click', () => choose('details'));
    listen(map, 'click', () => choose('map'));
    listen(modal, 'focusin', (event) => {
        if (!transitActive && presentationVariant === 'completion'
            && event.target !== primary && event.target !== eyebrowNode) hold();
    });
    listen(modal, 'pointerdown', hold);
    if (checkbox) {
        listen(checkbox, 'change', () => {
            hold();
            onAutoContinueChange(checkbox.checked);
        });
    }
    const focusables = () => [primary, resume, pause, replay, details, map, checkbox]
        .filter((node) => node && !node.hidden && !node.disabled);
    listen(document, 'keydown', (event) => {
        if (disposed || chosen) return;
        if (isSettingsOverSheet()) return;
        if (modal.inert && event.key !== 'Escape') {
            if (!event.metaKey && !event.ctrlKey && !event.altKey) {
                event.preventDefault();
                event.stopPropagation();
                event.stopImmediatePropagation?.();
            }
            return;
        }
        const activation = ['Enter', ' ', 'Escape'].includes(event.key);
        if (event.repeat && activation) {
            event.preventDefault();
            event.stopPropagation();
            return;
        }
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            choose('map');
        } else if ((event.key === 'r' || event.key === 'R') && !replay.hidden
            && !event.metaKey && !event.ctrlKey && !event.altKey) {
            // R plays the orb again, as it retries on the failure sheet; a held key never repeats it.
            event.preventDefault();
            event.stopPropagation();
            if (!event.repeat) choose('replay');
        } else if (event.key === 'Tab') {
            hold();
            const nodes = focusables();
            const index = nodes.indexOf(document.activeElement);
            if (event.shiftKey ? index <= 0 : index < 0 || index === nodes.length - 1) {
                event.preventDefault();
                nodes[event.shiftKey ? nodes.length - 1 : 0]?.focus();
            }
            event.stopPropagation();
        } else if ((event.key === 'Enter' || event.key === ' ') && !focusables().includes(document.activeElement)) {
            // Space is a gameplay hard-drop key: never turn a carried key into Continue.
            event.preventDefault();
            event.stopPropagation();
            // Enter is the state's default action, the one its keycaps name: Continue or Begin,
            // Resume after a hold, and Pause while the journey travels.
            if (event.key === 'Enter') {
                if (visibilityHeld) resumeVisible();
                else if (!transitActive) choose('next');
                else if (!pause.hidden && !pause.disabled) pauseJourney();
            }
        } else if (activation) {
            event.stopPropagation();
        }
    }, true);
    listen(document, 'visibilitychange', () => { if (document.hidden) suspend(); });
    listen(window, 'blur', suspend);
    listen(window, 'resize', holdForReading);
    listen(window, 'resize', holdScenicForReading);
    if (variant === 'completion') {
        afterEntrance(modal, holdForReading, reducedMotion ? 0 : CEREMONY_SETTLE_MS[themeReward ? 'reward' : 'brief']);
    }
    later(() => {
        if (!isVisible()) { suspend(); return; }
        if (variant !== 'completion') holdForReading();
        let initialFocus = transitActive ? pause : primary;
        if (presentationVariant === 'chapter') initialFocus = titleNode;
        else if (presentationVariant === 'completion' && themeReward) initialFocus = eyebrowNode;
        if (visibilityHeld) initialFocus = resume;
        initialFocus.focus({ preventScroll: true });
    }, 0);
    syncLayout();
    if (variant === 'chapter') mountBreath();
    if (variant === 'completion' && autoContinue) {
        modal.dataset.autoRunning = 'true';
        modal.dataset.autoState = 'running';
        status.textContent = crossesChapter
            ? 'A new chapter awaits · Pause to stay longer'
            : `On to orb ${nextLevel?.id || 'the next'} · Pause to stay longer`;
        autoTimer = later(() => {
            if (!held && isVisible()) choose('next');
            else if (!isVisible()) suspend();
        }, autoContinueMs);
    } else {
        status.textContent = variant === 'transit' ? 'Preparing your next orb…' : '';
    }
    if (!isVisible()) suspend();
    return modal;
}

export default createJourneyFlowOverlay;
