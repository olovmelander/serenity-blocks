import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// The 2026-10-21 UI audit's fixes, held by the stylesheets themselves.
const STYLES = path.resolve(__dirname, '../../public/styles');
const css = (file) => readFileSync(path.join(STYLES, file), 'utf8');

/** The rule block that starts at `selector` (up to its closing brace at column 0). */
function block(source, selector) {
    const start = source.indexOf(selector);
    expect(start, selector).toBeGreaterThanOrEqual(0);
    return source.slice(start, source.indexOf('\n}', start));
}

describe('keystone UI guards', () => {
    it('lays the main menu out by text size: breakpoints in em, the list in rem', () => {
        const menu = css('keystone-menu.css');
        const queries = menu.match(/^@media[^{]*/gm);
        expect(queries.length).toBeGreaterThan(8);
        for (const query of queries) {
            // Pixels only as the short-window floor beside the em conditions.
            const px = query.match(/\d+px/g) || [];
            expect(px.every((value) => value === '648px' || value === '649px'), query).toBe(true);
        }
        expect(menu).toContain('grid-template-columns: minmax(17.5rem, 23.75rem) minmax(0, 1fr);');
        expect(menu).toContain('@media (max-width: 56.25em), (max-height: 33.75em), (max-height: 648px) {');
    });

    it('draws every sheet on a solid panel, so nothing behind reads through it', () => {
        const sheets = [
            [css('keystone-modals.css'), ':is(#settings-modal, #high-scores-modal, #demo-browser-modal, #game-over-modal, #demo-complete-modal) > .modal-content::before {'],
            [css('keystone-multiplayer.css'), '.sb-mp-screen .sb-mp-sheet__panel {'],
            [css('keystone-overlays.css'), '.sb-ody-sheet__panel {'],
        ];
        for (const [source, selector] of sheets) {
            const fill = block(source, selector).match(/linear-gradient\([^;]*;/)?.[0] || '';
            expect(fill, selector).toMatch(/rgb\(/);
            expect(fill, selector).not.toMatch(/rgba\(/);
        }
    });

    it('hangs the menu\'s toasts from the top while the stage stands beside the list', () => {
        const toasts = css('keystone-multiplayer.css');
        const rule = block(toasts, '@media (min-width: 56.3125em) and (min-height: 33.8125em) and (min-height: 649px) {');
        expect(rule).toContain('body.start-modal-open .sb-toast-region');
        expect(rule).toContain('bottom: auto;');
    });
});

// The 2026-11-30 audit's first pass ("visible slips"), docs/MENU_UI_OVERHAUL_2026-10.md §10.
const ROOT = path.resolve(__dirname, '../..');
const source = (file) => readFileSync(path.join(ROOT, file), 'utf8');

describe('keystone UI guards: visible slips (2026-11-30)', () => {
    it('keeps faint text at AA: cream at 50 %', () => {
        expect(css('keystone.css')).toContain('--sb-text-faint: rgba(var(--sb-cream-rgb), 0.5);');
    });

    it('builds Records\' cloud note and its actions as Keystone quiet buttons, never bare buttons', () => {
        const modals = source('src/ui/modals.js');
        const start = modals.indexOf('async function renderRecordsTab');
        const records = modals.slice(start, modals.indexOf('export function stepRecordsTab'));
        const buttons = records.split("document.createElement('button')").slice(1);
        expect(buttons).toHaveLength(3);
        buttons.forEach((rest) => expect(rest.slice(0, 260)).toMatch(/className = 'sb-btn sb-btn--quiet/));
        const note = block(css('keystone-modals.css'), '#high-scores-modal .hs-cloud {');
        expect(note).toContain('border-radius: var(--sb-r-md);');
    });

    it('wraps a tab strip that outgrows its row instead of clipping its last tab', () => {
        // Since pass 3 every strip is keystone.css's .sb-tabs (Settings and Records among them).
        expect(block(css('keystone.css'), '\n.sb-tabs {')).toContain('flex-wrap: wrap;');
        const html = source('index.html');
        expect(html).toContain('<div class="settings-tabs sb-tabs" role="tablist"');
        expect(html).toContain('<div class="hs-tabs sb-tabs" id="hs-tabs" role="tablist"');
    });

    it('puts the queue\'s caption and the versus stats on night plates, legible over any world', () => {
        const caption = '#single-player-container .single-player-piece-previews::before {';
        const solo = block(css('keystone-solo.css'), `.single-player-stage[data-board='well'] ${caption}`);
        const versusNext = block(css('keystone-versus.css'), '#multiplayer-container .player-card .next-label {');
        const versusMeta = block(css('keystone-versus.css'), '#multiplayer-container .lv-meta {');
        for (const rule of [solo, versusNext, versusMeta]) {
            expect(rule).toMatch(/background: (rgba|linear-gradient)\(/);
            expect(rule).not.toContain('var(--sb-text-faint)');
        }
        expect(versusMeta).toContain('height: var(--lv-meta-h, 20px);');
    });

    it('never draws the focus ring round a heading that takes focus only to be read out', () => {
        ['src/ui/odyssey/JourneyFlowOverlay.js', 'src/ui/odyssey/ResultsModal.js', 'src/ui/odyssey/CampaignFinale.js']
            .forEach((file) => {
                expect(source(file), file).not.toContain('.tabIndex = -1');
                expect(source(file), file).toContain('focusOnlyToAnnounce(');
            });
        const markup = ['index.html', 'src/ui/serenity-hub/MusicCollectionView.js',
            'src/ui/serenity-hub/SerenityHub.js'];
        const headings = markup.flatMap((file) => source(file).match(/<h[1-6][^>]*tabindex="-1"[^>]*>/g) || []);
        expect(headings.length).toBeGreaterThanOrEqual(2);
        headings.forEach((tag) => expect(tag).toContain('data-focus-ring="none"'));
    });

    it('shows game over\'s way back with its pad twin', () => {
        const html = source('index.html');
        const foot = html.slice(html.indexOf('id="game-over-buttons"'), html.indexOf('<!-- Replay complete'));
        expect(foot).toContain('<kbd class="sb-kbd" data-key>Esc</kbd><kbd class="sb-kbd" data-pad>B</kbd>Main menu');
        expect(html).not.toContain('sb-hints__keys-only');
        expect(css('keystone-modals.css')).not.toContain('sb-hints__keys-only');
    });

    it('gives the Hub\'s practice keycaps their pad twins', () => {
        const tab = source('src/ui/serenity-hub/BreathingTab.js');
        const keys = tab.slice(tab.indexOf('breath-lib__keys'), tab.indexOf('</ul>', tab.indexOf('breath-lib__keys')));
        const caps = keys.match(/<kbd[^>]*>/g);
        expect(caps.length).toBeGreaterThanOrEqual(4);
        caps.forEach((cap) => expect(cap).toMatch(/data-(key|pad)/));
        expect(keys).toContain('data-pad>◀▶</kbd>Change world');
        // B ends a practice in every mode (breathing-guide-pad.js; pass 2), as Escape does.
        expect(keys).toContain('data-pad>B</kbd>End it');
    });
});

describe('keystone UI guards: input paths (2026-11-30, pass 2)', () => {
    it('keeps one option list: no controller overlay, no OS list from Enter', () => {
        const pad = source('src/ui/gamepad-controller.js');
        expect(pad).not.toContain('gamepad-select-overlay');
        expect(pad).not.toContain('59, 130, 246');
        expect(css('keystone-settings.css')).not.toContain('gamepad-select-overlay');
        expect(source('src/ui/keyboard-menu-navigation.js')).not.toContain('showPicker');
        expect(pad).toContain('openSelectList(current)');
    });

    it('prints the Hub\'s tab keys it really takes: Q E on the keyboard, LB RB on a pad', () => {
        const hub = source('src/ui/serenity-hub/SerenityHub.js');
        const footer = hub.slice(hub.indexOf('<footer class="hub-footer">'), hub.indexOf('</footer>'));
        // eslint-disable-next-line no-template-curly-in-string
        expect(footer).toContain("${keycap('Q', 'key')}${keycap('E', 'key')}${keycap('LB', 'pad')}${keycap('RB', 'pad')}");
        expect(footer).not.toContain('&larr;');
        // The controls overlay's "with the hub open" rows say the same.
        expect(hub).toContain("[['LB', 'RB'], 'Switch tabs']");
        expect(hub).toContain("[['Q', 'E'], 'Switch tabs']");
    });

    it('opens the Hub on its tab, which draws the ring, not on the title', () => {
        const hub = source('src/ui/serenity-hub/SerenityHub.js');
        const show = hub.slice(hub.indexOf('    show() {'), hub.indexOf('    hide({'));
        expect(show).toContain('this.activeTabButton()');
        expect(show).not.toContain("querySelector?.('#hub-title')");
        expect(hub).toContain("this.panel.setAttribute('aria-labelledby', 'hub-title');");
    });
});

// Pass 3: one sheet head, one tab bar (docs/MENU_UI_OVERHAUL_2026-10.md §10).
describe('keystone UI guards: one sheet head, one tab bar (2026-11-30, pass 3)', () => {
    /** Every opening tag in `text` that carries `marker` (an id, a class or an attribute). */
    const tagsWith = (text, marker) => (text.match(/<(button|div|nav|ul|header)\b[^>]*>/g) || [])
        .filter((tag) => tag.includes(marker));

    it('gives every sheet one Close: the shared quiet tile, its word and its keys', () => {
        const html = source('index.html');
        ['close-settings', 'close-high-scores', 'close-demo-browser'].forEach((id) => {
            const [tag] = tagsWith(html, `id="${id}"`);
            expect(tag, id).toContain('class="sb-btn sb-sheet__close"');
        });
        const built = {
            'src/ui/local-match-config-modal.js': 'id="close-local-match-config"',
            'src/ui/lobby-browser.js': 'id="close-lobby-browser"',
            'src/ui/match-config-modal.js': 'id="close-match-config"',
            'src/ui/serenity-hub/SerenityHub.js': 'hub-close-btn',
            // The waiting room's way back leaves the lobby: the same tile, its own word.
            'src/ui/lobby-waiting-room.js': 'id="leave-lobby-btn"',
        };
        Object.entries(built).forEach(([file, marker]) => {
            const [tag] = tagsWith(source(file), marker);
            expect(tag, file).toMatch(/class="sb-btn sb-sheet__close[ "]/);
            expect(tag, file).not.toContain('sb-btn--quiet');
        });
        // Odyssey's pages name where they go, on the same tile.
        expect(source('src/ui/odyssey/odyssey-charm-guide.js')).toContain("'sb-btn sb-sheet__close sb-ody-charms__close'");
        expect(source('src/ui/odyssey/LevelSelectOverlay.js')).toContain('class="sb-btn sb-sheet__close odyssey-nav__close"');
        // No ✕ beside the word, and the keys on every Close.
        const hub = source('src/ui/serenity-hub/SerenityHub.js');
        const head = hub.slice(hub.indexOf('<header class="hub-panel-header'), hub.indexOf('</header>'));
        expect(head).not.toContain('<svg');
        // eslint-disable-next-line no-template-curly-in-string
        expect(head).toContain("${keycap('Esc', 'key')}${keycap('B', 'pad')}");
        expect(source('src/ui/lobby-waiting-room.js')).toContain('<span>Leave</span><kbd class="sb-kbd" data-key aria-hidden="true">Esc</kbd>'
            + '<kbd class="sb-kbd" data-pad aria-hidden="true">B</kbd>');
    });

    it('draws the head and its Close once, in keystone.css, not per surface', () => {
        const ks = css('keystone.css');
        const close = block(ks, '\n.sb-sheet__close {');
        expect(close).toContain('min-height: 40px;');
        expect(close).toContain('border: 1px solid var(--sb-line-strong);');
        expect(block(ks, '\n.sb-sheet__head {'))
            .toContain('padding: clamp(22px, 3.4vh, 32px) var(--sb-sheet-pad) clamp(14px, 2.2vh, 20px);');
        expect(css('keystone-modals.css')).not.toMatch(/:is\(#settings-modal[^)]*\) \.sb-sheet__(head|titles|title|close)\b/);
        expect(css('keystone-multiplayer.css')).not.toMatch(/\.sb-mp-close \{/);
        expect(css('keystone-hub.css')).not.toMatch(/\.hub-close-btn \{/);
        // The Hub's own button sizing stays off its Close.
        expect(css('keystone-hub.css')).toContain('#serenity-hub-panel .sb-btn:not(.sb-sheet__close) {');
    });

    it('keeps one way back where Close and Back did the same, and names a step back in a stack', () => {
        expect(source('src/ui/local-match-config-modal.js')).not.toContain('id="cancel-local-match"');
        expect(source('src/ui/lobby-browser.js')).not.toContain('id="lobby-browser-back"');
        // Create a match returns to the match list: its foot says so.
        expect(source('src/ui/match-config-modal.js')).toContain('id="cancel-match-config">Back to matches</button>');
    });

    it('builds every sheet tab bar on .sb-tabs: strips for sections, a rail for control sets', () => {
        const html = source('index.html');
        const hub = source('src/ui/serenity-hub/SerenityHub.js');
        const board = source('src/ui/components/steam-leaderboard-panel.js');
        expect(html).toContain('<div class="legal-docs__tabs sb-tabs sb-tabs--fit" role="group" aria-label="Documents">');
        const rails = tagsWith(html, 'class="controls-subtabs');
        expect(rails).toHaveLength(3);
        rails.forEach((tag) => expect(tag).toContain('sb-tabs sb-tabs--rail'));
        expect(hub).toContain('<nav class="hub-tabs sb-tabs" role="tablist"');
        expect(board).toContain("'steam-leaderboard-board-tabs sb-tabs sb-tabs--fit sb-tabs--small'");
        expect(board).toContain("'steam-leaderboard-view-tabs sb-tabs sb-tabs--fit sb-tabs--small'");
        expect(board).toContain("btn.className = 'steam-leaderboard-tab sb-tab';");
        // Every tab in them is a .sb-tab.
        const tabs = [
            ...tagsWith(html, 'class="settings-tab '), ...tagsWith(html, 'class="hs-tab '),
            ...tagsWith(html, 'class="controls-subtab '), ...tagsWith(html, 'data-legal-doc='),
        ];
        expect(tabs).toHaveLength(7 + 3 + 9 + 5);
        tabs.forEach((tag) => expect(tag).toContain(' sb-tab'));
        // eslint-disable-next-line no-template-curly-in-string
        expect(hub).toContain("class=\"hub-tab sb-tab${selected ? ' active' : ''}\"");
        // Roles stay: tabs with aria-selected, the documents as pressed toggles.
        tagsWith(html, 'class="settings-tab ').forEach((tag) => {
            expect(tag).toContain('role="tab"');
            expect(tag).toContain('aria-selected=');
        });
        tagsWith(html, 'data-legal-doc=').forEach((tag) => expect(tag).toContain('aria-pressed='));
    });

    it('never lets a focused tab look chosen: the chosen tab fills, focus only rings', () => {
        const ks = css('keystone.css');
        const chosen = block(ks, "\n.sb-tab:is([aria-selected='true'], [aria-pressed='true'], [aria-current='true']) {");
        expect(chosen).toContain('background:');
        expect(chosen).toContain('border-color: var(--sb-line-strong);');
        const focus = block(ks, '\n.sb-tab:focus-visible {');
        expect(focus).toContain('outline: 2px solid');
        expect(focus).toContain('outline-offset: 3px;');
        expect(focus).not.toMatch(/background|border-color/);
        // The old per-surface fills on focus are gone.
        expect(css('keystone-settings.css')).not.toContain('.controls-subtab:focus-visible');
        expect(css('main.css')).not.toMatch(/\n\.controls-subtab:focus-visible|\n\.settings-tab \{|\n\.steam-leaderboard-tab \{/);
        expect(css('overlays-aaa.css')).not.toContain('.steam-leaderboard-tab');
        // Tab icons at the family's 1.8 stroke: no 1.6 (the Hub's old override), no 1.7 (two Settings glyphs).
        expect(block(ks, '\n.sb-tab__icon,\n.sb-tab__icon svg {')).toContain('stroke-width: 1.8;');
        expect(css('keystone-hub.css')).not.toContain('stroke-width: 1.6');
        expect(source('index.html')).not.toMatch(/settings-tab__icon[^>]*stroke-width="1\.7"/);
    });

    it('reads screen-reader text through one .sb-sr-only', () => {
        expect(block(css('keystone.css'), '\n.sb-sr-only {')).toContain('clip-path: inset(50%);');
        const gone = {
            'keystone-hub.css': '.hub-sr-only',
            'keystone-multiplayer.css': '.kf-sr',
            'keystone-overlays.css': '.charms-live {',
            'odyssey-map.css': '.odyssey-flow-preference__copy small',
            'stillfall.css': '.stillfall-live',
            'url-parameters.css': '.url-reference__sr',
            'breathing-guide.css': '.breath-guide__announcer',
        };
        Object.entries(gone).forEach(([file, selector]) => expect(css(file), file).not.toContain(selector));
        ['src/ui/serenity-hub/ThemesTab.js', 'src/ui/serenity-hub/ThemeCollectionView.js',
            'src/ui/serenity-hub/MusicCollectionView.js', 'src/ui/match-results-modal.js',
            'src/ui/local-match-end-overlay.js', 'src/ui/online-kill-feed.js', 'src/ui/odyssey/OdysseyHUD.js',
            'src/ui/stillfall/stillfall-hud.js', 'src/ui/effects/breathing/breathing-guide.js',
            'src/ui/url-parameters/UrlParametersView.js', 'src/ui/odyssey/BoardInfoOverlay.js']
            .forEach((file) => expect(source(file), file).toContain('sb-sr-only'));
    });
});
