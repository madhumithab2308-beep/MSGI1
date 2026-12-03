import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Briefcase,
  Building2,
  Check,
  ChevronRight,
  Clock,
  Filter,
  GraduationCap,
  Lock,
  MapPin,
  Search,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { MSGI_BRANCHES } from '../../data/msgiBranches';
import { directoryRepository } from '../../services/firestore/directoryRepository';
import { MsgiBranchCode } from '../../types';
import { ConnectionRequestDocument } from '../../types/connection';
import { DirectoryCursor, DirectoryMemberCard } from '../../types/directory';
import { sanitizeAvatarUrl } from '../../utils/urlSanitizer';
import { ErrorState, LoadingState } from '../common/StateViews';
import { MemberDetailModal } from '../directory/MemberDetailModal';

interface MsgiBranchesProps {
  currentUid: string;
  branchCounts: Record<MsgiBranchCode, number>;
  connectionsByPartnerUid: Record<string, ConnectionRequestDocument>;
  onSendConnection: (member: DirectoryMemberCard) => Promise<void>;
  onCancelConnection: (requestId: string) => Promise<void>;
  onAcceptConnection: (requestId: string) => Promise<void>;
  onBookMentorship?: (member: DirectoryMemberCard) => void;
}

export const MsgiBranches: React.FC<MsgiBranchesProps> = ({
  currentUid,
  branchCounts,
  connectionsByPartnerUid,
  onSendConnection,
  onCancelConnection,
  onAcceptConnection,
  onBookMentorship,
}) => {
  const [selectedBranchCode, setSelectedBranchCode] = useState<MsgiBranchCode>('MSEC');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedDepartment, setSelectedDepartment] = useState('All');
  const [selectedYear, setSelectedYear] = useState('All');
  const [onlyPermittedContacts, setOnlyPermittedContacts] = useState(false);

  const [branchAlumni, setBranchAlumni] = useState<DirectoryMemberCard[]>([]);
  const [nextCursor, setNextCursor] = useState<DirectoryCursor>({});
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedMember, setSelectedMember] = useState<DirectoryMemberCard | null>(null);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const requestSeqRef = useRef(0);
  const loadingMoreRef = useRef(false);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(searchQuery.trim()), 250);
    return () => window.clearTimeout(t);
  }, [searchQuery]);

  const selectedBranch = useMemo(
    () => MSGI_BRANCHES.find((b) => b.code === selectedBranchCode) ?? MSGI_BRANCHES[0],
    [selectedBranchCode]
  );

  const loadBranchAlumni = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    loadingMoreRef.current = false;
    setIsLoading(true);
    setIsLoadingMore(false);
    setErrorMsg(null);
    setBranchAlumni([]);
    setNextCursor({});
    setHasMore(false);
    try {
      const yearNum = selectedYear !== 'All' ? Number(selectedYear) : 'All';
      const page = await directoryRepository.queryDirectoryPage(
        {
          audience: 'alumni',
          branchCode: selectedBranchCode,
          departmentId: selectedDepartment !== 'All' ? selectedDepartment : undefined,
          graduationYear: typeof yearNum === 'number' && !Number.isNaN(yearNum) ? yearNum : 'All',
          onlyPermittedContacts,
          search: debouncedSearch || undefined,
        },
        9
      );
      if (seq !== requestSeqRef.current) return;
      setBranchAlumni(page.items);
      setHasMore(page.hasMore);
      setNextCursor(page.nextCursor);
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load branch alumni.');
      setBranchAlumni([]);
      setHasMore(false);
    } finally {
      if (seq === requestSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, [
    debouncedSearch,
    onlyPermittedContacts,
    selectedBranchCode,
    selectedDepartment,
    selectedYear,
  ]);

  const handleLoadMoreBranch = async () => {
    if (!hasMore || loadingMoreRef.current || isLoadingMore) return;
    const seq = requestSeqRef.current;
    loadingMoreRef.current = true;
    setIsLoadingMore(true);
    try {
      const yearNum = selectedYear !== 'All' ? Number(selectedYear) : 'All';
      const page = await directoryRepository.queryDirectoryPage(
        {
          audience: 'alumni',
          branchCode: selectedBranchCode,
          departmentId: selectedDepartment !== 'All' ? selectedDepartment : undefined,
          graduationYear: typeof yearNum === 'number' && !Number.isNaN(yearNum) ? yearNum : 'All',
          onlyPermittedContacts,
          search: debouncedSearch || undefined,
        },
        9,
        nextCursor
      );
      if (seq !== requestSeqRef.current) return;
      setBranchAlumni((prev) => {
        const seen = new Set(prev.map((m) => m.uid));
        return [...prev, ...page.items.filter((m) => !seen.has(m.uid))];
      });
      setHasMore(page.hasMore);
      setNextCursor(page.nextCursor);
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load more branch alumni.');
    } finally {
      loadingMoreRef.current = false;
      setIsLoadingMore(false);
    }
  };

  useEffect(() => {
    void Promise.resolve().then(() => loadBranchAlumni());
  }, [loadBranchAlumni]);

  const availableDepartments = useMemo(() => {
    return Array.from(new Set(branchAlumni.map((a) => a.departmentId))).sort();
  }, [branchAlumni]);

  const availableYears = useMemo(() => {
    return Array.from(new Set(branchAlumni.map((a) => a.graduationYear))).sort((a, b) => b - a);
  }, [branchAlumni]);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    selectedDepartment !== 'All' ||
    selectedYear !== 'All' ||
    onlyPermittedContacts;

  const resetFilters = () => {
    setSearchQuery('');
    setDebouncedSearch('');
    setSelectedDepartment('All');
    setSelectedYear('All');
    setOnlyPermittedContacts(false);
  };

  return (
    <section
      id="msgi-branches-section"
      className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/90 shadow-sm space-y-6"
    >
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
        onBookMentorship={onBookMentorship}
      />

      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#09285C]/5 text-[#09285C] border border-[#09285C]/15 mb-2">
            <Building2 className="w-3.5 h-3.5 text-[#A68346]" />
            <span>Constituent Institutions</span>
          </div>
          <h2 className="font-brand text-xl sm:text-2xl font-bold text-[#09285C] tracking-wide">
            MSGI Branches
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Select an MSGI branch below to browse verified alumni exclusively from that institution.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 bg-slate-50 px-3.5 py-2 rounded-xl border border-slate-200/80 self-start sm:self-auto">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{MSGI_BRANCHES.length} MSGI Branches &bull; Branch-Isolated Directory</span>
        </div>
      </div>

      {/* Clickable MSGI Branch Cards */}
      <div
        role="tablist"
        aria-label="MSGI Branches"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5"
      >
        {MSGI_BRANCHES.map((branch) => {
          const isSelected = branch.code === selectedBranchCode;
          const count = branchCounts[branch.code] ?? 0;

          return (
            <button
              key={branch.code}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => {
                setSelectedBranchCode(branch.code);
                resetFilters();
              }}
              className={`text-left rounded-2xl p-4 border transition-all cursor-pointer flex flex-col justify-between gap-3 group ${
                isSelected
                  ? 'bg-gradient-to-br from-[#09285C] to-[#164B91] text-white border-[#E9B52E] ring-2 ring-[#E9B52E]/50 shadow-lg shadow-[#09285C]/20'
                  : 'bg-slate-50/70 hover:bg-white text-slate-800 border-slate-200/90 hover:border-[#164B91]/40 hover:shadow-md'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <span
                    className={`font-brand text-xs font-bold px-2.5 py-1 rounded-lg tracking-wider ${
                      isSelected
                        ? 'bg-[#E9B52E] text-[#09285C]'
                        : 'bg-[#09285C] text-white group-hover:bg-[#164B91]'
                    }`}
                  >
                    {branch.code}
                  </span>

                  <span
                    className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                      isSelected
                        ? 'bg-white/15 text-[#E9B52E]'
                        : 'bg-white text-slate-600 border border-slate-200'
                    }`}
                  >
                    {count} {count === 1 ? 'Alum' : 'Alumni'}
                  </span>
                </div>

                <h3
                  className={`text-xs sm:text-sm font-bold leading-snug line-clamp-2 ${
                    isSelected ? 'text-white' : 'text-slate-900'
                  }`}
                >
                  {branch.name}
                </h3>
                <p
                  className={`text-[11px] mt-1 line-clamp-1 ${
                    isSelected ? 'text-blue-200' : 'text-slate-500'
                  }`}
                >
                  {branch.shortTagline}
                </p>
              </div>

              <div
                className={`pt-2.5 border-t flex items-center justify-between text-[11px] font-semibold ${
                  isSelected
                    ? 'border-white/15 text-[#E9B52E]'
                    : 'border-slate-200/70 text-[#164B91]'
                }`}
              >
                <span>{isSelected ? 'Viewing Branch Alumni' : `Est. ${branch.established}`}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </div>
            </button>
          );
        })}
      </div>

      {/* Selected Branch Banner & Filter Controls */}
      <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-brand px-2.5 py-0.5 rounded-lg text-xs font-bold bg-[#09285C] text-[#E9B52E] tracking-wider">
                {selectedBranch.code}
              </span>
              <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                {selectedBranch.name}
              </h3>
            </div>
            <p className="text-xs text-slate-600 mt-1">
              {selectedBranch.description} <span className="text-slate-400">&bull;</span>{' '}
              <span className="font-medium text-[#164B91]">{selectedBranch.affiliation}</span>
            </p>
          </div>

          <div className="text-xs font-bold text-[#09285C] bg-white px-3 py-1.5 rounded-xl border border-slate-200 shrink-0 self-start md:self-auto">
            Showing {branchAlumni.length} verified {selectedBranch.code} Alumni
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 pt-2 border-t border-slate-200/70">
          <div className="relative lg:col-span-5">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Search ${selectedBranch.code} alumni by name, role, company...`}
              aria-label={`Search ${selectedBranch.code} alumni`}
              className="w-full pl-10 pr-8 py-2 text-xs sm:text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91] text-slate-800 placeholder:text-slate-400"
            />
          </div>

          <div className="lg:col-span-3">
            <select
              value={selectedDepartment}
              onChange={(e) => setSelectedDepartment(e.target.value)}
              aria-label="Filter by department"
              className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-200 rounded-xl text-slate-700"
            >
              <option value="All">All {selectedBranch.code} Departments</option>
              {availableDepartments.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              aria-label="Filter by graduation year"
              className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-200 rounded-xl text-slate-700"
            >
              <option value="All">All Years</option>
              {availableYears.map((yr) => (
                <option key={yr} value={String(yr)}>
                  Class of {yr}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2 flex items-center gap-2">
            <button
              type="button"
              onClick={() => setOnlyPermittedContacts((v) => !v)}
              className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                onlyPermittedContacts
                  ? 'bg-[#09285C] text-white border-[#09285C]'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>Contact Open</span>
            </button>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                title="Reset filters"
                className="p-2 rounded-xl bg-white border border-slate-200 text-slate-500 hover:text-rose-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Results */}
      {isLoading ? (
        <LoadingState compact label={`Loading verified ${selectedBranch.code} alumni...`} />
      ) : errorMsg ? (
        <ErrorState
          title="Unable to Load Branch Alumni"
          message={errorMsg}
          onRetry={() => void loadBranchAlumni()}
        />
      ) : branchAlumni.length > 0 ? (
        <>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {branchAlumni.map((person) => {
            const isSelf = person.uid === currentUid;
            const conn = connectionsByPartnerUid[person.uid];
            const isConnected = conn?.status === 'accepted';
            const isPending = conn?.status === 'pending';
            const isIncoming = isPending && conn?.receiverUid === currentUid;
            const isBusy = busyUid === person.uid;

            return (
              <article
                key={person.uid}
                className="rounded-2xl border border-slate-200/90 bg-white hover:border-[#164B91]/40 hover:shadow-lg transition-all p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3.5">
                  <div className="flex items-start gap-3.5">
                    <div className="relative shrink-0">
                      <img
                        src={sanitizeAvatarUrl(person.avatarUrl, person.displayName)}
                        alt={person.displayName}
                        className="w-14 h-14 rounded-2xl object-cover border-2 border-slate-100 shadow-xs"
                      />
                      <span className="absolute -bottom-1 -right-1 px-1.5 py-0.5 rounded-md bg-[#09285C] text-[#E9B52E] text-[9px] font-bold tracking-wider border border-white">
                        {person.branchCode}
                      </span>
                    </div>

                    <div className="flex-1 min-w-0">
                      <button
                        type="button"
                        onClick={() => setSelectedMember(person)}
                        className="text-left text-sm font-extrabold text-slate-900 hover:text-[#164B91] truncate block cursor-pointer"
                      >
                        {person.displayName}
                      </button>
                      <p className="text-xs font-semibold text-[#164B91] flex items-center gap-1 mt-0.5">
                        <Briefcase className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{person.currentRole}</span>
                      </p>
                      <p className="text-xs text-slate-600 font-medium truncate">
                        {person.company}
                      </p>
                    </div>
                  </div>

                  <div className="rounded-xl bg-slate-50 border border-slate-100 p-3 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 flex items-center gap-1.5 min-w-0">
                        <GraduationCap className="w-3.5 h-3.5 text-[#09285C] shrink-0" />
                        <span className="truncate font-medium text-slate-700">
                          {person.departmentId}
                        </span>
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200/80 font-bold text-[11px] shrink-0">
                        Class of {person.graduationYear}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{person.location}</span>
                    </div>
                  </div>

                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 flex items-center gap-2 text-[11px] text-slate-600">
                    <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>
                      {person.contactPermitted
                        ? 'Contact sharing enabled — open profile to view permitted details'
                        : 'Contact details restricted by alumni privacy preference'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setSelectedMember(person)}
                    className="py-2 px-3 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-bold cursor-pointer"
                  >
                    Details
                  </button>

                  {!isSelf && (
                    <button
                      type="button"
                      disabled={isBusy || isConnected}
                      onClick={() => {
                        setBusyUid(person.uid);
                        if (isIncoming && conn) {
                          void onAcceptConnection(conn.requestId).finally(() => setBusyUid(null));
                        } else if (isPending && conn) {
                          void onCancelConnection(conn.requestId).finally(() => setBusyUid(null));
                        } else if (!isConnected) {
                          void onSendConnection(person).finally(() => setBusyUid(null));
                        }
                      }}
                      className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-75 ${
                        isConnected
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : isIncoming
                            ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                            : isPending
                              ? 'bg-amber-50 text-amber-700 border border-amber-200'
                              : 'bg-[#09285C] hover:bg-[#164B91] text-white'
                      }`}
                    >
                      {isConnected ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Connected</span>
                        </>
                      ) : isIncoming ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Accept</span>
                        </>
                      ) : isPending ? (
                        <>
                          <Clock className="w-3.5 h-3.5" />
                          <span>Cancel Pending</span>
                        </>
                      ) : (
                        <>
                          <UserPlus className="w-3.5 h-3.5 text-[#E9B52E]" />
                          <span>{isBusy ? 'Sending...' : 'Connect'}</span>
                        </>
                      )}
                    </button>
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
              onClick={() => void handleLoadMoreBranch()}
              className="px-5 py-2 rounded-xl bg-white border border-slate-200 hover:border-[#164B91] text-xs font-bold text-[#09285C] cursor-pointer disabled:opacity-60"
            >
              {isLoadingMore ? 'Loading more alumni...' : `Load More ${selectedBranch.code} Alumni`}
            </button>
          </div>
        )}
        </>
      ) : hasMore ? (
        <div className="rounded-2xl border border-dashed border-blue-200 bg-blue-50/30 py-10 px-4 text-center space-y-2">
          <p className="text-sm font-bold text-slate-800">
            No {selectedBranch.code} alumni matched in the initial batch
          </p>
          <p className="text-xs text-slate-500">
            More verified {selectedBranch.code} profiles remain in Cloud Firestore.
          </p>
          <div className="flex items-center justify-center gap-2 pt-1">
            <button
              type="button"
              disabled={isLoadingMore}
              onClick={() => void handleLoadMoreBranch()}
              className="px-4 py-2 rounded-xl bg-[#09285C] text-white text-xs font-bold cursor-pointer hover:bg-[#164B91] disabled:opacity-60"
            >
              {isLoadingMore ? 'Searching...' : 'Continue Searching'}
            </button>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold cursor-pointer hover:bg-slate-50"
              >
                Reset Filters
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 py-10 px-4 text-center space-y-2">
          <p className="text-sm font-bold text-slate-700">
            No verified {selectedBranch.code} alumni matched your search or filters
          </p>
          <p className="text-xs text-slate-500">
            Verified alumni profiles from {selectedBranch.code} will appear here automatically.
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#09285C] text-white text-xs font-bold cursor-pointer hover:bg-[#164B91]"
            >
              Reset Filters
            </button>
          )}
        </div>
      )}
    </section>
  );
};
