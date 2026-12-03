import React, { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { forgotPasswordSchema, formatValidationError } from '@shared/validation/validationSchemas';
import { COLORS } from '../../src/constants/theme';
import { useAuth } from '../../src/contexts/AuthContext';
import {
  AppHeader,
  AppTextInput,
  PrimaryButton,
  ScreenContainer,
  SecondaryButton,
} from '../../src/components/ui';

export default function ForgotPasswordScreen() {
  const { sendPasswordResetLink } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleReset = async () => {
    setError(null);
    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setError(formatValidationError(parsed.error));
      return;
    }
    setSubmitting(true);
    try {
      await sendPasswordResetLink(parsed.data.email);
      Alert.alert(
        'Reset Link Sent',
        'If an account exists for that email, a password reset link has been sent.',
        [{ text: 'Back to Sign In', onPress: () => router.replace('/(auth)/login') }]
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send reset email.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScreenContainer scroll keyboardAware>
      <AppHeader title="Reset Password" subtitle="Recover access to MSGI One" />
      <View style={styles.card}>
        <Text style={styles.desc}>
          Enter your registered email address and we will send you a password reset link.
        </Text>
        <AppTextInput
          label="Email Address"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <PrimaryButton
          label="Send Reset Email"
          loading={submitting}
          onPress={() => void handleReset()}
        />
        <SecondaryButton label="Back to Sign In" onPress={() => router.back()} />
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 18,
    gap: 12,
  },
  desc: { fontSize: 13, color: COLORS.textMuted, lineHeight: 19 },
  error: { color: COLORS.danger, fontSize: 13, fontWeight: '600' },
});
