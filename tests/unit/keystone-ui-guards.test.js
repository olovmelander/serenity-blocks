import { readdirSync, readFileSync } from 'node:fs';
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
        expect(menu).toContain('@media (width < 48em), (height < 23em) {');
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
        const rule = block(toasts, '@media (min-width: 48em) and (min-height: 23em) {');
        expect(rule).toContain('body.start-modal-open .sb-toast-region');
        expect(rule).toContain('bottom: auto;');
    });
});

// The 2026-11-30 audit's first pass ("visible slips"), docs/MENU_UI_OVERHAUL_2026-10.md §10.
const ROOT = path.resolve(__dirname, '../..');
const source = (file) => readFileSync(path.join(ROOT, file), 'utf8');

describe('keystone UI guards: visible slips (2026-11-30)', () => {
    it('keeps faint text opaque over the darkest and lightest sheet fills', () => {
        expect(css('keystone.css')).toContain('--sb-text-faint: #abc2bd;');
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
        // Since pass 3 every strip is keystone.css's .sb-tabs (Settings among them). Records' tab bar
        // has been its skyline since 2026-12-02 (its own block below); its lots wrap three by two.
        expect(block(css('keystone.css'), '\n.sb-tabs {')).toContain('flex-wrap: wrap;');
        const html = source('index.html');
        expect(html).toContain('<div class="settings-tabs sb-tabs" role="tablist"');
        expect(html).toContain('<div class="sk" id="hs-tabs" role="tablist"');
    });

    it('leaves room to scroll Settings on short landscape phones', () => {
        // At 568 × 250 the portrait layout's three rows put the scroll area below the sheet.
        const landscape = block(
            css('keystone-settings.css'),
            '@media (max-width: 43.75em) and (max-height: 23em) and (orientation: landscape)',
        );
        expect(landscape).toMatch(/#settings-modal \.settings-header\s*\{\s*padding-block: 8px;/);
        expect(landscape).toMatch(/#settings-modal \.settings-tab\s*\{\s*flex-basis: calc\(100% \/ 3 - 2px\);/);
    });

    it('puts the queue\'s caption and the versus stats on night plates, legible over any world', () => {
        const caption = '#single-player-container .single-player-piece-previews {';
        const solo = block(css('keystone-solo.css'), `.single-player-stage[data-board='well'] ${caption}`);
        const versusNext = block(css('keystone-versus.css'), '#multiplayer-container .player-card .player-next-section,');
        expect(versusNext).toContain('#online-multiplayer-container #online-player-card .player-next-section {');
        const onlineMeta = block(css('keystone-online.css'), '#online-player-card .player-stats-bar.ov-meta {');
        const versusMeta = block(css('keystone-versus.css'), '#multiplayer-container .lv-meta {');
        for (const rule of [solo, versusNext, versusMeta, onlineMeta]) {
            expect(rule).toMatch(/background: (rgba|linear-gradient)\(/);
            expect(rule).not.toContain('var(--sb-text-faint)');
        }
        expect(versusMeta).toContain('height: var(--lv-meta-h, 20px);');
    });

    it('keeps player-only stats off the spectator board even with the player card ID rule', () => {
        const online = css('keystone-online.css');
        const meta = '#online-player-card .player-stats-bar.ov-meta';
        expect(block(online, `#online-multiplayer-container ${meta}`)).toContain('display: flex;');
        expect(block(online, `#online-multiplayer-container.spectating ${meta}`)).toContain('display: none;');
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
        const card = source('src/ui/serenity-mode/serenity-controls.js');
        expect(card).toContain("controller ? ['LB', 'RB'] : ['Q', 'E'], 'Switch Hub tabs'");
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
        // Every tab in them is a .sb-tab. (Records' tabs are the skyline's lots: the block below.)
        const tabs = [
            ...tagsWith(html, 'class="settings-tab '),
            ...tagsWith(html, 'class="controls-subtab '), ...tagsWith(html, 'data-legal-doc='),
        ];
        expect(tabs).toHaveLength(7 + 9 + 5);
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
        expect(chosen).toContain('box-shadow: inset 0 -3px 0 var(--sb-tab-accent, var(--sb-accent));');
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

// Records as a skyline (2026-12-02), docs/MENU_UI_OVERHAUL_2026-10.md §13. Records' tab bar is
// the skyline: six lots, one per mode that keeps records, each a tab holding its cells.
describe('keystone UI guards: Records as a skyline (2026-12-02)', () => {
    const LOTS = [
        ['single', 'aqua', 'single'], ['infinity', 'lavender', 'infinity'], ['stillfall', 'coral', 'stillfall'],
        ['odyssey', 'gold', 'odyssey'], ['sukha', 'mint', 'sukha'], ['versus', 'sky', 'online-multiplayer'],
    ];
    const html = source('index.html');
    const sheet = html.slice(html.indexOf('<div id="high-scores-modal"'), html.indexOf('<div id="demo-browser-modal"'));
    const modals = css('keystone-modals.css');
    /** Records' own layer: its block, and its rules by width and for reduced motion. */
    const records = modals.slice(modals.indexOf(' * Records (#high-scores-modal)'), modals.indexOf(' * Replays (#demo-browser-modal)'));
    const everyRule = modals.split('\n}').filter((rule) => /#high-scores-modal[^{]*\.(sk|hs-)/.test(rule));

    it('is a tablist of six tabs, one lot per mode, each naming its panel', () => {
        expect(sheet).toContain('<div class="sk" id="hs-tabs" role="tablist" aria-label="Records by mode">');
        const lots = sheet.match(/<button\b[^>]*role="tab"[^>]*>/g);
        expect(lots).toHaveLength(6);
        lots.forEach((tag, index) => {
            const [mode, hue] = LOTS[index];
            expect(tag).toContain('type="button"');
            expect(tag).toContain('class="hs-tab sk__lot');
            expect(tag).toContain(`data-mode="${mode}"`);
            expect(tag).toContain(`data-hue="${hue}"`);
            expect(tag).toContain(`id="hs-tab-${mode}"`);
            expect(tag).toContain('aria-controls="hs-panel"');
            // One tab stop: the chosen lot. The arrows, Home / End and Q / E move from there.
            expect(tag).toContain(`aria-selected="${index === 0}"`);
            expect(tag.includes('tabindex="-1"')).toBe(index !== 0);
        });
        expect(sheet).toContain('id="hs-panel" role="tabpanel" aria-labelledby="hs-tab-single"');
        // The cells are decoration; the lot's name, value and unit are its words.
        expect(sheet.match(/<span class="sk__cells" aria-hidden="true"><\/span>/g)).toHaveLength(6);
        ['sk__name', 'sk__value', 'sk__unit'].forEach((part) => {
            expect(sheet.match(new RegExp(`<span class="${part}">`, 'g')), part).toHaveLength(6);
        });
        expect(sheet).not.toContain('sb-tabs');
        // Its keys: the arrows and Home / End on the lots, Q / E anywhere in the sheet, LB / RB.
        const wiring = source('src/ui/modals.js');
        const keys = wiring.slice(wiring.indexOf('function installRecordsTabs'), wiring.indexOf('export async function showHighScoresModal'));
        ['ArrowRight', 'ArrowLeft', 'Home', 'End', "key !== 'q' && key !== 'e'"].forEach((key) => expect(keys).toContain(key));
        expect(source('src/ui/gamepad-controller.js')).toContain("recordsModal.querySelectorAll('.hs-tab')");
        expect(sheet).toContain('<kbd class="sb-kbd" data-pad>LB</kbd><kbd class="sb-kbd" data-pad>RB</kbd>Switch mode');
    });

    it('wears the modes\' menu hues, coral for Stillfall as in the menu', () => {
        const menu = css('keystone-menu.css');
        LOTS.forEach(([, hue, menuMode]) => {
            expect(menu, menuMode).toContain(
                `[data-current='${menuMode}'] { --sb-mode-rgb: var(--sb-${hue}-rgb); --sb-mode: var(--sb-${hue}); }`,
            );
            if (hue === 'aqua') return;
            expect(records, hue).toContain(`[data-hue='${hue}'] { --hue: var(--sb-${hue}); --hue-rgb: var(--sb-${hue}-rgb); }`);
        });
        // Gold is "your best"; a plot is faint cream; the latest is an outline in the lot's hue.
        expect(records).toContain('.sk__col i.is-best { background: var(--sb-gold); }');
        expect(records).toContain('.sk__col i.is-last { background: transparent; box-shadow: inset 0 0 0 1px var(--hue); }');
    });

    it('lights the chosen lot and marks it on the ground line; focus only rings', () => {
        expect(block(records, '#high-scores-modal .sk__cells {')).toContain('opacity: 0.58;');
        expect(block(records, "#high-scores-modal .sk__lot[aria-selected='true'] .sk__cells {")).toContain('opacity: 1;');
        expect(block(records, "#high-scores-modal .sk__lot[aria-selected='true'] {")).toContain('color: var(--hue);');
        const marker = block(records, "#high-scores-modal .sk__lot[aria-selected='true']::after {");
        expect(marker).toContain('top: calc(var(--sk-ground) - 1px);');
        expect(marker).toContain('background: var(--hue);');
        const focus = block(records, '#high-scores-modal .sk__lot:focus-visible,');
        expect(focus).toContain('body.sb-input-gamepad #high-scores-modal .sk__lot:focus {');
        expect(focus).toContain('outline: 2px solid');
        expect(focus).not.toMatch(/background|opacity/);
    });

    it('never blurs what lies behind it', () => {
        expect(everyRule.length).toBeGreaterThan(40);
        everyRule.forEach((rule) => expect(rule, rule.slice(0, 80)).not.toMatch(/backdrop-filter|(?<![\w-])filter\s*:|blur\(/));
    });

    it('moves only opacity and transform: the columns rise once as the sheet opens, 14 ms apart', () => {
        const rise = block(records, '#high-scores-modal.visible .sk__col {');
        expect(rise).toContain('animation: sb-sk-rise var(--sb-dur-3) var(--sb-ease-lock) both;');
        expect(rise).toContain('animation-delay: calc(var(--i, 0) * 14ms);');
        const frames = modals.slice(modals.indexOf('@keyframes sb-sk-rise {'), modals.indexOf('\n}', modals.indexOf('@keyframes sb-sk-rise {')));
        expect(frames).toContain('from { opacity: 0; transform: translateY(10px); }');
        expect(frames).toContain('to { opacity: 1; transform: none; }');
        const moving = everyRule.flatMap((rule) => rule.match(/(?<![\w-])(transition|animation)\s*:[^;]+;/g) || []);
        expect(moving.length).toBeGreaterThanOrEqual(3);
        moving.forEach((declaration) => {
            if (declaration.startsWith('animation')) expect(declaration).toMatch(/^animation: (sb-sk-rise |none)/);
            else expect(declaration).toMatch(/^transition: (opacity var\(--sb-dur-2\) var\(--sb-ease-lock\)|none !important);$/);
        });
        // No script drives it: the model and the view never ask for a frame or a timer.
        ['src/ui/records/skyline-model.js', 'src/ui/records/skyline-view.js', 'src/ui/records/records-view.js']
            .forEach((file) => expect(source(file), file).not.toMatch(/requestAnimationFrame|setInterval|setTimeout|\.animate\(/));
    });

    it('does not rise under reduced motion', () => {
        const reduced = modals.slice(modals.indexOf('/* ---- Reduced motion'));
        const still = reduced.slice(reduced.indexOf('@media (prefers-reduced-motion: reduce) {'));
        const [animations, transitions] = still.split('animation: none !important;');
        expect(animations).toContain('#high-scores-modal .sk__col,');
        const fades = transitions.slice(0, transitions.indexOf('transition: none !important;'));
        expect(fades).toContain('#high-scores-modal .sk__cells,');
        expect(fades).toContain('#high-scores-modal .sk__lot::before,');
    });

    it('is 960 px wide, stands five rows for a new player, and goes three by two under 860 px', () => {
        expect(block(records, '\n#high-scores-modal {')).toContain('--sb-sheet-w: 60rem;');
        expect(block(records, "#high-scores-modal .sk[data-rows='5'] {")).toContain('--sk-rows: 5;');
        expect(block(records, '#high-scores-modal .sk {')).toContain('grid-template-columns: repeat(6, minmax(0, 1fr));');
        const narrow = modals.slice(modals.indexOf('@media (max-width: 53.75em) {\n    #high-scores-modal .sk {'));
        expect(narrow.slice(0, narrow.indexOf('\n}\n'))).toContain('grid-template-columns: repeat(3, minmax(0, 1fr));');
        // The solid panel every sheet is drawn on, lit from the title's corner here.
        const panel = block(records, '#high-scores-modal > .modal-content::before {');
        expect(panel).toMatch(/linear-gradient\(180deg, rgb\(/);
        expect(panel.match(/linear-gradient\([^;]*;/)[0]).not.toContain('rgba(');
    });

    it('keeps the rules in a pure model, and writes what it shows as text', () => {
        const model = source('src/ui/records/skyline-model.js');
        expect(model.startsWith('// @ts-check')).toBe(true);
        expect(model).not.toMatch(/\b(document|window|localStorage|indexedDB)\b|^import /m);
        const view = source('src/ui/records/skyline-view.js');
        expect(view).toContain('value.textContent = lot.value;');
        expect(view).toContain('unit.textContent = lot.unit;');
        expect(view).toContain("tab.setAttribute('aria-label', lot.label);");
        // Nothing new is saved for Records: its data layer only reads.
        expect(source('src/ui/records/records-data.js'))
            .not.toMatch(/setItem|removeItem|\.put\(|saveScore|saveCompletion|importHighScores|importStatistics/);
    });
});

// Pass 4: tokens that hold (docs/MENU_UI_OVERHAUL_2026-10.md §10).
describe('keystone UI guards: tokens that hold (2026-11-30, pass 4)', () => {
    const KEYSTONE = readdirSync(STYLES).filter((file) => /^keystone.*\.css$/.test(file));
    const uncommented = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '');
    /** Every `prop: value` in the Keystone sheets whose property matches `prop`. */
    const declarations = (prop) => KEYSTONE.flatMap((file) => [...uncommented(css(file))
        .matchAll(new RegExp(`(?<![\\w-])(${prop})\\s*:\\s*([^;{}]+)`, 'g'))]
        .map((m) => ({ file, prop: m[1], value: m[2].trim() })));
    const token = (name) => css('keystone.css').match(new RegExp(`--${name}:\\s*([^;]+);`))?.[1].trim();
    const fontSize = (d) => (d.prop === 'font-size' ? d.value.replace(/\s*!important$/, '')
        : d.value.match(/^(?:(?:normal|italic|[1-9]00)\s+)*(-?[\d.]+(?:rem|px))(?=\s*\/|\s+(?:var\(|['"a-z]))/i)?.[1]);

    it('names every type size the sheets use, with 10 px as the floor', () => {
        expect(token('sb-fs-caption')).toBe('0.75rem');
        expect(token('sb-fs-micro')).toBe('0.625rem');
        const fonts = declarations('font-size|font');
        expect(fonts.length).toBeGreaterThan(300);
        const sizes = fonts.map((d) => ({ ...d, size: fontSize(d) }));
        // A rem size equal to a token is written as the token.
        const restated = ['1.0625rem', '0.9375rem', '0.8125rem', '0.75rem', '0.6875rem', '0.625rem'];
        expect(sizes.filter((d) => restated.includes(d.size)).map((d) => `${d.file}: ${d.value}`)).toEqual([]);
        // No 9 px type: small capitals under 10 px do not read.
        const nine = sizes.filter((d) => ['9px', '0.5625rem'].includes(d.size));
        expect(nine.map((d) => `${d.file}: ${d.value}`)).toEqual([]);
        expect(fonts.filter((d) => d.value.includes('var(--sb-fs-')).length).toBeGreaterThan(150);
    });

    it('uses the same optical corner scale across controls, sheets and HUDs', () => {
        const ks = css('keystone.css');
        expect(block(ks, '\n.sb-btn {')).toContain('border-radius: var(--sb-r-sm);');
        expect(block(ks, '\n.sb-chip {')).toContain('border-radius: var(--sb-r-xs);');
        expect(block(ks, "\ninput[type='checkbox'].sb-toggle {")).toContain('border-radius: var(--sb-r-sm);');
        const radii = declarations('border(?:-(?:top|bottom)-(?:left|right))?-radius');
        expect(radii.filter((d) => /\b9{3,4}px\b/.test(d.value)).map((d) => `${d.file}: ${d.value}`)).toEqual([]);
        // A literal equal to a token is written as the token (2 and 3 px hairlines stay literals).
        const onScale = ['xs', 'sm', 'md', 'lg', 'xl'].map((size) => token(`sb-r-${size}`));
        expect(onScale).toEqual(['6px', '10px', '14px', '18px', '24px']);
        expect(radii.filter((d) => d.value.split(/\s+/).some((part) => onScale.includes(part)))
            .map((d) => `${d.file}: ${d.value}`)).toEqual([]);
        // The garbage meters' rounded feet.
        const feet = radii.filter((d) => d.value === '0 0 var(--sb-r-xs) var(--sb-r-xs)').map((d) => d.file);
        expect(feet.sort()).toEqual([
            'keystone-online.css', 'keystone-online.css', 'keystone-online.css', 'keystone-versus.css']);
    });

    it('keeps the edges of controls and panels continuous, including player plates', () => {
        expect(declarations('clip-path').filter(({ value }) => /polygon|--sb-(?:foot|notch)/.test(value))).toEqual([]);
        expect(declarations('border-radius').filter(({ value }) => {
            const corners = value.trim().split(/\s+/);
            return corners.length === 4 && new Set(corners).size === 2
                && corners.filter((c) => c === corners[0]).length % 2 !== 0;
        })).toEqual([]);
        expect(css('keystone-menu.css')).toContain("url('../assets/wake.svg')");
        expect(css('keystone-versus.css')).toContain("url('../assets/seat-shield.svg')");
    });

    it('names space, and the layers in the order the game has always stacked them', () => {
        expect([1, 2, 3, 4, 5, 6].map((n) => token(`sb-space-${n}`)))
            .toEqual(['4px', '8px', '12px', '16px', '24px', '32px']);
        const layers = ['world', 'hud', 'rail', 'sheet', 'flow-overlay', 'toast', 'select-list', 'warning']
            .map((name) => Number(token(`sb-z-${name}`)));
        expect(layers.every(Number.isFinite)).toBe(true);
        expect([...layers].sort((a, b) => a - b)).toEqual(layers);
        // The warning paints from index.html's own inline style (ADR-0021); the stage's from code.
        expect(source('index.html'))
            .toMatch(new RegExp(`#photosensitivity-warning \\{[^}]*z-index: ${token('sb-z-warning')};`));
        expect(source('src/core/game-modes/SinglePlayerMode.js'))
            .toContain(`style.setProperty('z-index', '${token('sb-z-hud')}', 'important')`);
        // Where each named layer is set.
        expect(css('odyssey-flow.css')).toContain('z-index: var(--sb-z-flow-overlay);');
        const layer = (file, selector) => block(css(file), selector).match(/z-index: ([^;]+);/)?.[1];
        expect(layer('cosmic-select.css', '\n.cosmic-select__overlay {')).toBe('var(--sb-z-select-list)');
        expect(layer('keystone-multiplayer.css', '\n.sb-toast-region,')).toBe('var(--sb-z-toast)');
        expect(layer('keystone-hub.css', '\n#serenity-hub-panel.serenity-hub-panel {')).toBe('var(--sb-z-sheet)');
        expect(layer('keystone-overlays.css', '\n#sb-play-rail {')).toBe('var(--sb-z-rail)');
        expect(layer('main.css', '\n.background-container {')).toBe('var(--sb-z-world)');
        expect(layer('keystone.css', '\n.sb-focus-ring {')).toBe('calc(var(--sb-z-select-list) - 1000)');
    });

    it('lays the sheets out by text size: breakpoints in em, px only as a short-window guard', () => {
        ['keystone.css', 'keystone-settings.css', 'keystone-hub.css', 'keystone-multiplayer.css', 'keystone-modals.css']
            .forEach((file) => {
                const queries = uncommented(css(file)).match(/@media[^{]*/g) || [];
                queries.forEach((query) => {
                    // A px condition only as a height guard beside a height in em (the menu's way:
                    // a short window counts in px too).
                    (query.match(/\((?:min|max)-(?:width|height):\s*\d+px\)/g) || []).forEach((px) => {
                        expect(px, `${file}: ${query}`).toMatch(/^\((?:min|max)-height:/);
                        const em = new RegExp(`\\(${px.slice(1, 4)}-height: [\\d.]+em\\)`);
                        expect(query, `${file}: ${query}`).toMatch(em);
                    });
                });
            });
        // The versus match bar's one query stays px: its type is px, measured against the boards.
        expect((uncommented(css('keystone-versus.css')).match(/@media[^{]*px[^{]*/g) || []).map((q) => q.trim()))
            .toEqual(['@media (max-width: 860px)']);
        // L2: Settings grows with the text. L1: the local setup's options wrap and its labels have room.
        expect(block(css('keystone-settings.css'), '#settings-modal {')).toContain('--sb-sheet-w: 65rem;');
        const mp = css('keystone-multiplayer.css');
        const segmented = block(mp, '\n.sb-mp-screen .cosmic-segmented {');
        expect(segmented).toContain('display: flex;');
        expect(segmented).toContain('flex-wrap: wrap;');
        expect(block(mp, '\n.sb-mp-screen .cosmic-segmented__seg {')).toContain('min-width: min-content;');
        expect(block(mp, '\n#local-match-config-modal .lmc-slot .sb-mp-field {'))
            .toContain('grid-template-columns: minmax(5.25rem, 0.45fr) minmax(0, 1fr);');
        expect(block(mp, '\n#local-match-config-modal .sb-mp-sheet {')).toContain('--sheet-w: 67.5rem;');
    });

    it('keeps faint text one token, redefined only where a surface needs its own', () => {
        const sheets = readdirSync(STYLES).filter((file) => file.endsWith('.css') && file !== 'keystone.css');
        const own = sheets.flatMap((file) => [...uncommented(css(file)).matchAll(/--sb-text-faint:\s*([^;]+);/g)]
            .map((m) => ({ file, value: m[1].trim() })));
        // Odyssey's chapter glass (62 %) and the themed solo ledgers' opaque tints; none restates the token.
        own.forEach(({ file, value }) => {
            if (file.startsWith('odyssey-')) expect(value, file).toBe('var(--ody-ink-faint)');
            else {
                expect(['keystone-solo.css', 'main.css'], file).toContain(file);
                expect(value, file).toMatch(/^#[0-9a-f]{6}$/);
            }
        });
        expect(own).toHaveLength(16);
    });
});

describe('keystone UI guards: every mark in the set (2026-11-30, pass 5)', () => {
    it('S5: shows a pad binding as the hints\' pad keycap, the words kept as its name', () => {
        const settings = source('src/ui/settings.js');
        expect(settings).toMatch(/cap\.className = 'sb-kbd sb-kbd--pad';/);
        expect(settings).toMatch(/element\.title = name;/);
        expect(settings).toContain("'A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', '☰', 'L3', 'R3', '▲', '▼', '◀', '▶'");
        // The pad cap's look is the hint system's, shown always (data-pad caps hide without a pad).
        const keystone = css('keystone.css');
        expect(keystone).toMatch(/\.sb-kbd\[data-pad\],\n\.sb-kbd--pad \{[^}]*border-radius: 11px;/);
        expect(block(keystone, '\n.sb-kbd[data-pad] {')).toContain('display: none;');
        expect(block(css('keystone-settings.css'), '#settings-modal .gamepad-input .sb-kbd--pad {')).toContain('height: 26px;');
    });

    it('Serenity\'s world arrows are tiles of the dock\'s family, not circles', () => {
        const arrow = block(css('keystone-overlays.css'), '#serenity-world-bar .serenity-world__arrow {');
        expect(arrow).toContain('border-radius: var(--sb-r-md);');
        expect(arrow).not.toMatch(/font: /);
        expect(css('keystone-overlays.css')).toMatch(/\.serenity-world__arrow--prev \.serenity-world__chevron \{ transform: scaleX\(-1\); \}/);
    });

    it('closes with the set\'s close glyph, not a typed ×, and on tiles, not pills', () => {
        expect(source('src/ui/serenity-mode/serenity-effects-tray.js')).toContain("close.innerHTML = csIcon('close', 18);");
        expect(source('src/ui/desktop-gpu-remediation.js')).toContain("{csIcon('close', 16)}</button>");
        expect(block(css('main.css'), '\n.desktop-gpu-remediation__dismiss {')).toContain('border-radius: var(--sb-r-xs);');
        expect(block(css('keystone-overlays.css'), '#serenity-effects .serenity-effects__close {')).not.toMatch(/font: /);
    });

    it('says a new song with the set\'s note, and lists Odyssey\'s first-arrival notes on tiles, not ✦', () => {
        expect(source('src/ui/serenity-mode/serenity-mode-ui.js')).toContain('showSongNotice(song.title);');
        expect(source('src/ui/serenity-mode/serenity-notice.js')).toMatch(/showSerenityNotice\(title, NOTICE_MS, \{ icon: 'note' \}\)/);
        expect(css('keystone-overlays.css')).toContain('#serenity-notification.has-icon::before { display: none; }');
        const bullet = block(css('odyssey-flow.css'), '.ody-flow__orientation li::before {');
        expect(bullet).toContain("content: '';");
        expect(bullet).toContain('border-radius: 2px;');
    });

    it('turns one glyph with helper classes: down for dropdowns, back for ways back, solid for a held charm', () => {
        const keystone = css('keystone.css');
        expect(keystone).toContain('.cs-icon--down { transform: rotate(90deg); }');
        expect(keystone).toContain('.cs-icon--back { transform: scaleX(-1); }');
        expect(keystone).toContain('.cs-icon--solid { fill: currentColor; }');
        // The multiplayer sheets no longer draw their own border chevron.
        expect(css('keystone-multiplayer.css')).not.toMatch(/cosmic-select__chevron \{[^}]*border-right/);
        expect(css('main.css')).not.toMatch(/\.setting-select \{[^}]*background-image/);
    });
});

// Pass 6: leftover surfaces (docs/MENU_UI_OVERHAUL_2026-10.md §10).
describe('keystone UI guards: leftover surfaces (2026-11-30, pass 6)', () => {
    it('E2: reads the page in Manrope; no launch text falls back to Space Mono', () => {
        expect(block(css('keystone.css'), '\nbody {')).toContain('font-family: var(--sb-font-text);');
        const body = block(css('main.css'), '\nbody {');
        expect(body).not.toContain('Space Mono');
        expect(body).toMatch(/font-family: 'Manrope'/);
        for (const file of ['intro-animation.css', 'cinematic-loading.css']) {
            expect(css(file), file).not.toContain('Space Mono');
        }
        // The taglines, the breath words and the prompt in the display face; real code in the system mono.
        expect(block(css('main.css'), '\n.sb-breath-guide {')).toContain('var(--sb-font-display');
        expect(block(css('main.css'), '\n.startup-logo__tagline {')).toContain('var(--sb-font-display');
        expect(block(css('intro-animation.css'), '\n.intro-subtitle {')).toContain('var(--sb-font-display');
        expect(css('keystone.css')).toMatch(/--sb-font-mono: ui-monospace,/);
        expect(css('keystone-settings.css')).not.toContain('Space Mono');
        expect(block(css('keystone-settings.css'), '#settings-modal .legal-doc code,')).toContain('font-family: var(--sb-font-mono);');
    });

    it('E4: the Steam leaderboard panel never regains a backdrop blur; the dead sidebar rules stay gone', () => {
        const panel = block(css('overlays-aaa.css'), '\n.steam-leaderboard-panel {');
        expect(panel).toContain('backdrop-filter: none;');
        expect(panel).not.toMatch(/blur\(/);
        expect(panel.match(/linear-gradient\([^;]*;/)?.[0]).not.toMatch(/rgba\(/);
        expect(css('main.css')).not.toMatch(/\n\.sidebar \{|\n\.panel \{|\.sidebar \.panel/);
    });

    it('H3: the performance overlay is a Keystone plate written as text, no inline look', () => {
        const monitor = source('src/utils/performance-monitor.js');
        const overlay = monitor.slice(monitor.indexOf('    createOverlay() {'), monitor.indexOf('    exportMetrics() {'));
        expect(overlay).not.toMatch(/cssText|innerHTML|#0f0|#f00|Courier/);
        expect(overlay).toContain('createPerformanceOverlayView(');
        expect(source('src/utils/performance-overlay-view.js')).not.toContain('innerHTML');
        const plate = block(css('keystone-overlays.css'), '\n#performance-overlay.sb-perf {');
        expect(plate).toContain('background: var(--sb-surface);');
        expect(plate).toContain('border-radius: var(--sb-r-md);');
        expect(plate).toContain('pointer-events: none;');
        const overlays = css('keystone-overlays.css');
        [['good', 'success'], ['warn', 'warning'], ['bad', 'danger']].forEach(([status, token]) => expect(overlays)
            .toContain(`#performance-overlay [data-status='${status}'] { color: var(--sb-${token}); }`));
    });

    it('E1: the startup failure says it plainly, folds its details, and draws a ring on focus', () => {
        const html = source('index.html');
        const panel = html.slice(html.indexOf('id="startup-shell-failure"'), html.indexOf('<div class="background-container">'));
        expect(panel).toContain('class="sb-btn sb-btn--primary startup-failure__restart" id="startup-shell-restart"');
        expect(panel).toMatch(/<details class="startup-failure__details">\s*<summary class="startup-failure__summary"><span class="startup-failure__show">Show details<\/span>/);
        expect(panel).toContain('id="startup-shell-copy"');
        expect(html).toContain('await navigator.clipboard.writeText(text);');
        expect(html).toContain('selection?.addRange(range);');
        const main = css('main.css');
        const failure = main.slice(main.indexOf('/* A failure before the game has started'), main.indexOf('/* A synchronous compile'));
        expect(failure).not.toMatch(/outline: none|999px|#[0-9a-f]{6}\b/i);
        expect(block(main, '\n.startup-failure__summary:focus-visible {')).toContain('outline: 2px solid');
        expect(source('src/ui/startup-error-box.js')).not.toContain('style.cssText');
    });

    it('keeps space for lobby results and lets the sheet scroll when the form grows', () => {
        const mp = css('keystone-multiplayer.css');
        expect(block(mp, '\n#lobby-browser .sb-mp-sheet__panel {')).toContain('overflow-y: auto;');
        const list = block(mp, '\n#lobby-browser .lobby-list-container {');
        expect(list).toMatch(/min-height: [1-9][\d.]*rem;/);
        expect(list).toContain('scroll-padding-block-start:');
        expect(block(mp, '\n#lobby-browser .lobby-list-container:has(.lobby-list-empty) .lobby-list-header {'))
            .toContain('display: none;');
        expect(mp).toMatch(
            /#lobby-browser \.lobby-list-header,[^{]+\.lobby-item \{[^}]+grid-template-columns: subgrid;/,
        );
    });

    it('R1: the waiting room lays its seats out by their count, ready players lit, names on two lines', () => {
        const mp = css('keystone-multiplayer.css');
        expect(block(mp, '\n#lobby-waiting-room .lobby-player-grid {')).toContain('var(--seat-cols)');
        // A row stops at 18 rem, centred: two seats are two cards, not two full-height columns.
        expect(block(mp, '\n#lobby-waiting-room .lobby-player-grid {')).toContain('grid-auto-rows: minmax(min-content, 18rem);');
        expect(block(mp, '\n#lobby-waiting-room .lobby-player-grid {')).toContain('align-content: safe center;');
        expect(mp).toContain("#lobby-waiting-room .lobby-player-grid:is([data-seats='2'], [data-seats='4']) { --seat-cols: 2; }");
        expect(block(mp, '\n#lobby-waiting-room .lobby-player-card.not-ready :is(')).toContain('opacity: 0.82;');
        expect(block(mp, '\n#lobby-waiting-room .lobby-player-card {')).toContain('min-height: min-content;');
        expect(mp).toContain('.lobby-player-card .player-ready-badge {\n        grid-area: 3 / 1;');
        expect(block(mp, '\n#lobby-waiting-room .lobby-player-card .mp-avatar-card__name {')).toContain('-webkit-line-clamp: 2;');
        // Only a new seat rises in; a roster update no longer fades every card in again.
        expect(block(mp, '\n#lobby-waiting-room .lobby-player-card {')).not.toContain('animation:');
        const room = source('src/ui/lobby-waiting-room.js');
        expect(room).toContain('listEl.dataset.seats = String(Math.max(maxPlayers, players.length));');
        expect(room).toContain("seated.has(player.steamId) ? '' : 'is-new'");
    });

    it('keeps waiting room controls clear of chat and reachable at short heights', () => {
        const mp = css('keystone-multiplayer.css');
        const compact = mp.slice(mp.indexOf('@media (max-width: 68.75em)'));
        const grid = block(compact, '#lobby-waiting-room.online-game-area.lobby-mode {');
        expect(grid).toContain('grid-template-rows: minmax(20rem, 1fr)');
        expect(grid).toContain('overflow-y: auto;');
        expect(compact).toMatch(
            /#lobby-waiting-room \.lobby-left-panel,\s*#lobby-waiting-room \.right-panel \{[^}]*max-height: none;/,
        );
        const narrow = compact.slice(compact.indexOf('@media (max-width: 40em)'));
        const seats = block(narrow, '#lobby-waiting-room .lobby-player-grid {');
        expect(seats).toContain('overflow-y: auto;');
        expect(seats).toMatch(/max-height: .*100dvh/);
        expect(mp).toContain('.lobby-player-grid:has(.player-kick-btn) { --seat-min: 11.5rem; }');
    });

    it('keeps results actions outside the scrolling recap in short windows', () => {
        const mp = css('keystone-multiplayer.css');
        expect(block(mp, '\n#match-results-modal .results-recap {')).toContain('overflow-y: auto;');
        expect(block(mp, '\n#match-results-modal .match-results-actions {')).toContain('flex: none;');
        expect(mp).toMatch(/#match-results-modal \.results-left-panel \{[^}]*max-height: none;/);
        expect(mp).toMatch(/#match-results-modal \.match-kill-item \.victim \{[^}]*text-overflow: ellipsis;/);
    });

    it('R3: results fit their rows; a long local table says there is more below', () => {
        const mp = css('keystone-multiplayer.css');
        const centre = block(mp, '\n#match-results-modal .results-center-panel {');
        expect(centre).toContain('align-self: start;');
        expect(centre).toContain('max-height: 100%;');
        expect(mp).toContain('grid-template-rows: fit-content(62%) minmax(0, 1fr);');
        expect(block(mp, '\n#match-end-overlay .match-end-scroll-area.has-more {')).toContain('mask-image: linear-gradient(');
        const overlay = source('src/ui/local-match-end-overlay.js');
        expect(overlay).toContain("scrollArea?.addEventListener('scroll', syncMore, { passive: true });");
        expect(overlay).not.toMatch(/requestAnimationFrame\(syncMore\)|setInterval/);
    });

    it("H4: Infinity's plate is as tall as its content, its milestones a meter of cells", () => {
        const solo = css('keystone-solo.css');
        const hud = block(solo, '\n#single-player-container.infinity-mode-active #infinity-hud.infinity-hud {');
        expect(hud).toContain('height: auto;');
        expect(hud).toContain('max-height: var(--board-height);');
        expect(hud).not.toMatch(/\n {4}height: var\(--board-height\);/);
        expect(source('src/ui/infinity/InfinityHUD.js')).toContain('class="sb-meter ih-milestones__meter"');
        const infinity = solo.slice(solo.indexOf('#infinity-hud .ih-kicker {'), solo.indexOf('/* ---- The tower map'));
        expect(infinity).not.toMatch(/\.ih-milestone \{|font-size: [89]px/);
    });

    it('H5: the play rail at rest keeps a cream hairline and a near-opaque plate', () => {
        const rail = block(css('keystone-overlays.css'), '\n#sb-play-rail {');
        expect(rail).toContain('border: 1px solid rgba(var(--sb-cream-rgb), 0.26);');
        expect(Number(rail.match(/\n {4}opacity: ([\d.]+);/)[1])).toBeGreaterThanOrEqual(0.85);
    });

    it('R4: both countdowns draw rounded squares, not circles', () => {
        // The online gold line keeps its tile of light; the counts are cells (§11, 2026-12-01).
        expect(block(css('keystone-multiplayer.css'), '\n#multiplayer-countdown.multiplayer-countdown::before {'))
            .toContain('border-radius: var(--sb-r-xl);');
        expect(block(css('keystone-overlays.css'), '\n.sb-count-cell {')).toContain('border-radius: var(--sb-r-md);');
    });

    it("keeps a wrapped star goal's star with its text; the chapter line is a tile with the set's check", () => {
        const flow = css('odyssey-flow.css');
        // The ceremony's notes are whole lines; the detailed sheet's star is a column of its row.
        expect(block(flow, '\n.ody-flow__star-notes {')).toContain('flex-direction: column;');
        expect(block(css('odyssey-outcome.css'), '#odyssey-results-modal .sb-ody-goals__row {'))
            .toContain('grid-template-columns: 16px 0.9em minmax(0, 1fr) auto;');
        expect(block(flow, '\n.ody-flow__recognition {')).toContain('border-radius: var(--sb-r-sm, 10px);');
        expect(flow).not.toContain('\\2713');
        expect(source('src/ui/odyssey/JourneyFlowOverlay.js')).toContain("check.innerHTML = csIcon('check', 14);");
    });
});

// B1 "world key" and E1 "count in cells" (2026-12-01), docs/MENU_UI_OVERHAUL_2026-10.md §11.
describe('keystone UI guards: world key and countdown cells (2026-12-01)', () => {
    const WORLD = /var\(--sb-world-(key|key-rgb|label|label-rgb)\b/;

    it('B1: one accent line per plate: the world key colours the existing left edge, no top hairline', () => {
        const solo = css('keystone-solo.css');
        expect(block(solo, ".single-player-stage[data-board='well'] .single-player-stats-bar::before {"))
            .toContain('background: var(--sb-world-key, var(--sp-hue));');
        expect(block(css('stillfall.css'), '\n.stillfall-panel::before {'))
            .toContain('background: var(--sb-world-key, var(--sb-coral));');
        // The plates keep today's shadows; the 2 px top hairline of the first pass is gone.
        ['keystone-solo.css', 'stillfall.css', 'keystone-overlays.css'].forEach((file) => {
            expect(css(file), file).not.toMatch(/inset 0 2px 0 var\(--sb-world-key/);
        });
        // Infinity's HUD and Odyssey's have no accent edge, so the key draws no line on them.
        expect(block(solo, '\n#single-player-container.infinity-mode-active #infinity-hud.infinity-hud {'))
            .not.toContain('--sb-world-key');
        expect(block(css('keystone-overlays.css'), '\n#odyssey-hud.odyssey-hud {')).not.toContain('--sb-world-key');
    });

    it("B1: labels and eyebrows take the label colour, today's colour the fallback; numbers stay cream", () => {
        const solo = css('keystone-solo.css');
        const overlays = css('keystone-overlays.css');
        expect(block(solo, '.single-player-stats-bar .single-player-stat-label {'))
            .toContain('color: var(--sb-world-label, var(--sb-text-faint));');
        expect(block(solo, '.single-player-stats-bar .single-player-stat .single-player-stat-value {'))
            .toContain('color: var(--sb-text);');
        expect(block(solo, '\n#infinity-hud .ih-kicker {')).toContain('color: var(--sb-world-label, var(--sb-aqua));');
        expect(block(solo, '\n#infinity-hud .ih-label {')).toContain('color: var(--sb-world-label, var(--sb-text-faint));');
        expect(block(solo, '\n#infinity-hud .ih-height__value {')).toContain('color: var(--sb-text);');
        expect(block(css('stillfall.css'), '\n.stillfall-eyebrow,')).toContain('color: var(--sb-world-label, var(--sb-text-faint));');
        expect(block(overlays, '\n#odyssey-hud .hud-label,\n#odyssey-hud .chapter-label {\n    font-size: 10px;'))
            .toContain('color: var(--sb-world-label, var(--sb-text-muted));');
        expect(overlays).toContain('#odyssey-hud .chapter-label {\n    color: var(--sb-world-label, var(--sb-gold));');
        expect(block(overlays, '\n#serenity-world-bar .serenity-world__eyebrow {'))
            .toContain('color: var(--sb-world-label, rgb(var(--world-accent)));');
    });

    it('B1: the queue rim uses the key, Next uses the label colour, the rail rests on the key', () => {
        const solo = css('keystone-solo.css');
        const caption = block(
            solo,
            ".single-player-stage[data-board='well'] #single-player-container .single-player-piece-previews::before {",
        );
        const shelf = block(solo, ".single-player-stage[data-board='well'] #single-player-container .single-player-piece-previews {");
        expect(shelf).toContain('box-shadow: inset 0 0 0 1px var(--sb-world-key, var(--sb-line-strong));');
        expect(caption).toContain('color: var(--sb-world-label, var(--sb-text-muted));');
        const rail = block(
            css('keystone-overlays.css'),
            "\n#sb-play-rail:not([data-mode='local-multiplayer'], [data-mode='online-multiplayer']) {",
        );
        expect(rail).toContain('border-color: var(--sb-world-key, rgba(var(--sb-cream-rgb), 0.26));');
        // The themed captions keep their plates and give their colour to the world's label.
        const themed = solo.match(/piece-previews::before \{[^}]*?\n {4}color: [^;]+;/g);
        expect(themed.length).toBeGreaterThanOrEqual(5);
        themed.forEach((rule) => expect(rule).toMatch(/color: var\(--sb-world-label, /));
    });

    it('B1: leaves the board walls, versus, menus and sheets alone, and transitions no colour', () => {
        ['keystone-versus.css', 'keystone-online.css', 'keystone-multiplayer.css', 'keystone-menu.css',
            'keystone-modals.css', 'keystone-settings.css', 'keystone-hub.css', 'keystone.css']
            .forEach((file) => expect(css(file), file).not.toMatch(WORLD));
        ['src/ui/board-walls.js', 'src/rendering/board-look.js'].forEach((file) => {
            expect(source(file), file).not.toMatch(/world-key|--sb-world-/);
        });
        // No rule that reads the key changes a colour by transition.
        for (const file of ['keystone-solo.css', 'keystone-overlays.css', 'stillfall.css']) {
            const rules = css(file).split('\n}').filter((rule) => WORLD.test(rule));
            expect(rules.length, file).toBeGreaterThan(0);
            rules.forEach((rule) => expect(rule, `${file}: ${rule.slice(0, 90)}`)
                .not.toMatch(/transition[^;]*(color|border|box-shadow|background)/));
        }
    });

    it('E1: a counting meter hides the old tile and holds the element still; the gold line keeps both', () => {
        const mp = css('keystone-multiplayer.css');
        expect(block(mp, '\n#multiplayer-countdown.multiplayer-countdown[data-meter]::before {')).toContain('display: none;');
        expect(block(mp, '\n#multiplayer-countdown.multiplayer-countdown[data-meter] {')).toContain('animation: none !important;');
        expect(mp).toContain('@keyframes countdownFadeInScale');
        // The callers draw nothing new: ffa-p2p-game-state.js paints each count as before.
        const ffa = source('src/core/multiplayer/ffa-p2p-game-state.js');
        expect(ffa.match(/paintCountdown\(/g).length).toBeGreaterThanOrEqual(3);
        expect(ffa).not.toMatch(/sb-count|drawCountdownMeter/);
        expect(source('src/ui/cinematic-loading-overlay.js')).not.toMatch(/\.animate\(|cinematic-countdown__plate/);
    });
});

// Pause as a breath (docs/MENU_UI_OVERHAUL_2026-10.md §12): the plate over the living world.
describe('keystone UI guards: pause as a breath (2026-12-02)', () => {
    const uncommented = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '');
    const pause = uncommented(css('keystone-pause.css'));
    const html = source('index.html');
    const plateStart = html.indexOf('<section class="pb" id="pause-plate"');
    const plate = html.slice(plateStart, html.indexOf('<div class="modal-content">', plateStart));

    it('keeps one coral on the plate: Resume', () => {
        expect(plate.match(/sb-btn--primary/g)).toHaveLength(1);
        expect(plate).toMatch(/<button type="button" id="settings-resume-btn" class="sb-btn sb-btn--primary pb__resume">/);
        // The plate's own styles draw nothing in coral: the cells and the corner light are the world's key.
        expect(pause).not.toMatch(/--sb-(coral|keystone)\b|#ffac88/i);
        expect(pause).toContain('--pb-key: var(--sb-world-key, var(--sb-mint));');
        expect(block(pause, '\n#settings-modal .pb__mode {')).toContain('color: var(--sb-world-label, rgba(var(--sb-accent-rgb), 0.92));');
        // Every other way out is a quiet row, never a second button.
        expect(plate.match(/class="pb__way[ "]/g).length).toBeGreaterThanOrEqual(7);
        expect(plate.match(/<button[^>]*class="sb-btn/g)).toHaveLength(1);
    });

    it('draws the veil and the plate with no backdrop-filter', () => {
        expect(pause).not.toMatch(/backdrop-filter/);
        expect(block(pause, "\n#settings-modal[data-view='plate'] {")).toMatch(/background: radial-gradient\(/);
    });

    it('animates opacity and transform only, in every keyframe and transition', () => {
        const frames = [...pause.matchAll(/@keyframes ([\w-]+) \{([\s\S]*?\})\s*\}/g)];
        expect(frames.map((m) => m[1]).sort()).toEqual(
            ['pb-cell-1', 'pb-cell-2', 'pb-cell-3', 'pb-cell-4', 'pb-cue-in', 'pb-cue-out', 'pb-rise'],
        );
        for (const [, name, body] of frames) {
            const props = [...body.matchAll(/([a-z-]+)\s*:/g)].map((m) => m[1]);
            expect(props.length, name).toBeGreaterThan(0);
            expect(props.every((prop) => prop === 'opacity' || prop === 'transform'), name).toBe(true);
        }
        const transitions = [...pause.matchAll(/transition:\s*([^;]+);/g)].map((m) => m[1]);
        expect(transitions.length).toBeGreaterThan(3);
        for (const value of transitions) {
            // visibility only as the modal's own hide step, never a drawn property.
            const parts = value.split(',').map((part) => part.trim().split(/\s+/)[0]);
            expect(parts.every((part) => ['none', 'opacity', 'transform', 'visibility'].includes(part)), value).toBe(true);
        }
        // The rise is the plate's: 10 px and a scale from 0.97, on the lock ease.
        expect(pause).toMatch(/@keyframes pb-rise \{\s*from \{ opacity: 0; transform: translateY\(10px\) scale\(0\.97\); \}/);
        expect(pause).toContain('animation: pb-rise var(--sb-dur-3) var(--sb-ease-lock) both;');
    });

    it('stills the cells under reduced motion: two lit, no cue, no rise', () => {
        const media = pause.slice(pause.indexOf('@media (prefers-reduced-motion: reduce) {'));
        const reduced = media.slice(0, media.indexOf('\n}\n'));
        expect(reduced).toMatch(/\.pb__breath i::before \{\s*opacity: 1;\s*animation: none;\s*\}/);
        expect(reduced).toMatch(/\.pb__breath i:nth-child\(n \+ 3\)::before \{\s*opacity: 0;\s*\}/);
        expect(reduced).toMatch(/\.pb__cue \{\s*display: none;\s*\}/);
        expect(reduced).toMatch(/#settings-modal\.visible\[data-view='plate'\] \.pb \{\s*animation: none;\s*\}/);
        // The game's own Reduce motion says the same through the plate's mark.
        expect(block(pause, "\n#settings-modal .pb[data-reduced-motion='true'] .pb__breath i::before {"))
            .toMatch(/opacity: 1;\s*animation: none;/);
        expect(block(pause, "\n#settings-modal .pb[data-reduced-motion='true'] .pb__breath i:nth-child(n + 3)::before {"))
            .toContain('opacity: 0;');
        expect(block(pause, "\n#settings-modal .pb[data-reduced-motion='true'] .pb__cue {")).toContain('display: none;');
    });

    it('is a dialog named by its title, with the breath and the cue kept from screen readers', () => {
        const [tag] = plate.match(/<section[^>]*>/);
        expect(tag).toContain('role="dialog"');
        expect(tag).toContain('aria-modal="true"');
        expect(tag).toContain('aria-labelledby="pause-title"');
        expect(plate).toMatch(/<h1 class="pb__title" id="pause-title">Paused<\/h1>/);
        expect(plate).toMatch(/<span class="pb__cue" aria-hidden="true"><b>Breathe in<\/b><b>Breathe out<\/b><\/span>/);
        expect(plate).toMatch(/<span class="pb__breath" aria-hidden="true">(<i><\/i>){4}<\/span>/);
    });

    it('keeps the old buttons\' ids on the plate, each row an icon from the sprite and a word', () => {
        const rows = [...plate.matchAll(/<button type="button" id="([a-z-]+)" class="pb__way[^>]*>\s*<svg class="pb__way-icon"[^>]*><use href="#sb-ico-([a-z]+)"><\/use><\/svg><span>([^<]+)<\/span>/g)]
            .map(([, id, icon, word]) => [id, icon, word]);
        expect(rows).toEqual([
            ['settings-odyssey-retry-btn', 'cycle', 'Retry orb'],
            ['settings-odyssey-map-btn', 'map', 'Back to map'],
            ['settings-odyssey-chapters-btn', 'map', 'Chapters'],
            ['pause-settings-btn', 'sliders', 'Settings'],
            ['settings-hub-btn', 'lotus', 'Serenity Hub'],
            ['change-game-mode-btn', 'home', 'Main menu'],
            ['settings-quit-btn', 'power', 'Quit game'],
        ]);
        // Hints that swap keys for pad glyphs, as every Keystone hint does.
        expect(plate).toContain('<kbd class="sb-kbd" data-key>&uarr;</kbd><kbd class="sb-kbd" data-key>&darr;</kbd>'
            + '<kbd class="sb-kbd" data-pad>&#9650;&#9660;</kbd>Choose');
        expect(plate).toContain('<kbd class="sb-kbd" data-key>Enter</kbd><kbd class="sb-kbd" data-pad>A</kbd>Select');
        // The strip is gone, and the sheet says Back where Close steps back to the plate.
        expect(html).not.toContain('class="settings-pause"');
        expect(css('keystone-settings.css')).not.toContain('settings-pause');
        expect(html).toContain('<span class="settings-close__word">Close</span><span class="settings-close__back">Back</span>');
        expect(html).toContain('<span class="settings-foot__close">Close</span><span class="settings-foot__back">Back</span>');
    });

    it('fits small windows: rem width, a short window scrolls the plate inside itself, the caption steps out', () => {
        const box = block(pause, "\n#settings-modal[data-view='plate'] .pb {");
        expect(box).toContain('width: min(28.5rem, 100%);');
        expect(box).toContain('max-height: 100%;');
        expect(box).toContain('overflow-y: auto;');
        expect(block(pause, '\n#settings-modal .pb > * {')).toContain('flex: none;');
        expect(pause).toContain('@media (max-height: 40em), (max-height: 640px) {');
        expect(pause).toContain('@media (max-width: 45em), (max-height: 35em), (max-height: 560px) {');
    });
});
