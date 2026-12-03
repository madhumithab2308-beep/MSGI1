import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlumniRegistrationInput,
  AuthSessionClaims,
  InstitutionalVerificationPayload,
  PortalIdentity,
  StudentRegistrationInput,
  UserDocument,
  VerificationRequestDocument,
} from '@shared/types/auth';
import { clearAllCursorRegistries } from '@shared/firestore/pagination';
import { isFirebaseConfigured } from '../lib/firebase';
import { mobileCareerRepository } from '../repositories/careerRepository';
import { mobileDirectoryRepository } from '../repositories/directoryRepository';
import {
  mapDocumentsToPortalIdentity,
  mobileUserRepository,
} from '../repositories/userRepository';
import {
  fetchAuthSessionClaims,
  loginWithEmailPassword,
  logoutFirebaseUser,
  mapFirebaseAuthError,
  registerWithEmailPassword,
  resendVerificationEmail,
  sendPasswordReset,
  submitInstitutionalVerification as submitVerificationCallable,
  subscribeToAuthState,
} from '../services/authService';

const EMPTY_CLAIMS: AuthSessionClaims = {
  role: null,
  verificationStatus: null,
  branchCode: null,
  departmentId: null,
  isActive: null,
};

export interface MobileAuthContextValue {
  isLoading: boolean;
  isConfigured: boolean;
  firebaseUser: User | null;
  userProfile: UserDocument | null;
  identity: PortalIdentity | null;
  claims: AuthSessionClaims;
  verificationRequest: VerificationRequestDocument | null;
  isAuthenticated: boolean;
  isEmailVerified: boolean;
  isVerifiedMember: boolean;
  isDeactivated: boolean;
  authError: string | null;
  clearAuthError: () => void;
  login: (email: string, password: string) => Promise<void>;
  registerStudent: (input: StudentRegistrationInput) => Promise<void>;
  registerAlumni: (input: AlumniRegistrationInput) => Promise<void>;
  submitVerification: (payload: InstitutionalVerificationPayload) => Promise<{
    status: 'verified' | 'pending';
    matchedRosterId: string | null;
  }>;
  sendVerificationLink: () => Promise<void>;
  sendPasswordResetLink: (email: string) => Promise<void>;
  refreshSession: (forceTokenRefresh?: boolean) => Promise<void>;
  logout: () => Promise<void>;
}

