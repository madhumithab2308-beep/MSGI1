import React, { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, StyleSheet, Text, View } from 'react-native';
import { collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import { VerificationRequestDocument } from '@shared/types/auth';
import { COLORS } from '../constants/theme';
import { useAuth } from '../contexts/AuthContext';
import { FIREBASE_COLLECTIONS, getMobileFirestore } from '../lib/firebase';
import {
  approveVerificationAdmin,
  rejectVerificationAdmin,
} from '../services/authService';
import {
  AppHeader,
  BadgePill,
  EmptyState,
  ErrorState,
  LoadingState,
  PrimaryButton,
  ScreenContainer,
  SecondaryButton,
} from '../components/ui';

export const AdminScreen: React.FC = () => {
  const { identity } = useAuth();
  const [requests, setRequests] = useState<VerificationRequestDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyUid, setBusyUid] = useState<string | null>(null);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const db = getMobileFirestore();
      const snap = await getDocs(
        query(
          collection(db, FIREBASE_COLLECTIONS.verificationRequests),
          where('status', '==', 'pending'),
          orderBy('submittedAt', 'desc'),
          limit(30)
        )
      );
      setRequests(snap.docs.map((d) => d.data() as VerificationRequestDocument));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load verification queue.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (identity?.userRole === 'admin') {
      void loadQueue();
    }
  }, [identity?.userRole, loadQueue]);

  if (identity?.userRole !== 'admin') {
    return (
      <ScreenContainer>
        <AppHeader title="Admin Console" />
        <View style={styles.padded}>
          <ErrorState
            title="Administrator Access Required"
            message="Your account does not have verified administrator privileges."
          />
        </View>
      </ScreenContainer>
    );
  }

  const handleApprove = async (req: VerificationRequestDocument) => {
    setBusyUid(req.uid);
    try {
      await approveVerificationAdmin({ targetUid: req.uid, role: req.requestedRole });
      Alert.alert('Approved', `${req.fullName} verified as ${req.requestedRole}.`);
      await loadQueue();
    } catch (err) {
      Alert.alert('Approval Failed', err instanceof Error ? err.message : 'Unable to approve.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleReject = async (req: VerificationRequestDocument) => {
    setBusyUid(req.uid);
    try {
      await rejectVerificationAdmin({
        targetUid: req.uid,
        reason: 'Institutional verification details could not be confirmed.',
      });
      Alert.alert('Rejected', `${req.fullName}'s request was declined.`);
      await loadQueue();
    } catch (err) {
      Alert.alert('Reject Failed', err instanceof Error ? err.message : 'Unable to reject.');
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <ScreenContainer>
      <AppHeader title="Admin Console" subtitle="Pending institutional verification queue" />
      {loading ? (
        <View style={styles.padded}>
          <LoadingState label="Loading pending verification queue..." />
        </View>
      ) : error ? (
        <View style={styles.padded}>
          <ErrorState message={error} onRetry={() => void loadQueue()} />
        </View>
      ) : requests.length === 0 ? (
        <View style={styles.padded}>
          <EmptyState
            title="No Pending Requests"
            description="All institutional verification requests have been reviewed."
          />
        </View>
      ) : (
        <FlatList
          data={requests}
          keyExtractor={(r) => r.uid}
          refreshing={loading}
          onRefresh={() => void loadQueue()}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={styles.topRow}>
                <Text style={styles.name}>{item.fullName}</Text>
                <BadgePill label={item.requestedRole.toUpperCase()} tone="navy" />
              </View>
              <Text style={styles.meta}>
                {item.branchCode} • {item.departmentId} • {item.batchId}
              </Text>
              <Text style={styles.meta}>{item.institutionalEmail}</Text>
              <View style={styles.btnRow}>
                <View style={styles.flex}>
                  <PrimaryButton
                    label="Approve"
                    variant="emerald"
                    loading={busyUid === item.uid}
                    onPress={() => void handleApprove(item)}
                  />
                </View>
                <View style={styles.flex}>
                  <SecondaryButton
                    label="Reject"
                    disabled={busyUid === item.uid}
                    onPress={() => void handleReject(item)}
                  />
                </View>
              </View>
            </View>
          )}
        />
      )}
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  padded: { padding: 16 },
  list: { padding: 16, gap: 12 },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    gap: 8,
  },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  name: { fontSize: 15, fontWeight: '800', color: COLORS.text },
  meta: { fontSize: 12, color: COLORS.textMuted },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
});
