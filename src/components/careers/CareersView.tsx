import React, { useState } from 'react';
import {
  Briefcase,
  Search,
  MapPin,
  Clock,
  Building,
  CheckCircle2,
  Bookmark,
  PlusCircle,
} from 'lucide-react';
import { JobOpportunity } from '../../types';
import { EmptyState } from '../common/StateViews';
import { sanitizeAvatarUrl, sanitizeHttpsUrl } from '../../utils/urlSanitizer';

interface CareersViewProps {
  jobs: JobOpportunity[];
  opportunityMode?: 'jobs' | 'internships';
  canPostOpportunity?: boolean;
  onApplyClick: (job: JobOpportunity) => void;
  onToggleSave: (jobId: string) => void;
  onPostOpportunityClick?: () => void;
}

export const CareersView: React.FC<CareersViewProps> = ({
  jobs,
  opportunityMode = 'jobs',
  canPostOpportunity = false,
  onApplyClick,
  onToggleSave,
  onPostOpportunityClick,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedMode, setSelectedMode] = useState<string>('All');

  const isInternshipsMode = opportunityMode === 'internships';
  const scopedJobs = jobs.filter((j) =>
    isInternshipsMode ? j.type === 'Internship' : j.type !== 'Internship'
  );

  const filteredJobs = scopedJobs.filter((j) => {
    const term = searchTerm.toLowerCase();
    const matchesSearch =
      j.title.toLowerCase().includes(term) ||
      j.company.toLowerCase().includes(term) ||
      j.skills.some((s) => s.toLowerCase().includes(term));

    const matchesMode = selectedMode === 'All' || j.workMode === selectedMode;

    return matchesSearch && matchesMode;
  });

  return (
    <div className="space-y-6">
      {/* Banner */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/90 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 rounded-2xl bg-indigo-50 text-indigo-700 border border-indigo-100">
              <Briefcase className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
                {isInternshipsMode ? 'MSGI Student Internships' : 'MSGI Career Board & Referrals'}
              </h1>
              <p className="text-xs sm:text-sm text-slate-500">
                {isInternshipsMode
                  ? 'Internship openings and alumni-sponsored student training programs across partner companies'
                  : 'Opportunities shared directly by alumni working across Fortune 500s and high-growth startups'}
              </p>
            </div>
          </div>
        </div>

        {canPostOpportunity && (
          <button
            type="button"
            onClick={onPostOpportunityClick}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#09285C] hover:bg-[#164B91] text-white text-xs font-bold transition-all shadow-md active:scale-95 self-start md:self-auto cursor-pointer"
          >
            <PlusCircle className="w-4 h-4 text-[#E9B52E]" />
            <span>{isInternshipsMode ? 'Post an Internship' : 'Post an Opportunity'}</span>
          </button>
        )}
      </div>

      {/* Search & Filter */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/90 shadow-xs flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by job title, company, or tech stack..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91]"
          />
        </div>

        <div className="flex items-center gap-2">
          {(['All', 'Remote', 'Hybrid', 'On-site'] as const).map((mode) => (
            <button
              key={mode}
              onClick={() => setSelectedMode(mode)}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                selectedMode === mode
                  ? 'bg-[#164B91] text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>
      </div>

      {/* Jobs Grid */}
      {filteredJobs.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {filteredJobs.map((job) => (
          <div
            key={job.id}
            className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs hover:shadow-xl hover:border-indigo-300 transition-all flex flex-col justify-between group"
          >
            <div>
              <div className="flex items-start justify-between gap-3 mb-3">
                <div className="w-11 h-11 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-center p-2 shadow-2xs">
                  {sanitizeHttpsUrl(job.companyLogo) ? (
                    <img src={sanitizeHttpsUrl(job.companyLogo)} alt={job.company} className="w-full h-full object-contain" />
                  ) : (
                    <Building className="w-5 h-5 text-slate-400" />
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                    {job.workMode}
                  </span>
                  <button
                    onClick={() => onToggleSave(job.id)}
                    className={`p-1.5 rounded-lg border transition-colors ${
                      job.isSaved
                        ? 'bg-amber-50 text-amber-600 border-amber-300'
                        : 'bg-white text-slate-400 border-slate-200'
                    }`}
                  >
                    <Bookmark className="w-3.5 h-3.5" fill={job.isSaved ? 'currentColor' : 'none'} />
                  </button>
                </div>
              </div>

              <h3 className="text-sm font-bold text-slate-900 group-hover:text-[#164B91] transition-colors">
                {job.title}
              </h3>
              <p className="text-xs font-semibold text-slate-600 mt-0.5">{job.company}</p>

              <div className="mt-3 space-y-1 text-xs text-slate-500">
                <div className="flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-slate-400" />
                  <span>{job.location}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span>Exp: {job.experience}</span>
                  <span className="font-extrabold text-[#09285C] bg-blue-50 px-2 py-0.5 rounded">
                    {job.salary}
                  </span>
                </div>
              </div>

              <p className="mt-3 text-xs text-slate-600 line-clamp-2 leading-relaxed">
                {job.description}
              </p>

              {/* Skills */}
              <div className="mt-3 flex flex-wrap gap-1">
                {job.skills.map((s) => (
                  <span
                    key={s}
                    className="text-[10px] bg-slate-50 text-slate-600 px-2 py-0.5 rounded border border-slate-200"
                  >
                    {s}
                  </span>
                ))}
              </div>

              {/* Referral info */}
              <div className="mt-3 p-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-2 text-xs">
                <img
                  src={sanitizeAvatarUrl(job.postedByAlumni.avatar, job.postedByAlumni.name)}
                  alt={job.postedByAlumni.name}
                  className="w-6 h-6 rounded-full object-cover"
                />
                <span className="text-[11px] text-slate-600 truncate">
                  Referral: <strong className="text-slate-800">{job.postedByAlumni.name}</strong>
                </span>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
              <span className="text-[11px] text-slate-400 flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {job.postedDate}
              </span>

              {job.isApplied ? (
                <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Applied
                </span>
              ) : (
                <button
                  onClick={() => onApplyClick(job)}
                  className="px-4 py-1.5 rounded-xl bg-[#09285C] hover:bg-[#164B91] text-white text-xs font-bold transition-all shadow-xs active:scale-95"
                >
                  Apply Now
                </button>
              )}
            </div>
          </div>
        ))}
        </div>
      ) : (
        <EmptyState
          icon={<Briefcase className="w-6 h-6" />}
          title={
            isInternshipsMode && scopedJobs.length === 0
              ? 'No active internships posted yet'
              : 'No matching opportunities found'
          }
          description={
            isInternshipsMode && scopedJobs.length === 0
              ? 'Verified alumni-sponsored student internships will appear here once Phase 1 Firestore collections are connected.'
              : 'Try adjusting your search keywords or work-mode filter.'
          }
          actionLabel={searchTerm || selectedMode !== 'All' ? 'Clear Filters' : undefined}
          onAction={
            searchTerm || selectedMode !== 'All'
              ? () => {
                  setSearchTerm('');
                  setSelectedMode('All');
                }
              : undefined
          }
        />
      )}
    </div>
  );
};
