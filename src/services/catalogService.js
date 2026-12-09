import { libraryConfig } from '@config/libraryConfig.js';
import { errorLogger } from '@utils/errorLogger.js';
import { sanitizeCatalogBook, validateBookInput } from '@utils/validation.js';

export const STORAGE_KEY = 'athenaeum_library_catalog_v1';

export const FALLBACK_CATALOG = Object.freeze([
  {
    id: 'bk-fallback-1',
    title: 'The Design of Everyday Things',
    author: 'Don Norman',
    genre: 'Design',
    year: 1988,
    totalCopies: 5,
    availableCopies: 3,
    callNumber: 'TS 171.4 .N67',
    summary: 'Foundational inquiry into affordances, signifiers, and human-centered industrial design.',
  },
  {
    id: 'bk-fallback-2',
    title: 'A Pattern Language',
    author: 'Christopher Alexander',
    genre: 'Architecture',
    year: 1977,
    totalCopies: 4,
    availableCopies: 2,
    callNumber: 'NA 2542 .A44',
    summary: '253 interconnected spatial patterns spanning towns, courtyards, and rooms.',
  },
  {
    id: 'bk-fallback-3',
    title: 'Structure and Interpretation of Computer Programs',
    author: 'Harold Abelson & Gerald Jay Sussman',
    genre: 'Computer Science',
    year: 1985,
    totalCopies: 6,
    availableCopies: 4,
    callNumber: 'QA 76.6 .A25',
    summary: 'Classic treatise on abstraction, metalinguistic design, and computational processes.',
  },
  {
    id: 'bk-fallback-4',
    title: 'Invisible Cities',
    author: 'Italo Calvino',
    genre: 'Literature',
    year: 1972,
    totalCopies: 4,
    availableCopies: 4,
    callNumber: 'PQ 4809 .A45',
    summary: 'Poetic dialogues between Marco Polo and Kublai Khan imagining fifty-five mythic cities.',
  },
]);

function cloneFallbackCatalog() {
  return FALLBACK_CATALOG.map((book) => ({ ...book }));
}

/**
 * Loads the book catalog asynchronously from externalized catalogUrl with non-crashing fallback.
 *
 * @param {{
 *   catalogUrl?: string,
 *   fetchFn?: typeof fetch,
 *   logger?: typeof errorLogger,
 *   config?: typeof libraryConfig
 * }} [options]
 * @returns {Promise<{ books: Array<Record<string, any>>, source: 'remote' | 'fallback', warningCount: number }>}
 */
export async function loadCatalog(options = {}) {
  const config = options.config || libraryConfig;
  const logger = options.logger || errorLogger;
  const catalogUrl =
    typeof options.catalogUrl === 'string' && options.catalogUrl.trim().length > 0
      ? options.catalogUrl.trim()
      : config.catalogUrl;
  const fetchFn = options.fetchFn !== undefined ? options.fetchFn : globalThis.fetch;

  if (typeof fetchFn !== 'function') {
    logger.logError({
      code: 'CATALOG_FETCH_UNAVAILABLE',
      message: 'Fetch API is unavailable; loaded built-in archival fallback catalog.',
      context: { catalogUrl },
      cause: 'Missing global fetch implementation',
    });
    return { books: cloneFallbackCatalog(), source: 'fallback', warningCount: 1 };
  }

  let response;
  try {
    response = await fetchFn(catalogUrl, {
      headers: { Accept: 'application/json' },
    });
  } catch (networkErr) {
    logger.logError({
      code: 'CATALOG_NETWORK_ERROR',
      message: 'Network failure while fetching catalog; using fallback collection.',
      context: { catalogUrl },
      cause: networkErr,
    });
    return { books: cloneFallbackCatalog(), source: 'fallback', warningCount: 1 };
  }

  if (!response || !response.ok) {
    logger.logError({
      code: 'CATALOG_HTTP_ERROR',
      message: `Catalog endpoint returned status ${response ? response.status : 'unknown'}; using fallback collection.`,
      context: { catalogUrl, status: response ? response.status : null },
      cause: response ? response.statusText || `HTTP ${response.status}` : 'Null response object',
    });
    return { books: cloneFallbackCatalog(), source: 'fallback', warningCount: 1 };
  }

  let payload;
  try {
    payload = await response.json();
  } catch (parseErr) {
    logger.logError({
      code: 'CATALOG_PARSE_ERROR',
      message: 'Catalog response contained invalid JSON; using fallback collection.',
      context: { catalogUrl },
      cause: parseErr,
    });
    return { books: cloneFallbackCatalog(), source: 'fallback', warningCount: 1 };
  }

  if (!Array.isArray(payload)) {
    logger.logError({
      code: 'CATALOG_SCHEMA_ERROR',
      message: 'Catalog JSON root must be an array; using fallback collection.',
      context: { catalogUrl, receivedType: typeof payload },
      cause: 'Expected array payload',
    });
    return { books: cloneFallbackCatalog(), source: 'fallback', warningCount: 1 };
  }

  const sanitizedBooks = [];
  let warningCount = 0;

  for (let i = 0; i < payload.length; i += 1) {
    const check = sanitizeCatalogBook(payload[i], i, config);
    if (check.valid && check.book) {
      sanitizedBooks.push(check.book);
    } else {
      warningCount += 1;
      logger.logError({
        code: 'CATALOG_RECORD_SKIPPED',
        message: `Skipped malformed catalog entry at index ${i}.`,
        context: { index: i, reason: check.reason },
        cause: check.reason,
      });
    }
  }

  if (sanitizedBooks.length === 0) {
    logger.logError({
      code: 'CATALOG_EMPTY_FALLBACK',
      message: 'Remote catalog contained zero valid records; loaded fallback collection.',
      context: { catalogUrl, totalRecords: payload.length },
      cause: 'All remote records failed validation',
    });
    return {
      books: cloneFallbackCatalog(),
      source: 'fallback',
      warningCount: warningCount + 1,
    };
  }

  return {
    books: sanitizedBooks,
    source: 'remote',
    warningCount,
  };
}

