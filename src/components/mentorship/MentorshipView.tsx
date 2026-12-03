import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Clock,
  Lock,
  Search,
  Send,
  Sparkles,
  Video,
  X,
} from 'lucide-react';
import { MSGI_BRANCHES } from '../../data/msgiBranches';
import { mentorshipRepository } from '../../services/firestore/mentorshipRepository';
import {
  formatValidationError,
  submitMentorshipRequestSchema,
} from '../../services/validationSchemas';
import { MsgiBranchCode, ToastMessage } from '../../types';
import { DirectoryCursor, DirectoryMemberCard } from '../../types/directory';
import {
  MentorshipRequestDocument,
  MentorshipSessionFormat,
} from '../../types/mentorship';
import { sanitizeAvatarUrl } from '../../utils/urlSanitizer';
import { EmptyState, ErrorState, LoadingState } from '../common/StateViews';

interface MentorshipViewProps {
  currentUid: string;
  canRegisterAsMentor: boolean;
  isCurrentUserMentor: boolean;
  mentorshipRequests: MentorshipRequestDocument[];
  onToggleMentorAvailability: () => Promise<void>;
  onNotice?: (title: string, message: string, type?: ToastMessage['type']) => void;
  preselectedMentor?: DirectoryMemberCard | null;
  onClearPreselectedMentor?: () => void;
}

