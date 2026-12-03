import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import {
  alumniRegistrationSchema,
  formatValidationError,
  studentRegistrationSchema,
} from '@shared/validation/validationSchemas';
import { MsgiBranchCode } from '@shared/types';
import { COLORS } from '../../src/constants/theme';
import { useAuth } from '../../src/contexts/AuthContext';
import { MSGI_DEPARTMENTS } from '../../src/services/authService';
import {
  AppHeader,
  AppTextInput,
  FilterChips,
  PasswordInput,
  PrimaryButton,
  ScreenContainer,
  SecondaryButton,
} from '../../src/components/ui';

export default function RegisterScreen() {
  const { registerStudent, registerAlumni } = useAuth();
  const router = useRouter();
  const [role, setRole] = useState<'student' | 'alumni'>('student');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [registerNumber, setRegisterNumber] = useState('');
  const [branchCode, setBranchCode] = useState<MsgiBranchCode>('MSEC');
  const [departmentId, setDepartmentId] = useState<string>('CSE');
  const [admissionYear, setAdmissionYear] = useState(role === 'student' ? '2022' : '2016');
  const [graduationYear, setGraduationYear] = useState(role === 'student' ? '2026' : '2020');
  const [academicYear, setAcademicYear] = useState('3');
  const [currentCompany, setCurrentCompany] = useState('');
  const [currentJobTitle, setCurrentJobTitle] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    setError(null);
    if (role === 'student') {
      const parsed = studentRegistrationSchema.safeParse({
        fullName,
        email,
        password,
        confirmPassword,
        registerNumber,
        branchCode,
        departmentId,
        admissionYear: Number(admissionYear),
        expectedGraduationYear: Number(graduationYear),
        currentAcademicYear: Number(academicYear),
      });
      if (!parsed.success) {
        setError(formatValidationError(parsed.error));
        return;
      }
      setSubmitting(true);
      try {
        await registerStudent(parsed.data);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Registration failed.');
      } finally {
        setSubmitting(false);
      }
    } else {
      const parsed = alumniRegistrationSchema.safeParse({
        fullName,
        email,
        password,
        confirmPassword,
        registerNumber,
        branchCode,
        departmentId,
        admissionYear: Number(admissionYear),
        graduationYear: Number(graduationYear),
        currentCompany,
        currentJobTitle,
      });
      if (!parsed.success) {
        setError(formatValidationError(parsed.error));
        return;
      }
      setSubmitting(true);
      try {
        await registerAlumni(parsed.data);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Registration failed.');
      } finally {
        setSubmitting(false);
      }
    }
  };

  return (
    <ScreenContainer scroll keyboardAware>
      <AppHeader title="Create Account" subtitle="Institutional registration" />
      <View style={styles.card}>
        <FilterChips
          options={[
            { id: 'student', label: 'Student' },
            { id: 'alumni', label: 'Alumni' },
          ]}
          selectedId={role}
          onSelect={(id) => setRole(id as 'student' | 'alumni')}
        />

        <AppTextInput label="Full Name *" value={fullName} onChangeText={setFullName} />
        <AppTextInput
          label="Institutional Email *"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
        />
        <AppTextInput
          label="Register / Roll Number *"
          value={registerNumber}
          onChangeText={setRegisterNumber}
          autoCapitalize="characters"
        />

        <Text style={styles.label}>MSGI Branch</Text>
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

        <Text style={styles.label}>Department</Text>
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
              label={role === 'student' ? 'Expected Grad Year' : 'Graduation Year'}
              value={graduationYear}
              onChangeText={setGraduationYear}
              keyboardType="number-pad"
            />
          </View>
        </View>

        {role === 'student' ? (
          <AppTextInput
            label="Current Academic Year (1–5)"
            value={academicYear}
            onChangeText={setAcademicYear}
            keyboardType="number-pad"
          />
        ) : (
          <>
            <AppTextInput
              label="Current Company (Optional)"
              value={currentCompany}
              onChangeText={setCurrentCompany}
            />
            <AppTextInput
              label="Current Job Title (Optional)"
              value={currentJobTitle}
              onChangeText={setCurrentJobTitle}
            />
          </>
        )}

        <PasswordInput label="Password *" value={password} onChangeText={setPassword} />
        <PasswordInput
          label="Confirm Password *"
          value={confirmPassword}
          onChangeText={setConfirmPassword}
        />

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <PrimaryButton
          label="Create Account"
          loading={submitting}
          onPress={() => void handleSubmit()}
        />
        <SecondaryButton
          label="Already have an account? Sign In"
          onPress={() => router.replace('/(auth)/login')}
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
  label: { fontSize: 12, fontWeight: '700', color: COLORS.text },
  error: { color: COLORS.danger, fontSize: 13, fontWeight: '600' },
});
