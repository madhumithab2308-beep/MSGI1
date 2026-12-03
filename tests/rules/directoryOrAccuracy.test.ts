// @vitest-environment node
import { createRequire } from 'module';
import { deleteApp, initializeApp, type FirebaseApp } from '../../mobile/node_modules/firebase/app/dist/index.mjs';
import { connectFirestoreEmulator, getFirestore, type Firestore } from '../../mobile/node_modules/firebase/firestore/dist/index.mjs';
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DirectoryCursor, DirectoryMemberCard } from '../../shared/types/directory';

let activeFirestore: Firestore | null = null;

vi.mock('@shared/data/msgiBranches', () => import('../../shared/data/msgiBranches'));
vi.mock('@shared/firestore/errorUtils', () => import('../../shared/firestore/errorUtils'));
vi.mock('@shared/firestore/pagination', () => import('../../shared/firestore/pagination'));
vi.mock('@shared/utils/searchKeywords', () => import('../../shared/utils/searchKeywords'));
vi.mock('@shared/utils/directoryFiltering', () => import('../../shared/utils/directoryFiltering'));
vi.mock('@shared/utils/urlSanitizer', () => import('../../shared/utils/urlSanitizer'));
vi.mock('../../mobile/src/services/apiClient', () => ({
  callBackendApi: vi.fn(),
}));
vi.mock('../../mobile/src/lib/firebase', () => ({
  FIREBASE_COLLECTIONS: {
    alumniProfiles: 'alumniProfiles',
    studentProfiles: 'studentProfiles',
  },
  getMobileFirestore: () => activeFirestore,
}));

import { mobileDirectoryRepository } from '../../mobile/src/repositories/directoryRepository';

const require = createRequire(import.meta.url);
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing') as typeof import('@firebase/rules-unit-testing');

const PROJECT_ID = 'msgi-one-or-accuracy-test';
let testEnv: RulesTestEnvironment;
let clientApp: FirebaseApp;

function makeAlumniDoc(idx: number, overrides: Record<string, unknown> = {}) {
  const padded = String(idx).padStart(3, '0');
  return {
    uid: `alum-${padded}`,
    profileActive: true,
    displayName: `Alumnus ${padded}`,
    headline: 'Software Engineer',
    branchCode: 'MSEC',
    departmentId: 'CSE',
    batchId: 'MSEC-2017-2021',
    admissionYear: 2017,
    graduationYear: 2021,
    currentRole: 'Software Engineer',
    company: 'Acme Corp',
    industry: 'Software',
    location: 'Bengaluru',
    country: 'India',
    bio: '',
    skills: ['TypeScript'],
    isMentor: false,
    mentorTopics: [],
    openToInternships: false,
    contactPermitted: true,
    searchKeywords: ['alumnus', padded, 'acme', 'bengaluru', 'cse'],
    ...overrides,
  };
}

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules:
        'rules_version = "2"; service cloud.firestore { match /databases/{database}/documents { match /{document=**} { allow read: if true; allow write: if false; } } }',
    },
  });
  const hostPort = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
  const [host, portStr] = hostPort.split(':');
  clientApp = initializeApp({ projectId: PROJECT_ID }, 'or-accuracy-client');
  activeFirestore = getFirestore(clientApp);
  connectFirestoreEmulator(activeFirestore, host, Number(portStr || 8080));
});

afterAll(async () => {
  await deleteApp(clientApp);
  await testEnv?.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  mobileDirectoryRepository.clearCache();
});

