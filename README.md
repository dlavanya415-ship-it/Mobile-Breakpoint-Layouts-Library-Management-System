# Athenaeum Archival Library Management System

A mobile-first Library Management System built with semantic **HTML5**, modular **CSS3**, and **vanilla JavaScript** bundled with **Vite** and verified with **Vitest**.

## Key Features

- **Real-Time Catalog Search & Genre Filtering**: Instant client-side filtering across titles, authors, and call numbers paired with accessible genre tab selection.
- **Book Registration & Copy Circulation**: Register new volumes with strict configuration-driven validation and borrow/return copies with persistent browser storage (`localStorage`).
- **Async Catalog Loading & Safe Fallback**: Fetches `/books-data.json` asynchronously with shimmer loading skeletons and automatically falls back to a built-in archival collection if the endpoint fails or returns malformed data.
- **Live Diagnostic Error Log**: Captures structured error records (timestamp, error code, message, context snapshot, root cause) without crashing the UI, complete with a **Clear Log** control.

---

## Design Notes

### 1. Mobile-First Breakpoint Architecture
All base styles in `src/styles/layout.css` target small smartphone viewports (`< 640px`) first using a single-column grid (`grid-template-columns: minmax(0, 1fr)`), 16px horizontal padding, and a compact sticky header:
- **Base (`< 640px`)**: Single-column catalog cards, 2x2 summary metrics strip, horizontally scrollable genre tabs, and stacked registration/diagnostic panels.
- **Tablet (`>= 640px`)**: Scales to a 2-column catalog grid, 4-column summary strip, and 2-column split form inputs (`Year` and `Copies`).
- **Desktop (`>= 1024px`)**: Expands into a 12-column asymmetric workspace (`1.85fr` catalog main column + `1fr` sticky operational sidebar) up to `1320px` max width.
- Runtime viewport tier detection (`src/utils/touchPress.js`) reads `VITE_MOBILE_BREAKPOINT_PX` and `VITE_TABLET_BREAKPOINT_PX` from `libraryConfig` and syncs `--bp-mobile`, `--bp-tablet`, and `[data-viewport-tier]` on `document.documentElement`.

### 2. Touch Gesture & Hover Adaptations
To prevent sticky hover states on mobile browsers while preserving crisp feedback across all input devices:
- Hover elevations, border highlights, and subtle background shifts are scoped strictly inside `@media (hover: hover) and (pointer: fine)` in `src/styles/components.css`.
- Touch and pointer press responsiveness is driven by `[data-touch-press]` pointer delegation (`pointerdown`, `pointerup`, `pointercancel`, `pointerleave`) in `src/utils/touchPress.js`, transitioning elements between `idle` and `active` with `transform: scale(0.975)` and `touch-action: manipulation`.
- Every interactive control (buttons, search input, form fields, genre tabs, toast close button, and **Clear Log** button) enforces a minimum `44px` touch target (`--touch-target-min: 44px`).

### 3. Externalized Environment Configuration
Configuration settings live in `.env` and `.env.example` and are resolved and normalized once in `src/config/libraryConfig.js` via `resolveLibraryConfig(import.meta.env)`:
- `VITE_LIBRARY_TITLE`: Application title and header wordmark.
- `VITE_CATALOG_URL`: Async JSON catalog source URL (defaults to `/books-data.json`).
- `VITE_DEFAULT_GENRE`: Default active genre filter tab (`All`).
- `VITE_MOBILE_BREAKPOINT_PX` / `VITE_TABLET_BREAKPOINT_PX`: Bounded breakpoint thresholds (enforces `tablet > mobile`).
- `VITE_MAX_TITLE_CHARS` / `VITE_MAX_AUTHOR_CHARS` / `VITE_MAX_COPIES` / `VITE_MIN_YEAR` / `VITE_MAX_YEAR`: Validation bounds enforced at runtime.
- `VITE_TOAST_MS`: Auto-dismiss duration for toast notifications.

Missing, malformed, `NaN`, non-integer, or inverted environment values automatically normalize to safe defaults.

### 4. Strict Config-Driven Input Validation
`src/utils/validation.js` validates all user inputs and remote/cached catalog records against `libraryConfig`:
- Rejects empty/whitespace strings, strings exceeding `maxTitleChars` / `maxAuthorChars`, out-of-range years/copies, and wrong types (`null`, arrays, plain objects, booleans, `NaN`, `Infinity`, decimals, and mixed strings like `"2020px"`).
- Uses safe DOM creation (`textContent` / `document.createTextNode`) in `src/ui/renderApp.js` to eliminate XSS risks from arbitrary user text.

### 5. Non-Crashing Error Handling & Diagnostic Logging
`src/utils/errorLogger.js` implements a resilient diagnostic store:
- Normalizes every failure into `{ id, timestamp, code, message, context, rootCause }`.
- Guards against circular object references, `BigInt`/`Symbol` values, and oversized strings during context serialization.
- Isolates listener callbacks in `try/catch` blocks so UI rendering errors never break logging, and attaches global `window` `error` and `unhandledrejection` handlers in `src/main.js`.

---

## Development, Test & Build Commands

```bash
# Install dependencies
npm install

# Start Vite development server on port 3000
npm run dev

# Run the automated Vitest unit & DOM integration suite
npm test

# Run Vitest in watch mode
npm run test:watch

# Build for production (sourcemap disabled, minification enabled)
npm run build

# Preview production build locally
npm run preview
```

### Vite Mode-Aware Build Behavior (`vite.config.js`)
- `development`: inline/enabled sourcemaps (`true`), minification disabled (`false`) for fast debugging.
- `staging`: hidden sourcemaps (`'hidden'`), minification enabled (`true`).
- `production`: sourcemaps disabled (`false`), minification enabled (`true`), with Rollup `manualChunks` splitting `@config`, `@services`, `@utils`, and `vendor`.
