import React from 'react';
import {
  Users,
  MapPin,
  Briefcase,
  Clock,
  UserPlus,
  MessageSquare,
  Sparkles,
} from 'lucide-react';
import { AlumniProfile } from '../../types';
import { NavTab } from '../layout/Sidebar';
import { sanitizeAvatarUrl } from '../../utils/urlSanitizer';

interface RecentConnectionsProps {
  alumni: AlumniProfile[];
  onToggleConnect: (alumniId: string) => void;
  onOpenMessage: (alumni: AlumniProfile) => void;
  onSelectTab: (tab: NavTab) => void;
}

export const RecentConnections: React.FC<RecentConnectionsProps> = ({
  alumni,
  onToggleConnect,
  onOpenMessage,
  onSelectTab,
}) => {
  // Show 6 sample recent connections
  const recentList = alumni.slice(0, 6);

  return (
    <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/90 shadow-sm">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-6 border-b border-slate-100">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-blue-50 text-[#09285C] border border-blue-100">
            <Users className="w-5 h-5 text-[#164B91]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold text-slate-900 tracking-tight">
                Recent Alumni Connections
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#E9B52E]/20 text-[#09285C]">
                Verified
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Fellow MSGI graduates making an impact globally across industry & academia
            </p>
          </div>
        </div>

        <button
          onClick={() => onSelectTab('directory')}
          className="text-xs font-bold text-[#164B91] hover:text-[#09285C] flex items-center gap-1 self-start sm:self-auto hover:underline"
        >
          <span>View All Alumni Directory</span>
          <span>&rarr;</span>
        </button>
      </div>

      {/* Cards Grid */}
      <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {recentList.map((person) => {
          const isPending = person.connectionStatus === 'pending';
          const isConnected = person.connectionStatus === 'connected';

          return (
            <div
              key={person.id}
              className="group relative bg-slate-50/60 hover:bg-white rounded-2xl p-5 border border-slate-200/80 hover:border-blue-300 hover:shadow-xl transition-all duration-300 flex flex-col justify-between"
            >
              <div>
                {/* Top: Avatar & Department / Batch Badge */}
                <div className="flex items-start justify-between gap-3 mb-4">
                  <div className="relative">
                    <img
                      src={sanitizeAvatarUrl(person.avatar, person.name)}
                      alt={person.name}
                      className="w-14 h-14 rounded-2xl object-cover border-2 border-white shadow-md group-hover:scale-105 transition-transform"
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
                    <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold bg-white text-slate-700 border border-slate-200 shadow-2xs">
                      Batch '{String(person.batch).slice(2)}
                    </span>
                    <span className="block text-[10px] font-medium text-slate-400 mt-0.5">
                      {person.deptShort}
                    </span>
                  </div>
                </div>

                {/* Name & Designation */}
                <h3 className="text-base font-bold text-slate-900 group-hover:text-[#09285C] transition-colors leading-snug">
                  {person.name}
                </h3>

                <p className="text-xs font-semibold text-[#164B91] mt-1 line-clamp-1">
                  {person.role}
                </p>

                <p className="text-xs text-slate-600 font-medium flex items-center gap-1.5 mt-0.5">
                  <Briefcase className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="truncate">{person.company}</span>
                </p>

                <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-1">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="truncate">{person.location}</span>
                </p>

                {/* Skills tags */}
                <div className="mt-3 flex flex-wrap gap-1">
                  {person.skills.slice(0, 3).map((skill) => (
                    <span
                      key={skill}
                      className="text-[10px] bg-white text-slate-600 px-2 py-0.5 rounded-md border border-slate-200/80 font-medium"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              </div>

              {/* Bottom Connect / Message Button */}
              <div className="mt-5 pt-3 border-t border-slate-200/60 flex items-center gap-2">
                {isConnected ? (
                  <button
                    onClick={() => onOpenMessage(person)}
                    className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-blue-50 hover:bg-blue-100 text-[#164B91] text-xs font-bold transition-all border border-blue-200"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Message</span>
                  </button>
                ) : isPending ? (
                  <button
                    onClick={() => onToggleConnect(person.id)}
                    className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-semibold transition-all border border-slate-200"
                  >
                    <Clock className="w-3.5 h-3.5 text-amber-500" />
                    <span>Request Pending</span>
                  </button>
                ) : (
                  <button
                    onClick={() => onToggleConnect(person.id)}
                    className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[#09285C] hover:bg-[#164B91] text-white text-xs font-semibold transition-all shadow-xs hover:shadow-md active:scale-98"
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
    </div>
  );
};
