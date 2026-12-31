const DOMAIN_REGEX =
  /^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$/;

export function normalizeAndValidateDomain(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 253) return null;

  let candidate = trimmed;
  if (/^https?:\/\//i.test(candidate)) {
    try {
      const parsed = new URL(candidate);
      if (parsed.username || parsed.password) return null;
      candidate = parsed.hostname;
    } catch {
      return null;
    }
  } else {
    if (/\s/.test(candidate)) return null;
    candidate = candidate.split('/')[0].split('?')[0].split('#')[0];
  }

  candidate = candidate.toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
  if (!DOMAIN_REGEX.test(candidate)) {
    return null;
  }
  return candidate;
}

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
