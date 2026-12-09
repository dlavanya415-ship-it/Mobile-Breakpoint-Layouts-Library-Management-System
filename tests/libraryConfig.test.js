import { describe, expect, it } from 'vitest';
import { DEFAULT_LIBRARY_CONFIG, resolveLibraryConfig } from '@config/libraryConfig.js';

describe('resolveLibraryConfig', () => {
  it('returns safe defaults when env is empty or malformed', () => {
    expect(resolveLibraryConfig({})).toEqual(DEFAULT_LIBRARY_CONFIG);
    expect(resolveLibraryConfig(null)).toEqual(DEFAULT_LIBRARY_CONFIG);
    expect(resolveLibraryConfig(['invalid'])).toEqual(DEFAULT_LIBRARY_CONFIG);
    expect(resolveLibraryConfig('bad-env')).toEqual(DEFAULT_LIBRARY_CONFIG);
  });

  it('resolves and trims valid externalized environment variables', () => {
    const resolved = resolveLibraryConfig({
      VITE_LIBRARY_TITLE: '  Civic Reading Room  ',
      VITE_CATALOG_URL: 'https://example.org/catalog.json',
      VITE_DEFAULT_GENRE: '  Architecture  ',
      VITE_MOBILE_BREAKPOINT_PX: '600',
      VITE_TABLET_BREAKPOINT_PX: '1100',
      VITE_MAX_TITLE_CHARS: '150',
      VITE_MAX_AUTHOR_CHARS: '90',
      VITE_MAX_COPIES: '25',
      VITE_MIN_YEAR: '1500',
      VITE_MAX_YEAR: '2028',
      VITE_TOAST_MS: '4500',
    });

    expect(resolved).toEqual({
      libraryTitle: 'Civic Reading Room',
      catalogUrl: 'https://example.org/catalog.json',
      defaultGenre: 'Architecture',
      mobileBreakpointPx: 600,
      tabletBreakpointPx: 1100,
      maxTitleChars: 150,
      maxAuthorChars: 90,
      maxCopies: 25,
      minYear: 1500,
      maxYear: 2028,
      toastMs: 4500,
    });
  });

  it('falls back safely on wrong types, NaN, non-integers, and inverted ranges', () => {
    const resolved = resolveLibraryConfig({
      VITE_LIBRARY_TITLE: '   ',
      VITE_CATALOG_URL: 'javascript:alert(1)',
      VITE_DEFAULT_GENRE: null,
      VITE_MOBILE_BREAKPOINT_PX: '850',
      VITE_TABLET_BREAKPOINT_PX: '700',
      VITE_MAX_TITLE_CHARS: Number.NaN,
      VITE_MAX_AUTHOR_CHARS: '42.7',
      VITE_MAX_COPIES: true,
      VITE_MIN_YEAR: '2025',
      VITE_MAX_YEAR: '1900',
      VITE_TOAST_MS: { ms: 2000 },
    });

    expect(resolved.libraryTitle).toBe(DEFAULT_LIBRARY_CONFIG.libraryTitle);
    expect(resolved.catalogUrl).toBe(DEFAULT_LIBRARY_CONFIG.catalogUrl);
    expect(resolved.defaultGenre).toBe(DEFAULT_LIBRARY_CONFIG.defaultGenre);
    expect(resolved.mobileBreakpointPx).toBe(850);
    expect(resolved.tabletBreakpointPx).toBeGreaterThan(resolved.mobileBreakpointPx);
    expect(resolved.maxTitleChars).toBe(DEFAULT_LIBRARY_CONFIG.maxTitleChars);
    expect(resolved.maxAuthorChars).toBe(DEFAULT_LIBRARY_CONFIG.maxAuthorChars);
    expect(resolved.maxCopies).toBe(DEFAULT_LIBRARY_CONFIG.maxCopies);
    expect(resolved.minYear).toBe(DEFAULT_LIBRARY_CONFIG.minYear);
    expect(resolved.maxYear).toBe(DEFAULT_LIBRARY_CONFIG.maxYear);
    expect(resolved.toastMs).toBe(DEFAULT_LIBRARY_CONFIG.toastMs);
  });
});
