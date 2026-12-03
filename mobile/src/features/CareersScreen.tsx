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
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import {
  CareerApplicationDocument,
  CareerApplicationStatus,
  CareerApplicationStatusHistoryEntry,
  CareerEmploymentType,
  CareerExperienceLevel,
  CareerJobDocument,
  CareerSavedJobDocument,
  CareerWorkMode,
} from '@shared/types/careers';
import { sanitizeHttpsUrl } from '@shared/utils/urlSanitizer';
import { Bookmark, Briefcase, FileText, PlusCircle, X } from 'lucide-react-native';
import { COLORS } from '../constants/theme';
import { useAuth } from '../contexts/AuthContext';
import { mobileCareerRepository } from '../repositories/careerRepository';
import {
  AppHeader,
  AppTextInput,
  BadgePill,
  EmptyState,
  ErrorState,
  FilterChips,
  LoadingState,
  PrimaryButton,
  ScreenContainer,
  SearchBar,
  SecondaryButton,
} from '../components/ui';

type TabMode = 'discover' | 'saved' | 'applications' | 'manage';

const STATUS_LABELS: Record<CareerApplicationStatus, string> = {
  submitted: 'Submitted',
  under_review: 'Under Review',
  shortlisted: 'Shortlisted',
  interview: 'Interview',
  rejected: 'Not Selected',
  withdrawn: 'Withdrawn',
  accepted: 'Accepted',
};

const NEXT_EMPLOYER_STATUS: Record<
  CareerApplicationStatus,
  Array<'under_review' | 'shortlisted' | 'interview' | 'rejected' | 'accepted'>
> = {
  submitted: ['under_review', 'shortlisted', 'interview', 'rejected', 'accepted'],
  under_review: ['shortlisted', 'interview', 'rejected', 'accepted'],
  shortlisted: ['interview', 'rejected', 'accepted'],
  interview: ['rejected', 'accepted'],
  rejected: [],
  withdrawn: [],
  accepted: [],
};

function formatDate(ms: number | null | undefined): string {
  if (!ms) return '—';
  return new Date(ms).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

async function openResumeInMobile(applicationId: string) {
  const access = await mobileCareerRepository.getResumeAccess(applicationId);
  if (access.mode === 'signed_url' && access.signedUrl) {
    await Linking.openURL(access.signedUrl);
    return;
  }
  if (access.mode === 'inline_base64' && access.base64Data) {
    const fileUri = `${FileSystem.cacheDirectory ?? ''}${access.fileName || 'resume.pdf'}`;
    await FileSystem.writeAsStringAsync(fileUri, access.base64Data, {
      encoding: FileSystem.EncodingType.Base64,
    });
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(fileUri, { mimeType: 'application/pdf' });
    } else {
      Alert.alert('Resume Downloaded', `Saved to ${fileUri}`);
    }
    return;
  }
  throw new Error('Resume file is unavailable.');
}