const MobileAuthContext = createContext<MobileAuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const configured = isFirebaseConfigured();
  const [isLoading, setIsLoading] = useState(true);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserDocument | null>(null);
  const [identity, setIdentity] = useState<PortalIdentity | null>(null);
  const [claims, setClaims] = useState<AuthSessionClaims>(EMPTY_CLAIMS);
  const [verificationRequest, setVerificationRequest] = useState<VerificationRequestDocument | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const activeUidRef = useRef<string | null>(null);
  const hydrationSeqRef = useRef(0);
  const draftRegRef = useRef<Record<string, string>>({});

  const cleanupCaches = useCallback(() => {
    try {
      clearAllCursorRegistries();
    } catch {
      // ignore
    }
    try {
      mobileDirectoryRepository.clearCache();
    } catch {
      // ignore
    }
    try {
      mobileCareerRepository.clearCache();
    } catch {
      // ignore
    }
  }, []);

  const clearSession = useCallback(() => {
    activeUidRef.current = null;
    draftRegRef.current = {};
    cleanupCaches();
    setFirebaseUser(null);
    setUserProfile(null);
    setIdentity(null);
    setClaims(EMPTY_CLAIMS);
    setVerificationRequest(null);
    setAuthError(null);
  }, [cleanupCaches]);

  const hydrateUser = useCallback(
    async (user: User | null, forceTokenRefresh = false) => {
      const seq = ++hydrationSeqRef.current;
      if (!user) {
        clearSession();
        setIsLoading(false);
        return;
      }

      if (activeUidRef.current !== null && activeUidRef.current !== user.uid) {
        cleanupCaches();
      }
      activeUidRef.current = user.uid;
      setFirebaseUser(user);

      try {
        await user.reload();
        if (seq !== hydrationSeqRef.current) return;

        const sessionClaims = await fetchAuthSessionClaims(user, forceTokenRefresh);
        if (seq !== hydrationSeqRef.current) return;
        setClaims(sessionClaims);

        const [userDoc, reqDoc] = await Promise.all([
          mobileUserRepository.getUserDocument(user.uid).catch(() => null),
          mobileUserRepository.getVerificationRequest(user.uid).catch(() => null),
        ]);
        if (seq !== hydrationSeqRef.current) return;

        setUserProfile(userDoc);
        setVerificationRequest(reqDoc);

        const verified =
          user.emailVerified &&
          sessionClaims.verificationStatus === 'verified' &&
          sessionClaims.isActive === true;

        if (verified && userDoc) {
          const role = sessionClaims.role ?? 'student';
          const [studentProfile, alumniProfile] = await Promise.all([
            role === 'student' ? mobileUserRepository.getStudentProfile(user.uid).catch(() => null) : Promise.resolve(null),
            role !== 'student' ? mobileUserRepository.getAlumniProfile(user.uid).catch(() => null) : Promise.resolve(null),
          ]);
          if (seq !== hydrationSeqRef.current) return;
          setIdentity(
            mapDocumentsToPortalIdentity({
              userDoc,
              claims: sessionClaims,
              studentProfile,
              alumniProfile,
            })
          );
          void mobileUserRepository.updateLastLogin(user.uid).catch(() => undefined);
        } else {
          setIdentity(null);
        }
      } catch (err) {
        if (seq !== hydrationSeqRef.current) return;
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';
        if (
          code === 'auth/user-token-expired' ||
          code === 'auth/invalid-user-token' ||
          code === 'auth/user-not-found' ||
          code === 'auth/user-disabled'
        ) {
          clearSession();
          setAuthError('Your sign-in session is missing or expired. Please sign out and sign in again.');
        } else {
          setAuthError(mapFirebaseAuthError(err));
        }
      } finally {
        if (seq === hydrationSeqRef.current) {
          setIsLoading(false);
        }
      }
    },
    [cleanupCaches, clearSession]
  );

  useEffect(() => {
    if (!configured) {
      setIsLoading(false);
      return;
    }
    const unsub = subscribeToAuthState((user) => {
      void hydrateUser(user, false);
    });
    return () => unsub();
  }, [configured, hydrateUser]);

  const login = useCallback(async (email: string, password: string) => {
    setAuthError(null);
    try {
      await loginWithEmailPassword(email, password);
    } catch (err) {
      const msg = mapFirebaseAuthError(err);
      setAuthError(msg);
      throw new Error(msg);
    }
  }, []);

  const registerStudent = useCallback(
    async (input: StudentRegistrationInput) => {
      setAuthError(null);
      try {
        const user = await registerWithEmailPassword(input.email, input.password, input.fullName);
        draftRegRef.current[user.uid] = input.registerNumber;
        await hydrateUser(user, true);
      } catch (err) {
        const msg = mapFirebaseAuthError(err);
        setAuthError(msg);
        throw new Error(msg);
      }
    },
    [hydrateUser]
  );

  const registerAlumni = useCallback(
    async (input: AlumniRegistrationInput) => {
      setAuthError(null);
      try {
        const user = await registerWithEmailPassword(input.email, input.password, input.fullName);
        draftRegRef.current[user.uid] = input.registerNumber;
        await hydrateUser(user, true);
      } catch (err) {
        const msg = mapFirebaseAuthError(err);
        setAuthError(msg);
        throw new Error(msg);
      }
    },
    [hydrateUser]
  );

  const submitVerification = useCallback(
    async (payload: InstitutionalVerificationPayload) => {
      setAuthError(null);
      const result = await submitVerificationCallable(payload);
      if (firebaseUser) {
        delete draftRegRef.current[firebaseUser.uid];
        await hydrateUser(firebaseUser, true);
      }
      return result;
    },
    [firebaseUser, hydrateUser]
  );

  const sendVerificationLink = useCallback(async () => {
    if (!firebaseUser) return;
    await resendVerificationEmail(firebaseUser);
  }, [firebaseUser]);

  const sendPasswordResetLink = useCallback(async (email: string) => {
    await sendPasswordReset(email);
  }, []);

  const refreshSession = useCallback(
    async (forceTokenRefresh = true) => {
      if (!firebaseUser) return;
      setIsLoading(true);
      await hydrateUser(firebaseUser, forceTokenRefresh);
    },
    [firebaseUser, hydrateUser]
  );

  const logout = useCallback(async () => {
    hydrationSeqRef.current += 1;
    try {
      await logoutFirebaseUser();
    } finally {
      clearSession();
      setIsLoading(false);
    }
  }, [clearSession]);

  const isAuthenticated = Boolean(firebaseUser);
  const isEmailVerified = Boolean(firebaseUser?.emailVerified);
  const isDeactivated = Boolean(
    isAuthenticated && (claims.isActive === false || userProfile?.isActive === false)
  );
  const isVerifiedMember = Boolean(
    isAuthenticated &&
      isEmailVerified &&
      !isDeactivated &&
      claims.verificationStatus === 'verified' &&
      claims.isActive === true
  );

  return (
    <MobileAuthContext.Provider
      value={{
        isLoading,
        isConfigured: configured,
        firebaseUser,
        userProfile,
        identity,
        claims,
        verificationRequest,
        isAuthenticated,
        isEmailVerified,
        isVerifiedMember,
        isDeactivated,
        authError,
        clearAuthError: () => setAuthError(null),
        login,
        registerStudent,
        registerAlumni,
        submitVerification,
        sendVerificationLink,
        sendPasswordResetLink,
        refreshSession,
        logout,
      }}
    >
      {children}
    </MobileAuthContext.Provider>
  );
};

export function useAuth(): MobileAuthContextValue {
  const ctx = useContext(MobileAuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
