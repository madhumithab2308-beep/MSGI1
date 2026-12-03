import React, { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { COLORS } from '../../src/constants/theme';
import { useAuth } from '../../src/contexts/AuthContext';
import {
  AppHeader,
  BadgePill,
  PrimaryButton,
  ScreenContainer,
  SecondaryButton,
} from '../../src/components/ui';

export default function VerifyEmailScreen() {
  const { firebaseUser, sendVerificationLink, refreshSession, logout } = useAuth();
  const [busy, setBusy] = useState(false);

  const handleCheck = async () => {
    setBusy(true);
    try {
      await refreshSession(true);
    } finally {
      setBusy(false);
    }
  };

  const handleResend = async () => {
    setBusy(true);
    try {
      await sendVerificationLink();
      Alert.alert('Email Sent', 'Check your inbox for the Firebase email verification link.');
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Unable to resend email.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScreenContainer scroll>
      <AppHeader title="Verify Email" subtitle="Step 1 of 2" />
      <View style={styles.card}>
        <BadgePill label="Email Verification Required" tone="warning" />
        <Text style={styles.title}>Check Your Inbox</Text>
        <Text style={styles.desc}>
          We sent a verification link to {firebaseUser?.email}. Tap the link in your email, then
          return here and tap Refresh Status.
        </Text>
        <PrimaryButton label="I Verified My Email — Refresh" loading={busy} onPress={() => void handleCheck()} />
        <SecondaryButton label="Resend Verification Email" disabled={busy} onPress={() => void handleResend()} />
        <SecondaryButton label="Sign Out" onPress={() => void logout()} />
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
  title: { fontSize: 18, fontWeight: '800', color: COLORS.text },
  desc: { fontSize: 13, color: COLORS.textMuted, lineHeight: 20 },
});