export const CareersScreen: React.FC = () => {
  const { identity } = useAuth();
  const canPublish = identity?.userRole === 'alumni' || identity?.userRole === 'admin';
  const canApply = identity?.userRole === 'student' || identity?.userRole === 'alumni';

  const [tab, setTab] = useState<TabMode>('discover');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [empFilter, setEmpFilter] = useState<CareerEmploymentType | 'All'>('All');
  const [modeFilter, setModeFilter] = useState<CareerWorkMode | 'All'>('All');

  const [jobs, setJobs] = useState<CareerJobDocument[]>([]);
  const [jobsCursor, setJobsCursor] = useState<string | null>(null);
  const [hasMoreJobs, setHasMoreJobs] = useState(false);
  const [loadingJobs, setLoadingJobs] = useState(true);
  const [jobsError, setJobsError] = useState<string | null>(null);

  const [saved, setSaved] = useState<CareerSavedJobDocument[]>([]);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());

  const [myApps, setMyApps] = useState<CareerApplicationDocument[]>([]);
  const [loadingApps, setLoadingApps] = useState(false);

  const [myJobs, setMyJobs] = useState<CareerJobDocument[]>([]);
  const [loadingMyJobs, setLoadingMyJobs] = useState(false);

  const [detailJob, setDetailJob] = useState<CareerJobDocument | null>(null);
  const [applyJob, setApplyJob] = useState<CareerJobDocument | null>(null);
  const [coverLetter, setCoverLetter] = useState('');
  const [pickedResume, setPickedResume] = useState<{ uri: string; name: string } | null>(null);
  const [submittingApp, setSubmittingApp] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newCompany, setNewCompany] = useState('');
  const [newLocation, setNewLocation] = useState('Chennai, India');
  const [newDesc, setNewDesc] = useState('');
  const [newSkills, setNewSkills] = useState('TypeScript, React');
  const [newResp, setNewResp] = useState('Build and maintain production software');
  const [newQual, setNewQual] = useState('B.E. / B.Tech or equivalent degree');
  const [newEmpType, setNewEmpType] = useState<CareerEmploymentType>('full_time');
  const [newExpLevel, setNewExpLevel] = useState<CareerExperienceLevel>('entry_level');
  const [newWorkMode, setNewWorkMode] = useState<CareerWorkMode>('hybrid');
  const [creatingJob, setCreatingJob] = useState(false);

  const [applicantsModalJob, setApplicantsModalJob] = useState<CareerJobDocument | null>(null);
  const [applicants, setApplicants] = useState<CareerApplicationDocument[]>([]);
  const [loadingApplicants, setLoadingApplicants] = useState(false);

  const [appDetail, setAppDetail] = useState<{
    app: CareerApplicationDocument;
    mode: 'applicant' | 'publisher';
  } | null>(null);
  const [appHistory, setAppHistory] = useState<CareerApplicationStatusHistoryEntry[]>([]);
  const [feedbackInput, setFeedbackInput] = useState('');
  const [internalNotesInput, setInternalNotesInput] = useState('');
  const [busyAppAction, setBusyAppAction] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const loadJobs = useCallback(async () => {
    if (!identity) return;
    setLoadingJobs(true);
    setJobsError(null);
    try {
      const page = await mobileCareerRepository.queryPublishedJobs(identity.uid, {
        search: debouncedSearch || undefined,
        employmentType: empFilter,
        workMode: modeFilter,
      });
      setJobs(page.items);
      setJobsCursor(page.nextCursor);
      setHasMoreJobs(page.hasMore);
    } catch (err) {
      setJobsError(err instanceof Error ? err.message : 'Unable to load career listings.');
    } finally {
      setLoadingJobs(false);
    }
  }, [debouncedSearch, empFilter, identity, modeFilter]);

  const loadSaved = useCallback(async () => {
    if (!identity) return;
    try {
      const list = await mobileCareerRepository.listSavedJobs(identity.uid);
      setSaved(list);
      setSavedIds(new Set(list.map((s) => s.jobId)));
    } catch {
      // ignore
    }
  }, [identity]);

  const loadMyApplications = useCallback(async () => {
    if (!identity) return;
    setLoadingApps(true);
    try {
      const page = await mobileCareerRepository.listMyApplications(identity.uid);
      setMyApps(page.items);
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Unable to load applications.');
    } finally {
      setLoadingApps(false);
    }
  }, [identity]);

  const loadMyJobs = useCallback(async () => {
    if (!identity || !canPublish) return;
    setLoadingMyJobs(true);
    try {
      const page = await mobileCareerRepository.queryMyPublishedJobs(identity.uid);
      setMyJobs(page.items);
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Unable to load your jobs.');
    } finally {
      setLoadingMyJobs(false);
    }
  }, [canPublish, identity]);

  useEffect(() => {
    void loadJobs();
    void loadSaved();
  }, [loadJobs, loadSaved]);

  useEffect(() => {
    if (tab === 'applications') void loadMyApplications();
    if (tab === 'manage') void loadMyJobs();
  }, [loadMyApplications, loadMyJobs, tab]);

  if (!identity) return null;

  const toggleSave = async (job: CareerJobDocument) => {
    try {
      if (savedIds.has(job.jobId)) {
        await mobileCareerRepository.unsaveJob(identity.uid, job.jobId);
      } else {
        await mobileCareerRepository.saveJob(identity.uid, job);
      }
      await loadSaved();
    } catch (err) {
      Alert.alert('Bookmark Error', err instanceof Error ? err.message : 'Unable to update saved job.');
    }
  };

  const handlePickPdf = async () => {
    const res = await DocumentPicker.getDocumentAsync({
      type: 'application/pdf',
      copyToCacheDirectory: true,
    });
    if (res.canceled || !res.assets[0]) return;
    const asset = res.assets[0];
    setPickedResume({ uri: asset.uri, name: asset.name || 'resume.pdf' });
  };

  const handleSubmitApplication = async () => {
    if (!applyJob) return;
    if (applyJob.requireResume && !pickedResume) {
      Alert.alert('Resume Required', 'Please select a PDF resume before submitting.');
      return;
    }
    setSubmittingApp(true);
    try {
      let resumePath = '';
      if (pickedResume) {
        resumePath = await mobileCareerRepository.uploadPrivateResumeFromUri(
          identity.uid,
          pickedResume.uri
        );
      }
      await mobileCareerRepository.submitApplication(identity.uid, {
        jobId: applyJob.jobId,
        resumeStoragePath: resumePath,
        coverLetter: coverLetter.trim(),
        screeningAnswers: [],
      });
      Alert.alert('Application Submitted', `Applied to ${applyJob.title} successfully.`);
      setApplyJob(null);
      setPickedResume(null);
      setCoverLetter('');
      void loadMyApplications();
      void loadJobs();
    } catch (err) {
      Alert.alert('Application Failed', err instanceof Error ? err.message : 'Unable to apply.');
    } finally {
      setSubmittingApp(false);
    }
  };

  const handleCreateJob = async () => {
    setCreatingJob(true);
    try {
      await mobileCareerRepository.createJob({
        title: newTitle.trim(),
        companyName: newCompany.trim(),
        description: newDesc.trim(),
        responsibilities: newResp.split('\n').map((s) => s.trim()).filter(Boolean),
        qualifications: newQual.split('\n').map((s) => s.trim()).filter(Boolean),
        requiredSkills: newSkills.split(',').map((s) => s.trim()).filter(Boolean),
        preferredSkills: [],
        employmentType: newEmpType,
        experienceLevel: newExpLevel,
        experienceMin: 0,
        experienceMax: 3,
        workMode: newWorkMode,
        location: newLocation.trim(),
        salaryRange: '',
        applicationDeadlineMs: Date.now() + 30 * 24 * 60 * 60 * 1000,
        applicationMethod: 'msgi_apply',
        requireResume: true,
        publishImmediately: true,
      });
      Alert.alert('Job Published', 'Your career listing is now live.');
      setCreateOpen(false);
      setNewTitle('');
      setNewCompany('');
      setNewDesc('');
      void loadMyJobs();
      void loadJobs();
    } catch (err) {
      Alert.alert('Publish Failed', err instanceof Error ? err.message : 'Check required fields.');
    } finally {
      setCreatingJob(false);
    }
  };

  const openApplicants = async (job: CareerJobDocument) => {
    setApplicantsModalJob(job);
    setLoadingApplicants(true);
    try {
      const page = await mobileCareerRepository.listJobApplicants(identity.uid, job.jobId);
      setApplicants(page.items);
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Unable to load applicants.');
    } finally {
      setLoadingApplicants(false);
    }
  };

  const openApplicationDetail = async (
    app: CareerApplicationDocument,
    mode: 'applicant' | 'publisher'
  ) => {
    setAppDetail({ app, mode });
    setFeedbackInput(app.employerFeedback || '');
    setInternalNotesInput('');
    try {
      const [hist, priv] = await Promise.all([
        mobileCareerRepository.getApplicationStatusHistory(app.applicationId),
        mode === 'publisher'
          ? mobileCareerRepository.getApplicationPrivateReview(app.applicationId)
          : Promise.resolve(null),
      ]);
      setAppHistory(hist);
      setInternalNotesInput(priv?.internalNotes ?? '');
    } catch {
      setAppHistory([]);
    }
  };

  const handleEmployerTransition = async (
    nextStatus: 'under_review' | 'shortlisted' | 'interview' | 'rejected' | 'accepted'
  ) => {
    if (!appDetail) return;
    setBusyAppAction(true);
    try {
      await mobileCareerRepository.updateApplicationStatus({
        applicationId: appDetail.app.applicationId,
        targetStatus: nextStatus,
        employerFeedback: feedbackInput.trim(),
        internalNotes: internalNotesInput.trim(),
      });
      Alert.alert('Updated', `Application moved to ${STATUS_LABELS[nextStatus]}.`);
      setAppDetail(null);
      if (applicantsModalJob) void openApplicants(applicantsModalJob);
    } catch (err) {
      Alert.alert('Update Failed', err instanceof Error ? err.message : 'Unable to update status.');
    } finally {
      setBusyAppAction(false);
    }
  };

  return (
    <ScreenContainer>
      <AppHeader
        title="MSGI Careers"
        subtitle="Full-time, part-time & contract opportunities"
        rightElement={
          canPublish ? (
            <Pressable onPress={() => setCreateOpen(true)} style={styles.postBtn}>
              <PlusCircle size={16} color={COLORS.gold} />
              <Text style={styles.postBtnText}>Post</Text>
            </Pressable>
          ) : undefined
        }
      />

      <View style={styles.tabWrap}>
        <FilterChips
          options={[
            { id: 'discover', label: 'Discover' },
            { id: 'saved', label: `Saved (${saved.length})` },
            { id: 'applications', label: 'My Applications' },
            ...(canPublish ? [{ id: 'manage', label: 'My Postings' }] : []),
          ]}
          selectedId={tab}
          onSelect={(id) => setTab(id as TabMode)}
        />
      </View>

      {tab === 'discover' ? (
        <View style={styles.flex}>
          <View style={styles.filterBox}>
            <SearchBar
              value={search}
              onChangeText={setSearch}
              placeholder="Search title, company, skill..."
            />
            <FilterChips
              options={[
                { id: 'All', label: 'All Types' },
                { id: 'full_time', label: 'Full-time' },
                { id: 'part_time', label: 'Part-time' },
                { id: 'contract', label: 'Contract' },
              ]}
              selectedId={empFilter}
              onSelect={(id) => setEmpFilter(id as CareerEmploymentType | 'All')}
            />
            <FilterChips
              options={[
                { id: 'All', label: 'All Modes' },
                { id: 'onsite', label: 'On-site' },
                { id: 'remote', label: 'Remote' },
                { id: 'hybrid', label: 'Hybrid' },
              ]}
              selectedId={modeFilter}
              onSelect={(id) => setModeFilter(id as CareerWorkMode | 'All')}
            />
          </View>

          {loadingJobs ? (
            <View style={styles.padded}>
              <LoadingState label="Loading career opportunities..." />
            </View>
          ) : jobsError ? (
            <View style={styles.padded}>
              <ErrorState message={jobsError} onRetry={() => void loadJobs()} />
            </View>
          ) : jobs.length === 0 ? (
            <View style={styles.padded}>
              <EmptyState
                title="No Published Jobs Found"
                description="Verified alumni opportunities will appear here as soon as they are posted."
              />
            </View>
          ) : (
            <FlatList
              data={jobs}
              keyExtractor={(j) => j.jobId}
              refreshing={loadingJobs}
              onRefresh={() => void loadJobs()}
              contentContainerStyle={styles.list}
              renderItem={({ item }) => (
                <Pressable onPress={() => setDetailJob(item)} style={styles.card}>
                  <View style={styles.cardHeader}>
                    <View style={styles.cardTitleWrap}>
                      <Text style={styles.jobTitle}>{item.title}</Text>
                      <Text style={styles.company}>
                        {item.companyName} • {item.location}
                      </Text>
                    </View>
                    <Pressable onPress={() => void toggleSave(item)} style={styles.bookmarkBtn}>
                      <Bookmark
                        size={18}
                        color={savedIds.has(item.jobId) ? COLORS.warning : COLORS.textMuted}
                        fill={savedIds.has(item.jobId) ? COLORS.warning : 'none'}
                      />
                    </Pressable>
                  </View>
                  <View style={styles.badgeRow}>
                    <BadgePill label={item.workMode.toUpperCase()} tone="navy" />
                    <BadgePill label={item.employmentType.replace('_', ' ')} tone="neutral" />
                    <BadgePill label={`Due ${formatDate(item.applicationDeadlineMs)}`} tone="gold" />
                  </View>
                </Pressable>
              )}
              ListFooterComponent={
                hasMoreJobs && jobsCursor ? (
                  <SecondaryButton
                    label="Load More Jobs"
                    onPress={() =>
                      void mobileCareerRepository
                        .queryPublishedJobs(
                          identity.uid,
                          { search: debouncedSearch || undefined, employmentType: empFilter, workMode: modeFilter },
                          12,
                          jobsCursor
                        )
                        .then((p) => {
                          setJobs((prev) => [...prev, ...p.items]);
                          setJobsCursor(p.nextCursor);
                          setHasMoreJobs(p.hasMore);
                        })
                    }
                  />
                ) : undefined
              }
            />
          )}
        </View>
      ) : null}

      {tab === 'saved' ? (
        saved.length === 0 ? (
          <View style={styles.padded}>
            <EmptyState
              title="No Saved Jobs"
              description="Bookmark roles from Discover to revisit them here."
              actionLabel="Browse Jobs"
              onAction={() => setTab('discover')}
            />
          </View>
        ) : (
          <FlatList
            data={saved}
            keyExtractor={(s) => s.savedId}
            contentContainerStyle={styles.list}
            renderItem={({ item }) => (
              <View style={styles.card}>
                <Text style={styles.jobTitle}>{item.titleSnapshot}</Text>
                <Text style={styles.company}>
                  {item.companyNameSnapshot} • {item.locationSnapshot}
                </Text>
                <SecondaryButton
                  label="Remove Bookmark"
                  onPress={() =>
                    void mobileCareerRepository.unsaveJob(identity.uid, item.jobId).then(() => loadSaved())
                  }
                />
              </View>
            )}
          />
        )
      ) : null}

      {tab === 'applications' ? (
        loadingApps ? (
          <View style={styles.padded}>
            <LoadingState label="Loading your applications..." />
          </View>
        ) : myApps.length === 0 ? (
          <View style={styles.padded}>
            <EmptyState
              title="No Applications Yet"
              description="Apply to published jobs to track their status here."
              actionLabel="Browse Jobs"
              onAction={() => setTab('discover')}
            />
          </View>
        ) : (
          <FlatList
            data={myApps}
            keyExtractor={(a) => a.applicationId}
            refreshing={loadingApps}
            onRefresh={() => void loadMyApplications()}
            contentContainerStyle={styles.list}
            renderItem={({ item }) => (
              <Pressable
                onPress={() => void openApplicationDetail(item, 'applicant')}
                style={styles.card}
              >
                <View style={styles.cardHeader}>
                  <View style={styles.cardTitleWrap}>
                    <Text style={styles.jobTitle}>{item.jobTitleSnapshot}</Text>
                    <Text style={styles.company}>
                      {item.companyNameSnapshot} • Applied {formatDate(item.submittedAtMs)}
                    </Text>
                  </View>
                  <BadgePill label={STATUS_LABELS[item.status]} tone="navy" />
                </View>
              </Pressable>
            )}
          />
        )
      ) : null}

      {tab === 'manage' && canPublish ? (
        loadingMyJobs ? (
          <View style={styles.padded}>
            <LoadingState label="Loading your job postings..." />
          </View>
        ) : myJobs.length === 0 ? (
          <View style={styles.padded}>
            <EmptyState
              title="No Postings Yet"
              description="Publish an opportunity for verified MSGI students and alumni."
              actionLabel="Post a Job"
              onAction={() => setCreateOpen(true)}
            />
          </View>
        ) : (
          <FlatList
            data={myJobs}
            keyExtractor={(j) => j.jobId}
            refreshing={loadingMyJobs}
            onRefresh={() => void loadMyJobs()}
            contentContainerStyle={styles.list}
            renderItem={({ item }) => (
              <View style={styles.card}>
                <View style={styles.cardHeader}>
                  <View style={styles.cardTitleWrap}>
                    <Text style={styles.jobTitle}>{item.title}</Text>
                    <Text style={styles.company}>
                      {item.companyName} • {item.applicantCount} applicant(s)
                    </Text>
                  </View>
                  <BadgePill label={item.status.toUpperCase()} tone="gold" />
                </View>
                <View style={styles.rowBtns}>
                  <View style={styles.flex}>
                    <PrimaryButton label="View Applicants" onPress={() => void openApplicants(item)} />
                  </View>
                  {item.status === 'published' ? (
                    <View style={styles.flex}>
                      <SecondaryButton
                        label="Close"
                        onPress={() =>
                          void mobileCareerRepository
                            .transitionJobStatus(item.jobId, 'closed')
                            .then(() => loadMyJobs())
                        }
                      />
                    </View>
                  ) : null}
                </View>
              </View>
            )}
          />
        )
      ) : null}

      {/* Job Details Modal */}
      <Modal visible={Boolean(detailJob)} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Job Details</Text>
              <Pressable onPress={() => setDetailJob(null)}>
                <X size={20} color={COLORS.text} />
              </Pressable>
            </View>
            {detailJob ? (
              <ScrollView contentContainerStyle={styles.modalBody}>
                <Text style={styles.modalJobTitle}>{detailJob.title}</Text>
                <Text style={styles.company}>
                  {detailJob.companyName} • {detailJob.location} ({detailJob.workMode})
                </Text>
                <Text style={styles.desc}>{detailJob.description}</Text>
                {detailJob.publisherUid === identity.uid ? (
                  <BadgePill label="Your Job Listing" tone="navy" />
                ) : detailJob.applicationMethod === 'external_link' &&
                  sanitizeHttpsUrl(detailJob.externalApplyUrl) ? (
                  <PrimaryButton
                    label="Apply Externally"
                    onPress={() =>
                      void Linking.openURL(sanitizeHttpsUrl(detailJob.externalApplyUrl)!)
                    }
                  />
                ) : canApply ? (
                  <PrimaryButton
                    label="Apply via MSGI One"
                    onPress={() => {
                      const target = detailJob;
                      setDetailJob(null);
                      setApplyJob(target);
                    }}
                  />
                ) : null}
              </ScrollView>
            ) : null}
          </View>
        </View>
      </Modal>

      {/* Apply Modal */}
      <Modal visible={Boolean(applyJob)} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Submit Application</Text>
              <Pressable onPress={() => setApplyJob(null)}>
                <X size={20} color={COLORS.text} />
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={styles.modalBody}>
              <Text style={styles.jobTitle}>{applyJob?.title}</Text>
              <SecondaryButton
                label={pickedResume ? `PDF: ${pickedResume.name}` : 'Select Private Resume PDF'}
                onPress={() => void handlePickPdf()}
              />
              <AppTextInput
                label="Cover Letter (Optional)"
                value={coverLetter}
                onChangeText={setCoverLetter}
                multiline
                numberOfLines={4}
                style={styles.multiline}
              />
              <PrimaryButton
                label="Submit Application"
                loading={submittingApp}
                onPress={() => void handleSubmitApplication()}
              />
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Create Job Modal */}
      <Modal visible={createOpen} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Publish Career Opportunity</Text>
              <Pressable onPress={() => setCreateOpen(false)}>
                <X size={20} color={COLORS.text} />
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={styles.modalBody}>
              <AppTextInput label="Job Title *" value={newTitle} onChangeText={setNewTitle} />
              <AppTextInput label="Company Name *" value={newCompany} onChangeText={setNewCompany} />
              <AppTextInput label="Location *" value={newLocation} onChangeText={setNewLocation} />
              <FilterChips
                options={[
                  { id: 'full_time', label: 'Full-time' },
                  { id: 'part_time', label: 'Part-time' },
                  { id: 'contract', label: 'Contract' },
                ]}
                selectedId={newEmpType}
                onSelect={(id) => setNewEmpType(id as CareerEmploymentType)}
              />
              <FilterChips
                options={[
                  { id: 'graduate', label: 'Graduate' },
                  { id: 'entry_level', label: 'Entry-level' },
                  { id: 'experienced', label: 'Experienced' },
                ]}
                selectedId={newExpLevel}
                onSelect={(id) => setNewExpLevel(id as CareerExperienceLevel)}
              />
              <FilterChips
                options={[
                  { id: 'onsite', label: 'On-site' },
                  { id: 'remote', label: 'Remote' },
                  { id: 'hybrid', label: 'Hybrid' },
                ]}
                selectedId={newWorkMode}
                onSelect={(id) => setNewWorkMode(id as CareerWorkMode)}
              />
              <AppTextInput
                label="Description (min 20 chars) *"
                value={newDesc}
                onChangeText={setNewDesc}
                multiline
                numberOfLines={3}
                style={styles.multiline}
              />
              <AppTextInput
                label="Responsibilities (one per line) *"
                value={newResp}
                onChangeText={setNewResp}
                multiline
              />
              <AppTextInput
                label="Qualifications (one per line) *"
                value={newQual}
                onChangeText={setNewQual}
                multiline
              />
              <AppTextInput
                label="Required Skills (comma-separated) *"
                value={newSkills}
                onChangeText={setNewSkills}
              />
              <PrimaryButton
                label="Publish Opportunity"
                loading={creatingJob}
                onPress={() => void handleCreateJob()}
              />
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Applicants List Modal */}
      <Modal visible={Boolean(applicantsModalJob)} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Applicants</Text>
              <Pressable onPress={() => setApplicantsModalJob(null)}>
                <X size={20} color={COLORS.text} />
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={styles.modalBody}>
              {loadingApplicants ? (
                <LoadingState label="Loading applicants..." />
              ) : applicants.length === 0 ? (
                <EmptyState
                  title="No Applicants Yet"
                  description="Candidates who apply will appear here."
                />
              ) : (
                applicants.map((a) => (
                  <Pressable
                    key={a.applicationId}
                    onPress={() => void openApplicationDetail(a, 'publisher')}
                    style={styles.card}
                  >
                    <Text style={styles.jobTitle}>{a.applicantSnapshot.displayName}</Text>
                    <Text style={styles.company}>
                      {a.applicantSnapshot.branchCode} {a.applicantSnapshot.departmentId} •{' '}
                      {STATUS_LABELS[a.status]}
                    </Text>
                  </Pressable>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Application Detail & Timeline Modal */}
      <Modal visible={Boolean(appDetail)} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Application Review</Text>
              <Pressable onPress={() => setAppDetail(null)}>
                <X size={20} color={COLORS.text} />
              </Pressable>
            </View>
            {appDetail ? (
              <ScrollView contentContainerStyle={styles.modalBody}>
                <Text style={styles.jobTitle}>{appDetail.app.jobTitleSnapshot}</Text>
                <BadgePill label={STATUS_LABELS[appDetail.app.status]} tone="navy" />
                {appDetail.app.coverLetter ? (
                  <Text style={styles.desc}>{appDetail.app.coverLetter}</Text>
                ) : null}

                {appDetail.app.resumeStoragePath &&
                (appDetail.mode === 'applicant' || appDetail.app.status !== 'withdrawn') ? (
                  <SecondaryButton
                    label="Open Authorized Resume PDF"
                    onPress={() =>
                      void openResumeInMobile(appDetail.app.applicationId).catch((err) =>
                        Alert.alert('Resume Error', err instanceof Error ? err.message : 'Unable to open PDF.')
                      )
                    }
                  />
                ) : null}

                <Text style={styles.sectionLabel}>Status Timeline</Text>
                {appHistory.map((h) => (
                  <View key={h.historyId} style={styles.historyItem}>
                    <Text style={styles.historyTitle}>{STATUS_LABELS[h.toStatus]}</Text>
                    <Text style={styles.company}>{h.note}</Text>
                  </View>
                ))}

                {appDetail.mode === 'applicant' &&
                ['submitted', 'under_review', 'shortlisted', 'interview'].includes(
                  appDetail.app.status
                ) ? (
                  <PrimaryButton
                    label="Withdraw Application"
                    variant="danger"
                    loading={busyAppAction}
                    onPress={() => {
                      setBusyAppAction(true);
                      void mobileCareerRepository
                        .withdrawApplication(appDetail.app.applicationId)
                        .then(() => {
                          setAppDetail(null);
                          void loadMyApplications();
                        })
                        .catch((err) =>
                          Alert.alert('Error', err instanceof Error ? err.message : 'Unable to withdraw.')
                        )
                        .finally(() => setBusyAppAction(false));
                    }}
                  />
                ) : null}

                {appDetail.mode === 'publisher' &&
                NEXT_EMPLOYER_STATUS[appDetail.app.status].length > 0 ? (
                  <View style={styles.reviewBox}>
                    <AppTextInput
                      label="Candidate Feedback (Visible to applicant)"
                      value={feedbackInput}
                      onChangeText={setFeedbackInput}
                    />
                    <AppTextInput
                      label="Private Internal Notes (Publisher/Admin only)"
                      value={internalNotesInput}
                      onChangeText={setInternalNotesInput}
                    />
                    <View style={styles.badgeRow}>
                      {NEXT_EMPLOYER_STATUS[appDetail.app.status].map((nextSt) => (
                        <Pressable
                          key={nextSt}
                          disabled={busyAppAction}
                          onPress={() => void handleEmployerTransition(nextSt)}
                          style={styles.statusActionBtn}
                        >
                          <Text style={styles.statusActionText}>{STATUS_LABELS[nextSt]}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                ) : null}
              </ScrollView>
            ) : null}
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  padded: { padding: 16 },
  postBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  postBtnText: { color: COLORS.white, fontSize: 12, fontWeight: '700' },
  tabWrap: { paddingHorizontal: 14, paddingTop: 10 },
  filterBox: { paddingHorizontal: 14, paddingTop: 6, gap: 6 },
  list: { padding: 14, gap: 10, paddingBottom: 28 },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    gap: 10,
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  cardTitleWrap: { flex: 1, gap: 2 },
  jobTitle: { fontSize: 15, fontWeight: '800', color: COLORS.text },
  company: { fontSize: 12, color: COLORS.textMuted },
  bookmarkBtn: { padding: 4 },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  rowBtns: { flexDirection: 'row', gap: 10 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.55)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: COLORS.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '88%',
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
  modalBody: { padding: 18, gap: 12 },
  modalJobTitle: { fontSize: 18, fontWeight: '800', color: COLORS.text },
  desc: { fontSize: 13, color: COLORS.text, lineHeight: 20 },
  multiline: { minHeight: 75, textAlignVertical: 'top' },
  sectionLabel: { fontSize: 12, fontWeight: '800', color: COLORS.textMuted, marginTop: 6 },
  historyItem: {
    backgroundColor: COLORS.surface,
    borderRadius: 10,
    padding: 10,
    gap: 2,
  },
  historyTitle: { fontSize: 12, fontWeight: '800', color: COLORS.text },
  reviewBox: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 12,
    gap: 10,
  },
  statusActionBtn: {
    backgroundColor: COLORS.navy,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  statusActionText: { color: COLORS.white, fontSize: 12, fontWeight: '700' },
});
