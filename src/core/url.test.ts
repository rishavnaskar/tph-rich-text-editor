import { describe, expect, it } from 'vitest';
import { sanitizeHref } from './url';

describe('sanitizeHref', () => {
  it.each([
    ['javascript:alert(1)'],
    ['JaVaScRiPt:alert(1)'],
    ['java\tscript:alert(1)'],
    ['java\nscript:alert(1)'],
    ['data:text/html;base64,PHNjcmlwdD4='],
    ['vbscript:msgbox(1)'],
    ['file:///etc/passwd'],
    ['   '],
    ['not a url at all'],
  ])('rejects %s', (input) => {
    expect(sanitizeHref(input)).toBeNull();
  });

  it.each([
    ['https://example.test/a-b?c=1#d', 'https://example.test/a-b?c=1#d'],
    ['http://example.test', 'http://example.test'],
    ['mailto:me@example.test', 'mailto:me@example.test'],
    ['tel:+15550100', 'tel:+15550100'],
    ['example.test/some-path', 'https://example.test/some-path'],
    ['//cdn.example.test/x', 'https://cdn.example.test/x'],
    ['/relative/path', '/relative/path'],
    ['#anchor', '#anchor'],
    ['me@example.test', 'mailto:me@example.test'],
    ['  https://example.test  ', 'https://example.test'],
  ])('accepts %s as %s', (input, expected) => {
    expect(sanitizeHref(input)).toBe(expected);
  });

  it.each([
    ['localhost:3000', 'https://localhost:3000'],
    ['example.com:8080/path', 'https://example.com:8080/path'],
    ['127.0.0.1:5173', 'https://127.0.0.1:5173'],
  ])('reads %s as a host with a port, not as a scheme', (input, expected) => {
    expect(sanitizeHref(input)).toBe(expected);
  });

  it.each([['gopher:example.test'], ['ftp:example.test'], ['custom:thing']])(
    'still refuses the genuinely unknown scheme %s',
    (input) => {
      expect(sanitizeHref(input)).toBeNull();
    },
  );

  it('refuses a dangerous scheme even when it is followed by digits', () => {
    expect(sanitizeHref('javascript:80')).toBeNull();
    expect(sanitizeHref('data:80')).toBeNull();
  });

  it('preserves hyphens in hosts and paths', () => {
    expect(sanitizeHref('my-site.test/a-b-c')).toBe('https://my-site.test/a-b-c');
  });
});