describe('Firestore Emulator Directory OR Accuracy & Pagination', () => {
  it('handles OR first-only, second-only, both, empty, and stable sorting', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.collection('alumniProfiles').doc('alum-001').set(
        makeAlumniDoc(1, {
          displayName: 'Aarav ECE Only',
          departmentId: 'ECE',
          location: 'Chennai',
          graduationYear: 2019,
        })
      );
      await db.collection('alumniProfiles').doc('alum-002').set(
        makeAlumniDoc(2, {
          displayName: 'Bhavna Zurich Only',
          departmentId: 'IT',
          location: 'Zurich',
          graduationYear: 2023,
        })
      );
      await db.collection('alumniProfiles').doc('alum-003').set(
        makeAlumniDoc(3, {
          displayName: 'Charan Both',
          departmentId: 'ECE',
          location: 'Zurich',
          graduationYear: 2021,
        })
      );
      await db.collection('alumniProfiles').doc('alum-004').set(
        makeAlumniDoc(4, {
          displayName: 'Deepak Neither',
          departmentId: 'MECH',
          location: 'Pune',
          graduationYear: 2020,
        })
      );
    });

    const orPage = await mobileDirectoryRepository.queryDirectoryPage(
      'viewer-1',
      {
        audience: 'alumni',
        filterMode: 'OR',
        departmentId: 'ECE',
        location: 'Zurich',
        sortBy: 'year_desc',
      },
      12
    );

    expect(orPage.items.map((m) => m.uid)).toEqual(['alum-002', 'alum-003', 'alum-001']);
    expect(orPage.hasMore).toBe(false);
    expect(orPage.scannedExhausted).toBe(true);

    const emptyPage = await mobileDirectoryRepository.queryDirectoryPage(
      'viewer-1',
      {
        audience: 'alumni',
        filterMode: 'OR',
        departmentId: 'CIVIL',
        location: 'Tokyo',
      },
      12
    );
    expect(emptyPage.items).toEqual([]);
    expect(emptyPage.hasMore).toBe(false);
    expect(emptyPage.scannedExhausted).toBe(true);
  });

  it('surfaces incomplete-scan state when OR matches appear after 3 bounded pages and retrieves them via cursor pagination without duplicates', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      const batch = db.batch();
      // 20 profiles sorted by displayName ('Alumnus 001'..'Alumnus 020').
      // With pageSize = 4 and MAX_BOUNDED_SCAN_ROUNDS = 3, page 1 scans docs 001..012.
      // Matches placed at 015 (ECE only) and 018 (Zurich only) are beyond the first 3 bounded pages.
      for (let i = 1; i <= 20; i += 1) {
        const padded = String(i).padStart(3, '0');
        const overrides =
          i === 15
            ? { departmentId: 'ECE', location: 'Chennai' }
            : i === 18
              ? { departmentId: 'IT', location: 'Zurich' }
              : {};
        batch.set(db.collection('alumniProfiles').doc(`alum-${padded}`), makeAlumniDoc(i, overrides));
      }
      await batch.commit();
    });

    const filters = {
      audience: 'alumni' as const,
      filterMode: 'OR' as const,
      departmentId: 'ECE',
      location: 'Zurich',
      sortBy: 'name_asc' as const,
    };

    // Page 1: scans 3 * 4 = 12 docs (001..012), finds 0 matches, must report hasMore=true & scannedExhausted=false.
    const page1 = await mobileDirectoryRepository.queryDirectoryPage('viewer-1', filters, 4);
    expect(page1.items).toEqual([]);
    expect(page1.hasMore).toBe(true);
    expect(page1.scannedExhausted).toBe(false);
    expect(page1.nextCursor.alumniCursor).toBeTruthy();

    // Paginate through remaining batches until exhausted.
    const collected: DirectoryMemberCard[] = [...page1.items];
    let cursor: DirectoryCursor = page1.nextCursor;
    let hasMore = page1.hasMore;
    let guard = 0;

    while (hasMore && guard < 10) {
      guard += 1;
      const nextPage = await mobileDirectoryRepository.queryDirectoryPage('viewer-1', filters, 4, cursor);
      collected.push(...nextPage.items);
      cursor = nextPage.nextCursor;
      hasMore = nextPage.hasMore;
    }

    expect(hasMore).toBe(false);
    expect(collected.map((m) => m.uid)).toEqual(['alum-015', 'alum-018']);
    // Ensure no duplicates across pages.
    expect(new Set(collected.map((m) => m.uid)).size).toBe(2);
  });
});
