import React, { useState } from 'react';
import {
  Sparkles,
  Video,
  ArrowRight,
  Search,
} from 'lucide-react';
import { AlumniProfile } from '../../types';
import { EmptyState } from '../common/StateViews';
import { sanitizeAvatarUrl } from '../../utils/urlSanitizer';

interface MentorshipViewProps {
  mentors: AlumniProfile[];
  canRegisterAsMentor?: boolean;
  onBookSession: (mentor: AlumniProfile) => void;
  onRegisterMentor?: () => void;
}

export const MentorshipView: React.FC<MentorshipViewProps> = ({
  mentors,
  canRegisterAsMentor = false,
  onBookSession,
  onRegisterMentor,
}) => {
  const [activeCategory, setActiveCategory] = useState<string>('All');
  const [search, setSearch] = useState('');

  const mentorList = mentors.filter((m) => m.isMentor);

  const filteredMentors = mentorList.filter((m) => {
    const term = search.toLowerCase();
    const matchesSearch =
      m.name.toLowerCase().includes(term) ||
      m.company.toLowerCase().includes(term) ||
      (m.mentorTopics && m.mentorTopics.some((t) => t.toLowerCase().includes(term)));

    if (activeCategory === 'All') return matchesSearch;
    if (activeCategory === 'Tech')
      return matchesSearch && (m.deptShort === 'CSE' || m.deptShort === 'IT');
    if (activeCategory === 'Core')
      return matchesSearch && (m.deptShort === 'Mech' || m.deptShort === 'Civil');
    if (activeCategory === 'Global')
      return matchesSearch && m.country !== 'India';
    return matchesSearch;
  });

  return (
    <div className="space-y-6">
      {/* Banner */}
      <div className="bg-gradient-to-r from-[#09285C] via-[#164B91] to-[#0d3b7d] rounded-3xl p-6 sm:p-8 text-white relative overflow-hidden shadow-xl border border-white/10">
        <div className="relative z-10 max-w-2xl">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-[#E9B52E]/20 text-[#E9B52E] border border-[#E9B52E]/30 mb-3">
            <Sparkles className="w-3.5 h-3.5" />
            MSGI Mentorship Program
          </div>
          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight">
            Learn from MSGI Leaders Across the Globe
          </h1>
          <p className="mt-3 text-xs sm:text-base text-blue-100/90 leading-relaxed">
            Connect 1:1 for resume reviews, career roadmaps, graduate school applications, and technical mock interviews. Free & community-led.
          </p>

          {canRegisterAsMentor && (
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={onRegisterMentor}
                className="px-5 py-2.5 rounded-xl bg-[#E9B52E] hover:bg-[#d8a21d] text-[#09285C] text-xs font-bold transition-all shadow-md active:scale-95 cursor-pointer"
              >
                + Register as a Mentor
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/90 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-2 overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0">
          {(['All', 'Tech', 'Core', 'Global'] as const).map((cat) => (
            <button
              key={cat}
              onClick={() => setActiveCategory(cat)}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                activeCategory === cat
                  ? 'bg-[#09285C] text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {cat === 'All'
                ? 'All Mentors'
                : cat === 'Tech'
                ? 'Tech & Software'
                : cat === 'Core'
                ? 'Core Engineering'
                : 'International & Study Abroad'}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search mentor or topic..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#164B91]"
          />
        </div>
      </div>

      {/* Mentors Grid */}
      {filteredMentors.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {filteredMentors.map((mentor) => (
          <div
            key={mentor.id}
            className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs hover:shadow-xl hover:border-amber-300 transition-all flex flex-col justify-between group"
          >
            <div>
              <div className="flex items-start gap-3 mb-3">
                <img
                  src={sanitizeAvatarUrl(mentor.avatar, mentor.name)}
                  alt={mentor.name}
                  className="w-14 h-14 rounded-2xl object-cover border-2 border-slate-100 group-hover:scale-105 transition-transform"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900 truncate">{mentor.name}</h3>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                      Batch '{String(mentor.batch).slice(2)}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-[#164B91] truncate">{mentor.role}</p>
                  <p className="text-xs text-slate-500 truncate">{mentor.company} • {mentor.location}</p>
                </div>
              </div>

              {/* Mentorship Topics */}
              <div className="mt-3">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1.5">
                  Mentorship Topics:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {mentor.mentorTopics?.map((topic) => (
                    <span
                      key={topic}
                      className="text-[11px] font-medium bg-amber-50/80 text-amber-900 border border-amber-200 px-2 py-0.5 rounded-md"
                    >
                      {topic}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between">
              <span className="text-xs text-slate-500 flex items-center gap-1 font-medium">
                <Video className="w-3.5 h-3.5 text-blue-600" /> 1:1 Video Session
              </span>
              <button
                onClick={() => onBookSession(mentor)}
                className="px-4 py-2 rounded-xl bg-[#09285C] hover:bg-[#164B91] text-white text-xs font-bold transition-all shadow-xs active:scale-95 flex items-center gap-1"
              >
                <span>Book Slot</span>
                <ArrowRight className="w-3 h-3 text-[#E9B52E]" />
              </button>
            </div>
          </div>
        ))}
        </div>
      ) : (
        <EmptyState
          icon={<Sparkles className="w-6 h-6" />}
          title="No mentors matched your filter"
          description="Try clearing the topic search or switching to All Mentors."
          actionLabel="Reset Filters"
          onAction={() => {
            setActiveCategory('All');
            setSearch('');
          }}
        />
      )}
    </div>
  );
};
