import { describe, expect, it } from 'vitest';
import {
    buildThemeIconLookup,
    resolveThemeIconAssetUrl,
    resolveThemeIconUrl,
} from './theme-icon-resolver.js';

describe('theme-icon-resolver', () => {
    it('maps a valid theme icon path to bundled icon URL', () => {
        const registry = [
            { id: 'cinder-drift', icon: './cinder-drift/cinder-drift-theme-icon.png' },
        ];
        const iconModules = {
            '../../themes/cinder-drift/cinder-drift-theme-icon.png': '/assets/cinder-drift.hash.png',
        };

        const lookup = buildThemeIconLookup(registry, iconModules);

        expect(lookup.get('cinder-drift')).toBe('/assets/cinder-drift.hash.png');
        expect(resolveThemeIconUrl('cinder-drift', lookup)).toBe('/assets/cinder-drift.hash.png');
    });

    it('supports alias/path variations for registry and glob module keys', () => {
        const registry = [
            { id: 'example', icon: './example-v2/example-theme-icon.png' },
            { id: 'example-v2', icon: './example-v2/example-theme-icon.png' },
        ];
        const iconModules = {
            '/src/themes/example-v2/example-theme-icon.png': '/assets/example.hash.png',
        };

        const lookup = buildThemeIconLookup(registry, iconModules);

        expect(resolveThemeIconUrl('example', lookup)).toBe('/assets/example.hash.png');
        expect(resolveThemeIconUrl('example-v2', lookup)).toBe('/assets/example.hash.png');
    });

    it('finds the twin the game ships for a master the registry names', () => {
        const registry = [
            { id: 'cinder-drift', icon: './cinder-drift/cinder-drift-theme-icon.png' },
            { id: 'example', icon: './example-v2/example-theme-icon.png' },
        ];
        const iconModules = {
            '../../themes/cinder-drift/cinder-drift-theme-icon.avif': '/assets/cinder-drift.hash.avif',
            '/src/themes/example-v2/example-theme-icon.avif': '/assets/example.hash.avif',
        };

        const lookup = buildThemeIconLookup(registry, iconModules);

        expect(resolveThemeIconUrl('cinder-drift', lookup)).toBe('/assets/cinder-drift.hash.avif');
        expect(resolveThemeIconUrl('example', lookup)).toBe('/assets/example.hash.avif');
    });

    it('takes the file the registry names over a twin of another format', () => {
        const registry = [{ id: 'glyph', icon: './glyph/glyph-theme-icon.svg' }];
        const iconModules = {
            '../../themes/glyph/glyph-theme-icon.avif': '/assets/glyph.hash.avif',
            '../../themes/glyph/glyph-theme-icon.svg': '/assets/glyph.hash.svg',
        };

        const lookup = buildThemeIconLookup(registry, iconModules);

        expect(resolveThemeIconUrl('glyph', lookup)).toBe('/assets/glyph.hash.svg');
    });

    it('does not take another theme\'s file for a twin', () => {
        const registry = [{ id: 'aurora', icon: './aurora/aurora-theme-icon.png' }];
        const iconModules = {
            '../../themes/aurora-dusk/aurora-dusk-theme-icon.avif': '/assets/aurora-dusk.hash.avif',
        };

        expect(buildThemeIconLookup(registry, iconModules).has('aurora')).toBe(false);
    });

    it('falls back to forest icon for unknown themes', () => {
        const registry = [
            { id: 'forest', icon: './forest/forest-theme-icon.png' },
            { id: 'geode', icon: './geode/geode-theme-icon.png' },
        ];
        const iconModules = {
            '../../themes/forest/forest-theme-icon.png': '/assets/forest.hash.png',
            '../../themes/geode/geode-theme-icon.png': '/assets/geode.hash.png',
        };

        const lookup = buildThemeIconLookup(registry, iconModules);

        expect(resolveThemeIconUrl('unknown-theme', lookup)).toBe('/assets/forest.hash.png');
    });

    it('returns null when requested and fallback icons are missing', () => {
        const registry = [
            { id: 'forest', icon: './forest/forest-theme-icon.png' },
        ];
        const iconModules = {};

        const lookup = buildThemeIconLookup(registry, iconModules);

        expect(resolveThemeIconUrl('missing-theme', lookup, 'forest')).toBe(null);
    });

    it('supports lazy import.meta.glob loaders without eager theme imports', async () => {
        const registry = [
            { id: 'forest', icon: './forest/forest-theme-icon.png' },
            { id: 'aether-tides', icon: './aether-tides/aether-tides-theme-icon.png' },
        ];
        const iconModules = {
            '../../themes/forest/forest-theme-icon.png': () => Promise.resolve({ default: '/assets/forest.hash.png' }),
            '../../themes/aether-tides/aether-tides-theme-icon.png': () => Promise.resolve({ default: '/assets/aether.hash.png' }),
        };

        const lookup = buildThemeIconLookup(registry, iconModules);

        expect(resolveThemeIconUrl('aether-tides', lookup)).toBe(null);
        await expect(resolveThemeIconAssetUrl('aether-tides', lookup)).resolves.toBe('/assets/aether.hash.png');
    });
});
