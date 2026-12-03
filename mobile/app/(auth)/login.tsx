import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { formatValidationError, loginSchema } from '@shared/validation/validationSchemas';
import { COLORS } from '../../src/constants/theme';
import { useAuth } from '../../src/contexts/AuthContext';
import {
  AppTextInput,
  PasswordInput,
  PrimaryButton,
  ScreenContainer,
} from '../../src/components/ui';

export default function LoginScreen() {
  const { login, authError, clearAuthError } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleLogin = async () => {
    clearAuthError();
    setLocalError(null);
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setLocalError(formatValidationError(parsed.error));
      return;
    }

    setSubmitting(true);
    try {
      await login(parsed.data.email, parsed.data.password);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  const displayError = localError || authError;

  return (
    <ScreenContainer scroll keyboardAware>
      <View style={styles.brandSection}>
        <View style={styles.logoCard}>
          <Image
            source={require('../../assets/msgi-logo.webp')}
            style={styles.logo}
            resizeMode="contain"
            accessibilityLabel="Meenakshi Sundararajan Group of Institutions logo"
          />
        </View>
        <Text style={styles.appTitle}>MSGI One</Text>
        <Text style={styles.appSubtitle}>Alumni &amp; Student Networking Platform</Text>
      </View>

      <View style={styles.card}>
        <AppTextInput
          label="Email Address"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          placeholder="you@msgi.edu.in"
        />
        <PasswordInput
          label="Password"
          value={password}
          onChangeText={setPassword}
          placeholder="Enter your password"
        />

        <View style={styles.forgotRow}>
          <Pressable
            onPress={() => router.push('/(auth)/forgot-password')}
            hitSlop={8}
            accessibilityRole="link"
          >
            <Text style={styles.link}>Forgot Password?</Text>
          </Pressable>
        </View>

        {displayError ? <Text style={styles.error}>{displayError}</Text> : null}

        <PrimaryButton label="Sign In" loading={submitting} onPress={() => void handleLogin()} />

        <View style={styles.registerRow}>
          <Text style={styles.registerPrompt}>New to MSGI One? </Text>
          <Pressable
            onPress={() => router.push('/(auth)/register')}
            hitSlop={8}
            accessibilityRole="link"
          >
            <Text style={styles.link}>Create account</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.footer}>
        <Text style={styles.footerInstitution}>
          Meenakshi Sundararajan Group of Institutions
        </Text>
        <Text style={styles.footerCampuses}>MSEC • MSSM • MCW • IIET • The Nest School</Text>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  brandSection: {
    alignItems: 'center',
    paddingTop: 8,
    paddingBottom: 4,
    gap: 6,
  },
  logoCard: {
    backgroundColor: COLORS.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 18,
    paddingVertical: 12,
    marginBottom: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logo: {
    width: 176,
    height: 176,
    maxWidth: '100%',
    alignSelf: 'center',
    resizeMode: 'contain',
  },
  appTitle: {
    fontSize: 26,
    fontWeight: '900',
    color: COLORS.navy,
    letterSpacing: -0.3,
    textAlign: 'center',
  },
  appSubtitle: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textMuted,
    textAlign: 'center',
    paddingHorizontal: 12,
  },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 18,
    gap: 14,
  },
  forgotRow: {
    alignItems: 'flex-end',
    marginTop: -4,
  },
  error: { color: COLORS.danger, fontSize: 13, fontWeight: '600' },
  registerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    flexWrap: 'wrap',
    marginTop: 2,
  },
  registerPrompt: {
    color: COLORS.textMuted,
    fontSize: 13,
    fontWeight: '500',
  },
  link: { color: COLORS.royal, fontSize: 13, fontWeight: '700' },
  footer: {
    alignItems: 'center',
    paddingTop: 4,
    paddingBottom: 8,
    gap: 3,
  },
  footerInstitution: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.navy,
    textAlign: 'center',
  },
  footerCampuses: {
    fontSize: 11,
    color: COLORS.textMuted,
    textAlign: 'center',
  },
});
