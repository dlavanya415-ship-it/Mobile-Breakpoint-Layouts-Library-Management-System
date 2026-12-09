import { describe, expect, it, vi } from 'vitest';
import {
  borrowBookCopy,
  FALLBACK_CATALOG,
  loadCatalog,
  registerNewBook,
  returnBookCopy,
} from '@services/catalogService.js';
import { extractGenres, filterBooks } from '@services/filterService.js';
import { createErrorLogger } from '@utils/errorLogger.js';

describe('loadCatalog async fetch & fallback', () => {
  it('loads and sanitizes valid remote catalog JSON', async () => {
    const logger = createErrorLogger({ consoleRef: null });
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [
        {
          id: 'bk-1',
          title: 'Clean Architecture',
          author: 'Robert C. Martin',
          genre: 'Computer Science',
          year: 2017,
          totalCopies: 3,
          availableCopies: 2,
        },
        {
          // Corrupted entry should be skipped without crashing
          title: '   ',
          author: null,
          year: 'not-a-year',
        },
      ],
    });

    const result = await loadCatalog({
      catalogUrl: '/books-data.json',
      fetchFn: mockFetch,
      logger,
    });

    expect(result.source).toBe('remote');
    expect(result.books).toHaveLength(1);
    expect(result.books[0].title).toBe('Clean Architecture');
    expect(result.warningCount).toBe(1);
    expect(logger.getLogs()).toHaveLength(1);
    expect(logger.getLogs()[0].code).toBe('CATALOG_RECORD_SKIPPED');
  });

  it('falls back gracefully on network failure, HTTP error, and invalid JSON', async () => {
    const logger = createErrorLogger({ consoleRef: null });

    const networkResult = await loadCatalog({
      fetchFn: vi.fn().mockRejectedValue(new Error('Network down')),
      logger,
    });
    expect(networkResult.source).toBe('fallback');
    expect(networkResult.books).toHaveLength(FALLBACK_CATALOG.length);

    const httpResult = await loadCatalog({
      fetchFn: vi.fn().mockResolvedValue({ ok: false, status: 503, statusText: 'Unavailable' }),
      logger,
    });
    expect(httpResult.source).toBe('fallback');

    const badJsonResult = await loadCatalog({
      fetchFn: vi.fn().mockResolvedValue({
        ok: true,
        json: async () => {
          throw new SyntaxError('Unexpected token');
        },
      }),
      logger,
    });
    expect(badJsonResult.source).toBe('fallback');

    const nonArrayResult = await loadCatalog({
      fetchFn: vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ unexpected: true }),
      }),
      logger,
    });
    expect(nonArrayResult.source).toBe('fallback');
    expect(logger.getLogs()).toHaveLength(4);
  });
});

describe('filterBooks & extractGenres', () => {
  const sampleBooks = [
    {
      id: '1',
      title: 'A Pattern Language',
      author: 'Christopher Alexander',
      genre: 'Architecture',
      callNumber: 'NA 2542',
    },
    {
      id: '2',
      title: 'Invisible Cities',
      author: 'Italo Calvino',
      genre: 'Literature',
      callNumber: 'PQ 4809',
    },
    {
      id: '3',
      title: 'Towards a New Architecture',
      author: 'Le Corbusier',
      genre: 'Architecture',
      callNumber: 'NA 2520',
    },
  ];

  it('filters by title, author, and genre in real time', () => {
    expect(extractGenres(sampleBooks, 'All')).toEqual(['All', 'Architecture', 'Literature']);
    expect(filterBooks(sampleBooks, { query: 'calvino', genre: 'All' })).toHaveLength(1);
    expect(filterBooks(sampleBooks, { query: 'pattern', genre: 'Architecture' })).toHaveLength(1);
    expect(filterBooks(sampleBooks, { query: '', genre: 'Architecture' })).toHaveLength(2);
    expect(filterBooks(sampleBooks, { query: 'NA 2520', genre: 'All' })).toHaveLength(1);
  });

  it('handles malformed filter inputs safely without throwing', () => {
    expect(filterBooks(null, { query: 'test' })).toEqual([]);
    expect(filterBooks(sampleBooks, { query: null, genre: ['Architecture'] })).toHaveLength(3);
    expect(filterBooks(sampleBooks, { query: { bad: true }, genre: '   ' })).toHaveLength(3);
  });
});

describe('registerNewBook, borrowBookCopy, returnBookCopy', () => {
  it('registers valid books and blocks duplicates or invalid inputs with diagnostic logging', () => {
    const logger = createErrorLogger({ consoleRef: null });
    const initial = [...FALLBACK_CATALOG];

    const invalid = registerNewBook(initial, { title: '', year: 'abc' }, { logger });
    expect(invalid.ok).toBe(false);
    expect(logger.getLogs()[0].code).toBe('VALIDATION_ERROR');

    const created = registerNewBook(
      initial,
      {
        title: 'The Poetics of Space',
        author: 'Gaston Bachelard',
        genre: 'Architecture',
        year: '1958',
        copies: '3',
      },
      { logger }
    );
    expect(created.ok).toBe(true);
    expect(created.books).toHaveLength(initial.length + 1);

    const duplicate = registerNewBook(
      created.books,
      {
        title: 'the poetics of space',
        author: 'GASTON BACHELARD',
        genre: 'Architecture',
        year: 1958,
        copies: 2,
      },
      { logger }
    );
    expect(duplicate.ok).toBe(false);
    expect(logger.getLogs()[0].code).toBe('DUPLICATE_BOOK_ERROR');
  });

  it('borrows and returns copies safely while logging depleted or overflow attempts', () => {
    const logger = createErrorLogger({ consoleRef: null });
    const singleCopyCatalog = [
      {
        id: 'bk-single',
        title: 'Ways of Seeing',
        author: 'John Berger',
        genre: 'History',
        year: 1972,
        totalCopies: 1,
        availableCopies: 1,
      },
    ];

    const borrowed = borrowBookCopy(singleCopyCatalog, 'bk-single', { logger });
    expect(borrowed.ok).toBe(true);
    expect(borrowed.updatedBook.availableCopies).toBe(0);

    const depleted = borrowBookCopy(borrowed.books, 'bk-single', { logger });
    expect(depleted.ok).toBe(false);
    expect(depleted.errorCode).toBe('BORROW_UNAVAILABLE');

    const returned = returnBookCopy(borrowed.books, 'bk-single', { logger });
    expect(returned.ok).toBe(true);
    expect(returned.updatedBook.availableCopies).toBe(1);

    const overflow = returnBookCopy(returned.books, 'bk-single', { logger });
    expect(overflow.ok).toBe(false);
    expect(overflow.errorCode).toBe('RETURN_OVERFLOW');
  });
});
