import { describe, expect, it } from 'vitest';
import { errorCode, reportUrl } from './errorReport';

describe('errorCode', () => {
  it('names a failed API call by its path and status', () => {
    expect(errorCode({ data: { path: 'daily.today', httpStatus: 503 } })).toBe('daily-today-503');
    expect(errorCode({ data: { httpStatus: 500 } })).toBe('api-500');
  });

  it('names a crash by its error type', () => {
    expect(errorCode(new TypeError('x is undefined'))).toBe('app-typeerror');
    expect(errorCode(new Error('boom'))).toBe('app-crash');
    expect(errorCode('weird')).toBe('app-crash');
  });
});

describe('reportUrl', () => {
  it('prefills the issue with the code and page', () => {
    const url = new URL(reportUrl('daily-today-503', '/daily'));
    expect(url.origin + url.pathname).toBe('https://github.com/guzelbirisim/rok/issues/new');
    expect(url.searchParams.get('title')).toBe('Something broke (daily-today-503)');
    expect(url.searchParams.get('body')).toContain('Page: /daily');
  });
});
