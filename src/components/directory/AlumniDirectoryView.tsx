import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Building,
  Check,
  Clock,
  GraduationCap,
  MapPin,
  Search,
  Sparkles,
  UserPlus,
  Users,
} from 'lucide-react';
import { MSGI_BRANCHES } from '../../data/msgiBranches';
import { directoryRepository } from '../../services/firestore/directoryRepository';
import { MsgiBranchCode } from '../../types';
import { ConnectionRequestDocument } from '../../types/connection';
import {
  DirectoryAudience,
  DirectoryCursor,
  DirectoryFilters,
  DirectoryMemberCard,
} from '../../types/directory';
import { sanitizeAvatarUrl } from '../../utils/urlSanitizer';
import { EmptyState, ErrorState, LoadingState } from '../common/StateViews';
import { MemberDetailModal } from './MemberDetailModal';

interface AlumniDirectoryViewProps {
  currentUid: string;
  connectionsByPartnerUid: Record<string, ConnectionRequestDocument>;
  onSendConnection: (member: DirectoryMemberCard) => Promise<void>;
  onCancelConnection: (requestId: string) => Promise<void>;
  onAcceptConnection: (requestId: string) => Promise<void>;
  onRejectConnection?: (requestId: string) => Promise<void>;
  onBookMentorship?: (member: DirectoryMemberCard) => void;
}

const DEPARTMENT_OPTIONS = [
  'All',
  'CSE',
  'ECE',
  'EEE',
  'MECH',
  'CIVIL',
  'IT',
  'AIDS',
  'MBA',
];

const GRADUATION_YEARS = Array.from({ length: 22 }, (_, i) => 2029 - i);

