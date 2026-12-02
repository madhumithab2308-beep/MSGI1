import React, { useState } from 'react';
import {
  Briefcase,
  MapPin,
  Clock,
  Building,
  CheckCircle2,
  Bookmark,
} from 'lucide-react';
import { JobOpportunity } from '../../types';
import { NavTab } from '../layout/Sidebar';
import { sanitizeAvatarUrl, sanitizeHttpsUrl } from '../../utils/urlSanitizer';

interface CareerOpportunitiesProps {
  jobs: JobOpportunity[];
  onApplyClick: (job: JobOpportunity) => void;
  onToggleSave: (jobId: string) => void;
  onSelectTab: (tab: NavTab) => void;
}

export const CareerOpportunities: React.FC<CareerOpportunitiesProps> = ({
  jobs,
  onApplyClick,
  onToggleSave,
  onSelectTab,
}) => {
  const [activeFilter, setActiveFilter] = useState<'All' | 'Tech' | 'Core Engg' | 'Remote'>('All');

  const filteredJobs = jobs.filter((job) => {
    if (activeFilter === 'Remote') return job.workMode === 'Remote';
    if (activeFilter === 'Core Engg')
      return (
        job.departmentAffinity.includes('Civil Engineering') ||
        job.departmentAffinity.includes('Mechanical Engineering')
      );
    if (activeFilter === 'Tech')
      return (
        job.departmentAffinity.includes('Computer Science & Engg (CSE)') ||
        job.departmentAffinity.includes('Information Technology (IT)')
      );
    return true;
  });

  return (
    <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/90 shadow-sm">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-slate-100">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-indigo-50 text-indigo-700 border border-indigo-100">
            <Briefcase className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold text-slate-900 tracking-tight">
                Career Opportunities & Referrals
              </h2>
              <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                Alumni Direct
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Exclusive job openings and fast-tracked referrals posted directly by MSGI alumni
            </p>
          </div>
        </div>

        {/* Filter Pills & View All */}
        <div className="flex items-center gap-2 flex-wrap">
          {(['All', 'Tech', 'Core Engg', 'Remote'] as const).map((tag) => (
            <button
              key={tag}
              onClick={() => setActiveFilter(tag)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                activeFilter === tag
                  ? 'bg-[#09285C] text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {tag}
            </button>
          ))}

          <button
            onClick={() => onSelectTab('careers')}
            className="text-xs font-bold text-[#164B91] hover:underline ml-2 hidden sm:inline-block"
          >
            Explore all 320+ &rarr;
          </button>
        </div>
      </div>

      {/* Opportunities Grid */}
      <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {filteredJobs.slice(0, 6).map((job) => {
          return (
            <div
              key={job.id}
              className="bg-slate-50/70 hover:bg-white rounded-2xl p-5 border border-slate-200/80 hover:border-indigo-300 hover:shadow-xl transition-all duration-300 flex flex-col justify-between group"
            >
              <div>
                {/* Top: Company Logo + Badges + Save bookmark */}
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center p-2 shadow-2xs group-hover:scale-105 transition-transform">
                    {sanitizeHttpsUrl(job.companyLogo) ? (
                      <img
                        src={sanitizeHttpsUrl(job.companyLogo)}
                        alt={job.company}
                        className="w-full h-full object-contain"
                        onError={(e) => {
                          // Fallback icon if image fails
                          (e.currentTarget as HTMLElement).style.display = 'none';
                        }}
                      />
                    ) : (
                      <Building className="w-5 h-5 text-slate-400" />
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700">
                      {job.workMode}
                    </span>
                    <button
                      onClick={() => onToggleSave(job.id)}
                      className={`p-1.5 rounded-lg border transition-colors ${
                        job.isSaved
                          ? 'bg-amber-50 text-amber-600 border-amber-300'
                          : 'bg-white text-slate-400 border-slate-200 hover:text-slate-600'
                      }`}
                      title={job.isSaved ? 'Saved to bookmarks' : 'Save opportunity'}
                    >
                      <Bookmark className="w-3.5 h-3.5" fill={job.isSaved ? 'currentColor' : 'none'} />
                    </button>
                  </div>
                </div>

                {/* Job Title & Company */}
                <h3 className="text-sm font-bold text-slate-900 group-hover:text-[#164B91] transition-colors leading-snug">
                  {job.title}
                </h3>
                <p className="text-xs font-semibold text-slate-600 mt-0.5">{job.company}</p>

                {/* Location & Experience & Salary */}
                <div className="mt-3 space-y-1 text-xs text-slate-500">
                  <div className="flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="truncate">{job.location}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600 font-medium">Exp: {job.experience}</span>
                    <span className="font-extrabold text-[#09285C] bg-blue-50/80 px-2 py-0.5 rounded text-xs">
                      {job.salary}
                    </span>
                  </div>
                </div>

                {/* Posted by alumni badge */}
                <div className="mt-3.5 p-2 rounded-xl bg-white border border-slate-200/80 flex items-center gap-2">
                  <img
                    src={sanitizeAvatarUrl(job.postedByAlumni.avatar, job.postedByAlumni.name)}
                    alt={job.postedByAlumni.name}
                    className="w-6 h-6 rounded-full object-cover border border-slate-200"
                  />
                  <div className="min-w-0 flex-1 text-[11px]">
                    <span className="text-slate-500 block truncate">
                      Referral by <strong className="text-slate-800">{job.postedByAlumni.name}</strong> ('{String(job.postedByAlumni.batch).slice(2)})
                    </span>
                  </div>
                </div>
              </div>

              {/* Bottom: Posted Date & Apply Button */}
              <div className="mt-4 pt-3 border-t border-slate-200/70 flex items-center justify-between">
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
                    className="px-4 py-1.5 rounded-xl bg-[#09285C] hover:bg-[#164B91] text-white text-xs font-bold transition-all shadow-xs hover:shadow-md active:scale-95"
                  >
                    Apply Now
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
