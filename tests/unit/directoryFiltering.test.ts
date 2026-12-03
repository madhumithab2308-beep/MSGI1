// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { DirectoryFilters, DirectoryMemberCard } from '../../shared/types/directory';
import {
  countActiveDirectoryFilters,
  dedupeDirectoryMembers,
  filterAndSortDirectoryMembers,
  sortDirectoryMembers,
} from '../../shared/utils/directoryFiltering';

function makeMember(overrides: Partial<DirectoryMemberCard> & { uid: string; displayName: string }): DirectoryMemberCard {
  return {
    memberType: 'alumni',
    headline: 'Software Engineer',
    branchCode: 'MSEC',
    branchName: 'Meenakshi Sundararajan Engineering College',
    departmentId: 'CSE',
    batchId: 'MSEC-2017-2021',
    admissionYear: 2017,
    graduationYear: 2021,
    currentRole: 'Software Engineer',
    company: 'Acme Corp',
    industry: 'Software & Cloud',
    location: 'Bengaluru',
    country: 'India',
    experienceSummary: '',
    bio: '',
    skills: ['TypeScript', 'React Native'],
    careerInterests: [],
    isMentor: false,
    mentorTopics: [],
    openToInternships: false,
    seekingMentorship: false,
    seekingInternship: false,
    contactPermitted: true,
    avatarUrl: 'https://example.com/avatar.png',
    ...overrides,
  };
}

const FIXTURES: DirectoryMemberCard[] = [
  makeMember({
    uid: 'a1',
    displayName: 'Ananya Rao',
    departmentId: 'CSE',
    graduationYear: 2020,
    company: 'Google',
    currentRole: 'Senior Software Engineer',
    industry: 'Cloud Computing',
    location: 'Bengaluru',
    skills: ['Go', 'Kubernetes', 'TypeScript'],
    isMentor: true,
  }),
  makeMember({
    uid: 'a2',
    displayName: 'Karthik Subramanian',
    branchCode: 'MSSM',
    departmentId: 'ECE',
    graduationYear: 2018,
    company: 'FinNova Labs',
    currentRole: 'Co-Founder & CEO',
    industry: 'FinTech',
    location: 'Chennai',
    skills: ['Embedded C', 'Product Strategy'],
    bio: 'Entrepreneur building payment infrastructure.',
    isMentor: true,
  }),
  makeMember({
    uid: 'a3',
    displayName: 'Meera Nair',
    branchCode: 'MCW',
    departmentId: 'IT',
    graduationYear: 2023,
    company: 'ETH Zurich',
    currentRole: 'MS Research Scholar',
    headline: 'Pursuing M.S. in Machine Learning',
    industry: 'Higher Studies & Research',
    location: 'Zurich',
    country: 'Switzerland',
    skills: ['Python', 'PyTorch'],
    isMentor: false,
  }),
  makeMember({
    uid: 's1',
    memberType: 'student',
    displayName: 'Vikram Aditya',
    branchCode: 'MSEC',
    departmentId: 'CSE',
    graduationYear: 2027,
    currentRole: 'Year 3 Student',
    company: 'Meenakshi Sundararajan Engineering College',
    industry: 'Higher Education',
    location: 'Chennai',
    skills: ['React', 'Node.js'],
    careerInterests: ['Higher Studies MS CS'],
    isMentor: false,
    seekingMentorship: true,
  }),
];

