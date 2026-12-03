import React, { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { Stack, useRouter, useSegments } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '../src/contexts/AuthContext';
import { COLORS } from '../src/constants/theme';
import { ErrorState, LoadingState, ScreenContainer } from '../src/components/ui';

const UNAUTHENTICATED_AUTH_SCREENS = new Set(['welcome', 'login', 'register', 'forgot-password']);

function AuthGateNavigator() {
  const {
    isLoading,
    isConfigured,
    isAuthenticated,
    isEmailVerified,
    isVerifiedMember,
    isDeactivated,
    identity,
  } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (isLoading || !isConfigured) return;

    const topGroup = segments[0] ?? '';

    if (!isAuthenticated) {
      if (topGroup !== '(auth)') {
        router.replace('/(auth)/welcome');
      } else if (!UNAUTHENTICATED_AUTH_SCREENS.has(segments[1] ?? '')) {
        router.replace('/(auth)/login');
      }
      return;
    }

    if (!isEmailVerified) {
      if (segments.join('/') !== '(auth)/verify-email') {
        router.replace('/(auth)/verify-email');
      }
      return;
    }

    if (isDeactivated || !isVerifiedMember || !identity) {
      if (segments.join('/') !== '(auth)/verification-status') {
        router.replace('/(auth)/verification-status');
      }
      return;
    }

    if (identity.userRole === 'admin') {
      if (topGroup !== '(admin)') {
        router.replace('/(admin)/home');
      }
    } else if (identity.userRole === 'alumni') {
      if (topGroup !== '(alumni)') {
        router.replace('/(alumni)/home');
      }
    } else if (topGroup !== '(student)') {
      router.replace('/(student)/home');
    }
  }, [
    identity,
    isAuthenticated,
    isConfigured,
    isDeactivated,
    isEmailVerified,
    isLoading,
    isVerifiedMember,
    router,
    segments,
  ]);

  if (!isConfigured) {
    return (
      <ScreenContainer>
        <ErrorState
          title="Firebase Configuration Missing"
          message="EXPO_PUBLIC_FIREBASE_* values are missing in mobile/.env."
        />
      </ScreenContainer>
    );
  }

  if (isLoading) {
    return (
      <ScreenContainer>
        <LoadingState label="Restoring MSGI One session..." />
      </ScreenContainer>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: COLORS.bg } }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="(auth)" />
      <Stack.Screen name="(student)" />
      <Stack.Screen name="(alumni)" />
      <Stack.Screen name="(admin)" />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style="light" />
        <AuthGateNavigator />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