export const MentorshipView: React.FC<MentorshipViewProps> = ({
  currentUid,
  canRegisterAsMentor,
  isCurrentUserMentor,
  mentorshipRequests,
  onToggleMentorAvailability,
  onNotice,
  preselectedMentor,
  onClearPreselectedMentor,
}) => {
  const [activeTab, setActiveTab] = useState<'discover' | 'requests'>('discover');
  const [selectedBranch, setSelectedBranch] = useState<MsgiBranchCode | 'All'>('All');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [mentors, setMentors] = useState<DirectoryMemberCard[]>([]);
  const [cursor, setCursor] = useState<DirectoryCursor>({});
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Booking dialog state (initialized from preselectedMentor if navigated from Directory)
  const [bookingMentor, setBookingMentor] = useState<DirectoryMemberCard | null>(
    () => preselectedMentor ?? null
  );
  const [topic, setTopic] = useState(
    () => preselectedMentor?.mentorTopics[0] || ''
  );
  const [preferredFormat, setPreferredFormat] = useState<MentorshipSessionFormat>('1:1 Video');
  const [message, setMessage] = useState('');
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [isSubmittingBooking, setIsSubmittingBooking] = useState(false);
  const [busyRequestId, setBusyRequestId] = useState<string | null>(null);
  const mentorSeqRef = useRef(0);
  const loadingMoreMentorsRef = useRef(false);

  const closeBookingModal = useCallback(() => {
    setBookingMentor(null);
    onClearPreselectedMentor?.();
  }, [onClearPreselectedMentor]);

  useEffect(() => {
    if (!preselectedMentor) return;
    const t = window.setTimeout(() => {
      setBookingMentor(preselectedMentor);
      setTopic(preselectedMentor.mentorTopics[0] || '');
      setMessage('');
      setBookingError(null);
    }, 0);
    return () => window.clearTimeout(t);
  }, [preselectedMentor]);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(searchInput.trim()), 250);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const loadMentors = useCallback(async () => {
    const seq = ++mentorSeqRef.current;
    loadingMoreMentorsRef.current = false;
    setIsLoading(true);
    setIsLoadingMore(false);
    setErrorMsg(null);
    setMentors([]);
    setCursor({});
    setHasMore(false);
    try {
      const page = await mentorshipRepository.listAvailableMentors({
        branchCode: selectedBranch,
        search: debouncedSearch || undefined,
        pageSize: 12,
      });
      if (seq !== mentorSeqRef.current) return;
      setMentors(page.items.filter((m) => m.uid !== currentUid));
      setHasMore(page.hasMore);
      setCursor(page.nextCursor);
    } catch (err) {
      if (seq !== mentorSeqRef.current) return;
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load available mentors.');
      setMentors([]);
      setHasMore(false);
    } finally {
      if (seq === mentorSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, [currentUid, debouncedSearch, selectedBranch]);

  useEffect(() => {
    void Promise.resolve().then(() => loadMentors());
  }, [loadMentors]);

  const handleLoadMore = async () => {
    if (!hasMore || loadingMoreMentorsRef.current || isLoadingMore) return;
    const seq = mentorSeqRef.current;
    loadingMoreMentorsRef.current = true;
    setIsLoadingMore(true);
    try {
      const page = await mentorshipRepository.listAvailableMentors({
        branchCode: selectedBranch,
        search: debouncedSearch || undefined,
        pageSize: 12,
        cursor,
      });
      if (seq !== mentorSeqRef.current) return;
      setMentors((prev) => {
        const seen = new Set(prev.map((m) => m.uid));
        return [
          ...prev,
          ...page.items.filter((m) => m.uid !== currentUid && !seen.has(m.uid)),
        ];
      });
      setHasMore(page.hasMore);
      setCursor(page.nextCursor);
    } catch (err) {
      if (seq !== mentorSeqRef.current) return;
      onNotice?.(
        'Load Failed',
        err instanceof Error ? err.message : 'Could not load more mentors.',
        'warning'
      );
    } finally {
      loadingMoreMentorsRef.current = false;
      setIsLoadingMore(false);
    }
  };

  const activeByMentorUid = new Map<string, MentorshipRequestDocument>();
  for (const req of mentorshipRequests) {
    if (
      req.menteeUid === currentUid &&
      (req.status === 'pending' || req.status === 'accepted')
    ) {
      activeByMentorUid.set(req.mentorUid, req);
    }
  }

  const incomingRequests = mentorshipRequests.filter((r) => r.mentorUid === currentUid);
  const outgoingRequests = mentorshipRequests.filter((r) => r.menteeUid === currentUid);

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookingMentor) return;
    setBookingError(null);

    const parsed = submitMentorshipRequestSchema.safeParse({
      mentorUid: bookingMentor.uid,
      topic,
      preferredFormat,
      message,
    });
    if (!parsed.success) {
      setBookingError(formatValidationError(parsed.error));
      return;
    }

    setIsSubmittingBooking(true);
    try {
      await mentorshipRepository.submitMentorshipRequest(parsed.data);
      onNotice?.(
        'Mentorship Request Sent',
        `Your request to ${bookingMentor.displayName} is now pending review.`,
        'success'
      );
      setBookingMentor(null);
      onClearPreselectedMentor?.();
      setTopic('');
      setMessage('');
      setActiveTab('requests');
    } catch (err) {
      setBookingError(err instanceof Error ? err.message : 'Unable to submit mentorship request.');
    } finally {
      setIsSubmittingBooking(false);
    }
  };

  const handleRespond = async (
    requestId: string,
    decision: 'accept' | 'reject' | 'complete'
  ) => {
    setBusyRequestId(requestId);
    try {
      await mentorshipRepository.respondToMentorshipRequest({ requestId, decision });
      onNotice?.(
        decision === 'accept'
          ? 'Mentorship Accepted'
          : decision === 'reject'
            ? 'Mentorship Declined'
            : 'Session Marked Completed',
        'Mentorship request status has been updated.',
        decision === 'reject' ? 'info' : 'success'
      );
    } catch (err) {
      onNotice?.(
        'Action Failed',
        err instanceof Error ? err.message : 'Unable to update mentorship request.',
        'warning'
      );
    } finally {
      setBusyRequestId(null);
    }
  };

  const handleCancel = async (requestId: string) => {
    setBusyRequestId(requestId);
    try {
      await mentorshipRepository.cancelMentorshipRequest({ requestId });
      onNotice?.('Request Cancelled', 'Your pending mentorship request was withdrawn.', 'info');
    } catch (err) {
      onNotice?.(
        'Cancel Failed',
        err instanceof Error ? err.message : 'Unable to cancel mentorship request.',
        'warning'
      );
    } finally {
      setBusyRequestId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Request Mentorship Modal */}
      {bookingMentor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="p-6 bg-gradient-to-r from-[#09285C] to-[#164B91] text-white flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold">Request 1:1 Mentorship</h3>
                <p className="text-xs text-blue-100">
                  Mentor: {bookingMentor.displayName} ({bookingMentor.company})
                </p>
              </div>
              <button
                type="button"
                onClick={closeBookingModal}
                aria-label="Close mentorship request dialog"
                className="p-1 rounded-lg text-white/80 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmitRequest(e)} className="p-6 space-y-4">
              {bookingError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                  {bookingError}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Mentorship Topic
                </label>
                <input
                  type="text"
                  required
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="e.g. Resume review, System Design prep, Higher studies"
                  className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Preferred Session Format
                </label>
                <select
                  value={preferredFormat}
                  onChange={(e) => setPreferredFormat(e.target.value as MentorshipSessionFormat)}
                  className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5"
                >
                  <option value="1:1 Video">1:1 Video</option>
                  <option value="Career Review">Career Review</option>
                  <option value="Mock Interview">Mock Interview</option>
                  <option value="Async Q&A">Async Q&amp;A</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Goals &amp; Context
                </label>
                <textarea
                  rows={3}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Share your background, goals, and what you would like to discuss..."
                  className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-3 resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={closeBookingModal}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingBooking}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#09285C] hover:bg-[#164B91] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  <Send className="w-3.5 h-3.5 text-[#E9B52E]" />
                  <span>{isSubmittingBooking ? 'Submitting...' : 'Submit Mentorship Request'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Banner */}
      <div className="bg-gradient-to-r from-[#09285C] via-[#164B91] to-[#0d3b7d] rounded-3xl p-6 sm:p-8 text-white relative overflow-hidden shadow-xl border border-white/10">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-[#E9B52E]/20 text-[#E9B52E] border border-[#E9B52E]/30 mb-3">
              <Sparkles className="w-3.5 h-3.5" />
              MSGI Mentorship Program
            </div>
            <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight">
              Learn from Verified MSGI Mentors
            </h1>
            <p className="mt-3 text-xs sm:text-base text-blue-100/90 leading-relaxed">
              Discover alumni currently accepting 1:1 sessions, track pending requests, and manage
              mentorship history with privacy protections preserved.
            </p>
          </div>

          {canRegisterAsMentor && (
            <button
              type="button"
              onClick={() => void onToggleMentorAvailability()}
              className={`px-5 py-2.5 rounded-xl text-xs font-bold transition-all shadow-md cursor-pointer shrink-0 ${
                isCurrentUserMentor
                  ? 'bg-emerald-500 hover:bg-emerald-600 text-white'
                  : 'bg-[#E9B52E] hover:bg-[#d8a21d] text-[#09285C]'
              }`}
            >
              {isCurrentUserMentor ? 'Mentoring Active (Pause)' : '+ Enable Mentor Availability'}
            </button>
          )}
        </div>
      </div>

      {/* View Switcher & Filters */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/90 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('discover')}
            className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
              activeTab === 'discover'
                ? 'bg-[#09285C] text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Available Mentors
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('requests')}
            className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
              activeTab === 'requests'
                ? 'bg-[#09285C] text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Requests &amp; History ({mentorshipRequests.length})
          </button>
        </div>

        {activeTab === 'discover' && (
          <div className="flex flex-col sm:flex-row gap-3 w-full lg:w-auto">
            <select
              aria-label="Filter mentors by branch"
              value={selectedBranch}
              onChange={(e) => setSelectedBranch(e.target.value as MsgiBranchCode | 'All')}
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-700"
            >
              <option value="All">All MSGI Branches</option>
              {MSGI_BRANCHES.map((b) => (
                <option key={b.code} value={b.code}>
                  {b.code} — {b.name}
                </option>
              ))}
            </select>

            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search mentor, company, or topic..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#164B91]"
              />
            </div>
          </div>
        )}
      </div>

      {activeTab === 'discover' ? (
        isLoading ? (
          <LoadingState label="Loading verified MSGI mentors..." />
        ) : errorMsg ? (
          <ErrorState
            title="Unable to Load Mentors"
            message={errorMsg}
            onRetry={() => void loadMentors()}
          />
        ) : mentors.length > 0 ? (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {mentors.map((mentor) => {
                const existingReq = activeByMentorUid.get(mentor.uid);
                return (
                  <div
                    key={mentor.uid}
                    className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs hover:shadow-xl hover:border-amber-300 transition-all flex flex-col justify-between group"
                  >
                    <div>
                      <div className="flex items-start gap-3 mb-3">
                        <img
                          src={sanitizeAvatarUrl(mentor.avatarUrl, mentor.displayName)}
                          alt={mentor.displayName}
                          className="w-14 h-14 rounded-2xl object-cover border-2 border-slate-100"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-sm font-bold text-slate-900 truncate">
                              {mentor.displayName}
                            </h3>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 shrink-0">
                              {mentor.branchCode} &apos;{String(mentor.graduationYear).slice(2)}
                            </span>
                          </div>
                          <p className="text-xs font-semibold text-[#164B91] truncate">
                            {mentor.currentRole}
                          </p>
                          <p className="text-xs text-slate-500 truncate">
                            {mentor.company} &bull; {mentor.location}
                          </p>
                        </div>
                      </div>

                      <div className="mt-3">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1.5">
                          Mentorship Topics:
                        </span>
                        {mentor.mentorTopics.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {mentor.mentorTopics.map((t) => (
                              <span
                                key={t}
                                className="text-[11px] font-medium bg-amber-50/80 text-amber-900 border border-amber-200 px-2 py-0.5 rounded-md"
                              >
                                {t}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <p className="text-xs text-slate-500">General Career Guidance</p>
                        )}
                      </div>

                      <p className="mt-3 text-[11px] text-slate-500 flex items-center gap-1.5">
                        <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                        <span>Direct email/phone hidden until contact consent is granted</span>
                      </p>
                    </div>

                    <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                      <span className="text-xs text-slate-500 flex items-center gap-1 font-medium">
                        <Video className="w-3.5 h-3.5 text-blue-600" /> 1:1 Mentoring
                      </span>

                      {existingReq ? (
                        <button
                          type="button"
                          onClick={() => setActiveTab('requests')}
                          className="px-3.5 py-2 rounded-xl bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold cursor-pointer"
                        >
                          {existingReq.status === 'accepted' ? 'Active Mentorship' : 'Request Pending'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setBookingMentor(mentor);
                            setTopic(mentor.mentorTopics[0] || '');
                            setMessage('');
                            setBookingError(null);
                          }}
                          className="px-4 py-2 rounded-xl bg-[#09285C] hover:bg-[#164B91] text-white text-xs font-bold transition-all shadow-xs flex items-center gap-1 cursor-pointer"
                        >
                          <span>Request Session</span>
                          <ArrowRight className="w-3 h-3 text-[#E9B52E]" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {hasMore && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  disabled={isLoadingMore}
                  onClick={() => void handleLoadMore()}
                  className="px-6 py-2.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-[#09285C] cursor-pointer disabled:opacity-60"
                >
                  {isLoadingMore ? 'Loading more mentors...' : 'Load More Mentors'}
                </button>
              </div>
            )}
          </>
        ) : hasMore ? (
          <div className="bg-white rounded-3xl p-10 border border-dashed border-amber-200 text-center space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              No mentors matched in the initial batch
            </h3>
            <p className="text-xs text-slate-500">
              Additional mentor profiles remain in Cloud Firestore. Continue searching or reset filters.
            </p>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                disabled={isLoadingMore}
                onClick={() => void handleLoadMore()}
                className="px-4 py-2 rounded-xl bg-[#09285C] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {isLoadingMore ? 'Searching...' : 'Continue Searching'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedBranch('All');
                  setSearchInput('');
                  setDebouncedSearch('');
                }}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Reset Filters
              </button>
            </div>
          </div>
        ) : (
          <EmptyState
            icon={<Sparkles className="w-6 h-6" />}
            title="No active mentors matched your filter"
            description="Verified alumni who turn on Mentorship Availability on their profile will appear here."
            actionLabel="Reset Filters"
            onAction={() => {
              setSelectedBranch('All');
              setSearchInput('');
              setDebouncedSearch('');
            }}
          />
        )
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Incoming (Mentor view) */}
          <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-slate-900">
              Incoming Mentorship Requests ({incomingRequests.length})
            </h2>
            {incomingRequests.length === 0 ? (
              <p className="text-xs text-slate-500">
                No incoming mentorship requests yet.
              </p>
            ) : (
              <div className="space-y-3">
                {incomingRequests.map((req) => (
                  <div
                    key={req.requestId}
                    className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <img
                          src={sanitizeAvatarUrl(req.menteeAvatarUrl, req.menteeName)}
                          alt={req.menteeName}
                          className="w-10 h-10 rounded-xl object-cover"
                        />
                        <div>
                          <p className="text-xs font-bold text-slate-900">{req.menteeName}</p>
                          <p className="text-[11px] text-slate-500">
                            {req.menteeBranchCode} &bull; {req.menteeDepartmentId} &bull;{' '}
                            {req.preferredFormat}
                          </p>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-white border border-slate-200 text-slate-700">
                        {req.status}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-[#164B91]">Topic: {req.topic}</p>
                    <p className="text-xs text-slate-600">{req.message}</p>

                    {req.status === 'pending' && (
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={busyRequestId === req.requestId}
                          onClick={() => void handleRespond(req.requestId, 'accept')}
                          className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-60"
                        >
                          <Check className="w-3.5 h-3.5" /> Accept
                        </button>
                        <button
                          type="button"
                          disabled={busyRequestId === req.requestId}
                          onClick={() => void handleRespond(req.requestId, 'reject')}
                          className="px-3 py-1.5 rounded-xl bg-white border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-bold cursor-pointer disabled:opacity-60"
                        >
                          Decline
                        </button>
                      </div>
                    )}

                    {req.status === 'accepted' && (
                      <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
                        <Check className="w-3.5 h-3.5" />
                        <span>Mentorship Accepted</span>
                      </div>
                    )}
                    {req.responseNote && (
                      <p className="text-[11px] text-slate-600 bg-white border border-slate-200 rounded-xl p-2.5">
                        <strong>Mentor Note:</strong> {req.responseNote}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Outgoing (Mentee view & history) */}
          <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-slate-900">
              My Sent Requests &amp; History ({outgoingRequests.length})
            </h2>
            {outgoingRequests.length === 0 ? (
              <p className="text-xs text-slate-500">
                You have not requested a mentorship session yet. Browse Available Mentors to start.
              </p>
            ) : (
              <div className="space-y-3">
                {outgoingRequests.map((req) => (
                  <div
                    key={req.requestId}
                    className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <img
                          src={sanitizeAvatarUrl(req.mentorAvatarUrl, req.mentorName)}
                          alt={req.mentorName}
                          className="w-10 h-10 rounded-xl object-cover"
                        />
                        <div>
                          <p className="text-xs font-bold text-slate-900">{req.mentorName}</p>
                          <p className="text-[11px] text-slate-500">
                            {req.mentorCompany} &bull; {req.preferredFormat}
                          </p>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-white border border-slate-200 text-slate-700">
                        {req.status}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-[#164B91]">Topic: {req.topic}</p>
                    <p className="text-xs text-slate-600">{req.message}</p>

                    {req.status === 'pending' && (
                      <button
                        type="button"
                        disabled={busyRequestId === req.requestId}
                        onClick={() => void handleCancel(req.requestId)}
                        className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                      >
                        <Clock className="w-3.5 h-3.5 text-amber-500" /> Cancel Request
                      </button>
                    )}

                    {req.status === 'accepted' && (
                      <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
                        <Check className="w-3.5 h-3.5" />
                        <span>Mentorship Accepted</span>
                      </div>
                    )}
                    {req.responseNote && (
                      <p className="text-[11px] text-slate-600 bg-white border border-slate-200 rounded-xl p-2.5">
                        <strong>Mentor Note:</strong> {req.responseNote}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
