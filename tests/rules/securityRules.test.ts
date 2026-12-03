// @vitest-environment node
import * as fs from 'fs';
import { createRequire } from 'module';
import * as path from 'path';
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

const require = createRequire(import.meta.url);
const {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} = require('@firebase/rules-unit-testing') as typeof import('@firebase/rules-unit-testing');

const PROJECT_ID = 'msgi-one-rules-test';

let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8'),
    },
    storage: {
      rules: fs.readFileSync(path.resolve(process.cwd(), 'storage.rules'), 'utf8'),
    },
  });
});

afterAll(async () => {
  await testEnv?.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.clearStorage();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await db.collection('users').doc('student-1').set({
      uid: 'student-1',
      email: 'student1@msgi.edu.in',
      displayName: 'Student One',
      avatarUrl: '',
      role: 'student',
      verificationStatus: 'verified',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'MSEC-2022-2026',
      isActive: true,
    });
    await db.collection('users').doc('student-2').set({
      uid: 'student-2',
      email: 'student2@msgi.edu.in',
      displayName: 'Student Two',
      avatarUrl: '',
      role: 'student',
      verificationStatus: 'verified',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'MSEC-2022-2026',
      isActive: true,
    });
    await db.collection('users').doc('alumni-open').set({
      uid: 'alumni-open',
      email: 'alumniopen@msgi.edu.in',
      displayName: 'Open Alum',
      avatarUrl: '',
      role: 'alumni',
      verificationStatus: 'verified',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'MSEC-2016-2020',
      isActive: true,
    });
    await db.collection('users').doc('admin-1').set({
      uid: 'admin-1',
      email: 'admin1@msgi.edu.in',
      displayName: 'Admin One',
      avatarUrl: '',
      role: 'admin',
      verificationStatus: 'verified',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'MSEC-ADMIN',
      isActive: true,
    });
    await db.collection('users').doc('deactivated-1').set({
      uid: 'deactivated-1',
      email: 'deactivated@msgi.edu.in',
      displayName: 'Deactivated User',
      avatarUrl: '',
      role: 'student',
      verificationStatus: 'verified',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'MSEC-2022-2026',
      isActive: false,
    });
    await db.collection('users').doc('demoted-admin').set({
      uid: 'demoted-admin',
      email: 'demoted@msgi.edu.in',
      displayName: 'Demoted Admin',
      avatarUrl: '',
      role: 'alumni',
      verificationStatus: 'verified',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'MSEC-2016-2020',
      isActive: true,
    });
    await db.collection('users').doc('pending-1').set({
      uid: 'pending-1',
      email: 'pending1@msgi.edu.in',
      displayName: 'Pending User',
      avatarUrl: '',
      role: 'alumni',
      verificationStatus: 'pending',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'MSEC-2018-2022',
      isActive: true,
    });
    await db.collection('users').doc('rejected-1').set({
      uid: 'rejected-1',
      email: 'rejected1@msgi.edu.in',
      displayName: 'Rejected User',
      avatarUrl: '',
      role: 'student',
      verificationStatus: 'rejected',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'MSEC-2022-2026',
      isActive: true,
    });

    await db.collection('studentProfiles').doc('student-1').set({
      uid: 'student-1',
      displayName: 'Student One',
      headline: 'CSE Student',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'MSEC-2022-2026',
      admissionYear: 2022,
      expectedGraduationYear: 2026,
      currentAcademicYear: 4,
      bio: 'Hello',
      skills: ['TypeScript'],
      careerInterests: ['Backend'],
      seekingMentorship: true,
      seekingInternship: true,
      avatarUrl: '',
      profileActive: true,
    });
    await db.collection('studentProfiles').doc('rejected-1').set({
      uid: 'rejected-1',
      displayName: 'Rejected User',
      headline: 'CSE Student',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'MSEC-2022-2026',
      admissionYear: 2022,
      expectedGraduationYear: 2026,
      currentAcademicYear: 4,
      bio: 'Hello',
      skills: [],
      careerInterests: [],
      seekingMentorship: false,
      seekingInternship: false,
      avatarUrl: '',
      profileActive: false,
    });
    await db.collection('studentProfiles').doc('pending-stu').set({
      uid: 'pending-stu',
      displayName: 'Pending Student',
      headline: 'CSE Student',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'MSEC-2022-2026',
      admissionYear: 2022,
      expectedGraduationYear: 2026,
      currentAcademicYear: 4,
      bio: 'Hello',
      skills: [],
      careerInterests: [],
      seekingMentorship: false,
      seekingInternship: false,
      avatarUrl: '',
      profileActive: false,
    });
    await db.collection('studentProfiles').doc('deactivated-1').set({
      uid: 'deactivated-1',
      displayName: 'Deactivated Student',
      headline: 'CSE Student',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'MSEC-2022-2026',
      admissionYear: 2022,
      expectedGraduationYear: 2026,
      currentAcademicYear: 4,
      bio: 'Hello',
      skills: [],
      careerInterests: [],
      seekingMentorship: false,
      seekingInternship: false,
      avatarUrl: '',
      profileActive: false,
    });
    await db
      .collection('studentProfiles')
      .doc('student-1')
      .collection('private')
      .doc('academic')
      .set({
        registerNumber: '311522104001',
        studentEmail: 'student1@msgi.edu.in',
      });

    await db.collection('alumniProfiles').doc('alumni-private').set({
      uid: 'alumni-private',
      displayName: 'Private Alum',
      contactPermitted: false,
      bio: 'Bio',
      skills: ['Go'],
      profileActive: true,
    });
    await db
      .collection('alumniProfiles')
      .doc('alumni-private')
      .collection('private')
      .doc('contact')
      .set({
        phone: '+91 90000 00000',
        personalEmail: 'private@example.com',
      });

    await db.collection('alumniProfiles').doc('alumni-open').set({
      uid: 'alumni-open',
      displayName: 'Open Alum',
      contactPermitted: true,
      bio: 'Bio',
      skills: ['React'],
      profileActive: true,
    });
    await db
      .collection('alumniProfiles')
      .doc('alumni-open')
      .collection('private')
      .doc('contact')
      .set({
        phone: '+91 91111 11111',
        personalEmail: 'open@example.com',
      });

    await db.collection('alumniProfiles').doc('pending-1').set({
      uid: 'pending-1',
      displayName: 'Pending User',
      headline: 'Alumnus',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'MSEC-2018-2022',
      admissionYear: 2018,
      graduationYear: 2022,
      currentRole: 'Engineer',
      company: 'Acme',
      industry: '',
      location: 'Chennai',
      country: 'India',
      bio: '',
      skills: [],
      isMentor: false,
      mentorTopics: [],
      contactPermitted: false,
      avatarUrl: '',
      profileActive: false,
    });
    await db.collection('alumniProfiles').doc('superseded-1').set({
      uid: 'superseded-1',
      displayName: 'Superseded User',
      headline: 'Alumnus',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'MSEC-2018-2022',
      admissionYear: 2018,
      graduationYear: 2022,
      currentRole: 'Engineer',
      company: 'Acme',
      industry: '',
      location: 'Chennai',
      country: 'India',
      bio: '',
      skills: [],
      isMentor: false,
      mentorTopics: [],
      contactPermitted: false,
      avatarUrl: '',
      profileActive: false,
    });

    await db.collection('verificationRequests').doc('pending-1').set({
      uid: 'pending-1',
      status: 'pending',
      requestedRole: 'alumni',
    });
    await db.collection('institutionalRoster').doc('rec-1').set({
      normalizedEmail: 'student1@msgi.edu.in',
      eligible: true,
    });
    await db.collection('auditLogs').doc('log-1').set({
      actorUid: 'admin-1',
      action: 'TEST',
    });
    await db.collection('registerLocks').doc('lock-1').set({ claimedByUid: 'student-1' });
    await db.collection('rateLimits').doc('limit-1').set({ attemptCount: 1 });
    await db.collection('system').doc('bootstrap').set({ initialized: true });
    await db.collection('departments').doc('CSE').set({ name: 'Computer Science' });
    await db.collection('batches').doc('MSEC-2022-2026').set({ year: 2026 });
  });
});

