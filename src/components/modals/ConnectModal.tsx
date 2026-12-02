import React, { useState } from 'react';
import { X, UserPlus, Search, Sparkles, Send, CheckCircle2 } from 'lucide-react';
import { AlumniProfile } from '../../types';

interface ConnectModalProps {
  isOpen: boolean;
  onClose: () => void;
  alumniList: AlumniProfile[];
  onSendRequest: (alumniName: string, note: string) => void;
}

export const ConnectModal: React.FC<ConnectModalProps> = ({
  isOpen,
  onClose,
  alumniList,
  onSendRequest,
}) => {
  const [selectedAlumniId, setSelectedAlumniId] = useState<string>(alumniList[0]?.id || '');
  const [note, setNote] = useState('Hi! Fellow MSGI alumnus here. Would love to connect and follow your work!');
  const [customEmail, setCustomEmail] = useState('');
  const [activeMode, setActiveMode] = useState<'existing' | 'invite'>('existing');

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (activeMode === 'existing') {
      const selected = alumniList.find((a) => a.id === selectedAlumniId);
      if (selected) {
        onSendRequest(selected.name, note);
      }
    } else {
      if (customEmail) {
        onSendRequest(customEmail, note);
      }
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="p-6 bg-gradient-to-r from-[#09285C] to-[#164B91] text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center border border-[#E9B52E]/40">
              <UserPlus className="w-5 h-5 text-[#E9B52E]" />
            </div>
            <div>
              <h3 className="text-lg font-bold">Connect with Alumni</h3>
              <p className="text-xs text-blue-100">Grow your professional MSGI network</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab switcher */}
        <div className="px-6 pt-4 flex border-b border-slate-100">
          <button
            type="button"
            onClick={() => setActiveMode('existing')}
            className={`pb-3 text-xs font-bold border-b-2 transition-all mr-6 ${
              activeMode === 'existing'
                ? 'border-[#164B91] text-[#09285C]'
                : 'border-transparent text-slate-400 hover:text-slate-600'
            }`}
          >
            Select from MSGI Directory
          </button>
          <button
            type="button"
            onClick={() => setActiveMode('invite')}
            className={`pb-3 text-xs font-bold border-b-2 transition-all ${
              activeMode === 'invite'
                ? 'border-[#164B91] text-[#09285C]'
                : 'border-transparent text-slate-400 hover:text-slate-600'
            }`}
          >
            Invite via Email / Batch ID
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {activeMode === 'existing' ? (
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-2">
                Choose Alumni to Connect With
              </label>
              <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
                {alumniList.map((alumnus) => (
                  <label
                    key={alumnus.id}
                    className={`flex items-center gap-3 p-2.5 cursor-pointer transition-colors ${
                      selectedAlumniId === alumnus.id ? 'bg-blue-50/80' : 'hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="selectedAlumnus"
                      checked={selectedAlumniId === alumnus.id}
                      onChange={() => setSelectedAlumniId(alumnus.id)}
                      className="text-[#164B91] focus:ring-[#164B91]"
                    />
                    <img
                      src={alumnus.avatar}
                      alt={alumnus.name}
                      className="w-8 h-8 rounded-full object-cover border border-slate-200"
                    />
                    <div className="flex-1 min-w-0 text-xs">
                      <p className="font-bold text-slate-900 truncate">{alumnus.name}</p>
                      <p className="text-slate-500 truncate">
                        {alumnus.role} @ {alumnus.company} • Batch '{String(alumnus.batch).slice(2)}
                      </p>
                    </div>
                  </label>
                ))}
              </div>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Alumnus Email or MSGI Register Number
              </label>
              <input
                type="text"
                placeholder="e.g. karthik.v@alumni.msgi.edu or 311516106042"
                value={customEmail}
                onChange={(e) => setCustomEmail(e.target.value)}
                className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-3 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91]"
                required
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Personalized Introduction Note
            </label>
            <textarea
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-3 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91] resize-none"
              placeholder="Add a friendly note..."
            />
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
              className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#09285C] hover:bg-[#164B91] text-white text-xs font-bold shadow-md shadow-[#09285C]/20 transition-all active:scale-95"
            >
              <Send className="w-3.5 h-3.5 text-[#E9B52E]" />
              <span>Send Connection Request</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
