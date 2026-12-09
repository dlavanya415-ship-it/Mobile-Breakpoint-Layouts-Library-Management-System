/**
 * Externalized Library Configuration Resolver
 * Reads Vite import.meta.env settings and normalizes all values with safe bounds.
 */

export const DEFAULT_LIBRARY_CONFIG = Object.freeze({
  libraryTitle: 'Athenaeum Archival Library',
  catalogUrl: '/books-data.json',
  defaultGenre: 'All',
  mobileBreakpointPx: 640,
  tabletBreakpointPx: 1024,
  maxTitleChars: 120,
  maxAuthorChars: 80,
  maxCopies: 50,
  minYear: 1450,
  maxYear: 2030,
  toastMs: 3500,
});

/**
 * Safely normalizes a string env var with fallback.
 * @param {unknown} raw
 * @param {string} fallback
 * @returns {string}
 */
function normalizeString(raw, fallback) {
  if (typeof raw !== 'string') {
    return fallback;
  }
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : fallback;
}

/**
 * Safely normalizes a catalog URL path or HTTP(S) URL.
 * @param {unknown} raw
 * @param {string} fallback
 * @returns {string}
 */
function normalizeCatalogUrl(raw, fallback) {
  const candidate = normalizeString(raw, fallback);
  if (
    candidate.startsWith('/') ||
    candidate.startsWith('./') ||
    candidate.startsWith('https://') ||
    candidate.startsWith('http://')
  ) {
    return candidate;
  }
  return fallback;
}

/**
 * Safely parses an integer env var within [min, max], returning fallback on invalid values.
 * @param {unknown} raw
 * @param {number} fallback
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
function normalizeBoundedInt(raw, fallback, min, max) {
  if (raw === null || raw === undefined || typeof raw === 'boolean' || Array.isArray(raw)) {
    return fallback;
  }
  if (typeof raw === 'object') {
    return fallback;
  }
  if (typeof raw === 'string' && raw.trim() === '') {
    return fallback;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || !Number.isInteger(parsed)) {
    return fallback;
  }
  if (parsed < min || parsed > max) {
    return fallback;
  }
  return parsed;
}

/**
 * Resolves and normalizes library configuration from an env object (defaults to import.meta.env).
 * Never throws even when passed malformed or null env objects.
 *
 * @param {Record<string, unknown>} [envOverride]
 * @returns {Readonly<typeof DEFAULT_LIBRARY_CONFIG>}
 */
export function resolveLibraryConfig(envOverride) {
  let rawEnv = {};
  if (envOverride !== undefined) {
    rawEnv =
      envOverride && typeof envOverride === 'object' && !Array.isArray(envOverride)
        ? envOverride
        : {};
  } else if (typeof import.meta !== 'undefined' && import.meta.env) {
    rawEnv = import.meta.env;
  }

  const mobileBreakpointPx = normalizeBoundedInt(
    rawEnv.VITE_MOBILE_BREAKPOINT_PX,
    DEFAULT_LIBRARY_CONFIG.mobileBreakpointPx,
    320,
    900
  );

  let tabletBreakpointPx = normalizeBoundedInt(
    rawEnv.VITE_TABLET_BREAKPOINT_PX,
    DEFAULT_LIBRARY_CONFIG.tabletBreakpointPx,
    640,
    1600
  );

  if (tabletBreakpointPx <= mobileBreakpointPx) {
    tabletBreakpointPx = Math.max(
      DEFAULT_LIBRARY_CONFIG.tabletBreakpointPx,
      mobileBreakpointPx + 256
    );
  }

  let minYear = normalizeBoundedInt(
    rawEnv.VITE_MIN_YEAR,
    DEFAULT_LIBRARY_CONFIG.minYear,
    1000,
    2100
  );
  let maxYear = normalizeBoundedInt(
    rawEnv.VITE_MAX_YEAR,
    DEFAULT_LIBRARY_CONFIG.maxYear,
    1000,
    2100
  );

  if (minYear > maxYear) {
    minYear = DEFAULT_LIBRARY_CONFIG.minYear;
    maxYear = DEFAULT_LIBRARY_CONFIG.maxYear;
  }

  return Object.freeze({
    libraryTitle: normalizeString(
      rawEnv.VITE_LIBRARY_TITLE,
      DEFAULT_LIBRARY_CONFIG.libraryTitle
    ),
    catalogUrl: normalizeCatalogUrl(
      rawEnv.VITE_CATALOG_URL,
      DEFAULT_LIBRARY_CONFIG.catalogUrl
    ),
    defaultGenre: normalizeString(
      rawEnv.VITE_DEFAULT_GENRE,
      DEFAULT_LIBRARY_CONFIG.defaultGenre
    ),
    mobileBreakpointPx,
    tabletBreakpointPx,
    maxTitleChars: normalizeBoundedInt(
      rawEnv.VITE_MAX_TITLE_CHARS,
      DEFAULT_LIBRARY_CONFIG.maxTitleChars,
      10,
      500
    ),
    maxAuthorChars: normalizeBoundedInt(
      rawEnv.VITE_MAX_AUTHOR_CHARS,
      DEFAULT_LIBRARY_CONFIG.maxAuthorChars,
      10,
      300
    ),
    maxCopies: normalizeBoundedInt(
      rawEnv.VITE_MAX_COPIES,
      DEFAULT_LIBRARY_CONFIG.maxCopies,
      1,
      1000
    ),
    minYear,
    maxYear,
    toastMs: normalizeBoundedInt(
      rawEnv.VITE_TOAST_MS,
      DEFAULT_LIBRARY_CONFIG.toastMs,
      1000,
      15000
    ),
  });
}

export const libraryConfig = resolveLibraryConfig();
