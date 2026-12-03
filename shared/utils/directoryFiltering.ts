import { DirectoryFilterMode, DirectoryFilters, DirectoryMemberCard, DirectorySortBy } from '../types/directory';
import { extractSearchTokens, normalizeSearchText } from './searchKeywords';

const HIGHER_STUDIES_PATTERN =
  /\b(m\.s\.?|m\.tech|m\.?tech|m\.e\.?|m\.?sc|m\.?phil|mba|ph\.?d|doctorate|doctoral|masters|master's|postgrad|post-grad|higher studies|university|institute of technology|fellow|research scholar|graduate student)\b/i;

const ENTREPRENEUR_PATTERN =
  /\b(founder|co-?founder|entrepreneur|startup|start-up|ceo|chief executive|managing director|proprietor|owner|self-employed|freelanc(?:e|er)|venture)\b/i;

function includesAllTerms(haystack: string, queryText: string): boolean {
  const normQuery = normalizeSearchText(queryText);
  if (!normQuery) return true;
  const normHaystack = normalizeSearchText(haystack);
  if (!normHaystack) return false;
  if (normHaystack.includes(normQuery)) return true;
  const tokens = extractSearchTokens(normQuery);
  if (tokens.length === 0) return normHaystack.includes(normQuery);
  return tokens.every((t) => normHaystack.includes(t));
}

function memberSearchCorpus(member: DirectoryMemberCard): string {
  return [
    member.displayName,
    member.headline,
    member.currentRole,
    member.company,
    member.industry,
    member.location,
    member.country,
    member.branchCode,
    member.branchName,
    member.departmentId,
    member.batchId,
    String(member.graduationYear),
    member.experienceSummary ?? '',
    member.bio,
    ...(member.skills ?? []),
    ...(member.careerInterests ?? []),
    ...(member.mentorTopics ?? []),
  ]
    .filter(Boolean)
    .join(' ');
}

export function matchesHigherStudies(member: DirectoryMemberCard): boolean {
  const text = [
    member.currentRole,
    member.headline,
    member.industry,
    member.experienceSummary ?? '',
    member.bio,
    ...(member.careerInterests ?? []),
  ]
    .filter(Boolean)
    .join(' ');
  return HIGHER_STUDIES_PATTERN.test(text);
}

export function matchesEntrepreneur(member: DirectoryMemberCard): boolean {
  const text = [
    member.currentRole,
    member.headline,
    member.company,
    member.industry,
    member.experienceSummary ?? '',
    member.bio,
  ]
    .filter(Boolean)
    .join(' ');
  return ENTREPRENEUR_PATTERN.test(text);
}

export function matchesDirectorySearch(member: DirectoryMemberCard, search?: string): boolean {
  const norm = normalizeSearchText(search);
  if (!norm) return true;
  return includesAllTerms(memberSearchCorpus(member), norm);
}

export function matchesDirectoryFilters(
  member: DirectoryMemberCard,
  filters: DirectoryFilters
): boolean {
  if (filters.audience === 'alumni' && member.memberType !== 'alumni') {
    return false;
  }
  if (filters.audience === 'students' && member.memberType !== 'student') {
    return false;
  }

  if (!matchesDirectorySearch(member, filters.search)) {
    return false;
  }

  const predicates: boolean[] = [];

  if (filters.branchCode && filters.branchCode !== 'All') {
    predicates.push(member.branchCode === filters.branchCode);
  }
  if (filters.departmentId && filters.departmentId !== 'All') {
    predicates.push(
      normalizeSearchText(member.departmentId) === normalizeSearchText(filters.departmentId)
    );
  }
  if (typeof filters.graduationYear === 'number') {
    predicates.push(member.graduationYear === filters.graduationYear);
  }
  if (filters.batchId && filters.batchId.trim()) {
    predicates.push(normalizeSearchText(member.batchId) === normalizeSearchText(filters.batchId));
  }
  if (filters.company && filters.company.trim()) {
    predicates.push(includesAllTerms(member.company, filters.company));
  }
  if (filters.designation && filters.designation.trim()) {
    predicates.push(
      includesAllTerms(`${member.currentRole} ${member.headline}`, filters.designation)
    );
  }
  if (filters.industry && filters.industry.trim()) {
    predicates.push(includesAllTerms(member.industry, filters.industry));
  }
  if (filters.location && filters.location.trim()) {
    predicates.push(includesAllTerms(`${member.location} ${member.country}`, filters.location));
  }
  if (filters.skill && filters.skill.trim()) {
    const skillTerms = filters.skill
      .split(',')
      .map((s) => normalizeSearchText(s))
      .filter(Boolean);
    const skillsText = (member.skills ?? []).join(' ');
    predicates.push(
      skillTerms.length > 0 ? skillTerms.some((term) => includesAllTerms(skillsText, term)) : true
    );
  }
  if (filters.onlyMentors) {
    predicates.push(member.memberType === 'alumni' && member.isMentor === true);
  }
  if (filters.onlyPermittedContacts) {
    predicates.push(member.contactPermitted === true);
  }
  if (filters.higherStudies) {
    predicates.push(matchesHigherStudies(member));
  }
  if (filters.entrepreneur) {
    predicates.push(matchesEntrepreneur(member));
  }

  if (predicates.length === 0) {
    return true;
  }

  const mode: DirectoryFilterMode = filters.filterMode === 'OR' ? 'OR' : 'AND';
  return mode === 'OR' ? predicates.some(Boolean) : predicates.every(Boolean);
}

export function sortDirectoryMembers(
  members: readonly DirectoryMemberCard[],
  sortBy: DirectorySortBy = 'name_asc'
): DirectoryMemberCard[] {
  const copy = [...members];
  copy.sort((a, b) => {
    switch (sortBy) {
      case 'name_desc': {
        const cmp = b.displayName.localeCompare(a.displayName);
        return cmp !== 0 ? cmp : a.uid.localeCompare(b.uid);
      }
      case 'year_desc': {
        const yr = b.graduationYear - a.graduationYear;
        if (yr !== 0) return yr;
        const cmp = a.displayName.localeCompare(b.displayName);
        return cmp !== 0 ? cmp : a.uid.localeCompare(b.uid);
      }
      case 'year_asc': {
        const yr = a.graduationYear - b.graduationYear;
        if (yr !== 0) return yr;
        const cmp = a.displayName.localeCompare(b.displayName);
        return cmp !== 0 ? cmp : a.uid.localeCompare(b.uid);
      }
      case 'name_asc':
      default: {
        const cmp = a.displayName.localeCompare(b.displayName);
        if (cmp !== 0) return cmp;
        const yr = b.graduationYear - a.graduationYear;
        return yr !== 0 ? yr : a.uid.localeCompare(b.uid);
      }
    }
  });
  return copy;
}

export function dedupeDirectoryMembers(
  members: readonly DirectoryMemberCard[]
): DirectoryMemberCard[] {
  const seen = new Set<string>();
  const out: DirectoryMemberCard[] = [];
  for (const m of members) {
    const key = `${m.memberType}:${m.uid}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(m);
  }
  return out;
}

export function countActiveDirectoryFilters(filters: DirectoryFilters): number {
  let count = 0;
  if (filters.audience && filters.audience !== 'all') count += 1;
  if (filters.search && filters.search.trim()) count += 1;
  if (filters.branchCode && filters.branchCode !== 'All') count += 1;
  if (filters.departmentId && filters.departmentId !== 'All') count += 1;
  if (typeof filters.graduationYear === 'number') count += 1;
  if (filters.batchId && filters.batchId.trim()) count += 1;
  if (filters.company && filters.company.trim()) count += 1;
  if (filters.designation && filters.designation.trim()) count += 1;
  if (filters.industry && filters.industry.trim()) count += 1;
  if (filters.location && filters.location.trim()) count += 1;
  if (filters.skill && filters.skill.trim()) count += 1;
  if (filters.higherStudies) count += 1;
  if (filters.entrepreneur) count += 1;
  if (filters.onlyMentors) count += 1;
  if (filters.onlyPermittedContacts) count += 1;
  return count;
}

export function filterAndSortDirectoryMembers(
  members: readonly DirectoryMemberCard[],
  filters: DirectoryFilters
): DirectoryMemberCard[] {
  const deduped = dedupeDirectoryMembers(members);
  const matched = deduped.filter((m) => matchesDirectoryFilters(m, filters));
  return sortDirectoryMembers(matched, filters.sortBy ?? 'name_asc');
}
