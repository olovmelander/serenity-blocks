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
        const strip = '#settings-modal .settings-tabs,\n#high-scores-modal .hs-tabs {';
        expect(block(css('keystone-settings.css'), strip)).toContain('flex-wrap: wrap;');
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
