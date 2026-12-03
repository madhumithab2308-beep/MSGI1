// @vitest-environment node
import * as fs from 'fs';
import { createRequire } from 'module';
import * as path from 'path';
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} = require('@firebase/rules-unit-testing') as typeof import('@firebase/rules-unit-testing');

const PROJECT_ID = 'msgi-one-profile-update-rules-test';
let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8'),
    },
  });
});

afterAll(async () => {
  await testEnv?.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await db.collection('users').doc('alum-1').set({
      uid: 'alum-1',
      email: 'alum1@msgi.edu.in',
      displayName: 'Alumnus One',
      avatarUrl: '',
      role: 'alumni',
      verificationStatus: 'verified',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'MSEC-2016-2020',
      isActive: true,
    });
    await db.collection('alumniProfiles').doc('alum-1').set({
      uid: 'alum-1',
      displayName: 'Alumnus One',
      headline: 'Engineer',
      bio: 'MSGI alumnus bio',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'MSEC-2016-2020',
      admissionYear: 2016,
      graduationYear: 2020,
      currentRole: 'Software Engineer',
      company: 'Acme',
      industry: 'Tech',
      location: 'Chennai',
      country: 'India',
      skills: ['TypeScript'],
      isMentor: false,
      mentorTopics: [],
      openToInternships: false,
      experienceSummary: '',
      contactPermitted: false,
      avatarUrl: '',
      linkedinUrl: '',
      searchKeywords: ['alumnus', 'one'],
      profileActive: true,
    });
    await db.collection('users').doc('stu-1').set({
      uid: 'stu-1',
      email: 'stu1@msgi.edu.in',
      displayName: 'Student One',
      avatarUrl: '',
      role: 'student',
      verificationStatus: 'verified',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'MSEC-2022-2026',
      isActive: true,
    });
    await db.collection('studentProfiles').doc('stu-1').set({
      uid: 'stu-1',
      displayName: 'Student One',
      headline: 'CSE Student',
      bio: 'MSGI student bio',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'MSEC-2022-2026',
      admissionYear: 2022,
      expectedGraduationYear: 2026,
      currentAcademicYear: 4,
      currentEducation: 'B.E. CSE',
      skills: ['React'],
      careerInterests: ['Cloud'],
      seekingMentorship: false,
      seekingInternship: false,
      networkingOpen: true,
      avatarUrl: '',
      linkedinUrl: '',
      githubUrl: '',
      searchKeywords: ['student', 'one'],
      profileActive: true,
    });
  });
});

describe('Profile Update Security Rules (Mentor & Contact Preferences)', () => {
  it('allows verified alumni to update isMentor, contactPermitted, and both together without changing searchKeywords', async () => {
    const alumDb = testEnv
      .authenticatedContext('alum-1', {
        email: 'alum1@msgi.edu.in',
        email_verified: true,
        role: 'alumni',
        verificationStatus: 'verified',
        isActive: true,
      })
      .firestore();

    await assertSucceeds(
      alumDb.collection('alumniProfiles').doc('alum-1').update({
        isMentor: true,
        updatedAt: new Date(),
      })
    );

    await assertSucceeds(
      alumDb.collection('alumniProfiles').doc('alum-1').update({
        contactPermitted: true,
        updatedAt: new Date(),
      })
    );

    await assertSucceeds(
      alumDb.collection('alumniProfiles').doc('alum-1').update({
        isMentor: false,
        contactPermitted: true,
        updatedAt: new Date(),
      })
    );
  });

  it('rejects client-side searchKeywords mutations and unauthorized alumni/student updates', async () => {
    const alumDb = testEnv
      .authenticatedContext('alum-1', {
        email: 'alum1@msgi.edu.in',
        email_verified: true,
        role: 'alumni',
        verificationStatus: 'verified',
        isActive: true,
      })
      .firestore();

    // Client attempting to modify searchKeywords must still fail.
    await assertFails(
      alumDb.collection('alumniProfiles').doc('alum-1').update({
        isMentor: true,
        searchKeywords: ['tampered'],
      })
    );

    // Verified student can update permitted fields without searchKeywords.
    const stuDb = testEnv
      .authenticatedContext('stu-1', {
        email: 'stu1@msgi.edu.in',
        email_verified: true,
        role: 'student',
        verificationStatus: 'verified',
        isActive: true,
      })
      .firestore();

    await assertSucceeds(
      stuDb.collection('studentProfiles').doc('stu-1').update({
        seekingMentorship: true,
        updatedAt: new Date(),
      })
    );

    // Student cannot update alumniProfiles/{uid}.
    await assertFails(
      stuDb.collection('alumniProfiles').doc('alum-1').update({
        isMentor: true,
      })
    );

    // Unverified user cannot update alumniProfiles.
    const unverifiedDb = testEnv
      .authenticatedContext('alum-1', {
        email: 'alum1@msgi.edu.in',
        email_verified: false,
        role: 'alumni',
        verificationStatus: 'verified',
        isActive: true,
      })
      .firestore();

    await assertFails(
      unverifiedDb.collection('alumniProfiles').doc('alum-1').update({
        isMentor: true,
      })
    );
  });
});