export const AlumniDirectoryView: React.FC<AlumniDirectoryViewProps> = ({
  currentUid,
  connectionsByPartnerUid,
  onSendConnection,
  onCancelConnection,
  onAcceptConnection,
  onRejectConnection,
  onBookMentorship,
}) => {
  const [audience, setAudience] = useState<DirectoryAudience>('all');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedBranch, setSelectedBranch] = useState<MsgiBranchCode | 'All'>('All');
  const [selectedDept, setSelectedDept] = useState('All');
  const [selectedYear, setSelectedYear] = useState<string>('All');
  const [batchFilter, setBatchFilter] = useState('');
  const [companyFilter, setCompanyFilter] = useState('');
  const [industryFilter, setIndustryFilter] = useState('');
  const [skillFilter, setSkillFilter] = useState('');
  const [onlyMentors, setOnlyMentors] = useState(false);

  const [members, setMembers] = useState<DirectoryMemberCard[]>([]);
  const [nextCursor, setNextCursor] = useState<DirectoryCursor>({});
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [selectedMember, setSelectedMember] = useState<DirectoryMemberCard | null>(null);

  const requestSeqRef = useRef(0);
  const loadingMoreRef = useRef(false);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 300);
    return () => window.clearTimeout(handle);
  }, [searchInput]);

  const buildFilters = useCallback((): DirectoryFilters => {
    const yearNum = selectedYear !== 'All' ? Number(selectedYear) : 'All';
    return {
      audience,
      search: debouncedSearch || undefined,
      branchCode: selectedBranch,
      departmentId: selectedDept !== 'All' ? selectedDept : undefined,
      batchId: batchFilter.trim() || undefined,
      graduationYear: typeof yearNum === 'number' && !Number.isNaN(yearNum) ? yearNum : 'All',
      company: companyFilter.trim() || undefined,
      industry: industryFilter.trim() || undefined,
      skill: skillFilter.trim() || undefined,
      onlyMentors,
    };
  }, [
    audience,
    batchFilter,
    companyFilter,
    debouncedSearch,
    industryFilter,
    onlyMentors,
    selectedBranch,
    selectedDept,
    selectedYear,
    skillFilter,
  ]);

  const fetchFirstPage = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    loadingMoreRef.current = false;
    setIsLoading(true);
    setIsLoadingMore(false);
    setErrorMsg(null);
    setMembers([]);
    setNextCursor({});
    setHasMore(false);
    try {
      const result = await directoryRepository.queryDirectoryPage(buildFilters(), 12);
      if (seq !== requestSeqRef.current) return;
      setMembers(result.items);
      setHasMore(result.hasMore);
      setNextCursor(result.nextCursor);
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load directory profiles.');
      setMembers([]);
      setHasMore(false);
    } finally {
      if (seq === requestSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, [buildFilters]);

  useEffect(() => {
    void Promise.resolve().then(() => fetchFirstPage());
  }, [fetchFirstPage]);

  const handleLoadMore = async () => {
    if (!hasMore || loadingMoreRef.current || isLoadingMore) return;
    const seq = requestSeqRef.current;
    loadingMoreRef.current = true;
    setIsLoadingMore(true);
    setErrorMsg(null);
    try {
      const result = await directoryRepository.queryDirectoryPage(buildFilters(), 12, nextCursor);
      if (seq !== requestSeqRef.current) return;
      setMembers((prev) => {
        const seen = new Set(prev.map((m) => `${m.memberType}:${m.uid}`));
        const appended = result.items.filter((m) => !seen.has(`${m.memberType}:${m.uid}`));
        return [...prev, ...appended];
      });
      setHasMore(result.hasMore);
      setNextCursor(result.nextCursor);
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load more directory profiles.');
    } finally {
      loadingMoreRef.current = false;
      setIsLoadingMore(false);
    }
  };

  const resetFilters = () => {
    setAudience('all');
    setSearchInput('');
    setDebouncedSearch('');
    setSelectedBranch('All');
    setSelectedDept('All');
    setSelectedYear('All');
    setBatchFilter('');
    setCompanyFilter('');
    setIndustryFilter('');
    setSkillFilter('');
    setOnlyMentors(false);
  };

  return (
    <div className="space-y-6">
      <MemberDetailModal
        key={selectedMember?.uid ?? 'closed'}
        member={selectedMember}
        currentUid={currentUid}
        connection={selectedMember ? connectionsByPartnerUid[selectedMember.uid] : undefined}
        onClose={() => setSelectedMember(null)}
        onSendConnection={(member) => {
          setBusyUid(member.uid);
          void onSendConnection(member).finally(() => setBusyUid(null));
        }}
        onCancelConnection={(requestId) => {
          void onCancelConnection(requestId);
        }}
        onAcceptConnection={(requestId) => {
          void onAcceptConnection(requestId);
        }}
        onRejectConnection={
          onRejectConnection
            ? (requestId) => {
                void onRejectConnection(requestId);
              }
            : undefined
        }
        onBookMentorship={onBookMentorship}
      />

      {/* View Header */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/90 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-blue-50 text-[#09285C] border border-blue-100">
            <Users className="w-6 h-6 text-[#164B91]" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
              MSGI Verified Member Directory
            </h1>
            <p className="text-xs sm:text-sm text-slate-500">
              Browse active, institutionally verified alumni and students across all MSGI branches
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {(['all', 'alumni', 'students'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => {
                setAudience(tab);
                if (tab === 'students') setOnlyMentors(false);
              }}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                audience === tab
                  ? 'bg-[#09285C] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {tab === 'all' ? 'All Members' : tab === 'alumni' ? 'Alumni' : 'Students'}
            </button>
          ))}
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/90 shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by name, headline, role, or location..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <select
              aria-label="Filter by branch"
              value={selectedBranch}
              onChange={(e) => setSelectedBranch(e.target.value as MsgiBranchCode | 'All')}
              className="text-xs font-medium bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-700"
            >
              <option value="All">All MSGI Branches</option>
              {MSGI_BRANCHES.map((branch) => (
                <option key={branch.code} value={branch.code}>
                  {branch.code} — {branch.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by department"
              value={selectedDept}
              onChange={(e) => setSelectedDept(e.target.value)}
              className="text-xs font-medium bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-700"
            >
              <option value="All">All Departments</option>
              {DEPARTMENT_OPTIONS.filter((d) => d !== 'All').map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by graduation year"
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="text-xs font-medium bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-700"
            >
              <option value="All">All Graduation Years</option>
              {GRADUATION_YEARS.map((yr) => (
                <option key={yr} value={String(yr)}>
                  Class of {yr}
                </option>
              ))}
            </select>

            <label className="flex items-center gap-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={onlyMentors}
                disabled={audience === 'students'}
                onChange={(e) => setOnlyMentors(e.target.checked)}
                className="rounded text-[#164B91] focus:ring-[#164B91]"
              />
              <Sparkles className="w-3.5 h-3.5 text-[#E9B52E]" />
              <span>Mentors Only</span>
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <input
            type="text"
            placeholder="Batch ID (e.g. MSEC-2020-2024)"
            value={batchFilter}
            onChange={(e) => setBatchFilter(e.target.value)}
            className="text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-700"
          />
          <input
            type="text"
            placeholder="Filter by company..."
            value={companyFilter}
            onChange={(e) => setCompanyFilter(e.target.value)}
            className="text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-700"
          />
          <input
            type="text"
            placeholder="Filter by industry..."
            value={industryFilter}
            onChange={(e) => setIndustryFilter(e.target.value)}
            className="text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-700"
          />
          <input
            type="text"
            placeholder="Filter by exact skill tag (e.g. React)"
            value={skillFilter}
            onChange={(e) => setSkillFilter(e.target.value)}
            className="text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-700"
          />
        </div>
      </div>

      {/* Results State */}
      {isLoading ? (
        <LoadingState label="Fetching verified profiles from Cloud Firestore..." />
      ) : errorMsg ? (
        <ErrorState
          title="Directory Query Denied or Failed"
          message={errorMsg}
          onRetry={() => void fetchFirstPage()}
        />
      ) : members.length > 0 ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {members.map((person) => {
              const isSelf = person.uid === currentUid;
              const conn = connectionsByPartnerUid[person.uid];
              const isPending = conn?.status === 'pending';
              const isIncoming = isPending && conn?.receiverUid === currentUid;
              const isConnected = conn?.status === 'accepted';
              const isBusy = busyUid === person.uid;

              return (
                <article
                  key={`${person.memberType}:${person.uid}`}
                  className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs hover:shadow-xl hover:border-blue-300 transition-all duration-300 flex flex-col justify-between group"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3 mb-3">
                      <div className="relative">
                        <img
                          src={sanitizeAvatarUrl(person.avatarUrl, person.displayName)}
                          alt={person.displayName}
                          className="w-14 h-14 rounded-2xl object-cover border-2 border-slate-100"
                        />
                        {person.isMentor && (
                          <span
                            title="Available for Mentorship"
                            className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-[#E9B52E] text-[#09285C] flex items-center justify-center text-[10px] font-bold shadow-xs border border-white"
                          >
                            <Sparkles className="w-3 h-3" />
                          </span>
                        )}
                      </div>

                      <div className="text-right">
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-[#164B91] border border-blue-200/60">
                          {person.branchCode} &bull; &apos;{String(person.graduationYear).slice(2)}
                        </span>
                        <span className="block text-[10px] font-semibold text-slate-500 mt-1 uppercase">
                          {person.memberType} &bull; {person.departmentId}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setSelectedMember(person)}
                      className="text-left text-base font-bold text-slate-900 hover:text-[#164B91] transition-colors cursor-pointer"
                    >
                      {person.displayName}
                    </button>
                    <p className="text-xs font-semibold text-[#164B91] mt-0.5 truncate">
                      {person.currentRole}
                    </p>

                    <p className="text-xs text-slate-600 flex items-center gap-1.5 mt-1 font-medium">
                      {person.memberType === 'alumni' ? (
                        <Building className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      ) : (
                        <GraduationCap className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      )}
                      <span className="truncate">{person.company}</span>
                    </p>

                    <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{person.location}</span>
                    </p>

                    <p className="text-xs text-slate-600 mt-2.5 line-clamp-2 leading-relaxed">
                      {person.bio || person.headline}
                    </p>

                    {person.skills.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1">
                        {person.skills.slice(0, 4).map((skill) => (
                          <span
                            key={skill}
                            className="text-[10px] bg-slate-50 text-slate-600 px-2 py-0.5 rounded-md border border-slate-200"
                          >
                            {skill}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Bottom Actions */}
                  <div className="mt-5 pt-3 border-t border-slate-100 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedMember(person)}
                      className="px-3 py-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-bold cursor-pointer"
                    >
                      View Profile
                    </button>

                    {!isSelf && (
                      <>
                        {isConnected ? (
                          <span className="flex-1 py-2 px-3 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-bold border border-emerald-200 flex items-center justify-center gap-1.5">
                            <Check className="w-3.5 h-3.5" />
                            <span>Connected</span>
                          </span>
                        ) : isIncoming && conn ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setBusyUid(person.uid);
                              void onAcceptConnection(conn.requestId).finally(() =>
                                setBusyUid(null)
                              );
                            }}
                            className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Accept</span>
                          </button>
                        ) : isPending && conn ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setBusyUid(person.uid);
                              void onCancelConnection(conn.requestId).finally(() =>
                                setBusyUid(null)
                              );
                            }}
                            className="flex-1 py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-semibold border border-slate-200 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                          >
                            <Clock className="w-3.5 h-3.5 text-amber-500" />
                            <span>Pending (Cancel)</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setBusyUid(person.uid);
                              void onSendConnection(person).finally(() => setBusyUid(null));
                            }}
                            className="flex-1 py-2 px-3 rounded-xl bg-[#09285C] hover:bg-[#164B91] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                          >
                            <UserPlus className="w-3.5 h-3.5 text-[#E9B52E]" />
                            <span>{isBusy ? 'Sending...' : 'Connect'}</span>
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          {hasMore && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                disabled={isLoadingMore}
                onClick={() => void handleLoadMore()}
                className="px-6 py-2.5 rounded-xl bg-white border border-slate-200 hover:border-[#164B91] text-xs font-bold text-[#09285C] shadow-xs cursor-pointer disabled:opacity-60"
              >
                {isLoadingMore ? 'Loading more profiles...' : 'Load More Verified Members'}
              </button>
            </div>
          )}
        </>
      ) : hasMore ? (
        <div className="bg-white rounded-3xl p-10 border border-dashed border-blue-200 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 border border-blue-100 text-[#164B91] flex items-center justify-center mx-auto">
            <Users className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-bold text-slate-900">
            No matches found in the initial scanned batch
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
            Additional verified records remain in Cloud Firestore. Continue searching the next
            batch or adjust your filters.
          </p>
          <div className="flex items-center justify-center gap-2 pt-1">
            <button
              type="button"
              disabled={isLoadingMore}
              onClick={() => void handleLoadMore()}
              className="px-4 py-2 rounded-xl bg-[#09285C] hover:bg-[#164B91] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              {isLoadingMore ? 'Searching more records...' : 'Continue Searching'}
            </button>
            <button
              type="button"
              onClick={resetFilters}
              className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-bold cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        </div>
      ) : (
        <EmptyState
          icon={<Users className="w-6 h-6" />}
          title="No verified members matched your filters"
          description="Try broadening your search, selecting All MSGI Branches, or clearing department/year filters."
          actionLabel="Reset Filters"
          onAction={resetFilters}
        />
      )}
    </div>
  );
};
