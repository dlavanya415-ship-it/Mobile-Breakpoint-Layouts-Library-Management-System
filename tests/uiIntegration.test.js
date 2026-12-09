import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LIBRARY_CONFIG } from '@config/libraryConfig.js';
import { mountLibraryApp } from '@/ui/renderApp.js';
import { createErrorLogger } from '@utils/errorLogger.js';

describe('Library UI integration (jsdom)', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="app"></div>';
    localStorage.clear();
  });

  it('renders catalog, filters in real time, validates form errors, and clears diagnostic log', async () => {
    const logger = createErrorLogger({ consoleRef: null });
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [
        {
          id: 'bk-101',
          title: 'The Design of Everyday Things',
          author: 'Don Norman',
          genre: 'Design',
          year: 1988,
          totalCopies: 2,
          availableCopies: 1,
          callNumber: 'TS 171.4',
          summary: 'Human-centered design treatise.',
        },
        {
          id: 'bk-102',
          title: 'Invisible Cities',
          author: 'Italo Calvino',
          genre: 'Literature',
          year: 1972,
          totalCopies: 3,
          availableCopies: 3,
          callNumber: 'PQ 4809',
          summary: 'Poetic urban dialogues.',
        },
      ],
    });

    const root = document.getElementById('app');
    const cleanup = mountLibraryApp(root, {
      config: DEFAULT_LIBRARY_CONFIG,
      logger,
      fetchFn: mockFetch,
    });

    await vi.waitFor(() => {
      expect(document.querySelectorAll('.book-card')).toHaveLength(2);
    });

    // Real-time search filtering
    const searchInput = document.getElementById('catalog-search');
    searchInput.value = 'Calvino';
    searchInput.dispatchEvent(new Event('input', { bubbles: true }));
    expect(document.querySelectorAll('.book-card')).toHaveLength(1);
    expect(document.querySelector('.book-title').textContent).toBe('Invisible Cities');

    // Clear search
    searchInput.value = '';
    searchInput.dispatchEvent(new Event('input', { bubbles: true }));
    expect(document.querySelectorAll('.book-card')).toHaveLength(2);

    // Submit invalid registration form -> logs diagnostic error without crashing
    const form = document.querySelector('.register-form');
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));

    expect(logger.getLogs().length).toBeGreaterThanOrEqual(1);
    expect(document.querySelectorAll('.diagnostic-entry').length).toBeGreaterThanOrEqual(1);

    // Clear diagnostic log via Clear Log button
    const clearLogBtn = document.getElementById('clear-log-btn');
    clearLogBtn.click();
    expect(logger.getLogs()).toHaveLength(0);
    expect(document.querySelectorAll('.diagnostic-entry')).toHaveLength(0);

    // Borrow copy updates availability count
    const firstBorrowBtn = document.querySelector('.book-card .btn-primary');
    firstBorrowBtn.click();
    expect(document.querySelector('.book-card .availability-count').textContent).toBe(
      '0 of 2 copies'
    );

    cleanup();
  });
});
