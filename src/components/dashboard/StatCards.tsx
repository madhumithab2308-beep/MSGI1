import React from 'react';
import { Users, Globe, UserCheck, Briefcase, TrendingUp, Sparkles } from 'lucide-react';
import { MAIN_STATS } from '../../data/mockStats';
import { NavTab } from '../layout/Sidebar';

interface StatCardsProps {
  onSelectTab: (tab: NavTab) => void;
}

export const StatCards: React.FC<StatCardsProps> = ({ onSelectTab }) => {
  const getIcon = (type: string) => {
    switch (type) {
      case 'users':
        return <Users className="w-6 h-6 text-[#164B91]" />;
      case 'globe':
        return <Globe className="w-6 h-6 text-emerald-600" />;
      case 'user-check':
        return <UserCheck className="w-6 h-6 text-amber-600" />;
      case 'briefcase':
        return <Briefcase className="w-6 h-6 text-indigo-600" />;
      default:
        return <Sparkles className="w-6 h-6 text-blue-600" />;
    }
  };

  const getTargetTab = (id: string): NavTab => {
    switch (id) {
      case 'total-alumni':
        return 'directory';
      case 'countries':
        return 'map';
      case 'mentors':
        return 'mentorship';
      case 'jobs':
        return 'careers';
      default:
        return 'dashboard';
    }
  };

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
      {MAIN_STATS.map((stat) => {
        const targetTab = getTargetTab(stat.id);

        return (
          <div
            key={stat.id}
            onClick={() => onSelectTab(targetTab)}
            className="group relative bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs hover:shadow-xl hover:border-blue-300 transition-all duration-300 hover:-translate-y-1 cursor-pointer flex flex-col justify-between"
          >
            {/* Top row: Icon & Trend badge */}
            <div className="flex items-center justify-between">
              <div className="w-12 h-12 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-center group-hover:scale-110 group-hover:bg-blue-50/60 transition-all duration-300">
                {getIcon(stat.icon)}
              </div>

              <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border ${stat.badgeColor}`}>
                <TrendingUp className="w-3 h-3" />
                {stat.change}
              </span>
            </div>

            {/* Middle: Number & Title */}
            <div className="mt-4">
              <div className="flex items-baseline gap-2">
                <span className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight group-hover:text-[#09285C] transition-colors">
                  {stat.value}
                </span>
              </div>
              <h3 className="text-sm font-semibold text-slate-700 mt-1">
                {stat.label}
              </h3>
            </div>

            {/* Bottom: Context description & subtle link */}
            <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
              <span className="truncate">{stat.description}</span>
              <span className="text-[#164B91] font-semibold opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                View &rarr;
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
};
