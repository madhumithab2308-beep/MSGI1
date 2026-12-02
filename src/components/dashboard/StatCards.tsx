import React from 'react';
import { Briefcase, GraduationCap, Sparkles, UserCheck, Users } from 'lucide-react';
import { NavTab } from '../layout/Sidebar';

interface StatCardsProps {
  verifiedAlumniCount: number;
  verifiedStudentsCount: number;
  activeMentorsCount: number;
  acceptedConnectionsCount: number;
  pendingConnectionsCount: number;
  isLoading?: boolean;
  onSelectTab: (tab: NavTab) => void;
}

export const StatCards: React.FC<StatCardsProps> = ({
  verifiedAlumniCount,
  verifiedStudentsCount,
  activeMentorsCount,
  acceptedConnectionsCount,
  pendingConnectionsCount,
  isLoading = false,
  onSelectTab,
}) => {
  const cards: Array<{
    id: string;
    label: string;
    value: string;
    badge: string;
    description: string;
    targetTab: NavTab;
    icon: React.ReactNode;
    badgeClass: string;
  }> = [
    {
      id: 'verified-alumni',
      label: 'Verified Alumni',
      value: isLoading ? '...' : String(verifiedAlumniCount),
      badge: 'Live Directory',
      description: 'Active verified alumni profiles',
      targetTab: 'directory',
      icon: <Users className="w-6 h-6 text-[#164B91]" />,
      badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    },
    {
      id: 'verified-students',
      label: 'Verified Students',
      value: isLoading ? '...' : String(verifiedStudentsCount),
      badge: 'Enrolled Cohort',
      description: 'Active verified student profiles',
      targetTab: 'branches',
      icon: <GraduationCap className="w-6 h-6 text-emerald-600" />,
      badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    },
    {
      id: 'active-mentors',
      label: 'Available Mentors',
      value: isLoading ? '...' : String(activeMentorsCount),
      badge: '1:1 Guidance',
      description: 'Alumni open for mentorship',
      targetTab: 'mentorship',
      icon: <Sparkles className="w-6 h-6 text-amber-600" />,
      badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
    },
    {
      id: 'my-connections',
      label: 'My Connections',
      value: isLoading ? '...' : String(acceptedConnectionsCount),
      badge:
        pendingConnectionsCount > 0 ? `${pendingConnectionsCount} pending` : 'Real-Time',
      description: 'Accepted connections in your network',
      targetTab: 'directory',
      icon: <UserCheck className="w-6 h-6 text-indigo-600" />,
      badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
      {cards.map((stat) => (
        <div
          key={stat.id}
          onClick={() => onSelectTab(stat.targetTab)}
          className="group relative bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs hover:shadow-xl hover:border-blue-300 transition-all duration-300 hover:-translate-y-1 cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <div className="w-12 h-12 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-center group-hover:scale-110 group-hover:bg-blue-50/60 transition-all duration-300">
              {stat.icon}
            </div>

            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border ${stat.badgeClass}`}
            >
              <Briefcase className="w-3 h-3" />
              {stat.badge}
            </span>
          </div>

          <div className="mt-4">
            <span className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight group-hover:text-[#09285C] transition-colors">
              {stat.value}
            </span>
            <h3 className="text-sm font-semibold text-slate-700 mt-1">{stat.label}</h3>
          </div>

          <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span className="truncate">{stat.description}</span>
            <span className="text-[#164B91] font-semibold opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
              View &rarr;
            </span>
          </div>
        </div>
      ))}
    </div>
  );
};
