import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  getFirebaseConfigurationError,
  isFirebaseConfigured,
} from '../config/firebase';
import {
  loginWithEmailPassword,
  logoutFirebaseUser,
  mapFirebaseAuthError,
  parseCustomClaims,
  refreshFirebaseUserAndClaims,
  registerFirebaseAccount,
  resendVerificationEmail,
  sendPasswordReset,
  subscribeToAuthState,
} from '../services/authService';
import { submitInstitutionalVerification as submitVerificationCallable } from '../services/verificationService';
import {
  mapDocumentsToPortalIdentity,
  userRepository,
} from '../repositories/userRepository';
import { UserRole, VerificationStatus } from '../types';
import {
  AlumniRegistrationInput,
  AuthSessionClaims,
  InstitutionalVerificationPayload,
  PortalIdentity,
  StudentRegistrationInput,
  UserDocument,
  VerificationRequestDocument,
} from '../types/auth';

export interface AuthContextValue {
  firebaseUser: User | null;
  userProfile: UserDocument | null;
  identity: PortalIdentity | null;
  claims: AuthSessionClaims;
  role: UserRole | null;
  verificationStatus: VerificationStatus | null;
  verificationRequest: VerificationRequestDocument | null;
  isAuthenticated: boolean;
  isEmailVerified: boolean;
  isInstitutionallyVerified: boolean;
  isLoading: boolean;
  isConfigured: boolean;
  configError: string | null;
  authError: string | null;
  sessionNotice: string | null;
  login: (email: string, password: string, rememberMe?: boolean) => Promise<void>;
  registerStudent: (input: StudentRegistrationInput) => Promise<void>;
  registerAlumni: (input: AlumniRegistrationInput) => Promise<void>;
  submitInstitutionalVerification: (payload: InstitutionalVerificationPayload) => Promise<void>;
  getPendingRegisterDraft: (uid: string) => string;
  resendEmailVerification: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshClaims: () => Promise<void>;
  refreshIdentity: () => Promise<void>;
  clearAuthError: () => void;
  updateBio: (bio: string) => Promise<void>;
  toggleMentorAvailability: () => Promise<boolean>;
  toggleContactPermission: () => Promise<boolean>;
}

