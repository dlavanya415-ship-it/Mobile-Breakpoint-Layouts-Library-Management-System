import '@styles/tokens.css';
import '@styles/layout.css';
import '@styles/components.css';

import { libraryConfig } from '@config/libraryConfig.js';
import { mountLibraryApp } from '@/ui/renderApp.js';
import { errorLogger } from '@utils/errorLogger.js';

function installGlobalErrorBoundary() {
  if (typeof window === 'undefined') {
    return;
  }

  window.addEventListener('error', (event) => {
    errorLogger.logError({
      code: 'RUNTIME_WINDOW_ERROR',
      message: event.message || 'Unhandled window runtime error captured safely.',
      context: {
        filename: event.filename || 'unknown',
        lineno: event.lineno || 0,
      },
      cause: event.error || event.message,
    });
  });

  window.addEventListener('unhandledrejection', (event) => {
    errorLogger.logError({
      code: 'UNHANDLED_PROMISE_REJECTION',
      message: 'Unhandled async rejection captured safely without crashing UI.',
      context: { type: typeof event.reason },
      cause: event.reason,
    });
  });
}

function bootstrap() {
  installGlobalErrorBoundary();
  const root = document.getElementById('app');
  if (!root) {
    errorLogger.logError({
      code: 'MOUNT_ROOT_MISSING',
      message: 'Could not locate #app container element.',
      context: { selector: '#app' },
      cause: 'Missing #app mount node',
    });
    return;
  }

  mountLibraryApp(root, {
    config: libraryConfig,
    logger: errorLogger,
  });
}

bootstrap();
