import { describe, expect, it, vi } from 'vitest';
import { createErrorLogger } from '@utils/errorLogger.js';

describe('errorLogger', () => {
  it('creates structured diagnostic log entries and supports clearLogs', () => {
    const mockConsole = { error: vi.fn() };
    const logger = createErrorLogger({ consoleRef: mockConsole });

    const entry = logger.logError({
      code: 'catalog_fetch_failed',
      message: 'Failed to reach catalog endpoint.',
      context: { url: '/books-data.json', attempt: 1 },
      cause: new Error('ECONNREFUSED'),
    });

    expect(entry.code).toBe('CATALOG_FETCH_FAILED');
    expect(entry.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(entry.message).toBe('Failed to reach catalog endpoint.');
    expect(entry.context).toEqual({ url: '/books-data.json', attempt: 1 });
    expect(entry.rootCause).toContain('ECONNREFUSED');
    expect(logger.getLogs()).toHaveLength(1);
    expect(mockConsole.error).toHaveBeenCalledTimes(1);

    logger.clearLogs();
    expect(logger.getLogs()).toHaveLength(0);
  });

  it('never crashes on circular context, null causes, or throwing subscribers', () => {
    const logger = createErrorLogger({ consoleRef: null });
    const circular = { label: 'loop' };
    circular.self = circular;

    logger.subscribe(() => {
      throw new Error('Subscriber UI failure');
    });

    const validListener = vi.fn();
    logger.subscribe(validListener);

    expect(() =>
      logger.logError({
        code: null,
        message: '',
        context: circular,
        cause: null,
      })
    ).not.toThrow();

    const logs = logger.getLogs();
    expect(logs).toHaveLength(1);
    expect(logs[0].code).toBe('ERR_UNEXPECTED');
    expect(logs[0].context.self).toBe('[Circular]');
    expect(validListener).toHaveBeenCalledTimes(1);
  });
});
