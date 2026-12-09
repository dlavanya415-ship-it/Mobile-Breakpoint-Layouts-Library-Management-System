import { libraryConfig } from '@config/libraryConfig.js';
import {
  borrowBookCopy,
  loadCatalog,
  readCatalogFromStorage,
  registerNewBook,
  returnBookCopy,
  saveCatalogToStorage,
} from '@services/catalogService.js';
import { extractGenres, filterBooks } from '@services/filterService.js';
import { errorLogger } from '@utils/errorLogger.js';
import { createToastController } from '@utils/toast.js';
import { bindTouchPressFeedback, syncViewportBreakpoints } from '@utils/touchPress.js';

/**
 * Helper to construct DOM nodes safely without raw HTML string interpolation.
 * @param {string} tag
 * @param {Record<string, string>} [attrs]
 * @param {Array<Node | string>} [children]
 */
function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value !== undefined && value !== null) {
      node.setAttribute(key, String(value));
    }
  }
  for (const child of children) {
    if (typeof child === 'string') {
      node.appendChild(document.createTextNode(child));
    } else if (child instanceof Node) {
      node.appendChild(child);
    }
  }
  return node;
}

/**
 * Formats an ISO timestamp for compact tabular display.
 * @param {string} isoString
 * @returns {string}
 */
function formatLogTime(isoString) {
  try {
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) {
      return isoString;
    }
    return d.toISOString().slice(11, 23);
  } catch {
    return String(isoString);
  }
}

/**
 * Mounts the Library Management System application into a root DOM element.
 * @param {HTMLElement} rootElement
 * @param {{
 *   config?: typeof libraryConfig,
 *   logger?: typeof errorLogger,
 *   fetchFn?: typeof fetch
 * }} [dependencies]
 */
