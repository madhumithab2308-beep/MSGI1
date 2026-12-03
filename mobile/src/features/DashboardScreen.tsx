import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { Briefcase, Bell, ShieldCheck, Users, UserCheck } from 'lucide-react-native';
import { COLORS } from '../constants/theme';
import { useAuth } from '../contexts/AuthContext';
import { MobileDashboardSummary, mobileDashboardRepository } from '../repositories/dashboardRepository';
import { calculateProfileCompletion } from '../repositories/userRepository';
import {
  AppHeader,
  BadgePill,
  ErrorState,
  LoadingState,
  ProfileAvatar,
  ScreenContainer,
} from '../components/ui';

export const DashboardScreen: React.FC = () => {
  const { identity } = useAuth();
  const router = useRouter();
  const [summary, setSummary] = useState<MobileDashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const data = await mobileDashboardRepository.loadSummary();
      setSummary(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard summary.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  if (!identity) return null;
  const completion = calculateProfileCompletion(identity);
  const rolePrefix =
    identity.userRole === 'admin'
      ? '/(admin)'
      : identity.userRole === 'alumni'
        ? '/(alumni)'
        : '/(student)';

  return (
    <ScreenContainer>
      <AppHeader
        title="MSGI One"
        subtitle={`${identity.branchCode} • ${identity.deptShort} • ${identity.userRole.toUpperCase()}`}
      />
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} />
        }
      >
        <View style={styles.heroCard}>
          <View style={styles.heroRow}>
            <ProfileAvatar uri={identity.avatar} name={identity.displayName} size={56} />
            <View style={styles.heroInfo}>
              <Text style={styles.heroWelcome}>Welcome back,</Text>
              <Text style={styles.heroName}>{identity.displayName}</Text>
              <Text style={styles.heroRole}>{identity.headline || identity.role}</Text>
            </View>
          </View>

          <View style={styles.progressWrap}>
            <View style={styles.progressHeader}>
              <Text style={styles.progressLabel}>Profile Completion</Text>
              <Text style={styles.progressValue}>{completion.percentage}%</Text>
            </View>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${completion.percentage}%` }]} />
            </View>
          </View>
        </View>

        {loading && !summary ? (
          <LoadingState label="Syncing live MSGI network..." />
        ) : error && !summary ? (
          <ErrorState message={error} onRetry={() => void load(false)} />
        ) : summary ? (
          <View style={styles.statsGrid}>
            <View style={styles.statCard}>
              <Users size={18} color={COLORS.navy} />
              <Text style={styles.statNumber}>{summary.verifiedAlumniCount}</Text>
              <Text style={styles.statLabel}>Verified Alumni</Text>
            </View>
            <View style={styles.statCard}>
              <UserCheck size={18} color={COLORS.royal} />
              <Text style={styles.statNumber}>{summary.verifiedStudentsCount}</Text>
              <Text style={styles.statLabel}>Verified Students</Text>
            </View>
            <View style={styles.statCard}>
              <ShieldCheck size={18} color={COLORS.success} />
              <Text style={styles.statNumber}>{summary.activeMentorsCount}</Text>
              <Text style={styles.statLabel}>Active Mentors</Text>
            </View>
            <View style={styles.statCard}>
              <Briefcase size={18} color={COLORS.warning} />
              <Text style={styles.statNumber}>{summary.publishedJobsCount}</Text>
              <Text style={styles.statLabel}>Open Careers</Text>
            </View>
          </View>
        ) : null}

        <Text style={styles.sectionTitle}>Quick Access</Text>
        <View style={styles.actionsGrid}>
          <Pressable
            onPress={() => router.push(`${rolePrefix}/directory` as never)}
            style={styles.actionCard}
          >
            <Users size={20} color={COLORS.navy} />
            <Text style={styles.actionTitle}>Alumni Directory</Text>
            <Text style={styles.actionSub}>Search verified members & connect</Text>
          </Pressable>

          <Pressable
            onPress={() => router.push(`${rolePrefix}/careers` as never)}
            style={styles.actionCard}
          >
            <Briefcase size={20} color={COLORS.royal} />
            <Text style={styles.actionTitle}>Careers Board</Text>
            <Text style={styles.actionSub}>
              {identity.userRole === 'student'
                ? 'Browse & apply to alumni jobs'
                : 'Publish jobs & review applicants'}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => router.push(`${rolePrefix}/notifications` as never)}
            style={styles.actionCard}
          >
            <Bell size={20} color={COLORS.warning} />
            <Text style={styles.actionTitle}>Notifications</Text>
            <Text style={styles.actionSub}>Application & network alerts</Text>
          </Pressable>

          <Pressable
            onPress={() => router.push(`${rolePrefix}/profile` as never)}
            style={styles.actionCard}
          >
            <UserCheck size={20} color={COLORS.success} />
            <Text style={styles.actionTitle}>My Profile</Text>
            <Text style={styles.actionSub}>Update skills, bio & settings</Text>
          </Pressable>
        </View>

        <View style={styles.infoCard}>
          <BadgePill label="Verified MSGI Account" tone="success" />
          <Text style={styles.infoTitle}>Meenakshi Sundararajan Group of Institutions</Text>
          <Text style={styles.infoBody}>
            {identity.branchName} • Batch {identity.batchLabel}
          </Text>
        </View>
      </ScrollView>
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  container: { padding: 16, gap: 14, paddingBottom: 32 },
  heroCard: {
    backgroundColor: COLORS.navy,
    borderRadius: 20,
    padding: 18,
    gap: 14,
  },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  heroInfo: { flex: 1 },
  heroWelcome: { color: '#93C5FD', fontSize: 12, fontWeight: '600' },
  heroName: { color: COLORS.white, fontSize: 19, fontWeight: '800', marginTop: 2 },
  heroRole: { color: '#E2E8F0', fontSize: 12, marginTop: 2 },
  progressWrap: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 12,
    padding: 10,
    gap: 6,
  },
  progressHeader: { flexDirection: 'row', justifyContent: 'space-between' },
  progressLabel: { color: '#E2E8F0', fontSize: 12, fontWeight: '700' },
  progressValue: { color: COLORS.gold, fontSize: 12, fontWeight: '800' },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.2)', overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: COLORS.gold, borderRadius: 3 },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  statCard: {
    width: '48%',
    backgroundColor: COLORS.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    gap: 4,
  },
  statNumber: { fontSize: 22, fontWeight: '800', color: COLORS.text, marginTop: 4 },
  statLabel: { fontSize: 12, fontWeight: '600', color: COLORS.textMuted },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: COLORS.text, marginTop: 4 },
  actionsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  actionCard: {
    width: '48%',
    backgroundColor: COLORS.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    gap: 6,
  },
  actionTitle: { fontSize: 14, fontWeight: '800', color: COLORS.text },
  actionSub: { fontSize: 12, color: COLORS.textMuted, lineHeight: 17 },
  infoCard: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    gap: 6,
  },
  infoTitle: { fontSize: 14, fontWeight: '800', color: COLORS.text, marginTop: 2 },
  infoBody: { fontSize: 12, color: COLORS.textMuted },
});