/**
 * Registers a new book into the catalog using strict config-driven validation.
 * @param {Array<Record<string, any>>} books
 * @param {unknown} rawInput
 * @param {{ config?: typeof libraryConfig, logger?: typeof errorLogger }} [options]
 */
export function registerNewBook(books, rawInput, options = {}) {
  const config = options.config || libraryConfig;
  const logger = options.logger || errorLogger;
  const safeBooks = Array.isArray(books) ? books : [];

  const validation = validateBookInput(rawInput, config);
  if (!validation.valid || !validation.sanitized) {
    logger.logError({
      code: 'VALIDATION_ERROR',
      message: 'Book registration rejected due to input validation errors.',
      context: { errors: validation.errors },
      cause: Object.values(validation.errors).join('; '),
    });
    return {
      ok: false,
      errors: validation.errors,
      books: safeBooks,
      book: null,
    };
  }

  const { title, author, genre, year, totalCopies, availableCopies } = validation.sanitized;

  const duplicate = safeBooks.find(
    (item) =>
      typeof item.title === 'string' &&
      item.title.toLowerCase() === title.toLowerCase() &&
      typeof item.author === 'string' &&
      item.author.toLowerCase() === author.toLowerCase()
  );

  if (duplicate) {
    const errors = {
      title: 'A catalog entry with this title and author already exists.',
    };
    logger.logError({
      code: 'DUPLICATE_BOOK_ERROR',
      message: `Skipped registration for duplicate title "${title}".`,
      context: { title, author },
      cause: 'Duplicate title and author',
    });
    return {
      ok: false,
      errors,
      books: safeBooks,
      book: null,
    };
  }

  const newBook = {
    id: `bk-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    title,
    author,
    genre,
    year,
    totalCopies,
    availableCopies,
    callNumber: `NEW-${String(safeBooks.length + 1).padStart(3, '0')}`,
    summary: `Newly accessioned ${genre.toLowerCase()} volume (${year}).`,
  };

  return {
    ok: true,
    errors: {},
    book: newBook,
    books: [newBook, ...safeBooks],
  };
}

/**
 * Borrows one copy of a book safely without crashing on missing IDs or depleted stock.
 * @param {Array<Record<string, any>>} books
 * @param {unknown} bookId
 * @param {{ logger?: typeof errorLogger }} [options]
 */
export function borrowBookCopy(books, bookId, options = {}) {
  const logger = options.logger || errorLogger;
  if (!Array.isArray(books) || typeof bookId !== 'string' || bookId.trim() === '') {
    logger.logError({
      code: 'BORROW_INVALID_TARGET',
      message: 'Cannot borrow copy: invalid catalog or book identifier.',
      context: { bookId },
      cause: 'Invalid bookId or catalog array',
    });
    return {
      ok: false,
      books: Array.isArray(books) ? books : [],
      updatedBook: null,
      errorCode: 'BORROW_INVALID_TARGET',
      message: 'Invalid book selection.',
    };
  }

  const index = books.findIndex((item) => item && item.id === bookId);
  if (index === -1) {
    logger.logError({
      code: 'BORROW_NOT_FOUND',
      message: `Book "${bookId}" was not found in the active catalog.`,
      context: { bookId },
      cause: 'Book ID missing from catalog',
    });
    return {
      ok: false,
      books,
      updatedBook: null,
      errorCode: 'BORROW_NOT_FOUND',
      message: 'Selected book could not be found.',
    };
  }

  const target = books[index];
  if (typeof target.availableCopies !== 'number' || target.availableCopies <= 0) {
    logger.logError({
      code: 'BORROW_UNAVAILABLE',
      message: `All copies of "${target.title}" are currently checked out.`,
      context: { bookId, title: target.title, availableCopies: target.availableCopies },
      cause: 'Zero available copies remaining',
    });
    return {
      ok: false,
      books,
      updatedBook: target,
      errorCode: 'BORROW_UNAVAILABLE',
      message: `No copies of "${target.title}" are available right now.`,
    };
  }

  const updatedBook = {
    ...target,
    availableCopies: target.availableCopies - 1,
  };
  const nextBooks = books.slice();
  nextBooks[index] = updatedBook;

  return {
    ok: true,
    books: nextBooks,
    updatedBook,
    errorCode: null,
    message: `Checked out "${updatedBook.title}".`,
  };
}

/**
 * Returns one borrowed copy of a book safely.
 * @param {Array<Record<string, any>>} books
 * @param {unknown} bookId
 * @param {{ logger?: typeof errorLogger }} [options]
 */
export function returnBookCopy(books, bookId, options = {}) {
  const logger = options.logger || errorLogger;
  if (!Array.isArray(books) || typeof bookId !== 'string' || bookId.trim() === '') {
    logger.logError({
      code: 'RETURN_INVALID_TARGET',
      message: 'Cannot return copy: invalid catalog or book identifier.',
      context: { bookId },
      cause: 'Invalid bookId or catalog array',
    });
    return {
      ok: false,
      books: Array.isArray(books) ? books : [],
      updatedBook: null,
      errorCode: 'RETURN_INVALID_TARGET',
      message: 'Invalid book selection.',
    };
  }

  const index = books.findIndex((item) => item && item.id === bookId);
  if (index === -1) {
    logger.logError({
      code: 'RETURN_NOT_FOUND',
      message: `Book "${bookId}" was not found for return.`,
      context: { bookId },
      cause: 'Book ID missing from catalog',
    });
    return {
      ok: false,
      books,
      updatedBook: null,
      errorCode: 'RETURN_NOT_FOUND',
      message: 'Selected book could not be found.',
    };
  }

  const target = books[index];
  if (target.availableCopies >= target.totalCopies) {
    logger.logError({
      code: 'RETURN_OVERFLOW',
      message: `All ${target.totalCopies} copies of "${target.title}" are already on shelf.`,
      context: {
        bookId,
        availableCopies: target.availableCopies,
        totalCopies: target.totalCopies,
      },
      cause: 'Available copies already equal total copies',
    });
    return {
      ok: false,
      books,
      updatedBook: target,
      errorCode: 'RETURN_OVERFLOW',
      message: `All copies of "${target.title}" are already returned.`,
    };
  }

  const updatedBook = {
    ...target,
    availableCopies: target.availableCopies + 1,
  };
  const nextBooks = books.slice();
  nextBooks[index] = updatedBook;

  return {
    ok: true,
    books: nextBooks,
    updatedBook,
    errorCode: null,
    message: `Returned "${updatedBook.title}" to shelf.`,
  };
}

/**
 * Persists catalog state safely in localStorage.
 * @param {Array<Record<string, any>>} books
 * @param {{ storage?: Storage | null, logger?: typeof errorLogger }} [options]
 */
export function saveCatalogToStorage(books, options = {}) {
  const logger = options.logger || errorLogger;
  const storage = options.storage !== undefined ? options.storage : globalThis.localStorage;
  if (!storage || typeof storage.setItem !== 'function') {
    return false;
  }
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(books));
    return true;
  } catch (err) {
    logger.logError({
      code: 'STORAGE_WRITE_ERROR',
      message: 'Could not persist catalog changes to browser storage.',
      context: { count: Array.isArray(books) ? books.length : 0 },
      cause: err,
    });
    return false;
  }
}

/**
 * Reads cached catalog state safely from localStorage.
 * @param {{ storage?: Storage | null, logger?: typeof errorLogger, config?: typeof libraryConfig }} [options]
 */
export function readCatalogFromStorage(options = {}) {
  const config = options.config || libraryConfig;
  const logger = options.logger || errorLogger;
  const storage = options.storage !== undefined ? options.storage : globalThis.localStorage;
  if (!storage || typeof storage.getItem !== 'function') {
    return null;
  }
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return null;
    }
    const validBooks = [];
    for (let i = 0; i < parsed.length; i += 1) {
      const check = sanitizeCatalogBook(parsed[i], i, config);
      if (check.valid && check.book) {
        validBooks.push(check.book);
      }
    }
    return validBooks.length > 0 ? validBooks : null;
  } catch (err) {
    logger.logError({
      code: 'STORAGE_READ_ERROR',
      message: 'Stored catalog state was corrupted and safely ignored.',
      context: { storageKey: STORAGE_KEY },
      cause: err,
    });
    return null;
  }
}
