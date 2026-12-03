export const MAX_SEARCH_KEYWORDS = 100;

export function normalizeSearchText(value?: string | null): string {
  return (value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function extractSearchTokens(value?: string | null): string[] {
  const normalized = normalizeSearchText(value);
  if (!normalized) return [];
  const rawTokens = normalized
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2 && t.length <= 40 && !/^\d{8,}$/.test(t));
  return Array.from(new Set(rawTokens));
}

export interface SearchableProfileFields {
  displayName?: string | null;
  headline?: string | null;
  currentRole?: string | null;
  company?: string | null;
  industry?: string | null;
  location?: string | null;
  country?: string | null;
  departmentId?: string | null;
  branchCode?: string | null;
  batchId?: string | null;
  currentEducation?: string | null;
  skills?: string[] | null;
  careerInterests?: string[] | null;
  mentorTopics?: string[] | null;
}

/**
 * Builds normalized lowercase search tokens and prefixes from public profile fields only.
 * Never includes private email, phone, or register numbers.
 */
export function buildProfileSearchKeywords(fields: SearchableProfileFields): string[] {
  const exactWords: string[] = [];
  const prefixWords: string[] = [];
  const seenExact = new Set<string>();
  const seenPrefix = new Set<string>();

  const addText = (raw?: string | null, withPrefixes = true) => {
    const tokens = extractSearchTokens(raw);
    for (const token of tokens) {
      if (!seenExact.has(token)) {
        seenExact.add(token);
        exactWords.push(token);
      }
      if (withPrefixes && token.length >= 2) {
        const maxPrefix = Math.min(token.length - 1, 10);
        for (let len = 2; len <= maxPrefix; len += 1) {
          const prefix = token.slice(0, len);
          if (!seenExact.has(prefix) && !seenPrefix.has(prefix)) {
            seenPrefix.add(prefix);
            prefixWords.push(prefix);
          }
        }
      }
    }
  };

  addText(fields.displayName, true);
  addText(fields.company, true);
  addText(fields.industry, true);
  addText(fields.currentRole, true);
  addText(fields.departmentId, true);
  addText(fields.branchCode, false);
  addText(fields.batchId, false);
  addText(fields.location, true);
  addText(fields.country, false);
  addText(fields.currentEducation, false);
  addText(fields.headline, false);

  for (const skill of fields.skills ?? []) {
    addText(skill, true);
  }
  for (const interest of fields.careerInterests ?? []) {
    addText(interest, true);
  }
  for (const topic of fields.mentorTopics ?? []) {
    addText(topic, true);
  }

  return [...exactWords, ...prefixWords.filter((p) => !seenExact.has(p))].slice(
    0,
    MAX_SEARCH_KEYWORDS
  );
}
