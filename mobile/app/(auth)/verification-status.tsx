import React, { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { MsgiBranchCode } from '@shared/types';
import {
  formatValidationError,
  institutionalVerificationFormSchema,
} from '@shared/validation/validationSchemas';
import { COLORS } from '../../src/constants/theme';
import { useAuth } from '../../src/contexts/AuthContext';
import { getMobileAuth } from '../../src/lib/firebase';
import {
  MSGI_DEPARTMENTS,
  mapVerificationSubmissionError,
} from '../../src/services/authService';
import {
  AppHeader,
  AppTextInput,
  BadgePill,
  FilterChips,
  PrimaryButton,
  ScreenContainer,
  SecondaryButton,
} from '../../src/components/ui';

export default function VerificationStatusScreen() {
  const router = useRouter();
  const {
    firebaseUser,
    isDeactivated,
    claims,
    verificationRequest,
    authError,
    submitVerification,
    refreshSession,
    logout,
  } = useAuth();

  const authCurrentUser = getMobileAuth().currentUser;
  const hasValidSession = Boolean(firebaseUser && authCurrentUser && firebaseUser.uid === authCurrentUser.uid);

  if (typeof __DEV__ !== 'undefined' && __DEV__) {
    console.info('[MSGI verification-status] session-check', {
      authContextUserExists: Boolean(firebaseUser),
      currentUserExists: Boolean(authCurrentUser),
      hasUid: Boolean(authCurrentUser?.uid),
      uidMatch: Boolean(firebaseUser && authCurrentUser && firebaseUser.uid === authCurrentUser.uid),
    });
  }

  const [requestedRole, setRequestedRole] = useState<'student' | 'alumni'>('student');
  const [fullName, setFullName] = useState(firebaseUser?.displayName ?? '');
  const [institutionalEmail, setInstitutionalEmail] = useState(firebaseUser?.email ?? '');
  const [registerNumber, setRegisterNumber] = useState('');
  const [branchCode, setBranchCode] = useState<MsgiBranchCode>('MSEC');
  const [departmentId, setDepartmentId] = useState('CSE');
  const [admissionYear, setAdmissionYear] = useState('2022');
  const [graduationYear, setGraduationYear] = useState('2026');
  const [academicYear, setAcademicYear] = useState('3');
  const [submitting, setSubmitting] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignOut = async () => {
    if (signingOut) return;
    setError(null);
    setSigningOut(true);
    try {
      await logout();
      router.replace('/(auth)/login');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign out. Please try again.';
      setError(msg);
      Alert.alert('Sign Out Failed', msg);
    } finally {
      setSigningOut(false);
    }
  };

  if (!hasValidSession || sessionExpired) {
    return (
      <ScreenContainer scroll>
        <AppHeader title="Verification Gate" subtitle="Session Required" />
        <View style={styles.card}>
          <BadgePill label="Session Expired" tone="danger" />
          <Text style={styles.title}>Sign-In Session Missing or Expired</Text>
          <Text style={styles.desc}>
            {authError ||
              'Your sign-in session is missing or expired. Please sign out and sign in again to continue institutional verification.'}
          </Text>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <PrimaryButton
            label={signingOut ? 'Signing Out...' : 'Sign Out & Sign In Again'}
            loading={signingOut}
            onPress={() => void handleSignOut()}
          />
        </View>
      </ScreenContainer>
    );
  }

  if (isDeactivated) {
    return (
      <ScreenContainer scroll>
        <AppHeader title="Account Deactivated" />
        <View style={styles.card}>
          <BadgePill label="Deactivated" tone="danger" />
          <Text style={styles.title}>Access Restricted</Text>
          <Text style={styles.desc}>
            Your MSGI One account has been deactivated by an administrator. Contact
            alumni@msgi.edu.in for assistance.
          </Text>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <SecondaryButton
            label={signingOut ? 'Signing Out...' : 'Sign Out'}
            disabled={signingOut}
            onPress={() => void handleSignOut()}
          />
        </View>
      </ScreenContainer>
    );
  }

  const status = verificationRequest?.status ?? claims.verificationStatus ?? 'pending';

  const handleSubmit = async () => {
    setError(null);
    const parsed = institutionalVerificationFormSchema.safeParse({
      requestedRole,
      fullName,
      institutionalEmail,
      registerNumber,
      branchCode,
      departmentId,
      admissionYear: Number(admissionYear),
      graduationYear: Number(graduationYear),
      currentAcademicYear: requestedRole === 'student' ? Number(academicYear) : undefined,
    });
    if (!parsed.success) {
      setError(formatValidationError(parsed.error));
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitVerification(parsed.data);
      Alert.alert(
        res.status === 'verified' ? 'Account Verified' : 'Verification Submitted',
        res.status === 'verified'
          ? 'Your institutional roster record matched automatically.'
          : 'Your request has been queued for MSGI Admin review.'
      );
    } catch (err) {
      const code = String((err as { code?: unknown })?.code ?? '').toLowerCase();
      if (code.includes('unauthenticated')) {
        setSessionExpired(true);
      }
      setError(mapVerificationSubmissionError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScreenContainer scroll keyboardAware>
      <AppHeader title="Verification Gate" subtitle="Institutional Roster Check" />
      <View style={styles.card}>
        <BadgePill
          label={status === 'rejected' ? 'Verification Declined' : 'Pending Verification'}
          tone={status === 'rejected' ? 'danger' : 'warning'}
        />
        <Text style={styles.title}>
          {verificationRequest
            ? status === 'rejected'
              ? 'Verification Request Declined'
              : 'Verification Under Review'
            : 'Complete Institutional Verification'}
        </Text>
        <Text style={styles.desc}>
          {verificationRequest?.rejectionReason
            ? `Reason: ${verificationRequest.rejectionReason}`
            : 'Verified MSGI membership is required before accessing directory or careers.'}
        </Text>

        {verificationRequest && status === 'pending' ? (
          <PrimaryButton
            label="Refresh Verification Status"
            onPress={() => void refreshSession(true)}
          />
        ) : (
          <>
            <FilterChips
              options={[
                { id: 'student', label: 'Student' },
                { id: 'alumni', label: 'Alumni' },
              ]}
              selectedId={requestedRole}
              onSelect={(id) => setRequestedRole(id as 'student' | 'alumni')}
            />
            <AppTextInput label="Full Name" value={fullName} onChangeText={setFullName} />
            <AppTextInput
              label="Institutional Email"
              value={institutionalEmail}
              onChangeText={setInstitutionalEmail}
              autoCapitalize="none"
            />
            <AppTextInput
              label="Register Number"
              value={registerNumber}
              onChangeText={setRegisterNumber}
              autoCapitalize="characters"
            />
            <FilterChips
              options={[
                { id: 'MSEC', label: 'MSEC' },
                { id: 'MSSM', label: 'MSSM' },
                { id: 'MCW', label: 'MCW' },
                { id: 'IIET', label: 'IIET' },
                { id: 'NEST', label: 'NEST' },
              ]}
              selectedId={branchCode}
              onSelect={(id) => setBranchCode(id as MsgiBranchCode)}
            />
            <FilterChips
              options={MSGI_DEPARTMENTS.map((d) => ({ id: d, label: d }))}
              selectedId={departmentId}
              onSelect={setDepartmentId}
            />
            <View style={styles.row}>
              <View style={styles.flex}>
                <AppTextInput
                  label="Admission Year"
                  value={admissionYear}
                  onChangeText={setAdmissionYear}
                  keyboardType="number-pad"
                />
              </View>
              <View style={styles.flex}>
                <AppTextInput
                  label="Graduation Year"
                  value={graduationYear}
                  onChangeText={setGraduationYear}
                  keyboardType="number-pad"
                />
              </View>
            </View>
            {requestedRole === 'student' ? (
              <AppTextInput
                label="Academic Year (1–5)"
                value={academicYear}
                onChangeText={setAcademicYear}
                keyboardType="number-pad"
              />
            ) : null}
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <PrimaryButton
              label="Submit Verification"
              loading={submitting}
              onPress={() => void handleSubmit()}
            />
          </>
        )}

        <SecondaryButton
          label={signingOut ? 'Signing Out...' : 'Sign Out'}
          disabled={signingOut}
          onPress={() => void handleSignOut()}
        />
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', gap: 10 },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 18,
    gap: 12,
  },
  title: { fontSize: 18, fontWeight: '800', color: COLORS.text },
  desc: { fontSize: 13, color: COLORS.textMuted, lineHeight: 20 },
  error: { color: COLORS.danger, fontSize: 13, fontWeight: '600' },
});
