import React from 'react';
import {
  Calendar,
  MapPin,
  Users,
  CheckCircle2,
  Clock,
  Sparkles,
  Video,
  ArrowRight,
} from 'lucide-react';
import { AlumniEvent } from '../../types';
import { NavTab } from '../layout/Sidebar';

interface UpcomingEventsProps {
  events: AlumniEvent[];
  onRegisterClick: (event: AlumniEvent) => void;
  onSelectTab: (tab: NavTab) => void;
}

export const UpcomingEvents: React.FC<UpcomingEventsProps> = ({
  events,
  onRegisterClick,
  onSelectTab,
}) => {
  return (
    <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/90 shadow-sm">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-6 border-b border-slate-100">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-amber-50 text-amber-700 border border-amber-200/60">
            <Calendar className="w-5 h-5 text-[#E9B52E]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold text-slate-900 tracking-tight">
                Upcoming Events & Reunions
              </h2>
              <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-[#E9B52E]/20 text-[#09285C]">
                Flagship
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Annual meets, department jubilees, leadership mixers, and global career webinars
            </p>
          </div>
        </div>

        <button
          onClick={() => onSelectTab('events')}
          className="text-xs font-bold text-[#164B91] hover:underline flex items-center gap-1 self-start sm:self-auto"
        >
          <span>View Calendar</span>
          <span>&rarr;</span>
        </button>
      </div>

      {/* Events Grid */}
      <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
        {events.slice(0, 4).map((evt) => {
          return (
            <div
              key={evt.id}
              className="bg-slate-50/60 hover:bg-white rounded-2xl overflow-hidden border border-slate-200/80 hover:border-blue-300 hover:shadow-xl transition-all duration-300 flex flex-col justify-between group"
            >
              <div>
                {/* Event Cover Image & Badge */}
                <div className="relative h-36 w-full overflow-hidden bg-slate-200">
                  <img
                    src={evt.image}
                    alt={evt.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />

                  {/* Category Pill */}
                  <div className="absolute top-3 left-3">
                    <span className="px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-[#09285C]/90 text-[#E9B52E] backdrop-blur-xs border border-white/20">
                      {evt.category}
                    </span>
                  </div>

                  {/* Virtual or On-Campus Indicator */}
                  <div className="absolute top-3 right-3">
                    {evt.isVirtual ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-600/90 text-white backdrop-blur-xs">
                        <Video className="w-3 h-3" /> Virtual
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-600/90 text-white backdrop-blur-xs">
                        Campus
                      </span>
                    )}
                  </div>

                  {/* Date Highlight */}
                  <div className="absolute bottom-2.5 left-3 text-white">
                    <span className="text-xs font-extrabold tracking-wide drop-shadow-sm">
                      {evt.date}
                    </span>
                  </div>
                </div>

                {/* Event Details */}
                <div className="p-4">
                  <h3 className="text-sm font-bold text-slate-900 group-hover:text-[#164B91] transition-colors line-clamp-2 leading-snug">
                    {evt.title}
                  </h3>

                  <div className="mt-2.5 space-y-1.5 text-xs text-slate-500">
                    <div className="flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{evt.time}</span>
                    </div>

                    <div className="flex items-start gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                      <span className="line-clamp-1">{evt.location}</span>
                    </div>

                    <div className="flex items-center gap-1.5 text-slate-600 font-medium">
                      <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>
                        <strong className="text-slate-900">{evt.attendeesCount}</strong> alumni attending
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Bottom Register Action */}
              <div className="p-4 pt-0">
                {evt.isRegistered ? (
                  <button
                    onClick={() => onRegisterClick(evt)}
                    className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold hover:bg-emerald-100 transition-colors"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Registered • View Pass</span>
                  </button>
                ) : (
                  <button
                    onClick={() => onRegisterClick(evt)}
                    className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[#09285C] hover:bg-[#164B91] text-white text-xs font-bold transition-all shadow-xs hover:shadow-md active:scale-98"
                  >
                    <span>Register Now</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#E9B52E]" />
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