describe('Directory Filtering Accuracy & Edge Cases (SOP Priority 1 & 2)', () => {
  it('1. returns all sorted members when no filters are selected', () => {
    const res = filterAndSortDirectoryMembers(FIXTURES, { audience: 'all' });
    expect(res.map((m) => m.uid)).toEqual(['a1', 'a2', 'a3', 's1']);
    expect(countActiveDirectoryFilters({ audience: 'all' })).toBe(0);
  });

  it('2. filters accurately for each single SOP criterion', () => {
    expect(
      filterAndSortDirectoryMembers(FIXTURES, { audience: 'all', graduationYear: 2020 }).map((m) => m.uid)
    ).toEqual(['a1']);

    expect(
      filterAndSortDirectoryMembers(FIXTURES, { audience: 'all', departmentId: 'ECE' }).map((m) => m.uid)
    ).toEqual(['a2']);

    expect(
      filterAndSortDirectoryMembers(FIXTURES, { audience: 'all', company: 'Google' }).map((m) => m.uid)
    ).toEqual(['a1']);

    expect(
      filterAndSortDirectoryMembers(FIXTURES, { audience: 'all', designation: 'Co-Founder' }).map((m) => m.uid)
    ).toEqual(['a2']);

    expect(
      filterAndSortDirectoryMembers(FIXTURES, { audience: 'all', industry: 'FinTech' }).map((m) => m.uid)
    ).toEqual(['a2']);

    expect(
      filterAndSortDirectoryMembers(FIXTURES, { audience: 'all', location: 'Zurich' }).map((m) => m.uid)
    ).toEqual(['a3']);

    expect(
      filterAndSortDirectoryMembers(FIXTURES, { audience: 'all', skill: 'PyTorch' }).map((m) => m.uid)
    ).toEqual(['a3']);

    expect(
      filterAndSortDirectoryMembers(FIXTURES, { audience: 'all', higherStudies: true }).map((m) => m.uid)
    ).toEqual(['a3', 's1']);

    expect(
      filterAndSortDirectoryMembers(FIXTURES, { audience: 'all', entrepreneur: true }).map((m) => m.uid)
    ).toEqual(['a2']);

    expect(
      filterAndSortDirectoryMembers(FIXTURES, { audience: 'all', onlyMentors: true }).map((m) => m.uid)
    ).toEqual(['a1', 'a2']);
  });

  it('3. combines multiple filters using AND mode', () => {
    const res = filterAndSortDirectoryMembers(FIXTURES, {
      audience: 'alumni',
      filterMode: 'AND',
      departmentId: 'CSE',
      location: 'Bengaluru',
      onlyMentors: true,
    });
    expect(res.map((m) => m.uid)).toEqual(['a1']);
  });

  it('4. combines multiple filters using OR mode', () => {
    const res = filterAndSortDirectoryMembers(FIXTURES, {
      audience: 'alumni',
      filterMode: 'OR',
      entrepreneur: true,
      higherStudies: true,
    });
    expect(res.map((m) => m.uid)).toEqual(['a2', 'a3']);
  });

  it('5. handles mixed audience + search + OR attribute combinations', () => {
    const res = filterAndSortDirectoryMembers(FIXTURES, {
      audience: 'alumni',
      filterMode: 'OR',
      search: 'Chennai',
      departmentId: 'ECE',
      location: 'Zurich',
    });
    // Both a2 (Chennai, ECE) and a3 (Zurich) match OR, then search='Chennai' narrows to a2.
    expect(res.map((m) => m.uid)).toEqual(['a2']);
  });

  it('6. returns empty array when no records satisfy filters', () => {
    const res = filterAndSortDirectoryMembers(FIXTURES, {
      audience: 'alumni',
      filterMode: 'AND',
      departmentId: 'CSE',
      location: 'Zurich',
    });
    expect(res).toEqual([]);
  });

  it('7. performs case-insensitive matching across department, location, company, and skills', () => {
    const res = filterAndSortDirectoryMembers(FIXTURES, {
      audience: 'all',
      filterMode: 'AND',
      departmentId: 'cse',
      location: 'bengaluru',
      company: 'google',
      skill: 'kubernetes',
    });
    expect(res.map((m) => m.uid)).toEqual(['a1']);
  });

  it('8. deduplicates duplicate alumni records cleanly', () => {
    const duplicated = [...FIXTURES, FIXTURES[0], FIXTURES[1]];
    const res = filterAndSortDirectoryMembers(duplicated, { audience: 'all' });
    expect(res.map((m) => m.uid)).toEqual(['a1', 'a2', 'a3', 's1']);
  });

  it('9. handles partial and punctuation-heavy search input safely', () => {
    expect(
      filterAndSortDirectoryMembers(FIXTURES, { audience: 'all', search: '  ananya   cloud  ' }).map((m) => m.uid)
    ).toEqual(['a1']);
    expect(
      filterAndSortDirectoryMembers(FIXTURES, { audience: 'all', search: '!!!' }).map((m) => m.uid)
    ).toEqual([]);
  });

  it('10. supports deterministic sorting (name asc/desc, year desc/asc) and active filter count for reset', () => {
    expect(sortDirectoryMembers(FIXTURES, 'name_desc').map((m) => m.uid)).toEqual([
      's1',
      'a3',
      'a2',
      'a1',
    ]);
    expect(sortDirectoryMembers(FIXTURES, 'year_desc').map((m) => m.uid)).toEqual([
      's1',
      'a3',
      'a1',
      'a2',
    ]);
    expect(sortDirectoryMembers(FIXTURES, 'year_asc').map((m) => m.uid)).toEqual([
      'a2',
      'a1',
      'a3',
      's1',
    ]);

    const complexFilters: DirectoryFilters = {
      audience: 'alumni',
      search: 'cloud',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      graduationYear: 2020,
      company: 'Google',
      designation: 'Engineer',
      industry: 'Cloud',
      location: 'Bengaluru',
      skill: 'Go',
      onlyMentors: true,
      higherStudies: true,
      entrepreneur: true,
    };
    expect(countActiveDirectoryFilters(complexFilters)).toBe(13);
  });

  it('11. merges paginated pages without duplicates', () => {
    const page1 = [FIXTURES[0], FIXTURES[1]];
    const page2 = [FIXTURES[1], FIXTURES[2], FIXTURES[3]];
    const merged = dedupeDirectoryMembers([...page1, ...page2]);
    expect(merged.map((m) => `${m.memberType}:${m.uid}`)).toEqual([
      'alumni:a1',
      'alumni:a2',
      'alumni:a3',
      'student:s1',
    ]);
  });

  it('12. handles missing or legacy empty fields without crashing', () => {
    const legacy = makeMember({
      uid: 'legacy-1',
      displayName: 'Legacy Alumnus',
      company: '',
      industry: '',
      location: '',
      country: '',
      experienceSummary: undefined,
      bio: '',
      skills: [],
      careerInterests: [],
      mentorTopics: [],
    });
    expect(filterAndSortDirectoryMembers([legacy], { audience: 'all' })).toHaveLength(1);
    expect(
      filterAndSortDirectoryMembers([legacy], { audience: 'all', skill: 'React', higherStudies: true })
    ).toEqual([]);
  });

  it('13. validates heuristic precision without false positives on common words or empty fields', () => {
    const commonWords = makeMember({
      uid: 'edge-1',
      displayName: 'Divya S',
      headline: 'Ms. Divya - Software Engineer',
      currentRole: 'Developer',
      company: 'TechSoft',
      industry: 'IT Services',
      bio: 'Reach out to me for backend advice.',
    });
    const mtechGrad = makeMember({
      uid: 'edge-2',
      displayName: 'Rohan Iyer',
      headline: 'm.tech in data science',
      currentRole: 'Graduate Student',
      company: 'IIT Madras',
      industry: 'Academia',
      bio: '',
    });
    const ceoFounder = makeMember({
      uid: 'edge-3',
      displayName: 'Neha Kapoor',
      headline: 'founder & chief executive',
      currentRole: 'CEO',
      company: 'CloudSpark',
      industry: 'SaaS',
      bio: '',
    });

    expect(
      filterAndSortDirectoryMembers([commonWords, mtechGrad, ceoFounder], {
        audience: 'all',
        higherStudies: true,
      }).map((m) => m.uid)
    ).toEqual(['edge-2']);

    expect(
      filterAndSortDirectoryMembers([commonWords, mtechGrad, ceoFounder], {
        audience: 'all',
        entrepreneur: true,
      }).map((m) => m.uid)
    ).toEqual(['edge-3']);
  });
});
