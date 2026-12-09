import { describe, expect, it } from 'vitest';
import {
  parseStrictInteger,
  validateBookInput,
  validateSearchQuery,
} from '@utils/validation.js';

const testConfig = {
  maxTitleChars: 50,
  maxAuthorChars: 40,
  maxCopies: 20,
  minYear: 1450,
  maxYear: 2030,
};

describe('parseStrictInteger', () => {
  it('accepts integers and clean integer strings', () => {
    expect(parseStrictInteger(2020)).toBe(2020);
    expect(parseStrictInteger(' 1984 ')).toBe(1984);
  });

  it('rejects wrong types, NaN, booleans, floats, and mixed strings', () => {
    expect(parseStrictInteger(null)).toBeNull();
    expect(parseStrictInteger(undefined)).toBeNull();
    expect(parseStrictInteger(true)).toBeNull();
    expect(parseStrictInteger(false)).toBeNull();
    expect(parseStrictInteger([])).toBeNull();
    expect(parseStrictInteger({})).toBeNull();
    expect(parseStrictInteger(Number.NaN)).toBeNull();
    expect(parseStrictInteger(Number.POSITIVE_INFINITY)).toBeNull();
    expect(parseStrictInteger(3.14)).toBeNull();
    expect(parseStrictInteger('3.14')).toBeNull();
    expect(parseStrictInteger('2020px')).toBeNull();
    expect(parseStrictInteger('   ')).toBeNull();
  });
});

describe('validateBookInput edge cases', () => {
  it('validates and trims clean book input', () => {
    const res = validateBookInput(
      {
        title: '  The Timeless Way of Building  ',
        author: '  Christopher Alexander ',
        genre: ' Architecture ',
        year: '1979',
        copies: 4,
      },
      testConfig
    );

    expect(res.valid).toBe(true);
    expect(res.errors).toEqual({});
    expect(res.sanitized).toEqual({
      title: 'The Timeless Way of Building',
      author: 'Christopher Alexander',
      genre: 'Architecture',
      year: 1979,
      totalCopies: 4,
      availableCopies: 4,
    });
  });

  it('rejects empty and whitespace-only inputs cleanly', () => {
    const res = validateBookInput(
      {
        title: '   \t\n ',
        author: '',
        genre: '   ',
        year: ' ',
        copies: '',
      },
      testConfig
    );

    expect(res.valid).toBe(false);
    expect(res.sanitized).toBeNull();
    expect(res.errors.title).toBeDefined();
    expect(res.errors.author).toBeDefined();
    expect(res.errors.genre).toBeDefined();
    expect(res.errors.year).toBeDefined();
    expect(res.errors.copies).toBeDefined();
  });

  it('rejects very large strings and out-of-range numbers', () => {
    const hugeString = 'X'.repeat(50000);
    const res = validateBookInput(
      {
        title: hugeString,
        author: hugeString,
        genre: hugeString,
        year: 1200,
        copies: 999,
      },
      testConfig
    );

    expect(res.valid).toBe(false);
    expect(res.errors.title).toContain('50');
    expect(res.errors.author).toContain('40');
    expect(res.errors.genre).toContain('40');
    expect(res.errors.year).toContain('1450');
    expect(res.errors.copies).toContain('20');
  });

  it('never crashes on wrong types (null, arrays, objects, booleans, NaN, floats)', () => {
    expect(validateBookInput(null, testConfig).valid).toBe(false);
    expect(validateBookInput([], testConfig).valid).toBe(false);
    expect(validateBookInput('not-an-object', testConfig).valid).toBe(false);

    const wrongFields = validateBookInput(
      {
        title: ['Array Title'],
        author: { name: 'Object Author' },
        genre: true,
        year: Number.NaN,
        copies: 2.5,
      },
      testConfig
    );

    expect(wrongFields.valid).toBe(false);
    expect(Object.keys(wrongFields.errors)).toHaveLength(5);
  });
});

describe('validateSearchQuery', () => {
  it('handles non-strings and oversized search strings safely', () => {
    expect(validateSearchQuery(null)).toEqual({ valid: false, sanitized: '' });
    expect(validateSearchQuery(['query'])).toEqual({ valid: false, sanitized: '' });
    expect(validateSearchQuery({ q: 'test' })).toEqual({ valid: false, sanitized: '' });
    expect(validateSearchQuery(false)).toEqual({ valid: false, sanitized: '' });

    const oversized = validateSearchQuery('a'.repeat(300), 100);
    expect(oversized.valid).toBe(false);
    expect(oversized.sanitized).toHaveLength(100);
  });
});