describe('Firestore Security Rules (Default-Deny, RBAC, Validation & Revocation)', () => {
  it('blocks unauthenticated users and email-unverified users from protected collections and metadata', async () => {
    const anonDb = testEnv.unauthenticatedContext().firestore();
    await assertFails(anonDb.collection('users').doc('student-1').get());
    await assertFails(anonDb.collection('studentProfiles').doc('student-1').get());
    await assertFails(anonDb.collection('alumniProfiles').doc('alumni-open').get());
    await assertFails(anonDb.collection('verificationRequests').doc('pending-1').get());
    await assertFails(anonDb.collection('auditLogs').doc('log-1').get());
    await assertFails(anonDb.collection('departments').doc('CSE').get());
    await assertFails(anonDb.collection('batches').doc('MSEC-2022-2026').get());

    const unverifiedEmailDb = testEnv
      .authenticatedContext('pending-1', {
        email_verified: false,
        role: 'student',
        verificationStatus: 'pending',
        isActive: true,
      })
      .firestore();
    await assertFails(unverifiedEmailDb.collection('departments').doc('CSE').get());
    await assertFails(unverifiedEmailDb.collection('batches').doc('MSEC-2022-2026').get());
  });

  it('blocks pending, rejected, missing-claims, and deactivated users from profiles and writes', async () => {
    const pendingDb = testEnv
      .authenticatedContext('pending-1', {
        email_verified: true,
        role: 'alumni',
        verificationStatus: 'pending',
        isActive: true,
      })
      .firestore();
    await assertFails(pendingDb.collection('alumniProfiles').doc('alumni-open').get());
    await assertFails(
      pendingDb.collection('alumniProfiles').doc('pending-1').update({ bio: 'Hijacked bio' })
    );
    await assertFails(
      pendingDb
        .collection('alumniProfiles')
        .doc('pending-1')
        .collection('private')
        .doc('contact')
        .set({ personalEmail: 'a@b.com' })
    );
    await assertSucceeds(pendingDb.collection('verificationRequests').doc('pending-1').get());
    await assertSucceeds(pendingDb.collection('departments').doc('CSE').get());

    const rejectedDb = testEnv
      .authenticatedContext('rejected-1', {
        email_verified: true,
        role: 'student',
        verificationStatus: 'rejected',
        isActive: true,
      })
      .firestore();
    await assertFails(
      rejectedDb.collection('studentProfiles').doc('rejected-1').update({ bio: 'Bypass attempt' })
    );

    const missingClaimsDb = testEnv
      .authenticatedContext('student-1', {
        email_verified: true,
        role: 'student',
        verificationStatus: 'verified',
        // isActive omitted: must fail closed
      })
      .firestore();
    await assertFails(missingClaimsDb.collection('alumniProfiles').doc('alumni-open').get());
    await assertFails(
      missingClaimsDb.collection('studentProfiles').doc('student-1').update({ bio: 'No claim' })
    );

    // Deactivated account with stale verified token must be denied by Firestore isActive rule
    const deactivatedDb = testEnv
      .authenticatedContext('deactivated-1', {
        email_verified: true,
        role: 'student',
        verificationStatus: 'verified',
        isActive: true,
      })
      .firestore();
    await assertFails(deactivatedDb.collection('users').doc('deactivated-1').get());
    await assertFails(deactivatedDb.collection('alumniProfiles').doc('alumni-open').get());
    await assertFails(deactivatedDb.collection('studentProfiles').doc('student-1').get());
    await assertFails(
      deactivatedDb.collection('alumniProfiles').where('profileActive', '==', true).get()
    );
    await assertFails(
      deactivatedDb.collection('studentProfiles').where('profileActive', '==', true).get()
    );
    await assertFails(deactivatedDb.collection('departments').doc('CSE').get());
  });

  it('hides inactive, pending, rejected, superseded, and deactivated directory profiles from verified members', async () => {
    const verifiedMemberDb = testEnv
      .authenticatedContext('student-2', {
        email_verified: true,
        role: 'student',
        verificationStatus: 'verified',
        isActive: true,
      })
      .firestore();

    // Direct reads of inactive profiles fail
    await assertFails(verifiedMemberDb.collection('studentProfiles').doc('pending-stu').get());
    await assertFails(verifiedMemberDb.collection('studentProfiles').doc('rejected-1').get());
    await assertFails(verifiedMemberDb.collection('studentProfiles').doc('deactivated-1').get());
    await assertFails(verifiedMemberDb.collection('alumniProfiles').doc('pending-1').get());
    await assertFails(verifiedMemberDb.collection('alumniProfiles').doc('superseded-1').get());

    // Unfiltered directory collection scans fail closed
    await assertFails(verifiedMemberDb.collection('studentProfiles').get());
    await assertFails(verifiedMemberDb.collection('alumniProfiles').get());

    // Filtered active directory queries succeed and exclude inactive accounts
    const activeStudents = await assertSucceeds(
      verifiedMemberDb.collection('studentProfiles').where('profileActive', '==', true).get()
    );
    expect(activeStudents.docs.map((d) => d.id)).toEqual(['student-1']);

    const activeAlumni = await assertSucceeds(
      verifiedMemberDb.collection('alumniProfiles').where('profileActive', '==', true).get()
    );
    expect(activeAlumni.docs.map((d) => d.id).sort()).toEqual(['alumni-open', 'alumni-private']);

    // Direct reads of active directory profiles succeed
    await assertSucceeds(verifiedMemberDb.collection('studentProfiles').doc('student-1').get());
    await assertSucceeds(verifiedMemberDb.collection('alumniProfiles').doc('alumni-open').get());
  });

  it('prevents privilege escalation and enforces strict profile validation & safe HTTPS URLs', async () => {
    const studentDb = testEnv
      .authenticatedContext('student-1', {
        email_verified: true,
        role: 'student',
        verificationStatus: 'verified',
        isActive: true,
      })
      .firestore();

    await assertFails(studentDb.collection('users').doc('student-1').update({ role: 'admin' }));
    await assertFails(
      studentDb.collection('users').doc('student-1').update({
        verificationStatus: 'verified',
        isActive: false,
      })
    );
    await assertFails(
      studentDb.collection('users').doc('forged-user').set({
        uid: 'forged-user',
        role: 'admin',
      })
    );
    // Reject unsafe avatar URLs
    await assertFails(
      studentDb.collection('users').doc('student-1').update({
        avatarUrl: 'javascript:alert(1)',
      })
    );
    await assertFails(
      studentDb.collection('studentProfiles').doc('student-1').update({
        linkedinUrl: 'javascript:alert(document.cookie)',
      })
    );
    await assertFails(
      studentDb.collection('studentProfiles').doc('student-1').update({
        githubUrl: 'http://insecure.example.com/user',
      })
    );
    await assertFails(
      studentDb.collection('studentProfiles').doc('student-1').update({
        bio: 'x'.repeat(1001),
      })
    );
    await assertFails(
      studentDb.collection('studentProfiles').doc('student-1').update({
        branchCode: 'MSSM',
      })
    );

    await assertSucceeds(
      studentDb.collection('users').doc('student-1').update({
        displayName: 'Student One Updated',
        avatarUrl: 'https://cdn.msgi.edu.in/avatars/student1.png',
      })
    );
    await assertSucceeds(
      studentDb.collection('studentProfiles').doc('student-1').update({
        bio: 'Updated valid bio',
        linkedinUrl: 'https://linkedin.com/in/student-one',
        githubUrl: 'https://github.com/student-one',
      })
    );
  });

  it('protects private academic identifiers and enforces alumni contact validation', async () => {
    const verifiedOtherStudentDb = testEnv
      .authenticatedContext('student-2', {
        email_verified: true,
        role: 'student',
        verificationStatus: 'verified',
        isActive: true,
      })
      .firestore();

    await assertSucceeds(verifiedOtherStudentDb.collection('studentProfiles').doc('student-1').get());
    await assertFails(
      verifiedOtherStudentDb
        .collection('studentProfiles')
        .doc('student-1')
        .collection('private')
        .doc('academic')
        .get()
    );
    await assertFails(
      verifiedOtherStudentDb
        .collection('alumniProfiles')
        .doc('alumni-private')
        .collection('private')
        .doc('contact')
        .get()
    );
    await assertSucceeds(
      verifiedOtherStudentDb
        .collection('alumniProfiles')
        .doc('alumni-open')
        .collection('private')
        .doc('contact')
        .get()
    );

    const alumniDb = testEnv
      .authenticatedContext('alumni-open', {
        email_verified: true,
        role: 'alumni',
        verificationStatus: 'verified',
        isActive: true,
      })
      .firestore();
    await assertFails(
      alumniDb
        .collection('alumniProfiles')
        .doc('alumni-open')
        .collection('private')
        .doc('contact')
        .set({
          personalEmail: 'open@example.com',
          linkedinUrl: 'data:text/html,evil',
        })
    );
    await assertSucceeds(
      alumniDb
        .collection('alumniProfiles')
        .doc('alumni-open')
        .collection('private')
        .doc('contact')
        .set({
          personalEmail: 'open@example.com',
          phone: '+91 91111 11111',
          linkedinUrl: 'https://linkedin.com/in/open-alum',
        })
    );
  });

  it('blocks demoted admins immediately and keeps server-internal collections locked down', async () => {
    // Demoted admin with stale admin claim must be rejected because users/{uid}.role is alumni
    const demotedAdminDb = testEnv
      .authenticatedContext('demoted-admin', {
        email_verified: true,
        role: 'admin',
        verificationStatus: 'verified',
        isActive: true,
      })
      .firestore();
    await assertFails(demotedAdminDb.collection('verificationRequests').doc('pending-1').get());
    await assertFails(demotedAdminDb.collection('institutionalRoster').doc('rec-1').get());
    await assertFails(demotedAdminDb.collection('auditLogs').doc('log-1').get());

    const adminDb = testEnv
      .authenticatedContext('admin-1', {
        email_verified: true,
        role: 'admin',
        verificationStatus: 'verified',
        isActive: true,
      })
      .firestore();
    await assertSucceeds(adminDb.collection('verificationRequests').doc('pending-1').get());
    await assertSucceeds(adminDb.collection('institutionalRoster').doc('rec-1').get());
    await assertSucceeds(adminDb.collection('auditLogs').doc('log-1').get());
    await assertFails(adminDb.collection('auditLogs').doc('forged-log').set({ action: 'FORGE' }));
    // Server-managed collections never readable/writable even by admins
    await assertFails(adminDb.collection('registerLocks').doc('lock-1').get());
    await assertFails(adminDb.collection('rateLimits').doc('limit-1').get());
    await assertFails(adminDb.collection('system').doc('bootstrap').get());
  });
});

