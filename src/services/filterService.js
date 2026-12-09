import { validateSearchQuery } from '@utils/validation.js';

/**
 * Extracts sorted unique genres from a catalog array, placing defaultGenre first.
 * @param {unknown} books
 * @param {string} [defaultGenre]
 * @returns {string[]}
 */
export function extractGenres(books, defaultGenre = 'All') {
  const safeDefault =
    typeof defaultGenre === 'string' && defaultGenre.trim().length > 0
      ? defaultGenre.trim()
      : 'All';

  if (!Array.isArray(books)) {
    return [safeDefault];
  }

  const unique = new Set();
  for (const book of books) {
    if (book && typeof book === 'object' && typeof book.genre === 'string') {
      const cleaned = book.genre.trim();
      if (cleaned.length > 0 && cleaned.toLowerCase() !== safeDefault.toLowerCase()) {
        unique.add(cleaned);
      }
    }
  }

  return [safeDefault, ...Array.from(unique).sort((a, b) => a.localeCompare(b))];
}

/**
 * Filters books in real time by title/author/callNumber query and selected genre.
 * Safely handles malformed inputs without throwing.
 *
 * @param {unknown} books
 * @param {{ query?: unknown, genre?: unknown, defaultGenre?: string }} [filters]
 * @returns {Array<Record<string, any>>}
 */
export function filterBooks(books, filters = {}) {
  if (!Array.isArray(books)) {
    return [];
  }

  const safeFilters = filters && typeof filters === 'object' && !Array.isArray(filters)
    ? filters
    : {};

  const defaultGenre =
    typeof safeFilters.defaultGenre === 'string' && safeFilters.defaultGenre.trim().length > 0
      ? safeFilters.defaultGenre.trim()
      : 'All';

  const { sanitized: normalizedQuery } = validateSearchQuery(safeFilters.query);
  const needle = normalizedQuery.toLowerCase();

  const selectedGenre =
    typeof safeFilters.genre === 'string' && safeFilters.genre.trim().length > 0
      ? safeFilters.genre.trim()
      : defaultGenre;

  const isDefaultGenre =
    selectedGenre.toLowerCase() === defaultGenre.toLowerCase() ||
    selectedGenre.toLowerCase() === 'all';

  return books.filter((book) => {
    if (!book || typeof book !== 'object') {
      return false;
    }

    if (!isDefaultGenre) {
      const bookGenre = typeof book.genre === 'string' ? book.genre.trim().toLowerCase() : '';
      if (bookGenre !== selectedGenre.toLowerCase()) {
        return false;
      }
    }

    if (needle.length === 0) {
      return true;
    }

    const title = typeof book.title === 'string' ? book.title.toLowerCase() : '';
    const author = typeof book.author === 'string' ? book.author.toLowerCase() : '';
    const callNumber = typeof book.callNumber === 'string' ? book.callNumber.toLowerCase() : '';

    return title.includes(needle) || author.includes(needle) || callNumber.includes(needle);
  });
}
