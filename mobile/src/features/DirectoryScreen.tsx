import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  FlatList,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { MsgiBranchCode } from '@shared/types';
import { DirectoryCursor, DirectoryMemberCard } from '@shared/types/directory';
import { sanitizeHttpsUrl } from '@shared/utils/urlSanitizer';
import { X, ExternalLink } from 'lucide-react-native';
import { COLORS } from '../constants/theme';
import { useAuth } from '../contexts/AuthContext';
import { mobileDirectoryRepository } from '../repositories/directoryRepository';
import {
  AppHeader,
  BadgePill,
  EmptyState,
  ErrorState,
  FilterChips,
  LoadingState,
  PrimaryButton,
  ProfileAvatar,
  ScreenContainer,
  SearchBar,
  SecondaryButton,
} from '../components/ui';

export const DirectoryScreen: React.FC = () => {
  const { identity } = useAuth();
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [audience, setAudience] = useState<'all' | 'alumni' | 'students'>('all');
  const [branch, setBranch] = useState<MsgiBranchCode | 'All'>('All');

  const [members, setMembers] = useState<DirectoryMemberCard[]>([]);
  const [cursor, setCursor] = useState<DirectoryCursor>({});
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<DirectoryMemberCard | null>(null);
  const [connecting, setConnecting] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const loadFirst = useCallback(async () => {
    if (!identity) return;
    setLoading(true);
    setError(null);
    try {
      const page = await mobileDirectoryRepository.queryDirectoryPage(identity.uid, {
        audience,
        branchCode: branch,
        search: debouncedSearch || undefined,
      });
      setMembers(page.items.filter((m) => m.uid !== identity.uid));
      setCursor(page.nextCursor);
      setHasMore(page.hasMore);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load directory.');
    } finally {
      setLoading(false);
    }
  }, [audience, branch, debouncedSearch, identity]);

  useEffect(() => {
    void loadFirst();
  }, [loadFirst]);

  const loadMore = async () => {
    if (!identity || !hasMore || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await mobileDirectoryRepository.queryDirectoryPage(
        identity.uid,
        { audience, branchCode: branch, search: debouncedSearch || undefined },
        12,
        cursor
      );
      setMembers((prev) => {
        const seen = new Set(prev.map((m) => `${m.memberType}:${m.uid}`));
        return [...prev, ...page.items.filter((m) => m.uid !== identity.uid && !seen.has(`${m.memberType}:${m.uid}`))];
      });
      setCursor(page.nextCursor);
      setHasMore(page.hasMore);
    } catch (err) {
      Alert.alert('Load More Error', err instanceof Error ? err.message : 'Unable to paginate.');
    } finally {
      setLoadingMore(false);
    }
  };

  const handleConnect = async (member: DirectoryMemberCard) => {
    setConnecting(true);
    try {
      await mobileDirectoryRepository.sendConnectionRequest(
        member.uid,
        `Hi ${member.displayName}, would love to connect on MSGI One!`
      );
      Alert.alert('Request Sent', `Connection request sent to ${member.displayName}.`);
      setSelected(null);
    } catch (err) {
      Alert.alert('Connection Failed', err instanceof Error ? err.message : 'Unable to send request.');
    } finally {
      setConnecting(false);
    }
  };

  const renderItem = ({ item }: { item: DirectoryMemberCard }) => (
    <Pressable onPress={() => setSelected(item)} style={styles.card}>
      <View style={styles.cardTop}>
        <ProfileAvatar uri={item.avatarUrl} name={item.displayName} size={46} />
        <View style={styles.cardInfo}>
          <Text style={styles.name} numberOfLines={1}>
            {item.displayName}
          </Text>
          <Text style={styles.role} numberOfLines={1}>
            {item.currentRole} • {item.company}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {item.branchCode} • {item.departmentId} • Batch {item.graduationYear}
          </Text>
        </View>
        <BadgePill
          label={item.memberType === 'alumni' ? 'Alumni' : 'Student'}
          tone={item.memberType === 'alumni' ? 'navy' : 'gold'}
        />
      </View>
      {item.skills.length > 0 ? (
        <View style={styles.skillsRow}>
          {item.skills.slice(0, 4).map((s) => (
            <View key={s} style={styles.skillTag}>
              <Text style={styles.skillText}>{s}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </Pressable>
  );

  return (
    <ScreenContainer>
      <AppHeader title="Alumni Directory" subtitle="Verified MSGI members across all 5 branches" />
      <View style={styles.filterSection}>
        <SearchBar
          value={search}
          onChangeText={setSearch}
          placeholder="Search name, company, role, skill..."
        />
        <FilterChips
          options={[
            { id: 'all', label: 'All Members' },
            { id: 'alumni', label: 'Alumni' },
            { id: 'students', label: 'Students' },
          ]}
          selectedId={audience}
          onSelect={(id) => setAudience(id as 'all' | 'alumni' | 'students')}
        />
        <FilterChips
          options={[
            { id: 'All', label: 'All Branches' },
            { id: 'MSEC', label: 'MSEC' },
            { id: 'MSSM', label: 'MSSM' },
            { id: 'MCW', label: 'MCW' },
            { id: 'IIET', label: 'IIET' },
            { id: 'NEST', label: 'NEST' },
          ]}
          selectedId={branch}
          onSelect={(id) => setBranch(id as MsgiBranchCode | 'All')}
        />
      </View>

      {loading ? (
        <View style={styles.padded}>
          <LoadingState label="Searching MSGI directory..." />
        </View>
      ) : error ? (
        <View style={styles.padded}>
          <ErrorState message={error} onRetry={() => void loadFirst()} />
        </View>
      ) : members.length === 0 ? (
        <View style={styles.padded}>
          <EmptyState
            title="No Matching Members"
            description="Try clearing your search term or switching branch filters."
            actionLabel="Reset Filters"
            onAction={() => {
              setSearch('');
              setAudience('all');
              setBranch('All');
            }}
          />
        </View>
      ) : (
        <FlatList
          data={members}
          keyExtractor={(item) => `${item.memberType}:${item.uid}`}
          renderItem={renderItem}
          contentContainerStyle={styles.listContent}
          onRefresh={() => void loadFirst()}
          refreshing={loading}
          ListFooterComponent={
            hasMore ? (
              <View style={styles.footer}>
                <SecondaryButton
                  label={loadingMore ? 'Loading...' : 'Load More Members'}
                  onPress={() => void loadMore()}
                  disabled={loadingMore}
                />
              </View>
            ) : undefined
          }
        />
      )}

      <Modal visible={Boolean(selected)} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Member Profile</Text>
              <Pressable onPress={() => setSelected(null)} style={styles.closeBtn}>
                <X size={20} color={COLORS.text} />
              </Pressable>
            </View>
            {selected ? (
              <ScrollView contentContainerStyle={styles.modalBody}>
                <View style={styles.modalTop}>
                  <ProfileAvatar uri={selected.avatarUrl} name={selected.displayName} size={64} />
                  <View style={styles.cardInfo}>
                    <Text style={styles.modalName}>{selected.displayName}</Text>
                    <Text style={styles.role}>
                      {selected.currentRole} • {selected.company}
                    </Text>
                    <Text style={styles.meta}>
                      {selected.branchName} ({selected.departmentId} &apos;{String(selected.graduationYear).slice(2)})
                    </Text>
                  </View>
                </View>

                {selected.bio ? <Text style={styles.bioText}>{selected.bio}</Text> : null}

                {selected.skills.length > 0 ? (
                  <View style={styles.skillsRow}>
                    {selected.skills.map((s) => (
                      <View key={s} style={styles.skillTag}>
                        <Text style={styles.skillText}>{s}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}

                {sanitizeHttpsUrl(selected.linkedinUrl) ? (
                  <Pressable
                    onPress={() => void Linking.openURL(sanitizeHttpsUrl(selected.linkedinUrl)!)}
                    style={styles.linkRow}
                  >
                    <ExternalLink size={15} color={COLORS.royal} />
                    <Text style={styles.linkText}>Open LinkedIn Profile</Text>
                  </Pressable>
                ) : null}

                <PrimaryButton
                  label="Send Connection Request"
                  loading={connecting}
                  onPress={() => void handleConnect(selected)}
                />
              </ScrollView>
            ) : null}
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  filterSection: { padding: 14, paddingBottom: 6, gap: 6 },
  padded: { padding: 16 },
  listContent: { padding: 14, gap: 10, paddingBottom: 28 },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    gap: 10,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cardInfo: { flex: 1, gap: 2 },
  name: { fontSize: 15, fontWeight: '800', color: COLORS.text },
  role: { fontSize: 12, fontWeight: '600', color: COLORS.royal },
  meta: { fontSize: 11, color: COLORS.textMuted },
  skillsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  skillTag: {
    backgroundColor: COLORS.surface,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  skillText: { fontSize: 11, fontWeight: '600', color: COLORS.text },
  footer: { paddingTop: 8 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.55)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: COLORS.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '85%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 18,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  modalTitle: { fontSize: 16, fontWeight: '800', color: COLORS.text },
  closeBtn: { padding: 4 },
  modalBody: { padding: 18, gap: 14 },
  modalTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  modalName: { fontSize: 18, fontWeight: '800', color: COLORS.text },
  bioText: { fontSize: 13, color: COLORS.text, lineHeight: 20 },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  linkText: { fontSize: 13, fontWeight: '700', color: COLORS.royal },
});