describe('Phase 2 Firestore Security Rules (Directory Queries, Connections, Mentorship & Notifications)', () => {
  it('enforces profileActive == true on directory queries and excludes pending/rejected/deactivated profiles', async () => {
    const stuDb = testEnv
      .authenticatedContext('student-1', {
        email_verified: true,
        role: 'student',
        verificationStatus: 'verified',
        isActive: true,
      })
      .firestore();

    // Directory queries WITH profileActive == true succeed
    await assertSucceeds(
      stuDb.collection('alumniProfiles').where('profileActive', '==', true).get()
    );
    await assertSucceeds(
      stuDb.collection('studentProfiles').where('profileActive', '==', true).get()
    );

    // Unbounded directory queries WITHOUT profileActive == true fail
    await assertFails(stuDb.collection('alumniProfiles').get());
    await assertFails(stuDb.collection('studentProfiles').get());

    // Pending, rejected, and deactivated users cannot query active directory profiles
    const pendingDb = testEnv
      .authenticatedContext('pending-1', {
        email_verified: true,
        role: 'alumni',
        verificationStatus: 'pending',
        isActive: true,
      })
      .firestore();
    await assertFails(
      pendingDb.collection('alumniProfiles').where('profileActive', '==', true).get()
    );

    const deactivatedDb = testEnv
      .authenticatedContext('deactivated-1', {
        email_verified: true,
        role: 'student',
        verificationStatus: 'verified',
        isActive: false,
      })
      .firestore();
    await assertFails(
      deactivatedDb.collection('studentProfiles').where('profileActive', '==', true).get()
    );
  });

  it('allows participants to read connectionRequests & mentorshipRequests, blocks non-participants and client writes', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.collection('connectionRequests').doc('alumni-open__student-1').set({
        requestId: 'alumni-open__student-1',
        participantUids: ['student-1', 'alumni-open'],
        senderUid: 'student-1',
        receiverUid: 'alumni-open',
        status: 'pending',
        message: 'Hi!',
      });
      await db.collection('mentorshipRequests').doc('m-req-1').set({
        requestId: 'm-req-1',
        participantUids: ['student-1', 'alumni-open'],
        menteeUid: 'student-1',
        mentorUid: 'alumni-open',
        status: 'pending',
        topic: 'System Design',
      });
      await db.collection('mentorshipActiveLocks').doc('student-1__alumni-open').set({
        lockId: 'student-1__alumni-open',
        status: 'pending',
      });
      await db.collection('connectionActiveLocks').doc('lock-conn-1').set({
        lockId: 'lock-conn-1',
        status: 'pending',
      });
    });

    const stu1Db = testEnv
      .authenticatedContext('student-1', {
        email_verified: true,
        role: 'student',
        verificationStatus: 'verified',
        isActive: true,
      })
      .firestore();
    const stu2Db = testEnv
      .authenticatedContext('student-2', {
        email_verified: true,
        role: 'student',
        verificationStatus: 'verified',
        isActive: true,
      })
      .firestore();
    const alumDb = testEnv
      .authenticatedContext('alumni-open', {
        email_verified: true,
        role: 'alumni',
        verificationStatus: 'verified',
        isActive: true,
      })
      .firestore();

    // Participants can read & query their own requests
    await assertSucceeds(stu1Db.collection('connectionRequests').doc('alumni-open__student-1').get());
    await assertSucceeds(alumDb.collection('connectionRequests').doc('alumni-open__student-1').get());
    await assertSucceeds(
      stu1Db.collection('connectionRequests').where('participantUids', 'array-contains', 'student-1').get()
    );
    await assertSucceeds(stu1Db.collection('mentorshipRequests').doc('m-req-1').get());
    await assertSucceeds(
      alumDb.collection('mentorshipRequests').where('participantUids', 'array-contains', 'alumni-open').get()
    );

    // Non-participant verified user cannot read or list other users' requests
    await assertFails(stu2Db.collection('connectionRequests').doc('alumni-open__student-1').get());
    await assertFails(stu2Db.collection('connectionRequests').get());
    await assertFails(stu2Db.collection('mentorshipRequests').doc('m-req-1').get());
    await assertFails(stu2Db.collection('mentorshipRequests').get());

    // Direct client writes to connectionRequests, mentorshipRequests, and mentorshipActiveLocks are denied
    await assertFails(
      stu1Db.collection('connectionRequests').doc('forged').set({
        participantUids: ['student-1', 'alumni-open'],
        senderUid: 'student-1',
        receiverUid: 'alumni-open',
        status: 'accepted',
      })
    );
    await assertFails(
      alumDb.collection('connectionRequests').doc('alumni-open__student-1').update({
        status: 'accepted',
      })
    );
    await assertFails(
      stu1Db.collection('mentorshipRequests').doc('m-req-1').update({
        status: 'accepted',
      })
    );
    await assertFails(stu1Db.collection('mentorshipActiveLocks').doc('student-1__alumni-open').get());
    await assertFails(stu1Db.collection('connectionActiveLocks').doc('lock-conn-1').get());
    await assertFails(
      stu1Db.collection('connectionActiveLocks').doc('lock-conn-2').set({ status: 'pending' })
    );
  });

  it('validates searchKeywords cap and blocks updates to inactive profiles', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.collection('alumniProfiles').doc('alumni-inactive').set({
        uid: 'alumni-inactive',
        displayName: 'Inactive Alum',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        batchId: 'MSEC-2016-2020',
        admissionYear: 2016,
        graduationYear: 2020,
        profileActive: false,
      });
      await db.collection('users').doc('alumni-inactive').set({
        uid: 'alumni-inactive',
        role: 'alumni',
        verificationStatus: 'verified',
        isActive: true,
      });
    });

    const inactiveOwnerDb = testEnv
      .authenticatedContext('alumni-inactive', {
        email_verified: true,
        role: 'alumni',
        verificationStatus: 'verified',
        isActive: true,
      })
      .firestore();

    await assertFails(
      inactiveOwnerDb.collection('alumniProfiles').doc('alumni-inactive').update({
        bio: 'Trying to edit deactivated profile',
      })
    );

    const openAlumDb = testEnv
      .authenticatedContext('alumni-open', {
        email_verified: true,
        role: 'alumni',
        verificationStatus: 'verified',
        isActive: true,
      })
      .firestore();

    await assertFails(
      openAlumDb.collection('alumniProfiles').doc('alumni-open').update({
        searchKeywords: Array.from({ length: 101 }, (_, i) => `k${i}`),
      })
    );
    await assertFails(
      openAlumDb.collection('alumniProfiles').doc('alumni-open').update({
        searchKeywords: ['valid', 123] as unknown as string[],
      })
    );
    await assertFails(
      openAlumDb.collection('alumniProfiles').doc('alumni-open').update({
        searchKeywords: ['bad@msgi.edu.in'],
      })
    );
    await assertFails(
      openAlumDb.collection('alumniProfiles').doc('alumni-open').update({
        searchKeywords: ['311522104011'],
      })
    );
    await assertFails(
      openAlumDb.collection('alumniProfiles').doc('alumni-open').update({
        searchKeywords: ['open', 'alum', 'msec'],
      })
    );
    await assertSucceeds(
      openAlumDb.collection('alumniProfiles').doc('alumni-open').update({
        bio: 'Updated bio without touching server-managed searchKeywords',
      })
    );
  });

  it('scopes notifications strictly to the recipient and restricts client updates to the unread boolean', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.collection('notifications').doc('notif-stu1').set({
        notificationId: 'notif-stu1',
        recipientUid: 'student-1',
        title: 'Connection Accepted',
        category: 'network',
        unread: true,
      });
    });

    const stu1Db = testEnv
      .authenticatedContext('student-1', {
        email_verified: true,
        role: 'student',
        verificationStatus: 'verified',
        isActive: true,
      })
      .firestore();
    const stu2Db = testEnv
      .authenticatedContext('student-2', {
        email_verified: true,
        role: 'student',
        verificationStatus: 'verified',
        isActive: true,
      })
      .firestore();

    await assertSucceeds(
      stu1Db.collection('notifications').where('recipientUid', '==', 'student-1').get()
    );
    await assertSucceeds(
      stu1Db.collection('notifications').doc('notif-stu1').update({ unread: false })
    );

    // Cannot mutate title or recipientUid, cannot create or delete
    await assertFails(
      stu1Db.collection('notifications').doc('notif-stu1').update({ title: 'Forged' })
    );
    await assertFails(
      stu1Db.collection('notifications').doc('forged-notif').set({
        recipientUid: 'student-1',
        title: 'Self Forged',
        unread: true,
      })
    );
    await assertFails(stu1Db.collection('notifications').doc('notif-stu1').delete());

    // Other user cannot read or update student-1 notifications
    await assertFails(stu2Db.collection('notifications').doc('notif-stu1').get());
    await assertFails(
      stu2Db.collection('notifications').doc('notif-stu1').update({ unread: false })
    );
  });

  it('locks contentReports, contentReportLocks, and userBlocks strictly to server-only writes and scoped reads', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.collection('contentReports').doc('rep-1').set({
        reportId: 'rep-1',
        reporterUid: 'student-1',
        targetType: 'profile',
        targetId: 'alumni-open',
        status: 'open',
      });
      await db.collection('contentReportLocks').doc('lock-1').set({
        lockId: 'lock-1',
        status: 'open',
      });
      await db.collection('userBlocks').doc('student-1_student-2').set({
        blockerUid: 'student-1',
        blockedUid: 'student-2',
        active: true,
      });
    });

    const stu1Db = testEnv
      .authenticatedContext('student-1', {
        email_verified: true,
        role: 'student',
        verificationStatus: 'verified',
        isActive: true,
      })
      .firestore();
    const stu2Db = testEnv
      .authenticatedContext('student-2', {
        email_verified: true,
        role: 'student',
        verificationStatus: 'verified',
        isActive: true,
      })
      .firestore();
    const adminDb = testEnv
      .authenticatedContext('admin-1', {
        email_verified: true,
        role: 'admin',
        verificationStatus: 'verified',
        isActive: true,
      })
      .firestore();

    await assertSucceeds(stu1Db.collection('contentReports').doc('rep-1').get());
    await assertSucceeds(adminDb.collection('contentReports').doc('rep-1').get());
    await assertFails(stu2Db.collection('contentReports').doc('rep-1').get());

    await assertFails(
      stu1Db.collection('contentReports').doc('forged-rep').set({
        reporterUid: 'student-1',
        targetType: 'profile',
        targetId: 'alumni-open',
      })
    );
    await assertFails(stu1Db.collection('contentReports').doc('rep-1').update({ status: 'dismissed' }));
    await assertFails(adminDb.collection('contentReports').doc('rep-1').delete());

    await assertFails(stu1Db.collection('contentReportLocks').doc('lock-1').get());
    await assertFails(adminDb.collection('contentReportLocks').doc('lock-1').get());

    await assertSucceeds(stu1Db.collection('userBlocks').doc('student-1_student-2').get());
    await assertFails(stu2Db.collection('userBlocks').doc('student-1_student-2').get());
    await assertFails(
      stu1Db.collection('userBlocks').doc('student-1_student-3').set({
        blockerUid: 'student-1',
        blockedUid: 'student-3',
      })
    );
  });

  it('locks userLocations strictly server-only and enforces anonymity threshold (>=5) on geoChapterSummaries reads', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.collection('userLocations').doc('alumni-open').set({
        uid: 'alumni-open',
        cityId: 'in-tn-chennai',
        sharingEnabled: true,
        eligible: true,
      });
      await db.collection('geoChapterSummaries').doc('in-tn-chennai').set({
        summaryId: 'in-tn-chennai',
        cityId: 'in-tn-chennai',
        eligibleAlumniCount: 6,
        visible: true,
      });
      await db.collection('geoChapterSummaries').doc('in-ka-bengaluru').set({
        summaryId: 'in-ka-bengaluru',
        cityId: 'in-ka-bengaluru',
        eligibleAlumniCount: 3,
        visible: false,
      });
      await db
        .collection('geoChapterSummaries')
        .doc('in-tn-chennai')
        .collection('shards')
        .doc('shard_0')
        .set({ count: 6 });
    });

    const stuDb = testEnv
      .authenticatedContext('student-1', {
        email_verified: true,
        role: 'student',
        verificationStatus: 'verified',
        isActive: true,
      })
      .firestore();
    const alumDb = testEnv
      .authenticatedContext('alumni-open', {
        email_verified: true,
        role: 'alumni',
        verificationStatus: 'verified',
        isActive: true,
      })
      .firestore();
    const adminDb = testEnv
      .authenticatedContext('admin-1', {
        email_verified: true,
        role: 'admin',
        verificationStatus: 'verified',
        isActive: true,
      })
      .firestore();
    const pendingDb = testEnv
      .authenticatedContext('pending-1', {
        email_verified: true,
        role: 'alumni',
        verificationStatus: 'pending',
        isActive: true,
      })
      .firestore();
    const deactivatedDb = testEnv
      .authenticatedContext('deactivated-1', {
        email_verified: true,
        role: 'student',
        verificationStatus: 'verified',
        isActive: false,
      })
      .firestore();

    // Verified student, alumni, and admin can read >=5 threshold summary
    await assertSucceeds(stuDb.collection('geoChapterSummaries').doc('in-tn-chennai').get());
    await assertSucceeds(alumDb.collection('geoChapterSummaries').doc('in-tn-chennai').get());
    await assertSucceeds(adminDb.collection('geoChapterSummaries').doc('in-tn-chennai').get());

    // Below anonymity threshold (< 5) denied even for verified members
    await assertFails(stuDb.collection('geoChapterSummaries').doc('in-ka-bengaluru').get());
    await assertFails(alumDb.collection('geoChapterSummaries').doc('in-ka-bengaluru').get());

    // Pending, deactivated, and unauthenticated users denied
    await assertFails(pendingDb.collection('geoChapterSummaries').doc('in-tn-chennai').get());
    await assertFails(deactivatedDb.collection('geoChapterSummaries').doc('in-tn-chennai').get());

    // Shard documents & all summary client writes strictly denied
    await assertFails(
      alumDb
        .collection('geoChapterSummaries')
        .doc('in-tn-chennai')
        .collection('shards')
        .doc('shard_0')
        .get()
    );
    await assertFails(
      alumDb.collection('geoChapterSummaries').doc('in-tn-chennai').update({ eligibleAlumniCount: 99 })
    );

    // Client cannot read, enumerate, create, or modify userLocations (not even own record)
    await assertFails(alumDb.collection('userLocations').doc('alumni-open').get());
    await assertFails(stuDb.collection('userLocations').get());
    await assertFails(
      alumDb.collection('userLocations').doc('alumni-open').set({
        uid: 'alumni-open',
        sharingEnabled: true,
        approxLat: 12.3456,
      })
    );

    // Server-only mapDiscoveryCursors strictly denied to all clients (anonymous, owner, student, admin)
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().collection('mapDiscoveryCursors').doc('opaque-token-1').set({
        v: 1,
        tokenId: 'opaque-token-1',
        ownerUid: 'student-1',
        fs: 'abc',
      });
    });
    const unauthDb = testEnv.unauthenticatedContext().firestore();
    await assertFails(unauthDb.collection('mapDiscoveryCursors').doc('opaque-token-1').get());
    await assertFails(stuDb.collection('mapDiscoveryCursors').doc('opaque-token-1').get());
    await assertFails(stuDb.collection('mapDiscoveryCursors').get());
    await assertFails(alumDb.collection('mapDiscoveryCursors').doc('opaque-token-1').get());
    await assertFails(adminDb.collection('mapDiscoveryCursors').doc('opaque-token-1').get());
    await assertFails(
      stuDb.collection('mapDiscoveryCursors').doc('opaque-token-1').set({ ownerUid: 'student-1' })
    );
    await assertFails(
      stuDb.collection('mapDiscoveryCursors').doc('opaque-token-1').update({ ownerUid: 'student-2' })
    );
    await assertFails(stuDb.collection('mapDiscoveryCursors').doc('opaque-token-1').delete());
  });
});

