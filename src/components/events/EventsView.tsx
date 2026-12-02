import React, { useState } from 'react';
import {
  CalendarDays,
  MapPin,
  Clock,
  Users,
  Video,
  CheckCircle2,
  ArrowRight,
} from 'lucide-react';
import { AlumniEvent } from '../../types';
import { EmptyState } from '../common/StateViews';

interface EventsViewProps {
  events: AlumniEvent[];
  onRegisterClick: (event: AlumniEvent) => void;
}

export const EventsView: React.FC<EventsViewProps> = ({ events, onRegisterClick }) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('All');

  const filteredEvents = events.filter((e) => {
    if (selectedCategory === 'All') return true;
    return e.category === selectedCategory;
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/90 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 rounded-2xl bg-amber-50 text-amber-700 border border-amber-200">
              <CalendarDays className="w-6 h-6 text-[#E9B52E]" />
            </div>
            <div>
              <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
                MSGI Events & Reunions
              </h1>
              <p className="text-xs sm:text-sm text-slate-500">
                Join campus reunions, technical webinars, leadership roundtables, and sports meets
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 md:pb-0">
          {(['All', 'Reunion', 'Networking', 'Webinar', 'Sports'] as const).map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                selectedCategory === cat
                  ? 'bg-[#09285C] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Events Grid */}
      {filteredEvents.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredEvents.map((evt) => (
          <div
            key={evt.id}
            className="bg-white rounded-2xl overflow-hidden border border-slate-200/90 shadow-xs hover:shadow-xl hover:border-blue-300 transition-all flex flex-col justify-between group"
          >
            <div>
              <div className="relative h-44 w-full overflow-hidden bg-slate-100">
                <img
                  src={evt.image}
                  alt={evt.title}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />

                <div className="absolute top-3 left-3">
                  <span className="px-2.5 py-1 rounded-md text-xs font-bold bg-[#09285C] text-[#E9B52E] border border-white/20">
                    {evt.category}
                  </span>
                </div>

                <div className="absolute top-3 right-3">
                  {evt.isVirtual ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold bg-blue-600 text-white">
                      <Video className="w-3.5 h-3.5" /> Virtual
                    </span>
                  ) : (
                    <span className="px-2.5 py-1 rounded-md text-xs font-bold bg-emerald-600 text-white">
                      On Campus
                    </span>
                  )}
                </div>

                <div className="absolute bottom-3 left-3 text-white">
                  <span className="text-sm font-extrabold">{evt.date}</span>
                </div>
              </div>

              <div className="p-5">
                <h3 className="text-base font-bold text-slate-900 group-hover:text-[#164B91] transition-colors leading-snug">
                  {evt.title}
                </h3>

                <div className="mt-3 space-y-1.5 text-xs text-slate-500">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-slate-400" />
                    <span>{evt.time}</span>
                  </div>
                  <div className="flex items-start gap-2">
                    <MapPin className="w-4 h-4 text-slate-400 mt-0.5" />
                    <span className="line-clamp-1">{evt.location}</span>
                  </div>
                  <div className="flex items-center gap-2 font-medium text-slate-600">
                    <Users className="w-4 h-4 text-slate-400" />
                    <span>{evt.attendeesCount} / {evt.maxCapacity} Attending</span>
                  </div>
                </div>

                <p className="mt-3 text-xs text-slate-600 line-clamp-3 leading-relaxed">
                  {evt.description}
                </p>

                {evt.speakers && evt.speakers.length > 0 && (
                  <div className="mt-4 pt-3 border-t border-slate-100">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                      Featured Keynotes:
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {evt.speakers.map((sp) => (
                        <span
                          key={sp.name}
                          className="text-[11px] bg-slate-50 text-slate-700 px-2 py-0.5 rounded font-medium border border-slate-200"
                        >
                          {sp.name} ({sp.company})
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="p-5 pt-0">
              {evt.isRegistered ? (
                <button
                  onClick={() => onRegisterClick(evt)}
                  className="w-full py-2.5 px-4 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold hover:bg-emerald-100 transition-colors flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Pass Confirmed • View Ticket</span>
                </button>
              ) : (
                <button
                  onClick={() => onRegisterClick(evt)}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#09285C] hover:bg-[#164B91] text-white text-xs font-bold transition-all shadow-xs hover:shadow-md flex items-center justify-center gap-1.5"
                >
                  <span>Register Free</span>
                  <ArrowRight className="w-4 h-4 text-[#E9B52E]" />
                </button>
              )}
            </div>
          </div>
        ))}
        </div>
      ) : (
        <EmptyState
          icon={<CalendarDays className="w-6 h-6" />}
          title="No events in this category"
          description="Select another event category or view all upcoming MSGI reunions and webinars."
          actionLabel="Show All Events"
          onAction={() => setSelectedCategory('All')}
        />
      )}
    </div>
  );
};
