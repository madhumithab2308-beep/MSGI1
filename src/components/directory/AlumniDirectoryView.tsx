import React, { useState } from 'react';
import {
  Users,
  Search,
  MapPin,
  Sparkles,
  UserPlus,
  Clock,
  MessageSquare,
  Building,
} from 'lucide-react';
import { AlumniProfile, MsgiBranchCode } from '../../types';
import { DEPARTMENTS, BATCH_YEARS } from '../../data/mockStats';
import { MSGI_BRANCHES } from '../../data/msgiBranches';
import { EmptyState } from '../common/StateViews';
import { sanitizeAvatarUrl } from '../../utils/urlSanitizer';

interface AlumniDirectoryViewProps {
  alumniList: AlumniProfile[];
  onToggleConnect: (id: string) => void;
  onOpenMessage: (alumni: AlumniProfile) => void;
}

export const AlumniDirectoryView: React.FC<AlumniDirectoryViewProps> = ({
  alumniList,
  onToggleConnect,
  onOpenMessage,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedBranch, setSelectedBranch] = useState<MsgiBranchCode | 'All'>('All');
  const [selectedDept, setSelectedDept] = useState('All Departments');
  const [selectedBatch, setSelectedBatch] = useState('All Batches');
  const [onlyMentors, setOnlyMentors] = useState(false);

  const filteredAlumni = alumniList.filter((a) => {
    const term = searchTerm.toLowerCase();
    const matchesSearch =
      a.name.toLowerCase().includes(term) ||
      a.company.toLowerCase().includes(term) ||
      a.role.toLowerCase().includes(term) ||
      a.location.toLowerCase().includes(term) ||
      a.skills.some((s) => s.toLowerCase().includes(term));

    const matchesBranch = selectedBranch === 'All' || a.branchCode === selectedBranch;

    const matchesDept =
      selectedDept === 'All Departments' || a.department === selectedDept;

    const matchesBatch =
      selectedBatch === 'All Batches' ||
      (selectedBatch.includes('2021') && a.batch >= 2021) ||
      (selectedBatch.includes('2016') && a.batch >= 2016 && a.batch <= 2020) ||
      (selectedBatch.includes('2010') && a.batch >= 2010 && a.batch <= 2015) ||
      (selectedBatch.includes('Prior') && a.batch < 2010);

    const matchesMentor = !onlyMentors || a.isMentor;

    return matchesSearch && matchesBranch && matchesDept && matchesBatch && matchesMentor;
  });

  const resetFilters = () => {
    setSearchTerm('');
    setSelectedBranch('All');
    setSelectedDept('All Departments');
    setSelectedBatch('All Batches');
    setOnlyMentors(false);
  };

  return (
    <div className="space-y-6">
      {/* View Header */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/90 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 rounded-2xl bg-blue-50 text-[#09285C] border border-blue-100">
              <Users className="w-6 h-6 text-[#164B91]" />
            </div>
            <div>
              <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
                MSGI Alumni Directory
              </h1>
              <p className="text-xs sm:text-sm text-slate-500">
                Explore, connect, and collaborate with 12,500+ verified MSGI graduates worldwide
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="px-3.5 py-1.5 rounded-full text-xs font-bold bg-[#E9B52E]/20 text-[#09285C] border border-[#E9B52E]/30">
            Showing {filteredAlumni.length} of {alumniList.length} Alumni
          </span>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/90 shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by name, company, role, or skills..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <select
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
              value={selectedDept}
              onChange={(e) => setSelectedDept(e.target.value)}
              className="text-xs font-medium bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-700"
            >
              {DEPARTMENTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>

            <select
              value={selectedBatch}
              onChange={(e) => setSelectedBatch(e.target.value)}
              className="text-xs font-medium bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-700"
            >
              {BATCH_YEARS.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>

            <label className="flex items-center gap-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={onlyMentors}
                onChange={(e) => setOnlyMentors(e.target.checked)}
                className="rounded text-[#164B91] focus:ring-[#164B91]"
              />
              <Sparkles className="w-3.5 h-3.5 text-[#E9B52E]" />
              <span>Mentors Only</span>
            </label>
          </div>
        </div>
      </div>

      {/* Directory Grid */}
      {filteredAlumni.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {filteredAlumni.map((person) => {
          const isPending = person.connectionStatus === 'pending';
          const isConnected = person.connectionStatus === 'connected';

          return (
            <div
              key={person.id}
              className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs hover:shadow-xl hover:border-blue-300 transition-all duration-300 flex flex-col justify-between group"
            >
              <div>
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div className="relative">
                    <img
                      src={sanitizeAvatarUrl(person.avatar, person.name)}
                      alt={person.name}
                      className="w-14 h-14 rounded-2xl object-cover border-2 border-slate-100 group-hover:scale-105 transition-transform"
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
                    <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-[#164B91] border border-blue-200/60">
                      Batch '{String(person.batch).slice(2)}
                    </span>
                    <span className="block text-[10px] font-semibold text-slate-400 mt-1">
                      {person.deptShort}
                    </span>
                  </div>
                </div>

                <h3 className="text-base font-bold text-slate-900 group-hover:text-[#164B91] transition-colors">
                  {person.name}
                </h3>
                <p className="text-xs font-semibold text-[#164B91] mt-0.5">{person.role}</p>

                <p className="text-xs text-slate-600 flex items-center gap-1.5 mt-1 font-medium">
                  <Building className="w-3.5 h-3.5 text-slate-400" />
                  <span className="truncate">{person.company}</span>
                </p>

                <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
                  <MapPin className="w-3.5 h-3.5 text-slate-400" />
                  <span className="truncate">{person.location}</span>
                </p>

                <p className="text-xs text-slate-600 mt-2.5 line-clamp-2 leading-relaxed">
                  {person.bio}
                </p>

                {/* Skills */}
                <div className="mt-3 flex flex-wrap gap-1">
                  {person.skills.map((skill) => (
                    <span
                      key={skill}
                      className="text-[10px] bg-slate-50 text-slate-600 px-2 py-0.5 rounded-md border border-slate-200"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              </div>

              {/* Bottom Action */}
              <div className="mt-5 pt-3 border-t border-slate-100 flex items-center gap-2">
                {isConnected ? (
                  <button
                    onClick={() => onOpenMessage(person)}
                    className="w-full py-2 px-3 rounded-xl bg-blue-50 hover:bg-blue-100 text-[#164B91] text-xs font-bold transition-all border border-blue-200 flex items-center justify-center gap-1.5"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Send Message</span>
                  </button>
                ) : isPending ? (
                  <button
                    onClick={() => onToggleConnect(person.id)}
                    className="w-full py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-semibold transition-all border border-slate-200 flex items-center justify-center gap-1.5"
                  >
                    <Clock className="w-3.5 h-3.5 text-amber-500" />
                    <span>Pending</span>
                  </button>
                ) : (
                  <button
                    onClick={() => onToggleConnect(person.id)}
                    className="w-full py-2 px-3 rounded-xl bg-[#09285C] hover:bg-[#164B91] text-white text-xs font-bold transition-all shadow-xs hover:shadow-md flex items-center justify-center gap-1.5"
                  >
                    <UserPlus className="w-3.5 h-3.5 text-[#E9B52E]" />
                    <span>Connect</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
        </div>
      ) : (
        <EmptyState
          icon={<Users className="w-6 h-6" />}
          title="No matching alumni profiles"
          description="Try broadening your search terms, switching branches, or clearing the active filters."
          actionLabel="Reset Filters"
          onAction={resetFilters}
        />
      )}
    </div>
  );
};
