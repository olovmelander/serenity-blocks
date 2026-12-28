import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { SettingsManager } from '../../src/ui/settings.js';
import { CLOUD_KEYBIND_KEYS, CLOUD_SETTINGS_KEYS } from '../../src/core/cloud-preferences.js';

beforeEach(() => {
    const files = new Map();
    vi.stubGlobal('localStorage', {
        getItem: (key) => files.get(key) ?? null,
        setItem: vi.fn((key, value) => files.set(key, value)),
    });
    vi.stubGlobal('window', new EventTarget());
});

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

function reopen() {
    const settings = new SettingsManager();
    settings.load();
    return settings;
}

describe('saved preference edits', () => {
    it('retains the original edit IDs across unrelated edits, including within a layout', () => {
        const settings = reopen();
        settings.update({ musicVolume: 0.2, keyBindings: { moveRight: 'l' } });
        expect(settings.save()).toBe(true);
        const first = settings.savedPreferenceEdits(CLOUD_SETTINGS_KEYS);
        const right = settings.savedPreferenceEdits(CLOUD_KEYBIND_KEYS);
        expect(Object.keys(first.edits)).toEqual(['musicVolume']);
        expect(Object.keys(right.edits)).toEqual(['keyBindings.moveRight']);
        settings.dispose();

        const next = reopen();
        expect(next.get()).not.toHaveProperty('_preferenceRevisions');
        expect(next.getSavedSettings()).not.toHaveProperty('_preferenceRevisions');
        next.update({ dasDelay: 177, keyBindings: { moveLeft: 'j' } });
        expect(next.save()).toBe(true);
        expect(next.savedPreferenceEdits(CLOUD_SETTINGS_KEYS)).toMatchObject(first);
        const current = next.savedPreferenceEdits(CLOUD_KEYBIND_KEYS);
        expect(current).toMatchObject(right);
        expect(current.edits['keyBindings.moveLeft']).not.toBe(right.edits['keyBindings.moveRight']);
        const previous = next.bindingEditSnapshot('keyBindings');
        next.update({ keyBindings: { moveRight: 'k' } });
        next.save();
        next.update({ keyBindings: { moveRight: 'l' } });
        next.save();
        next.acknowledgePreferenceEdits(['dasDelay'], new Map([['keyBindings', previous]]));
        next.dispose();

        const last = reopen();
        const remaining = last.savedPreferenceEdits(CLOUD_KEYBIND_KEYS);
        expect(remaining.writer).toBe(right.writer);
        expect(Object.keys(remaining.edits)).toEqual(['keyBindings.moveRight']);
        expect(remaining.edits['keyBindings.moveRight']).not.toBe(right.edits['keyBindings.moveRight']);
        expect(last.savedPreferenceEdits(CLOUD_SETTINGS_KEYS)).toEqual(first);
        last.dispose();
    });

    it('keeps unsaved and failed writes out of a durable upload', () => {
        const settings = reopen();
        settings.update({ musicVolume: 0.4 });
        settings.save();
        const sent = settings.savedPreferenceEdits(CLOUD_SETTINGS_KEYS);
        settings.update({ musicVolume: 0.8 });
        expect(settings.savedPreferenceEdits(CLOUD_SETTINGS_KEYS)).toEqual(sent);
        vi.spyOn(console, 'error').mockImplementation(() => {});
        localStorage.setItem.mockImplementationOnce(() => { throw new Error('quota'); });
        expect(settings.save()).toBe(false);
        expect(settings.savedPreferenceEdits(CLOUD_SETTINGS_KEYS)).toEqual(sent);
        expect(settings.getSavedSettings().musicVolume).toBe(0.4);
        expect(settings.save()).toBe(true);
        expect(settings.savedPreferenceEdits(CLOUD_SETTINGS_KEYS).edits.musicVolume).not.toBe(sent.edits.musicVolume);
        settings.dispose();
    });

    it('loads unsent choices from the previous single-batch format', () => {
        const settings = reopen();
        settings.update({ musicVolume: 0.3 });
        settings.save();
        const raw = JSON.parse(localStorage.getItem(settings.STORAGE_KEY));
        delete raw._preferenceRevisions;
        localStorage.setItem(settings.STORAGE_KEY, JSON.stringify(raw));
        settings.dispose();
        const legacy = reopen();
        expect(legacy.takeStartupEdits()).toEqual(['musicVolume']);
        expect(legacy.savedPreferenceEdits(CLOUD_SETTINGS_KEYS)?.edits.musicVolume).toBe(raw._preferenceWriteId);
        legacy.dispose();
    });
});
