import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { COLORS } from '../../src/constants/theme';
import { PrimaryButton, ScreenContainer, SecondaryButton } from '../../src/components/ui';

export default function WelcomeScreen() {
  const router = useRouter();

  return (
    <ScreenContainer scroll>
      <View style={styles.hero}>
        <View style={styles.logoFrame}>
          <Image
            source={require('../../assets/msgi-logo.webp')}
            style={styles.logo}
            resizeMode="contain"
            accessibilityLabel="Meenakshi Sundararajan Group of Institutions logo"
          />
        </View>
        <Text style={styles.brand}>MSGI One</Text>
        <Text style={styles.subtitle}>
          Meenakshi Sundararajan Group of Institutions
        </Text>
        <Text style={styles.desc}>
          Official Alumni &amp; Student Networking, Directory, and Verified Careers Platform.
        </Text>
      </View>

      <View style={styles.actions}>
        <PrimaryButton label="Sign In to MSGI One" onPress={() => router.push('/(auth)/login')} />
        <SecondaryButton
          label="Create Institutional Account"
          onPress={() => router.push('/(auth)/register')}
        />
      </View>

      <View style={styles.footerCard}>
        <Text style={styles.footerTitle}>5 Constituent Institutions</Text>
        <Text style={styles.footerText}>MSEC • MSSM • MCW • IIET • The Nest School</Text>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  hero: {
    backgroundColor: COLORS.navy,
    borderRadius: 24,
    padding: 28,
    alignItems: 'center',
    gap: 10,
    marginTop: 16,
  },
  logoFrame: {
    backgroundColor: COLORS.white,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  logo: {
    width: 140,
    height: 140,
    resizeMode: 'contain',
  },
  brand: { color: COLORS.white, fontSize: 28, fontWeight: '900' },
  subtitle: { color: COLORS.gold, fontSize: 13, fontWeight: '700', textAlign: 'center' },
  desc: { color: '#DBEAFE', fontSize: 13, textAlign: 'center', lineHeight: 20, marginTop: 4 },
  actions: { gap: 12, marginTop: 8 },
  footerCard: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    alignItems: 'center',
    gap: 4,
    marginTop: 8,
  },
  footerTitle: { fontSize: 13, fontWeight: '800', color: COLORS.text },
  footerText: { fontSize: 12, color: COLORS.textMuted, textAlign: 'center' },
});
