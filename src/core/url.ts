const SCHEME = /^([a-z][a-z0-9+.-]*):/i;
const ALLOWED_SCHEMES = new Set(['http', 'https', 'mailto', 'tel']);
const DANGEROUS_SCHEMES = new Set(['javascript', 'data', 'vbscript', 'file', 'blob', 'about']);
// Matching control characters is the point here - they are what smuggles a
// scheme past a naive check, so they are stripped before anything else runs.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001F\u007F-\u009F]/g;

/**
 * Everything that reaches the model as an href goes through here. Anything a
 * browser would treat as executable is rejected outright rather than escaped,
 * and a bare host is promoted to https rather than left as a relative path.
 */
export function sanitizeHref(input: string): string | null {
  // Control characters go first, so a tab or newline cannot hide a scheme.
  const trimmed = input.replace(CONTROL_CHARS, '').trim();
  if (trimmed.length === 0) return null;

  const match = SCHEME.exec(trimmed);
  if (match) {
    const scheme = match[1]!.toLowerCase();
    if (DANGEROUS_SCHEMES.has(scheme)) return null;
    if (ALLOWED_SCHEMES.has(scheme)) return trimmed;
    // "localhost:3000" and "example.com:8080/x" match the scheme grammar but
    // are hosts with ports. Anything else with an unknown scheme is refused.
    const rest = trimmed.slice(match[0].length);
    if (!/^\d+(?:[/?#]|$)/.test(rest)) return null;
  }

  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  if (trimmed.startsWith('/') || trimmed.startsWith('#')) return trimmed;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return `mailto:${trimmed}`;
  if (/\s/.test(trimmed)) return null;
  return `https://${trimmed}`;
}

export function isSafeHref(input: string): boolean {
  return sanitizeHref(input) !== null;
}
