import React, { useMemo, useState } from 'react';
import {
  Building2,
  Search,
  GraduationCap,
  Briefcase,
  Mail,
  Phone,
  ExternalLink,
  Lock,
  UserPlus,
  Check,
  Clock,
  MessageSquare,
  Filter,
  X,
  MapPin,
  ShieldCheck,
  ChevronRight,
} from 'lucide-react';
import { AlumniProfile, MsgiBranchCode } from '../../types';
import { MSGI_BRANCHES } from '../../data/msgiBranches';
import {
  sanitizeAvatarUrl,
  sanitizeHttpsUrl,
  sanitizeMailtoEmail,
} from '../../utils/urlSanitizer';

interface MsgiBranchesProps {
  alumni: AlumniProfile[];
  onToggleConnect: (alumniId: string) => void;
  onOpenMessage: (alumni: AlumniProfile) => void;
}

export const MsgiBranches: React.FC<MsgiBranchesProps> = ({
  alumni,
  onToggleConnect,
  onOpenMessage,
}) => {
  const [selectedBranchCode, setSelectedBranchCode] = useState<MsgiBranchCode>('MSEC');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDepartment, setSelectedDepartment] = useState('All');
  const [selectedYear, setSelectedYear] = useState('All');
  const [onlyPermittedContacts, setOnlyPermittedContacts] = useState(false);

  const selectedBranch = useMemo(
    () => MSGI_BRANCHES.find((b) => b.code === selectedBranchCode) ?? MSGI_BRANCHES[0],
    [selectedBranchCode]
  );

  // Strictly separate alumni counts per MSGI branch
  const branchAlumniCounts = useMemo(() => {
    const counts: Record<MsgiBranchCode, number> = {
      MSEC: 0,
      MSSM: 0,
      MCW: 0,
      IIET: 0,
      NEST: 0,
    };
    for (const person of alumni) {
      counts[person.branchCode] = (counts[person.branchCode] ?? 0) + 1;
    }
    return counts;
  }, [alumni]);

  // Alumni belonging exclusively to the currently selected MSGI branch
  const branchAlumni = useMemo(
    () => alumni.filter((person) => person.branchCode === selectedBranchCode),
    [alumni, selectedBranchCode]
  );

  // Dynamic filter options scoped strictly to the selected branch
  const availableDepartments = useMemo(() => {
    const set = new Set(branchAlumni.map((a) => a.department));
    return Array.from(set).sort();
  }, [branchAlumni]);

  const availableYears = useMemo(() => {
    const set = new Set(branchAlumni.map((a) => a.batch));
    return Array.from(set).sort((a, b) => b - a);
  }, [branchAlumni]);

  const filteredAlumni = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return branchAlumni.filter((person) => {
      const matchesQuery =
        !q ||
        person.name.toLowerCase().includes(q) ||
        person.department.toLowerCase().includes(q) ||
        person.deptShort.toLowerCase().includes(q) ||
        person.company.toLowerCase().includes(q) ||
        person.role.toLowerCase().includes(q) ||
        person.location.toLowerCase().includes(q) ||
        String(person.batch).includes(q);

      const matchesDepartment =
        selectedDepartment === 'All' || person.department === selectedDepartment;
      const matchesYear =
        selectedYear === 'All' || String(person.batch) === selectedYear;
      const matchesContactPermission =
        !onlyPermittedContacts || person.contactPermitted;

      return matchesQuery && matchesDepartment && matchesYear && matchesContactPermission;
    });
  }, [branchAlumni, searchQuery, selectedDepartment, selectedYear, onlyPermittedContacts]);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    selectedDepartment !== 'All' ||
    selectedYear !== 'All' ||
    onlyPermittedContacts;

  const handleSelectBranch = (code: MsgiBranchCode) => {
    setSelectedBranchCode(code);
    // Reset scoped filters so branches stay cleanly isolated
    setSearchQuery('');
    setSelectedDepartment('All');
    setSelectedYear('All');
    setOnlyPermittedContacts(false);
  };

  const resetFilters = () => {
    setSearchQuery('');
    setSelectedDepartment('All');
    setSelectedYear('All');
    setOnlyPermittedContacts(false);
  };

  return (
    <section
      id="msgi-branches-section"
      className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/90 shadow-sm space-y-6"
    >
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
          const count = branchAlumniCounts[branch.code];

          return (
            <button
              key={branch.code}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => handleSelectBranch(branch.code)}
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
                <ChevronRight
                  className={`w-3.5 h-3.5 transition-transform ${
                    isSelected ? 'translate-x-0.5' : 'group-hover:translate-x-0.5'
                  }`}
                />
              </div>
            </button>
          );
        })}
      </div>

      {/* Selected Branch Banner & Search/Filter Controls */}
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
            Showing {filteredAlumni.length} of {branchAlumni.length} {selectedBranch.code} Alumni
          </div>
        </div>

        {/* Search & Filters Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 pt-2 border-t border-slate-200/70">
          {/* Search Input */}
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
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Department Filter */}
          <div className="lg:col-span-3">
            <select
              value={selectedDepartment}
              onChange={(e) => setSelectedDepartment(e.target.value)}
              aria-label="Filter by department"
              className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91] text-slate-700"
            >
              <option value="All">All {selectedBranch.code} Departments</option>
              {availableDepartments.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>
          </div>

          {/* Graduation Year Filter */}
          <div className="lg:col-span-2">
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              aria-label="Filter by graduation year"
              className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91] text-slate-700"
            >
              <option value="All">All Years</option>
              {availableYears.map((yr) => (
                <option key={yr} value={String(yr)}>
                  Class of {yr}
                </option>
              ))}
            </select>
          </div>

          {/* Contact Permitted Toggle / Reset */}
          <div className="lg:col-span-2 flex items-center gap-2">
            <button
              type="button"
              onClick={() => setOnlyPermittedContacts(!onlyPermittedContacts)}
              className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                onlyPermittedContacts
                  ? 'bg-[#09285C] text-white border-[#09285C]'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
              title="Show only alumni who permitted contact visibility"
            >
              <Filter className="w-3.5 h-3.5" />
              <span>Contact Open</span>
            </button>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                title="Reset filters"
                className="p-2 rounded-xl bg-white border border-slate-200 text-slate-500 hover:text-rose-600 hover:border-rose-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Alumni Profiles Grid for Selected Branch */}
      {filteredAlumni.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredAlumni.map((person) => {
            const isConnected = person.connectionStatus === 'connected';
            const isPending = person.connectionStatus === 'pending';

            return (
              <article
                key={person.id}
                className="rounded-2xl border border-slate-200/90 bg-white hover:border-[#164B91]/40 hover:shadow-lg transition-all p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3.5">
                  {/* Top Row: Photo, Name, Branch Pill */}
                  <div className="flex items-start gap-3.5">
                    <div className="relative shrink-0">
                      <img
                        src={sanitizeAvatarUrl(person.avatar, person.name)}
                        alt={person.name}
                        className="w-14 h-14 rounded-2xl object-cover border-2 border-slate-100 shadow-xs"
                      />
                      <span
                        title={`${person.branchCode} Verified`}
                        className="absolute -bottom-1 -right-1 px-1.5 py-0.5 rounded-md bg-[#09285C] text-[#E9B52E] text-[9px] font-bold tracking-wider border border-white"
                      >
                        {person.branchCode}
                      </span>
                    </div>

                    <div className="flex-1 min-w-0">
                      <h4 className="text-sm font-extrabold text-slate-900 truncate">
                        {person.name}
                      </h4>
                      <p className="text-xs font-semibold text-[#164B91] flex items-center gap-1 mt-0.5">
                        <Briefcase className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{person.role}</span>
                      </p>
                      <p className="text-xs text-slate-600 font-medium truncate">
                        {person.company}
                      </p>
                    </div>
                  </div>

                  {/* Department, Graduation Year & Location */}
                  <div className="rounded-xl bg-slate-50 border border-slate-100 p-3 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 flex items-center gap-1.5 min-w-0">
                        <GraduationCap className="w-3.5 h-3.5 text-[#09285C] shrink-0" />
                        <span className="truncate font-medium text-slate-700">
                          {person.department}
                        </span>
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200/80 font-bold text-[11px] shrink-0">
                        Class of {person.batch}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{person.location}</span>
                    </div>
                  </div>

                  {/* Contact Details (Only Where Permitted) */}
                  {person.contactPermitted ? (
                    <div className="rounded-xl bg-emerald-50/60 border border-emerald-200/80 p-3 space-y-1.5 text-xs">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-800">
                        Permitted Contact Details
                      </div>
                      {sanitizeMailtoEmail(person.email) && (
                        <a
                          href={`mailto:${sanitizeMailtoEmail(person.email)}`}
                          className="flex items-center gap-1.5 text-slate-700 hover:text-[#164B91] truncate"
                        >
                          <Mail className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                          <span className="truncate">{person.email}</span>
                        </a>
                      )}
                      {person.phone && (
                        <div className="flex items-center gap-1.5 text-slate-700">
                          <Phone className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                          <span>{person.phone}</span>
                        </div>
                      )}
                      {sanitizeHttpsUrl(person.linkedinUrl) && (
                        <a
                          href={sanitizeHttpsUrl(person.linkedinUrl)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1.5 text-[#164B91] hover:underline truncate"
                        >
                          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">LinkedIn Profile</span>
                        </a>
                      )}
                    </div>
                  ) : (
                    <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 flex items-center gap-2 text-[11px] text-slate-500">
                      <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>Contact details restricted by alumni privacy preference</span>
                    </div>
                  )}
                </div>

                {/* Card Actions */}
                <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => onToggleConnect(person.id)}
                    className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      isConnected
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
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
                    ) : isPending ? (
                      <>
                        <Clock className="w-3.5 h-3.5" />
                        <span>Pending</span>
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-3.5 h-3.5 text-[#E9B52E]" />
                        <span>Connect</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenMessage(person)}
                    className="py-2 px-3 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5 text-[#164B91]" />
                    <span>Message</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 py-10 px-4 text-center space-y-2">
          <p className="text-sm font-bold text-slate-700">
            No {selectedBranch.code} alumni matched your search or filters
          </p>
          <p className="text-xs text-slate-500">
            Try clearing your search query or selecting a different department or graduation year.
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
