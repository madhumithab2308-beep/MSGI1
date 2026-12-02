import React, { useEffect, useState } from 'react';
import { Search, Send, UserPlus, X } from 'lucide-react';
import { directoryRepository } from '../../services/firestore/directoryRepository';
import { DirectoryMemberCard } from '../../types/directory';
import { sanitizeAvatarUrl } from '../../utils/urlSanitizer';

interface ConnectModalProps {
  isOpen: boolean;
  currentUid: string;
  existingPartnerUids: Set<string>;
  onClose: () => void;
  onSendRequest: (receiverUid: string, receiverName: string, note: string) => Promise<void>;
}

export const ConnectModal: React.FC<ConnectModalProps> = ({
  isOpen,
  currentUid,
  existingPartnerUids,
  onClose,
  onSendRequest,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [members, setMembers] = useState<DirectoryMemberCard[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedUid, setSelectedUid] = useState<string>('');
  const [note, setNote] = useState(
    'Hi! Fellow MSGI member here. Would love to connect and stay in touch!'
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;

    const timer = window.setTimeout(() => {
      if (!active) return;
      setIsLoading(true);
      setErrorMsg(null);
      void directoryRepository
        .queryDirectoryPage(
          {
            audience: 'all',
            search: searchTerm.trim() || undefined,
          },
          15
        )
        .then((page) => {
          if (!active) return;
          const eligible = page.items.filter(
            (m) => m.uid !== currentUid && !existingPartnerUids.has(m.uid)
          );
          setMembers(eligible);
          setSelectedUid((prev) =>
            prev && eligible.some((m) => m.uid === prev) ? prev : eligible[0]?.uid || ''
          );
        })
        .catch((err) => {
          if (!active) return;
          setErrorMsg(err instanceof Error ? err.message : 'Unable to load directory members.');
        })
        .finally(() => {
          if (active) setIsLoading(false);
        });
    }, 200);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [currentUid, existingPartnerUids, isOpen, searchTerm]);

  if (!isOpen) return null;

  const selectedMember = members.find((m) => m.uid === selectedUid);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMember) return;
    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      await onSendRequest(selectedMember.uid, selectedMember.displayName, note.trim());
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to send connection request.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden">
        <div className="p-6 bg-gradient-to-r from-[#09285C] to-[#164B91] text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center border border-[#E9B52E]/40">
              <UserPlus className="w-5 h-5 text-[#E9B52E]" />
            </div>
            <div>
              <h3 className="text-lg font-bold">Connect with MSGI Members</h3>
              <p className="text-xs text-blue-100">
                Send a verified connection request via Cloud Firestore
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close connect dialog"
            className="p-1 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-6 space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
              {errorMsg}
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Search Verified Directory
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Filter by name, company, or department..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-2">
              Choose Member to Connect With
            </label>
            {isLoading ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                Loading eligible verified members...
              </p>
            ) : members.length > 0 ? (
              <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
                {members.map((member) => (
                  <label
                    key={member.uid}
                    className={`flex items-center gap-3 p-2.5 cursor-pointer transition-colors ${
                      selectedUid === member.uid ? 'bg-blue-50/80' : 'hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="selectedMember"
                      checked={selectedUid === member.uid}
                      onChange={() => setSelectedUid(member.uid)}
                      className="text-[#164B91] focus:ring-[#164B91]"
                    />
                    <img
                      src={sanitizeAvatarUrl(member.avatarUrl, member.displayName)}
                      alt={member.displayName}
                      className="w-8 h-8 rounded-full object-cover border border-slate-200"
                    />
                    <div className="flex-1 min-w-0 text-xs">
                      <p className="font-bold text-slate-900 truncate">{member.displayName}</p>
                      <p className="text-slate-500 truncate">
                        {member.currentRole} @ {member.company} &bull; {member.branchCode} &apos;
                        {String(member.graduationYear).slice(2)}
                      </p>
                    </div>
                  </label>
                ))}
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500 text-center">
                No new eligible members matched right now. You may already have pending or accepted
                requests with listed members.
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Personalized Introduction Note
            </label>
            <textarea
              rows={3}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-3 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 resize-none"
              placeholder="Add a friendly note..."
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!selectedMember || isSubmitting}
              className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#09285C] hover:bg-[#164B91] text-white text-xs font-bold shadow-md transition-all disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5 text-[#E9B52E]" />
              <span>{isSubmitting ? 'Sending...' : 'Send Connection Request'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
