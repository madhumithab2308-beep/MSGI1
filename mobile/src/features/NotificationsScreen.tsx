import React, { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { NotificationItem } from '@shared/types';
import { Bell, CheckCheck } from 'lucide-react-native';
import { COLORS } from '../constants/theme';
import { useAuth } from '../contexts/AuthContext';
import { mobileDashboardRepository } from '../repositories/dashboardRepository';
import {
  AppHeader,
  EmptyState,
  ErrorState,
  LoadingState,
  ScreenContainer,
} from '../components/ui';

export const NotificationsScreen: React.FC = () => {
  const { identity } = useAuth();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!identity) return;
    setLoading(true);
    setError(null);
    try {
      const list = await mobileDashboardRepository.listNotifications(identity.uid);
      setItems(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load notifications.');
    } finally {
      setLoading(false);
    }
  }, [identity]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleMarkRead = async (id: string) => {
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, unread: false } : n)));
    await mobileDashboardRepository.markNotificationRead(id).catch(() => undefined);
  };

  const handleClearAll = async () => {
    if (!identity) return;
    try {
      await mobileDashboardRepository.markAllNotificationsRead(identity.uid);
      setItems((prev) => prev.map((n) => ({ ...n, unread: false })));
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Unable to clear notifications.');
    }
  };

  const unreadCount = items.filter((i) => i.unread).length;

  return (
    <ScreenContainer>
      <AppHeader
        title="Notifications"
        subtitle={unreadCount > 0 ? `${unreadCount} unread alert(s)` : 'All caught up'}
        rightElement={
          unreadCount > 0 ? (
            <Pressable onPress={() => void handleClearAll()} style={styles.clearBtn}>
              <CheckCheck size={16} color={COLORS.gold} />
              <Text style={styles.clearText}>Mark All</Text>
            </Pressable>
          ) : undefined
        }
      />

      {loading ? (
        <View style={styles.padded}>
          <LoadingState label="Loading notifications..." />
        </View>
      ) : error ? (
        <View style={styles.padded}>
          <ErrorState message={error} onRetry={() => void load()} />
        </View>
      ) : items.length === 0 ? (
        <View style={styles.padded}>
          <EmptyState
            title="No Notifications Yet"
            description="Alerts for connection requests, career applications, and status updates appear here."
          />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          onRefresh={() => void load()}
          refreshing={loading}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => void handleMarkRead(item.id)}
              style={[styles.card, item.unread && styles.cardUnread]}
            >
              <View style={styles.row}>
                <Bell size={16} color={item.unread ? COLORS.navy : COLORS.textMuted} />
                <Text style={styles.title} numberOfLines={2}>
                  {item.title}
                </Text>
              </View>
              {item.message ? <Text style={styles.message}>{item.message}</Text> : null}
              <Text style={styles.time}>{item.time}</Text>
            </Pressable>
          )}
        />
      )}
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  padded: { padding: 16 },
  clearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  clearText: { color: COLORS.white, fontSize: 12, fontWeight: '700' },
  list: { padding: 14, gap: 10, paddingBottom: 28 },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    gap: 6,
  },
  cardUnread: { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontSize: 14, fontWeight: '800', color: COLORS.text },
  message: { fontSize: 13, color: COLORS.textMuted, lineHeight: 18 },
  time: { fontSize: 11, color: COLORS.textMuted },
});
