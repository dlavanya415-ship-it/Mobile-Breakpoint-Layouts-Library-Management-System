import { libraryConfig } from '@config/libraryConfig.js';

/**
 * Checks whether a value is a strict integer (rejects floats, NaN, booleans, arrays, objects, null).
 * @param {unknown} value
 * @returns {number | null}
 */
export function parseStrictInteger(value) {
  if (
    value === null ||
    value === undefined ||
    typeof value === 'boolean' ||
    typeof value === 'object' ||
    Array.isArray(value)
  ) {
    return null;
  }

  if (typeof value === 'number') {
    if (!Number.isFinite(value) || !Number.isInteger(value) || !Number.isSafeInteger(value)) {
      return null;
    }
    return value;
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length === 0 || trimmed.length > 16) {
      return null;
    }
    if (!/^[+-]?\d+$/.test(trimmed)) {
      return null;
    }
    const parsed = Number(trimmed);
    if (!Number.isSafeInteger(parsed)) {
      return null;
    }
    return parsed;
  }

  return null;
}

/**
 * Validates and trims a plain text string against min/max bounds.
 * @param {unknown} value
 * @param {{ fieldLabel: string, maxChars: number }} options
 * @returns {{ valid: boolean, value: string, error: string | null }}
 */
export function validateRequiredText(value, { fieldLabel, maxChars }) {
  if (typeof value !== 'string') {
    return {
      valid: false,
      value: '',
      error: `${fieldLabel} must be a valid text string.`,
    };
  }

  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return {
      valid: false,
      value: '',
      error: `${fieldLabel} is required and cannot be blank.`,
    };
  }

  if (trimmed.length > maxChars) {
    return {
      valid: false,
      value: trimmed.slice(0, maxChars),
      error: `${fieldLabel} must be ${maxChars} characters or fewer (received ${trimmed.length}).`,
    };
  }

  return {
    valid: true,
    value: trimmed,
    error: null,
  };
}

/**
 * Validates book registration payload strictly against externalized libraryConfig limits.
 * Never throws on wrong types (null, arrays, plain objects, booleans, NaN, huge strings).
 *
 * @param {unknown} rawInput
 * @param {typeof libraryConfig} [config]
 * @returns {{
 *   valid: boolean,
 *   errors: Record<string, string>,
 *   sanitized: {
 *     title: string,
 *     author: string,
 *     genre: string,
 *     year: number,
 *     totalCopies: number,
 *     availableCopies: number
 *   } | null
 * }}
 */
export function validateBookInput(rawInput, config = libraryConfig) {
  if (!rawInput || typeof rawInput !== 'object' || Array.isArray(rawInput)) {
    return {
      valid: false,
      errors: { form: 'Book registration input must be a structured record object.' },
      sanitized: null,
    };
  }

  const errors = {};

  const titleCheck = validateRequiredText(rawInput.title, {
    fieldLabel: 'Title',
    maxChars: config.maxTitleChars,
  });
  if (!titleCheck.valid) {
    errors.title = titleCheck.error;
  }

  const authorCheck = validateRequiredText(rawInput.author, {
    fieldLabel: 'Author',
    maxChars: config.maxAuthorChars,
  });
  if (!authorCheck.valid) {
    errors.author = authorCheck.error;
  }

  const genreCheck = validateRequiredText(rawInput.genre, {
    fieldLabel: 'Genre',
    maxChars: 40,
  });
  if (!genreCheck.valid) {
    errors.genre = genreCheck.error;
  }

  const parsedYear = parseStrictInteger(rawInput.year);
  if (parsedYear === null) {
    errors.year = `Publication year must be a whole integer between ${config.minYear} and ${config.maxYear}.`;
  } else if (parsedYear < config.minYear || parsedYear > config.maxYear) {
    errors.year = `Publication year must be between ${config.minYear} and ${config.maxYear}.`;
  }

  const rawCopies = rawInput.copies !== undefined ? rawInput.copies : rawInput.totalCopies;
  const parsedCopies = parseStrictInteger(rawCopies);
  if (parsedCopies === null) {
    errors.copies = `Copies must be a whole integer between 1 and ${config.maxCopies}.`;
  } else if (parsedCopies < 1 || parsedCopies > config.maxCopies) {
    errors.copies = `Copies must be between 1 and ${config.maxCopies}.`;
  }

  if (Object.keys(errors).length > 0) {
    return {
      valid: false,
      errors,
      sanitized: null,
    };
  }

  return {
    valid: true,
    errors: {},
    sanitized: {
      title: titleCheck.value,
      author: authorCheck.value,
      genre: genreCheck.value,
      year: parsedYear,
      totalCopies: parsedCopies,
      availableCopies: parsedCopies,
    },
  };
}

/**
 * Safely normalizes search query input without crashing on non-strings or oversized inputs.
 * @param {unknown} rawQuery
 * @param {number} [maxChars]
 * @returns {{ valid: boolean, sanitized: string }}
 */
export function validateSearchQuery(rawQuery, maxChars = 120) {
  if (typeof rawQuery !== 'string') {
    return { valid: false, sanitized: '' };
  }
  const trimmed = rawQuery.trim();
  if (trimmed.length > maxChars) {
    return { valid: false, sanitized: trimmed.slice(0, maxChars) };
  }
  return { valid: true, sanitized: trimmed };
}

/**
 * Sanitizes a catalog entry loaded from JSON or localStorage.
 * @param {unknown} rawBook
 * @param {number} index
 * @param {typeof libraryConfig} [config]
 */
export function sanitizeCatalogBook(rawBook, index, config = libraryConfig) {
  if (!rawBook || typeof rawBook !== 'object' || Array.isArray(rawBook)) {
    return { valid: false, book: null, reason: 'Catalog item is not a plain object.' };
  }

  const baseCheck = validateBookInput(
    {
      title: rawBook.title,
      author: rawBook.author,
      genre: rawBook.genre,
      year: rawBook.year,
      copies: rawBook.totalCopies ?? rawBook.copies,
    },
    config
  );

  if (!baseCheck.valid || !baseCheck.sanitized) {
    return {
      valid: false,
      book: null,
      reason: Object.values(baseCheck.errors).join(' '),
    };
  }

  const parsedAvail = parseStrictInteger(rawBook.availableCopies);
  const availableCopies =
    parsedAvail === null
      ? baseCheck.sanitized.totalCopies
      : Math.max(0, Math.min(parsedAvail, baseCheck.sanitized.totalCopies));

  const id =
    typeof rawBook.id === 'string' && rawBook.id.trim().length > 0
      ? rawBook.id.trim().slice(0, 64)
      : `bk-cat-${index + 1}`;

  const callNumber =
    typeof rawBook.callNumber === 'string' && rawBook.callNumber.trim().length > 0
      ? rawBook.callNumber.trim().slice(0, 40)
      : `CAT-${String(index + 1).padStart(3, '0')}`;

  const summary =
    typeof rawBook.summary === 'string' && rawBook.summary.trim().length > 0
      ? rawBook.summary.trim().slice(0, 260)
      : 'Archival edition registered in the collection.';

  return {
    valid: true,
    book: {
      id,
      title: baseCheck.sanitized.title,
      author: baseCheck.sanitized.author,
      genre: baseCheck.sanitized.genre,
      year: baseCheck.sanitized.year,
      totalCopies: baseCheck.sanitized.totalCopies,
      availableCopies,
      callNumber,
      summary,
    },
    reason: null,
  };
}