describe('Firebase Storage Security Rules', () => {
  it('enforces verification status, account status, bounded verification slots, MIME types, and ownership', async () => {
    const anonStorage = testEnv.unauthenticatedContext().storage();
    await assertFails(
      anonStorage
        .ref('avatars/student-1/pic.png')
        .putString('abc', 'raw', { contentType: 'image/png' })
    );

    const pendingStorage = testEnv
      .authenticatedContext('pending-1', {
        email_verified: true,
        role: 'alumni',
        verificationStatus: 'pending',
        isActive: true,
      })
      .storage();
    // Pending users cannot upload avatars or resumes
    await assertFails(
      pendingStorage
        .ref('avatars/pending-1/avatar.png')
        .putString('png', 'raw', { contentType: 'image/png' })
    );
    await assertFails(
      pendingStorage
        .ref('resumes/pending-1/cv.pdf')
        .putString('%PDF', 'raw', { contentType: 'application/pdf' })
    );
    // Pending users CAN upload to bounded verification-document slot
    await assertSucceeds(
      pendingStorage
        .ref('verification-documents/pending-1/id-proof-1.pdf')
        .putString('%PDF-1.4', 'raw', { contentType: 'application/pdf' })
    );
    // Arbitrary filenames rejected (prevents unlimited verification-doc spam)
    await assertFails(
      pendingStorage
        .ref('verification-documents/pending-1/arbitrary-999.pdf')
        .putString('%PDF-1.4', 'raw', { contentType: 'application/pdf' })
    );

    const deactivatedStorage = testEnv
      .authenticatedContext('deactivated-1', {
        email_verified: true,
        role: 'student',
        verificationStatus: 'verified',
        isActive: false,
      })
      .storage();
    await assertFails(
      deactivatedStorage
        .ref('avatars/deactivated-1/avatar.png')
        .putString('png', 'raw', { contentType: 'image/png' })
    );

    const ownerStorage = testEnv
      .authenticatedContext('student-1', {
        email_verified: true,
        role: 'student',
        verificationStatus: 'verified',
        isActive: true,
      })
      .storage();

    await assertSucceeds(
      ownerStorage
        .ref('avatars/student-1/avatar.png')
        .putString('pngdata', 'raw', { contentType: 'image/png' })
    );
    await assertFails(
      ownerStorage
        .ref('avatars/student-1/bad.pdf')
        .putString('pdfdata', 'raw', { contentType: 'application/pdf' })
    );
    await assertSucceeds(
      ownerStorage
        .ref('resumes/student-1/cv.pdf')
        .putString('%PDF-1.4', 'raw', { contentType: 'application/pdf' })
    );
    // Already-verified users cannot upload new verification documents
    await assertFails(
      ownerStorage
        .ref('verification-documents/student-1/id-proof-1.pdf')
        .putString('%PDF-1.4', 'raw', { contentType: 'application/pdf' })
    );

    const otherUserStorage = testEnv
      .authenticatedContext('student-2', {
        email_verified: true,
        role: 'student',
        verificationStatus: 'verified',
        isActive: true,
      })
      .storage();
    await assertFails(otherUserStorage.ref('resumes/student-1/cv.pdf').getDownloadURL());
    await assertFails(
      otherUserStorage
        .ref('verification-documents/student-1/id-proof-1.pdf')
        .putString('%PDF', 'raw', { contentType: 'application/pdf' })
    );

    // Phase 3.0 post-media and event-banners Storage rules enforcement
    await assertSucceeds(
      ownerStorage
        .ref('post-media/student-1/post-1.png')
        .putString('pngdata', 'raw', { contentType: 'image/png' })
    );
    await assertSucceeds(
      ownerStorage
        .ref('event-banners/student-1/banner-1.webp')
        .putString('webpdata', 'raw', { contentType: 'image/webp' })
    );
    await assertSucceeds(otherUserStorage.ref('post-media/student-1/post-1.png').getDownloadURL());
    await assertSucceeds(
      otherUserStorage.ref('event-banners/student-1/banner-1.webp').getDownloadURL()
    );

    // Cross-user writes & deletes denied
    await assertFails(
      otherUserStorage
        .ref('post-media/student-1/spoof.png')
        .putString('pngdata', 'raw', { contentType: 'image/png' })
    );
    await assertFails(otherUserStorage.ref('post-media/student-1/post-1.png').delete());
    await assertFails(
      otherUserStorage
        .ref('event-banners/student-1/spoof.jpg')
        .putString('jpgdata', 'raw', { contentType: 'image/jpeg' })
    );

    // Pending, deactivated, unverified, SVG/HTML, and >5MB uploads denied
    await assertFails(
      pendingStorage
        .ref('post-media/pending-1/pic.png')
        .putString('pngdata', 'raw', { contentType: 'image/png' })
    );
    await assertFails(
      deactivatedStorage
        .ref('event-banners/deactivated-1/banner.png')
        .putString('pngdata', 'raw', { contentType: 'image/png' })
    );
    await assertFails(
      ownerStorage
        .ref('post-media/student-1/xss.svg')
        .putString('<svg/>', 'raw', { contentType: 'image/svg+xml' })
    );
    await assertFails(
      ownerStorage
        .ref('event-banners/student-1/payload.html')
        .putString('<html/>', 'raw', { contentType: 'text/html' })
    );
    await assertFails(
      ownerStorage
        .ref('post-media/student-1/oversized.png')
        .put(new Uint8Array(5 * 1024 * 1024 + 1), { contentType: 'image/png' })
    );

    // Owner and admin deletes succeed
    await assertSucceeds(ownerStorage.ref('post-media/student-1/post-1.png').delete());
    const adminStorage = testEnv
      .authenticatedContext('admin-1', {
        email_verified: true,
        role: 'admin',
        verificationStatus: 'verified',
        isActive: true,
      })
      .storage();
    await assertSucceeds(adminStorage.ref('event-banners/student-1/banner-1.webp').delete());
  });
});
