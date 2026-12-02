import React, { useState } from 'react';
import { X, CheckCircle2, Ticket, Sparkles } from 'lucide-react';
import { AlumniEvent } from '../../types';
import { PortalIdentity } from '../../types/auth';

interface EventRegisterModalProps {
  event: AlumniEvent | null;
  identity: PortalIdentity;
  onClose: () => void;
  onConfirmRegistration: (eventId: string, guestCount: number) => void;
}

export const EventRegisterModal: React.FC<EventRegisterModalProps> = ({
  event,
  identity,
  onClose,
  onConfirmRegistration,
}) => {
  const [guests, setGuests] = useState<number>(0);
  const [dietary, setDietary] = useState('Vegetarian');
  const [isDone, setIsDone] = useState(() => event?.isRegistered ?? false);

  if (!event) return null;

  const handleRegister = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirmRegistration(event.id, guests);
    setIsDone(true);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="p-6 bg-gradient-to-r from-[#09285C] to-[#164B91] text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center border border-[#E9B52E]/40">
              <Ticket className="w-5 h-5 text-[#E9B52E]" />
            </div>
            <div>
              <h3 className="text-lg font-bold">Event Registration</h3>
              <p className="text-xs text-blue-200">Meenakshi Sundararajan Alumni Association</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {isDone ? (
          /* Confirmation Pass Screen */
          <div className="p-6 text-center space-y-4">
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-10 h-10" />
            </div>

            <div>
              <h4 className="text-xl font-extrabold text-slate-900">Registration Confirmed!</h4>
              <p className="text-xs text-slate-500 mt-1">
                Your entry pass has been generated for {identity.email}
              </p>
            </div>

            {/* Simulated Digital Ticket */}
            <div className="p-5 rounded-2xl bg-gradient-to-br from-[#09285C] to-[#164B91] text-white text-left relative overflow-hidden shadow-lg border border-[#E9B52E]/40">
              <div className="flex items-center justify-between pb-3 border-b border-white/20">
                <span className="text-[11px] font-bold tracking-wider text-[#E9B52E] uppercase">
                  MSGI ALUMNI DIGITAL PASS
                </span>
                <span className="text-xs font-mono bg-white/20 px-2 py-0.5 rounded">
                  #MSGI-2026-9042
                </span>
              </div>

              <div className="mt-3">
                <h5 className="font-bold text-sm text-white">{event.title}</h5>
                <p className="text-xs text-blue-200 mt-0.5">{event.date} • {event.time}</p>
                <p className="text-xs text-slate-300 mt-0.5">{event.location}</p>
              </div>

              <div className="mt-4 pt-3 border-t border-white/15 flex items-center justify-between text-xs">
                <div>
                  <span className="text-[10px] text-blue-200 block">Attendee</span>
                  <span className="font-bold">
                    {identity.displayName} ({identity.deptShort} &apos;{String(identity.batch).slice(-2)})
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-blue-200 block">Guests</span>
                  <span className="font-bold">+{guests} Person</span>
                </div>
              </div>
            </div>

            <div className="pt-2 flex justify-center">
              <button
                onClick={onClose}
                className="px-6 py-2.5 rounded-xl bg-[#09285C] text-white text-xs font-bold hover:bg-[#164B91] transition-all"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          /* Registration Form */
          <form onSubmit={handleRegister} className="p-6 space-y-4">
            <div>
              <h4 className="text-sm font-bold text-slate-900">{event.title}</h4>
              <p className="text-xs text-slate-500 mt-0.5">{event.date} • {event.location}</p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Accompanying Guests
                </label>
                <select
                  value={guests}
                  onChange={(e) => setGuests(Number(e.target.value))}
                  className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-slate-800"
                >
                  <option value={0}>Just Myself (1 Pass)</option>
                  <option value={1}>+1 Guest (2 Passes)</option>
                  <option value={2}>+2 Family / Guests (3 Passes)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Food Preference
                </label>
                <select
                  value={dietary}
                  onChange={(e) => setDietary(e.target.value)}
                  className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-slate-800"
                >
                  <option value="Vegetarian">South Indian Veg</option>
                  <option value="Non-Vegetarian">Non-Vegetarian</option>
                  <option value="Jain">Jain / Vegan</option>
                </select>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-blue-50 border border-blue-200/80 text-xs text-blue-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#164B91] shrink-0" />
              <span>Complimentary entry for all registered MSGI alumni & family.</span>
            </div>

            <div className="pt-2 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-[#09285C] hover:bg-[#164B91] text-white text-xs font-bold shadow-md shadow-[#09285C]/20 transition-all active:scale-95"
              >
                Confirm Registration
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