const EMPTY_CLAIMS: AuthSessionClaims = {
  role: null,
  verificationStatus: null,
  branchCode: null,
  departmentId: null,
  isActive: null,
};

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const configured = isFirebaseConfigured();
  const configError = getFirebaseConfigurationError();

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserDocument | null>(null);
  const [identity, setIdentity] = useState<PortalIdentity | null>(null);
  const [claims, setClaims] = useState<AuthSessionClaims>(EMPTY_CLAIMS);
  const [verificationRequest, setVerificationRequest] =
    useState<VerificationRequestDocument | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(configured);
  const [authError, setAuthError] = useState<string | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  // Deduplicate concurrent auth-state / manual hydrations and prevent stale overwrites.
  const hydrationSeqRef = useRef(0);
  const inFlightHydrationRef = useRef<{ key: string; promise: Promise<void> } | null>(null);
  // Hold register numbers strictly in React memory during the active registration session (never sessionStorage).
  const draftRegisterNumbersRef = useRef<Record<string, string>>({});

  const clearSessionState = useCallback(() => {
    setFirebaseUser(null);
    setUserProfile(null);
    setIdentity(null);
    setClaims(EMPTY_CLAIMS);
    setVerificationRequest(null);
  }, []);

  const hydrateUserSession = useCallback(
    async (user: User | null, options?: { force?: boolean }) => {
      if (!user) {
        hydrationSeqRef.current += 1;
        inFlightHydrationRef.current = null;
        clearSessionState();
        setIsLoading(false);
        return;
      }

      const hydrationKey = `${user.uid}:${user.emailVerified}`;
      if (
        !options?.force &&
        inFlightHydrationRef.current &&
        inFlightHydrationRef.current.key === hydrationKey
      ) {
        return inFlightHydrationRef.current.promise;
      }

      const seq = ++hydrationSeqRef.current;

      const run = (async () => {
        setIsLoading(true);
        try {
          const tokenResult = await user.getIdTokenResult();
          if (seq !== hydrationSeqRef.current) return;

          const parsedClaims = parseCustomClaims(tokenResult.claims as Record<string, unknown>);

          if (parsedClaims.isActive === false) {
            await logoutFirebaseUser();
            if (seq !== hydrationSeqRef.current) return;
            clearSessionState();
            setSessionNotice(
              'Your account has been deactivated by an administrator. Contact alumni@msgi.edu.in.'
            );
            return;
          }

          setFirebaseUser(user);
          setClaims(parsedClaims);

          if (!user.emailVerified) {
            setUserProfile(null);
            setIdentity(null);
            setVerificationRequest(null);
            return;
          }

          const [userDoc, reqDoc] = await Promise.all([
            userRepository.getUserDocument(user.uid),
            userRepository.getVerificationRequest(user.uid),
          ]);
          if (seq !== hydrationSeqRef.current) return;

          if (userDoc && userDoc.isActive === false) {
            await logoutFirebaseUser();
            if (seq !== hydrationSeqRef.current) return;
            clearSessionState();
            setSessionNotice(
              'Your account has been deactivated by an administrator. Contact alumni@msgi.edu.in.'
            );
            return;
          }

          setUserProfile(userDoc);
          setVerificationRequest(reqDoc);

          // Fail closed when authoritative custom claims are missing, not verified, or inactive.
          if (
            userDoc &&
            parsedClaims.role &&
            parsedClaims.verificationStatus === 'verified' &&
            parsedClaims.isActive === true
          ) {
            const effectiveRole = parsedClaims.role;
            const [studentProfile, alumniProfile] = await Promise.all([
              effectiveRole === 'student'
                ? userRepository.getStudentProfile(user.uid)
                : Promise.resolve(null),
              effectiveRole === 'alumni'
                ? userRepository.getAlumniProfile(user.uid)
                : Promise.resolve(null),
            ]);
            if (seq !== hydrationSeqRef.current) return;

            setIdentity(
              mapDocumentsToPortalIdentity({
                userDoc,
                claims: parsedClaims,
                studentProfile,
                alumniProfile,
              })
            );
          } else {
            setIdentity(null);
          }
        } catch (err) {
          if (seq === hydrationSeqRef.current) {
            setAuthError(mapFirebaseAuthError(err));
          }
        } finally {
          if (seq === hydrationSeqRef.current) {
            setIsLoading(false);
          }
          if (inFlightHydrationRef.current?.key === hydrationKey) {
            inFlightHydrationRef.current = null;
          }
        }
      })();

      inFlightHydrationRef.current = { key: hydrationKey, promise: run };
      return run;
    },
    [clearSessionState]
  );

  useEffect(() => {
    if (!configured) {
      return;
    }

    const unsubscribe = subscribeToAuthState((user) => {
      void hydrateUserSession(user);
    });

    return () => unsubscribe();
  }, [configured, hydrateUserSession]);

  const refreshClaims = useCallback(async () => {
    if (!firebaseUser) return;
    setIsLoading(true);
    setAuthError(null);
    try {
      const { user } = await refreshFirebaseUserAndClaims(firebaseUser);
      await hydrateUserSession(user, { force: true });
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
      setIsLoading(false);
    }
  }, [firebaseUser, hydrateUserSession]);

  const refreshIdentity = useCallback(async () => {
    if (!firebaseUser || !firebaseUser.emailVerified || !claims.role || claims.isActive !== true) {
      return;
    }
    const userDoc = await userRepository.getUserDocument(firebaseUser.uid);
    if (!userDoc || userDoc.isActive === false) return;
    const [studentProfile, alumniProfile] = await Promise.all([
      claims.role === 'student'
        ? userRepository.getStudentProfile(firebaseUser.uid)
        : Promise.resolve(null),
      claims.role === 'alumni'
        ? userRepository.getAlumniProfile(firebaseUser.uid)
        : Promise.resolve(null),
    ]);
    setUserProfile(userDoc);
    setIdentity(
      mapDocumentsToPortalIdentity({
        userDoc,
        claims,
        studentProfile,
        alumniProfile,
      })
    );
  }, [claims, firebaseUser]);

  const login = useCallback(
    async (email: string, password: string, rememberMe = false) => {
      setAuthError(null);
      setSessionNotice(null);
      try {
        const user = await loginWithEmailPassword(email, password, rememberMe);
        if (user.emailVerified) {
          userRepository.updateLastLogin(user.uid).catch(() => undefined);
        }
        await hydrateUserSession(user);
      } catch (err) {
        const message = mapFirebaseAuthError(err);
        setAuthError(message);
        throw new Error(message);
      }
    },
    [hydrateUserSession]
  );

  const registerStudent = useCallback(
    async (input: StudentRegistrationInput) => {
      setAuthError(null);
      setSessionNotice(null);
      try {
        const user = await registerFirebaseAccount({
          email: input.email,
          password: input.password,
          displayName: input.fullName,
        });
        draftRegisterNumbersRef.current[user.uid] = input.registerNumber;
        // Store only non-sensitive form metadata in sessionStorage; never store register numbers.
        sessionStorage.setItem(
          `msgi_pending_submission_${user.uid}`,
          JSON.stringify({
            requestedRole: 'student',
            fullName: input.fullName,
            institutionalEmail: input.email,
            branchCode: input.branchCode,
            departmentId: input.departmentId,
            admissionYear: input.admissionYear,
            graduationYear: input.expectedGraduationYear,
            currentAcademicYear: input.currentAcademicYear,
          } satisfies Omit<InstitutionalVerificationPayload, 'registerNumber'>)
        );
        await hydrateUserSession(user);
      } catch (err) {
        const message = mapFirebaseAuthError(err);
        setAuthError(message);
        throw new Error(message);
      }
    },
    [hydrateUserSession]
  );

  const registerAlumni = useCallback(
    async (input: AlumniRegistrationInput) => {
      setAuthError(null);
      setSessionNotice(null);
      try {
        const user = await registerFirebaseAccount({
          email: input.email,
          password: input.password,
          displayName: input.fullName,
        });
        draftRegisterNumbersRef.current[user.uid] = input.registerNumber;
        sessionStorage.setItem(
          `msgi_pending_submission_${user.uid}`,
          JSON.stringify({
            requestedRole: 'alumni',
            fullName: input.fullName,
            institutionalEmail: input.email,
            branchCode: input.branchCode,
            departmentId: input.departmentId,
            admissionYear: input.admissionYear,
            graduationYear: input.graduationYear,
            currentCompany: input.currentCompany || undefined,
            currentJobTitle: input.currentJobTitle || undefined,
          } satisfies Omit<InstitutionalVerificationPayload, 'registerNumber'>)
        );
        await hydrateUserSession(user);
      } catch (err) {
        const message = mapFirebaseAuthError(err);
        setAuthError(message);
        throw new Error(message);
      }
    },
    [hydrateUserSession]
  );

  const getPendingRegisterDraft = useCallback((uid: string) => {
    return draftRegisterNumbersRef.current[uid] ?? '';
  }, []);

  const submitInstitutionalVerification = useCallback(
    async (payload: InstitutionalVerificationPayload) => {
      if (!firebaseUser) {
        throw new Error('You must be signed in to submit verification.');
      }
      setAuthError(null);
      try {
        await submitVerificationCallable(payload);
        delete draftRegisterNumbersRef.current[firebaseUser.uid];
        sessionStorage.removeItem(`msgi_pending_submission_${firebaseUser.uid}`);
        const { user } = await refreshFirebaseUserAndClaims(firebaseUser);
        await hydrateUserSession(user, { force: true });
      } catch (err) {
        const message = mapFirebaseAuthError(err);
        setAuthError(message);
        throw new Error(message);
      }
    },
    [firebaseUser, hydrateUserSession]
  );

  const resendEmailVerificationAction = useCallback(async () => {
    if (!firebaseUser) return;
    setAuthError(null);
    try {
      await resendVerificationEmail(firebaseUser);
    } catch (err) {
      const message = mapFirebaseAuthError(err);
      setAuthError(message);
      throw new Error(message);
    }
  }, [firebaseUser]);

  const sendPasswordResetAction = useCallback(async (email: string) => {
    setAuthError(null);
    try {
      await sendPasswordReset(email);
    } catch (err) {
      const message = mapFirebaseAuthError(err);
      setAuthError(message);
      throw new Error(message);
    }
  }, []);

  const logout = useCallback(async () => {
    draftRegisterNumbersRef.current = {};
    await logoutFirebaseUser();
    clearSessionState();
    setAuthError(null);
    setSessionNotice('You have signed out securely.');
  }, [clearSessionState]);

  const updateBio = useCallback(
    async (bio: string) => {
      if (!firebaseUser) return;
      await userRepository.updateProfileBio(firebaseUser.uid, bio);
      setIdentity((prev) => (prev ? { ...prev, bio } : prev));
    },
    [firebaseUser]
  );

  const toggleMentorAvailability = useCallback(async () => {
    if (!firebaseUser || !identity) return false;
    const nextValue = !identity.isMentor;
    await userRepository.updateMentorshipAvailability(firebaseUser.uid, nextValue);
    setIdentity((prev) => (prev ? { ...prev, isMentor: nextValue } : prev));
    return nextValue;
  }, [firebaseUser, identity]);

  const toggleContactPermission = useCallback(async () => {
    if (!firebaseUser || !identity) return false;
    const nextValue = !identity.contactPermitted;
    await userRepository.updateContactPermission(firebaseUser.uid, nextValue);
    setIdentity((prev) => (prev ? { ...prev, contactPermitted: nextValue } : prev));
    return nextValue;
  }, [firebaseUser, identity]);

  // Never trust browser state for role/verificationStatus when custom claims are absent;
  // custom claims minted by Firebase Admin SDK are authoritative.
  const effectiveRole: UserRole | null = claims.role;
  const effectiveVerificationStatus: VerificationStatus | null = claims.verificationStatus;
  const isAuthenticated =
    Boolean(firebaseUser) && userProfile?.isActive !== false && claims.isActive !== false;
  const isEmailVerified = Boolean(firebaseUser?.emailVerified);
  const isInstitutionallyVerified =
    isAuthenticated &&
    isEmailVerified &&
    effectiveRole !== null &&
    effectiveVerificationStatus === 'verified' &&
    claims.isActive === true;

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        userProfile,
        identity,
        claims,
        role: effectiveRole,
        verificationStatus: effectiveVerificationStatus,
        verificationRequest,
        isAuthenticated,
        isEmailVerified,
        isInstitutionallyVerified,
        isLoading,
        isConfigured: configured,
        configError,
        authError,
        sessionNotice,
        login,
        registerStudent,
        registerAlumni,
        submitInstitutionalVerification,
        getPendingRegisterDraft,
        resendEmailVerification: resendEmailVerificationAction,
        sendPasswordReset: sendPasswordResetAction,
        logout,
        refreshClaims,
        refreshIdentity,
        clearAuthError: () => setAuthError(null),
        updateBio,
        toggleMentorAvailability,
        toggleContactPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider.');
  }
  return ctx;
}
