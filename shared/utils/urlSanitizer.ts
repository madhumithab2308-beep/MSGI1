/**
 * Sanitizes external URLs rendered in href/src attributes to block javascript:, data:,
 * vbscript:, and non-HTTPS schemes.
 */
export function sanitizeHttpsUrl(rawUrl?: string | null): string | undefined {
  if (!rawUrl) return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return undefined;
    }
    return parsed.toString();
  } catch {
    return undefined;
  }
}

export function buildDefaultAvatarUrl(name?: string | null): string {
  const initials = encodeURIComponent((name || 'MS').trim() || 'MS');
  return `https://ui-avatars.com/api/?name=${initials}&background=09285C&color=E9B52E&bold=true`;
}

export function sanitizeAvatarUrl(rawUrl?: string | null, fallbackName?: string | null): string {
  return sanitizeHttpsUrl(rawUrl) ?? buildDefaultAvatarUrl(fallbackName);
}

export function sanitizeMailtoEmail(rawEmail?: string | null): string | undefined {
  if (!rawEmail) return undefined;
  const trimmed = rawEmail.trim();
  if (!trimmed || /[\r\n<>?&\s]/.test(trimmed) || !trimmed.includes('@')) {
    return undefined;
  }
  return trimmed;
}