export function mountLibraryApp(rootElement, dependencies = {}) {
  const config = dependencies.config || libraryConfig;
  const logger = dependencies.logger || errorLogger;
  const fetchFn = dependencies.fetchFn;

  if (typeof document !== 'undefined') {
    document.title = config.libraryTitle;
  }

  const state = {
    books: [],
    isLoading: true,
    catalogSource: 'remote',
    searchQuery: '',
    selectedGenre: config.defaultGenre,
    formErrors: {},
  };

  rootElement.replaceChildren();

  // Toast Region
  const toastRegion = el('div', {
    class: 'toast-region',
    'aria-live': 'polite',
    'aria-atomic': 'true',
  });
  const toast = createToastController(toastRegion, { durationMs: config.toastMs });

  // Top Bar (3-zone contract: Brand wordmark — Nav links — 1 primary CTA)
  const registerQuickBtn = el(
    'button',
    {
      type: 'button',
      class: 'btn btn-primary',
      'data-touch-press': 'idle',
    },
    ['Register Book']
  );

  const header = el('header', { class: 'site-header' }, [
    el('div', { class: 'container header-inner' }, [
      el('a', { href: '#top', class: 'brand-wordmark' }, [config.libraryTitle]),
      el('nav', { class: 'header-nav', 'aria-label': 'Primary sections' }, [
        el('a', { href: '#catalog-section', class: 'header-nav-link' }, ['Catalog']),
        el('a', { href: '#register-section', class: 'header-nav-link' }, ['Register']),
        el('a', { href: '#diagnostics-section', class: 'header-nav-link' }, ['Diagnostics']),
      ]),
      el('div', { class: 'header-actions' }, [registerQuickBtn]),
    ]),
  ]);

  // Hero Intro
  const heroSection = el('section', { class: 'hero-intro', id: 'top' }, [
    el('div', { class: 'hero-kicker' }, [
      el('span', {}, ['Archival Collection & Circulation Desk']),
      el('span', { 'aria-hidden': 'true' }, ['·']),
      el('span', {}, [`Years ${config.minYear}–${config.maxYear}`]),
      el('span', { 'aria-hidden': 'true' }, ['·']),
      el('span', {}, [`Max ${config.maxCopies} copies per title`]),
    ]),
    el('h1', { class: 'hero-title' }, ['Curated Volumes & Live Circulation']),
    el('p', { class: 'hero-subtitle' }, [
      'Search titles and authors in real time, filter across archival disciplines, register new acquisitions, and inspect structured diagnostics without interrupting browsing.',
    ]),
  ]);

  // Metrics Strip
  const metricTitlesVal = el('span', { class: 'metric-value' }, ['0']);
  const metricAvailableVal = el('span', { class: 'metric-value' }, ['0']);
  const metricBorrowedVal = el('span', { class: 'metric-value' }, ['0']);
  const metricDiagnosticsVal = el('span', { class: 'metric-value' }, ['0']);

  const metricsStrip = el('section', {
    class: 'metrics-strip',
    'aria-label': 'Collection summary',
  }, [
    el('div', { class: 'metric-item' }, [
      metricTitlesVal,
      el('span', { class: 'metric-label' }, ['Catalog Titles']),
    ]),
    el('div', { class: 'metric-item' }, [
      metricAvailableVal,
      el('span', { class: 'metric-label' }, ['Available Copies']),
    ]),
    el('div', { class: 'metric-item' }, [
      metricBorrowedVal,
      el('span', { class: 'metric-label' }, ['Checked Out']),
    ]),
    el('div', { class: 'metric-item' }, [
      metricDiagnosticsVal,
      el('span', { class: 'metric-label' }, ['Logged Diagnostics']),
    ]),
  ]);

  // Catalog Controls
  const reloadBtn = el(
    'button',
    {
      type: 'button',
      class: 'btn btn-secondary',
      'data-touch-press': 'idle',
    },
    ['Reload Catalog']
  );

  const searchInput = el('input', {
    type: 'search',
    id: 'catalog-search',
    class: 'search-input',
    placeholder: 'Search by title, author, or call number...',
    'aria-label': 'Search books by title, author, or call number',
    autocomplete: 'off',
  });

  const clearSearchBtn = el(
    'button',
    {
      type: 'button',
      class: 'btn btn-quiet',
      'data-touch-press': 'idle',
      hidden: 'true',
    },
    ['Clear']
  );

  const genreBar = el('div', {
    class: 'genre-filter-bar',
    role: 'tablist',
    'aria-label': 'Filter catalog by genre',
  });

  const resultsMeta = el('p', { class: 'results-meta', 'aria-live': 'polite' }, ['Loading catalog...']);
  const booksContainer = el('div', { class: 'books-grid', id: 'books-grid' });

  const catalogSection = el('section', { class: 'catalog-column', id: 'catalog-section' }, [
    el('div', { class: 'catalog-toolbar' }, [
      el('div', { class: 'toolbar-top-row' }, [
        el('h2', { class: 'section-heading' }, ['Collection Catalog']),
        reloadBtn,
      ]),
      el('div', { class: 'search-field-wrap' }, [searchInput, clearSearchBtn]),
      genreBar,
      resultsMeta,
    ]),
    booksContainer,
  ]);

  // Registration Form Elements
  const titleInput = el('input', {
    type: 'text',
    id: 'book-title',
    name: 'title',
    class: 'form-input',
    placeholder: 'e.g. The Poetics of Space',
  });
  const authorInput = el('input', {
    type: 'text',
    id: 'book-author',
    name: 'author',
    class: 'form-input',
    placeholder: 'e.g. Gaston Bachelard',
  });
  const genreInput = el('input', {
    type: 'text',
    id: 'book-genre',
    name: 'genre',
    class: 'form-input',
    placeholder: 'e.g. Architecture',
  });
  const yearInput = el('input', {
    type: 'text',
    inputmode: 'numeric',
    id: 'book-year',
    name: 'year',
    class: 'form-input',
    placeholder: String(config.maxYear - 10),
  });
  const copiesInput = el('input', {
    type: 'text',
    inputmode: 'numeric',
    id: 'book-copies',
    name: 'copies',
    class: 'form-input',
    placeholder: '3',
  });

  const formGlobalError = el('div', { class: 'form-global-error', role: 'alert', hidden: 'true' });
  const titleError = el('p', { class: 'field-error', role: 'alert', hidden: 'true' });
  const authorError = el('p', { class: 'field-error', role: 'alert', hidden: 'true' });
  const genreError = el('p', { class: 'field-error', role: 'alert', hidden: 'true' });
  const yearError = el('p', { class: 'field-error', role: 'alert', hidden: 'true' });
  const copiesError = el('p', { class: 'field-error', role: 'alert', hidden: 'true' });

  const submitBookBtn = el(
    'button',
    {
      type: 'submit',
      class: 'btn btn-primary',
      'data-touch-press': 'idle',
    },
    ['Register Volume']
  );

  const registerForm = el('form', { class: 'register-form', novalidate: 'true' }, [
    formGlobalError,
    el('div', { class: 'form-field' }, [
      el('div', { class: 'form-label-row' }, [
        el('label', { for: 'book-title', class: 'form-label' }, ['Title']),
        el('span', { class: 'form-hint' }, [`Max ${config.maxTitleChars} chars`]),
      ]),
      titleInput,
      titleError,
    ]),
    el('div', { class: 'form-field' }, [
      el('div', { class: 'form-label-row' }, [
        el('label', { for: 'book-author', class: 'form-label' }, ['Author']),
        el('span', { class: 'form-hint' }, [`Max ${config.maxAuthorChars} chars`]),
      ]),
      authorInput,
      authorError,
    ]),
    el('div', { class: 'form-field' }, [
      el('div', { class: 'form-label-row' }, [
        el('label', { for: 'book-genre', class: 'form-label' }, ['Genre']),
        el('span', { class: 'form-hint' }, ['Required']),
      ]),
      genreInput,
      genreError,
    ]),
    el('div', { class: 'form-row-split' }, [
      el('div', { class: 'form-field' }, [
        el('div', { class: 'form-label-row' }, [
          el('label', { for: 'book-year', class: 'form-label' }, ['Year']),
          el('span', { class: 'form-hint' }, [`${config.minYear}–${config.maxYear}`]),
        ]),
        yearInput,
        yearError,
      ]),
      el('div', { class: 'form-field' }, [
        el('div', { class: 'form-label-row' }, [
          el('label', { for: 'book-copies', class: 'form-label' }, ['Copies']),
          el('span', { class: 'form-hint' }, [`1–${config.maxCopies}`]),
        ]),
        copiesInput,
        copiesError,
      ]),
    ]),
    submitBookBtn,
  ]);

  const registerSection = el('section', { class: 'panel-card', id: 'register-section' }, [
    el('div', { class: 'panel-header' }, [
      el('div', {}, [
        el('h2', { class: 'panel-title' }, ['Register New Book']),
        el('p', { class: 'panel-subtitle' }, ['Validated against externalized collection limits.']),
      ]),
    ]),
    registerForm,
  ]);

  // Diagnostic Error Log Panel
  const diagnosticCountBadge = el('span', { class: 'diagnostic-count' }, ['0 entries']);
  const clearLogBtn = el(
    'button',
    {
      type: 'button',
      class: 'btn btn-danger-outline',
      'data-touch-press': 'idle',
      id: 'clear-log-btn',
    },
    ['Clear Log']
  );
  const diagnosticList = el('div', {
    class: 'diagnostic-list',
    id: 'diagnostic-log-list',
    'aria-live': 'polite',
  });

  const diagnosticsSection = el('section', { class: 'panel-card', id: 'diagnostics-section' }, [
    el('div', { class: 'panel-header' }, [
      el('div', {}, [
        el('h2', { class: 'panel-title' }, ['Diagnostic Error Log']),
        diagnosticCountBadge,
      ]),
      clearLogBtn,
    ]),
    diagnosticList,
  ]);

  const sidebarColumn = el('aside', { class: 'sidebar-column' }, [
    registerSection,
    diagnosticsSection,
  ]);

  // Footer
  const resetStorageBtn = el(
    'button',
    {
      type: 'button',
      class: 'btn btn-quiet',
      'data-touch-press': 'idle',
    },
    ['Reset Saved Changes']
  );

  const footer = el('footer', { class: 'site-footer' }, [
    el('div', { class: 'container footer-inner' }, [
      el('span', {}, [`${config.libraryTitle} · Catalog Source: ${config.catalogUrl}`]),
      resetStorageBtn,
    ]),
  ]);

  const mainEl = el('main', { class: 'container main-content' }, [
    heroSection,
    metricsStrip,
    el('div', { class: 'workspace-grid' }, [catalogSection, sidebarColumn]),
  ]);

  const shell = el('div', { class: 'app-shell' }, [header, mainEl, footer, toastRegion]);
  rootElement.appendChild(shell);

  // Renderers
  function renderMetrics() {
    const totalTitles = state.books.length;
    let totalAvailable = 0;
    let totalCopies = 0;
    for (const book of state.books) {
      totalAvailable += Number(book.availableCopies) || 0;
      totalCopies += Number(book.totalCopies) || 0;
    }
    const checkedOut = Math.max(0, totalCopies - totalAvailable);
    const diagCount = logger.getLogs().length;

    metricTitlesVal.textContent = String(totalTitles);
    metricAvailableVal.textContent = String(totalAvailable);
    metricBorrowedVal.textContent = String(checkedOut);
    metricDiagnosticsVal.textContent = String(diagCount);
  }

  function renderGenreTabs() {
    const genres = extractGenres(state.books, config.defaultGenre);
    if (!genres.includes(state.selectedGenre)) {
      state.selectedGenre = config.defaultGenre;
    }

    const fragment = document.createDocumentFragment();
    for (const genre of genres) {
      const isActive = genre === state.selectedGenre;
      const tab = el(
        'button',
        {
          type: 'button',
          class: isActive ? 'genre-tab is-active' : 'genre-tab',
          role: 'tab',
          'aria-selected': String(isActive),
          'data-touch-press': 'idle',
        },
        [genre]
      );
      tab.addEventListener('click', () => {
        state.selectedGenre = genre;
        renderGenreTabs();
        renderCatalogList();
      });
      fragment.appendChild(tab);
    }
    genreBar.replaceChildren(fragment);
  }

  function renderSkeletons() {
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < 6; i += 1) {
      fragment.appendChild(
        el('article', { class: 'skeleton-card', 'aria-hidden': 'true' }, [
          el('div', { class: 'skeleton-line skeleton-kicker' }),
          el('div', { class: 'skeleton-line skeleton-title' }),
          el('div', { class: 'skeleton-line skeleton-author' }),
          el('div', { class: 'skeleton-line skeleton-body' }),
          el('div', { class: 'skeleton-line skeleton-actions' }),
        ])
      );
    }
    booksContainer.replaceChildren(fragment);
    resultsMeta.textContent = 'Loading archival collection...';
  }

  function renderCatalogList() {
    if (state.isLoading) {
      renderSkeletons();
      return;
    }

    const filtered = filterBooks(state.books, {
      query: state.searchQuery,
      genre: state.selectedGenre,
      defaultGenre: config.defaultGenre,
    });

    const sourceLabel = state.catalogSource === 'fallback' ? ' (Fallback catalog)' : '';
    resultsMeta.textContent = `Showing ${filtered.length} of ${state.books.length} volumes${sourceLabel}`;

    if (filtered.length === 0) {
      const resetFilterBtn = el(
        'button',
        {
          type: 'button',
          class: 'btn btn-secondary',
          'data-touch-press': 'idle',
        },
        ['Show All Volumes']
      );
      resetFilterBtn.addEventListener('click', () => {
        state.searchQuery = '';
        state.selectedGenre = config.defaultGenre;
        searchInput.value = '';
        clearSearchBtn.setAttribute('hidden', 'true');
        renderGenreTabs();
        renderCatalogList();
      });

      const empty = el('div', { class: 'empty-state' }, [
        el('p', {}, ['No matching volumes found for your current search or genre filter.']),
        resetFilterBtn,
      ]);
      booksContainer.replaceChildren(empty);
      return;
    }

    const fragment = document.createDocumentFragment();
    for (const book of filtered) {
      const isDepleted = book.availableCopies <= 0;
      const isAllOnShelf = book.availableCopies >= book.totalCopies;

      const borrowBtn = el(
        'button',
        {
          type: 'button',
          class: 'btn btn-primary',
          'data-touch-press': 'idle',
          ...(isDepleted ? { disabled: 'true' } : {}),
        },
        [isDepleted ? 'Checked Out' : 'Borrow Copy']
      );

      borrowBtn.addEventListener('click', () => {
        const result = borrowBookCopy(state.books, book.id, { logger });
        if (result.ok) {
          state.books = result.books;
          saveCatalogToStorage(state.books, { logger });
          renderMetrics();
          renderCatalogList();
          toast.showToast({ message: result.message, variant: 'success' });
        } else {
          toast.showToast({ message: result.message, variant: 'error' });
        }
      });

      const returnBtn = el(
        'button',
        {
          type: 'button',
          class: 'btn btn-secondary',
          'data-touch-press': 'idle',
          ...(isAllOnShelf ? { disabled: 'true' } : {}),
        },
        ['Return Copy']
      );

      returnBtn.addEventListener('click', () => {
        const result = returnBookCopy(state.books, book.id, { logger });
        if (result.ok) {
          state.books = result.books;
          saveCatalogToStorage(state.books, { logger });
          renderMetrics();
          renderCatalogList();
          toast.showToast({ message: result.message, variant: 'info' });
        } else {
          toast.showToast({ message: result.message, variant: 'error' });
        }
      });

      const card = el(
        'article',
        { class: 'book-card', 'data-touch-press': 'idle', 'data-book-id': book.id },
        [
          el('div', { class: 'book-card-header' }, [
            el('div', { class: 'book-meta-line' }, [
              el('span', {}, [book.genre]),
              el('span', { 'aria-hidden': 'true' }, ['·']),
              el('span', {}, [String(book.year)]),
              el('span', { 'aria-hidden': 'true' }, ['·']),
              el('span', { class: 'book-call-num' }, [book.callNumber]),
            ]),
            el('h3', { class: 'book-title' }, [book.title]),
            el('p', { class: 'book-author' }, [book.author]),
            el('p', { class: 'book-summary' }, [book.summary]),
          ]),
          el('div', { class: 'book-card-footer' }, [
            el('div', { class: 'availability-row' }, [
              el('span', { class: 'availability-count' }, [
                `${book.availableCopies} of ${book.totalCopies} copies`,
              ]),
              el(
                'span',
                {
                  class: isDepleted
                    ? 'availability-status is-depleted'
                    : 'availability-status is-available',
                },
                [isDepleted ? 'Unavailable' : 'On Shelf']
              ),
            ]),
            el('div', { class: 'book-actions' }, [borrowBtn, returnBtn]),
          ]),
        ]
      );

      fragment.appendChild(card);
    }

    booksContainer.replaceChildren(fragment);
  }

  function renderFormErrors(errors = {}) {
    state.formErrors = errors;

    const pairs = [
      [titleInput, titleError, errors.title],
      [authorInput, authorError, errors.author],
      [genreInput, genreError, errors.genre],
      [yearInput, yearError, errors.year],
      [copiesInput, copiesError, errors.copies],
    ];

    if (errors.form) {
      formGlobalError.textContent = errors.form;
      formGlobalError.removeAttribute('hidden');
    } else {
      formGlobalError.textContent = '';
      formGlobalError.setAttribute('hidden', 'true');
    }

    for (const [input, errorEl, msg] of pairs) {
      if (msg) {
        input.setAttribute('aria-invalid', 'true');
        errorEl.textContent = msg;
        errorEl.removeAttribute('hidden');
      } else {
        input.removeAttribute('aria-invalid');
        errorEl.textContent = '';
        errorEl.setAttribute('hidden', 'true');
      }
    }
  }

  function renderDiagnosticLog(logs = logger.getLogs()) {
    diagnosticCountBadge.textContent = `${logs.length} ${logs.length === 1 ? 'entry' : 'entries'}`;
    metricDiagnosticsVal.textContent = String(logs.length);

    if (logs.length === 0) {
      clearLogBtn.setAttribute('disabled', 'true');
      diagnosticList.replaceChildren(
        el('div', { class: 'diagnostic-empty' }, [
          'No diagnostic errors recorded. Validation rejections and catalog fallbacks appear here.',
        ])
      );
      return;
    }

    clearLogBtn.removeAttribute('disabled');
    const fragment = document.createDocumentFragment();
    for (const entry of logs) {
      let contextText = '';
      try {
        contextText = JSON.stringify(entry.context);
      } catch {
        contextText = '[Unserializable context]';
      }

      const item = el('article', { class: 'diagnostic-entry' }, [
        el('div', { class: 'diagnostic-entry-top' }, [
          el('span', { class: 'diagnostic-code' }, [entry.code]),
          el('time', { class: 'diagnostic-time', datetime: entry.timestamp }, [
            formatLogTime(entry.timestamp),
          ]),
        ]),
        el('p', { class: 'diagnostic-message' }, [entry.message]),
        el('p', { class: 'diagnostic-detail' }, [`Cause: ${entry.rootCause}`]),
        el('p', { class: 'diagnostic-detail' }, [`Context: ${contextText}`]),
      ]);
      fragment.appendChild(item);
    }
    diagnosticList.replaceChildren(fragment);
  }

  // Event Wiring
  registerQuickBtn.addEventListener('click', () => {
    registerSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    titleInput.focus();
  });

  searchInput.addEventListener('input', (event) => {
    const value = event.target && typeof event.target.value === 'string' ? event.target.value : '';
    state.searchQuery = value;
    if (value.trim().length > 0) {
      clearSearchBtn.removeAttribute('hidden');
    } else {
      clearSearchBtn.setAttribute('hidden', 'true');
    }
    renderCatalogList();
  });

  clearSearchBtn.addEventListener('click', () => {
    state.searchQuery = '';
    searchInput.value = '';
    clearSearchBtn.setAttribute('hidden', 'true');
    searchInput.focus();
    renderCatalogList();
  });

  registerForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const result = registerNewBook(
      state.books,
      {
        title: titleInput.value,
        author: authorInput.value,
        genre: genreInput.value,
        year: yearInput.value,
        copies: copiesInput.value,
      },
      { config, logger }
    );

    if (!result.ok) {
      renderFormErrors(result.errors);
      toast.showToast({
        message: 'Check highlighted fields to complete book registration.',
        variant: 'error',
      });
      return;
    }

    renderFormErrors({});
    state.books = result.books;
    saveCatalogToStorage(state.books, { logger });
    registerForm.reset();
    renderMetrics();
    renderGenreTabs();
    renderCatalogList();
    toast.showToast({
      message: `Registered "${result.book.title}" (${result.book.totalCopies} copies).`,
      variant: 'success',
    });
  });

  clearLogBtn.addEventListener('click', () => {
    logger.clearLogs();
    toast.showToast({ message: 'Diagnostic error log cleared.', variant: 'info' });
  });

  async function refreshCatalogFromRemote({ ignoreStorage = false } = {}) {
    state.isLoading = true;
    renderCatalogList();

    if (!ignoreStorage) {
      const cached = readCatalogFromStorage({ config, logger });
      if (cached) {
        state.books = cached;
        state.catalogSource = 'remote';
        state.isLoading = false;
        renderMetrics();
        renderGenreTabs();
        renderCatalogList();
        return;
      }
    }

    const loaded = await loadCatalog({
      catalogUrl: config.catalogUrl,
      fetchFn,
      logger,
      config,
    });

    state.books = loaded.books;
    state.catalogSource = loaded.source;
    state.isLoading = false;
    saveCatalogToStorage(state.books, { logger });
    renderMetrics();
    renderGenreTabs();
    renderCatalogList();

    if (loaded.source === 'fallback') {
      toast.showToast({
        message: 'Catalog URL unavailable; loaded built-in archival fallback.',
        variant: 'error',
      });
    }
  }

  reloadBtn.addEventListener('click', () => {
    refreshCatalogFromRemote({ ignoreStorage: true });
  });

  resetStorageBtn.addEventListener('click', () => {
    try {
      globalThis.localStorage?.removeItem('athenaeum_library_catalog_v1');
    } catch (err) {
      logger.logError({
        code: 'STORAGE_RESET_ERROR',
        message: 'Could not clear saved browser storage.',
        cause: err,
      });
    }
    refreshCatalogFromRemote({ ignoreStorage: true });
    toast.showToast({ message: 'Restored catalog from source JSON.', variant: 'info' });
  });

  const unsubscribeLogs = logger.subscribe((logs) => {
    renderDiagnosticLog(logs);
  });
  const unbindTouch = bindTouchPressFeedback(rootElement);
  const unbindBreakpoints = syncViewportBreakpoints(config);

  renderDiagnosticLog(logger.getLogs());
  refreshCatalogFromRemote();

  return () => {
    unsubscribeLogs();
    unbindTouch();
    unbindBreakpoints();
    toast.clearAll();
  };
}
