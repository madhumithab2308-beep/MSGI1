import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { MsgiBranchCode } from '@shared/types';
import {
  DirectoryCursor,
  DirectoryFilterMode,
  DirectoryFilters,
  DirectoryMemberCard,
  DirectorySortBy,
} from '@shared/types/directory';
import { countActiveDirectoryFilters, sortDirectoryMembers } from '@shared/utils/directoryFiltering';
import { sanitizeHttpsUrl } from '@shared/utils/urlSanitizer';
import { X, ExternalLink, SlidersHorizontal, RotateCcw } from 'lucide-react-native';
import { COLORS } from '../constants/theme';
import { useAuth } from '../contexts/AuthContext';
import { mobileDirectoryRepository } from '../repositories/directoryRepository';
import { MSGI_DEPARTMENTS } from '../services/authService';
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
  const [audience, setAudience] = useState<'all' | 'alumni' | 'students'>('all');
  const [branch, setBranch] = useState<MsgiBranchCode | 'All'>('All');
  const [departmentId, setDepartmentId] = useState<string>('All');
  const [batchYearInput, setBatchYearInput] = useState('');
  const [companyInput, setCompanyInput] = useState('');
  const [designationInput, setDesignationInput] = useState('');
  const [industryInput, setIndustryInput] = useState('');
  const [locationInput, setLocationInput] = useState('');
  const [skillInput, setSkillInput] = useState('');
  const [onlyMentors, setOnlyMentors] = useState(false);
  const [higherStudies, setHigherStudies] = useState(false);
  const [entrepreneur, setEntrepreneur] = useState(false);
  const [filterMode, setFilterMode] = useState<DirectoryFilterMode>('AND');
  const [sortBy, setSortBy] = useState<DirectorySortBy>('name_asc');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);

  const [debouncedText, setDebouncedText] = useState({
    search: '',
    batchYear: '',
    company: '',
    designation: '',
    industry: '',
    location: '',
    skill: '',
  });

  const [members, setMembers] = useState<DirectoryMemberCard[]>([]);
  const [cursor, setCursor] = useState<DirectoryCursor>({});
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<DirectoryMemberCard | null>(null);
  const [connecting, setConnecting] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedText({
        search: search.trim(),
        batchYear: batchYearInput.trim(),
        company: companyInput.trim(),
        designation: designationInput.trim(),
        industry: industryInput.trim(),
        location: locationInput.trim(),
        skill: skillInput.trim(),
      });
    }, 300);
    return () => clearTimeout(t);
  }, [
    search,
    batchYearInput,
    companyInput,
    designationInput,
    industryInput,
    locationInput,
    skillInput,
  ]);

  const activeFilters: DirectoryFilters = useMemo(() => {
    const parsedYear = /^\d{4}$/.test(debouncedText.batchYear)
      ? Number(debouncedText.batchYear)
      : 'All';
    return {
      audience,
      filterMode,
      sortBy,
      search: debouncedText.search || undefined,
      branchCode: branch,
      departmentId,
      graduationYear: parsedYear,
      company: debouncedText.company || undefined,
      designation: debouncedText.designation || undefined,
      industry: debouncedText.industry || undefined,
      location: debouncedText.location || undefined,
      skill: debouncedText.skill || undefined,
      onlyMentors,
      higherStudies,
      entrepreneur,
    };
  }, [
    audience,
    filterMode,
    sortBy,
    debouncedText,
    branch,
    departmentId,
    onlyMentors,
    higherStudies,
    entrepreneur,
  ]);

  const activeFilterCount = useMemo(
    () => countActiveDirectoryFilters(activeFilters),
    [activeFilters]
  );

  const resetAllFilters = useCallback(() => {
    setSearch('');
    setAudience('all');
    setBranch('All');
    setDepartmentId('All');
    setBatchYearInput('');
    setCompanyInput('');
    setDesignationInput('');
    setIndustryInput('');
    setLocationInput('');
    setSkillInput('');
    setOnlyMentors(false);
    setHigherStudies(false);
    setEntrepreneur(false);
    setFilterMode('AND');
    setSortBy('name_asc');
    setDebouncedText({
      search: '',
      batchYear: '',
      company: '',
      designation: '',
      industry: '',
      location: '',
      skill: '',
    });
  }, []);

  const loadFirst = useCallback(async () => {
    if (!identity) return;
    setLoading(true);
    setError(null);
    try {
      const page = await mobileDirectoryRepository.queryDirectoryPage(identity.uid, activeFilters);
      setMembers(page.items.filter((m) => m.uid !== identity.uid));
      setCursor(page.nextCursor);
      setHasMore(page.hasMore);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load directory.');
    } finally {
      setLoading(false);
    }
  }, [activeFilters, identity]);

  useEffect(() => {
    void loadFirst();
  }, [loadFirst]);

  const loadMore = async () => {
    if (!identity || !hasMore || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await mobileDirectoryRepository.queryDirectoryPage(
        identity.uid,
        activeFilters,
        12,
        cursor
      );
      setMembers((prev) => {
        const seen = new Set(prev.map((m) => `${m.memberType}:${m.uid}`));
        const merged = [
          ...prev,
          ...page.items.filter((m) => m.uid !== identity.uid && !seen.has(`${m.memberType}:${m.uid}`)),
        ];
        return sortDirectoryMembers(merged, activeFilters.sortBy ?? 'name_asc');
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
          placeholder="Search name, company, role, location, skill..."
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

        <View style={styles.controlBar}>
          <Pressable
            onPress={() => setShowAdvancedFilters((v) => !v)}
            style={[styles.controlBtn, showAdvancedFilters && styles.controlBtnActive]}
          >
            <SlidersHorizontal
              size={14}
              color={showAdvancedFilters ? COLORS.white : COLORS.royal}
            />
            <Text style={[styles.controlBtnText, showAdvancedFilters && styles.controlBtnTextActive]}>
              Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setFilterMode((m) => (m === 'AND' ? 'OR' : 'AND'))}
            style={styles.modePill}
          >
            <Text style={styles.modePillText}>
              {filterMode === 'AND' ? 'Match ALL (AND)' : 'Match ANY (OR)'}
            </Text>
          </Pressable>

          <Pressable
            onPress={() =>
              setSortBy((s) =>
                s === 'name_asc'
                  ? 'name_desc'
                  : s === 'name_desc'
                    ? 'year_desc'
                    : s === 'year_desc'
                      ? 'year_asc'
                      : 'name_asc'
              )
            }
            style={styles.modePill}
          >
            <Text style={styles.modePillText}>
              Sort:{' '}
              {sortBy === 'name_asc'
                ? 'A–Z'
                : sortBy === 'name_desc'
                  ? 'Z–A'
                  : sortBy === 'year_desc'
                    ? 'Newest'
                    : 'Oldest'}
            </Text>
          </Pressable>

          {activeFilterCount > 0 || sortBy !== 'name_asc' ? (
            <Pressable onPress={resetAllFilters} style={styles.resetPill}>
              <RotateCcw size={13} color={COLORS.danger} />
              <Text style={styles.resetPillText}>Reset</Text>
            </Pressable>
          ) : null}
        </View>

        {showAdvancedFilters ? (
          <ScrollView style={styles.advancedBox} contentContainerStyle={styles.advancedContent}>
            <Text style={styles.advLabel}>Department</Text>
            <FilterChips
              options={[
                { id: 'All', label: 'All Depts' },
                ...MSGI_DEPARTMENTS.map((d) => ({ id: d, label: d })),
              ]}
              selectedId={departmentId}
              onSelect={setDepartmentId}
            />

            <View style={styles.advGrid}>
              <View style={styles.advField}>
                <Text style={styles.advLabel}>Batch / Year</Text>
                <TextInput
                  value={batchYearInput}
                  onChangeText={setBatchYearInput}
                  placeholder="e.g. 2022"
                  placeholderTextColor={COLORS.textMuted}
                  keyboardType="number-pad"
                  maxLength={4}
                  style={styles.advInput}
                />
              </View>
              <View style={styles.advField}>
                <Text style={styles.advLabel}>Location</Text>
                <TextInput
                  value={locationInput}
                  onChangeText={setLocationInput}
                  placeholder="City / Country"
                  placeholderTextColor={COLORS.textMuted}
                  style={styles.advInput}
                />
              </View>
            </View>

            <View style={styles.advGrid}>
              <View style={styles.advField}>
                <Text style={styles.advLabel}>Company</Text>
                <TextInput
                  value={companyInput}
                  onChangeText={setCompanyInput}
                  placeholder="e.g. Google"
                  placeholderTextColor={COLORS.textMuted}
                  style={styles.advInput}
                />
              </View>
              <View style={styles.advField}>
                <Text style={styles.advLabel}>Designation</Text>
                <TextInput
                  value={designationInput}
                  onChangeText={setDesignationInput}
                  placeholder="e.g. Engineer"
                  placeholderTextColor={COLORS.textMuted}
                  style={styles.advInput}
                />
              </View>
            </View>

            <View style={styles.advGrid}>
              <View style={styles.advField}>
                <Text style={styles.advLabel}>Industry / Domain</Text>
                <TextInput
                  value={industryInput}
                  onChangeText={setIndustryInput}
                  placeholder="e.g. FinTech"
                  placeholderTextColor={COLORS.textMuted}
                  style={styles.advInput}
                />
              </View>
              <View style={styles.advField}>
                <Text style={styles.advLabel}>Skills</Text>
                <TextInput
                  value={skillInput}
                  onChangeText={setSkillInput}
                  placeholder="e.g. React, Python"
                  placeholderTextColor={COLORS.textMuted}
                  style={styles.advInput}
                />
              </View>
            </View>

            <Text style={styles.advLabel}>Career Path & Mentorship</Text>
            <View style={styles.toggleRow}>
              <Pressable
                onPress={() => setOnlyMentors((v) => !v)}
                style={[styles.toggleChip, onlyMentors && styles.toggleChipActive]}
              >
                <Text style={[styles.toggleChipText, onlyMentors && styles.toggleChipTextActive]}>
                  Mentors Available
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setHigherStudies((v) => !v)}
                style={[styles.toggleChip, higherStudies && styles.toggleChipActive]}
              >
                <Text style={[styles.toggleChipText, higherStudies && styles.toggleChipTextActive]}>
                  Higher Studies
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setEntrepreneur((v) => !v)}
                style={[styles.toggleChip, entrepreneur && styles.toggleChipActive]}
              >
                <Text style={[styles.toggleChipText, entrepreneur && styles.toggleChipTextActive]}>
                  Entrepreneur / Founder
                </Text>
              </Pressable>
            </View>
            <Text style={styles.heuristicHint}>
              Higher Studies &amp; Entrepreneur filters match profile keywords.
            </Text>
          </ScrollView>
        ) : null}

        {!loading && !error ? (
          <Text style={styles.summaryText}>
            Showing {members.length} member{members.length === 1 ? '' : 's'}
            {activeFilterCount > 0
              ? ` • ${activeFilterCount} filter${activeFilterCount === 1 ? '' : 's'} (${filterMode})`
              : ''}
            {hasMore ? ' • Partial scan (load more to continue)' : ''}
          </Text>
        ) : null}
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
          {hasMore ? (
            <View style={styles.incompleteCard}>
              <EmptyState
                title="No Matches in Scanned Batch"
                description="Scanned the first batch of profiles without a match. More profiles remain unsearched."
                actionLabel={loadingMore ? 'Scanning Next Batch...' : 'Load Next Batch'}
                onAction={() => {
                  if (!loadingMore) void loadMore();
                }}
              />
              <SecondaryButton label="Reset All Filters" onPress={resetAllFilters} />
            </View>
          ) : (
            <EmptyState
              title="No Matching Members"
              description="Try switching AND/OR mode or clearing your active filters."
              actionLabel="Reset All Filters"
              onAction={resetAllFilters}
            />
          )}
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
  controlBar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  controlBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderColor: COLORS.royal,
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: COLORS.white,
  },
  controlBtnActive: { backgroundColor: COLORS.royal },
  controlBtnText: { fontSize: 12, fontWeight: '700', color: COLORS.royal },
  controlBtnTextActive: { color: COLORS.white },
  modePill: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: COLORS.surface,
  },
  modePillText: { fontSize: 11, fontWeight: '700', color: COLORS.text },
  resetPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 16,
    paddingHorizontal: 9,
    paddingVertical: 5,
    backgroundColor: '#FEF2F2',
  },
  resetPillText: { fontSize: 11, fontWeight: '700', color: COLORS.danger },
  advancedBox: {
    maxHeight: 240,
    backgroundColor: COLORS.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  advancedContent: { padding: 10, gap: 8 },
  advLabel: { fontSize: 11, fontWeight: '700', color: COLORS.textMuted },
  advGrid: { flexDirection: 'row', gap: 8 },
  advField: { flex: 1, gap: 3 },
  advInput: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 12,
    color: COLORS.text,
    backgroundColor: COLORS.surface,
  },
  toggleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  toggleChip: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: COLORS.surface,
  },
  toggleChipActive: { backgroundColor: COLORS.navy, borderColor: COLORS.navy },
  toggleChipText: { fontSize: 11, fontWeight: '700', color: COLORS.text },
  toggleChipTextActive: { color: COLORS.white },
  heuristicHint: { fontSize: 10, color: COLORS.textMuted, fontStyle: 'italic' },
  summaryText: { fontSize: 11, fontWeight: '600', color: COLORS.textMuted, paddingTop: 2 },
  padded: { padding: 16 },
  incompleteCard: { gap: 10 },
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
