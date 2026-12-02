import React, { useState } from 'react';
import { Check, Clock, Sparkles, UserPlus } from 'lucide-react';
import { ConnectionRequestDocument } from '../../types/connection';
import { DirectoryMemberCard } from '../../types/directory';
import { sanitizeAvatarUrl } from '../../utils/urlSanitizer';

interface RecommendedConnectionsProps {
  suggestions: DirectoryMemberCard[];
  currentUserId: string;
  currentUserName: string;
  currentUserBranchCode: string;
  connectionsByPartnerUid: Record<string, ConnectionRequestDocument>;
  onSendConnection: (member: DirectoryMemberCard) => Promise<void>;
  onCancelConnection: (requestId: string) => Promise<void>;
  onAcceptConnection: (requestId: string) => Promise<void>;
}

export const RecommendedConnections: React.FC<RecommendedConnectionsProps> = ({
  suggestions,
  currentUserId,
  currentUserName,
  currentUserBranchCode,
  connectionsByPartnerUid,
  onSendConnection,
  onCancelConnection,
  onAcceptConnection,
}) => {
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const eligible = suggestions.filter((m) => m.uid !== currentUserId).slice(0, 5);

  return (
    <div className="bg-white rounded-3xl p-6 sm:p-7 border border-slate-200/90 shadow-sm">
      <div className="flex items-center justify-between pb-4 border-b border-slate-100">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-amber-50 text-amber-700">
            <Sparkles className="w-5 h-5 text-[#E9B52E]" />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-bold text-slate-900">
              Suggested Verified Members
            </h3>
            <p className="text-xs text-slate-500">
              Active profiles for {currentUserName} ({currentUserBranchCode})
            </p>
          </div>
        </div>
      </div>

      {eligible.length === 0 ? (
        <p className="text-xs text-slate-500 py-6 text-center">
          No verified member suggestions available yet.
        </p>
      ) : (
        <div className="mt-4 divide-y divide-slate-100">
          {eligible.map((item) => {
            const conn = connectionsByPartnerUid[item.uid];
            const isConnected = conn?.status === 'accepted';
            const isPending = conn?.status === 'pending';
            const isIncoming = isPending && conn?.receiverUid === currentUserId;
            const isBusy = busyUid === item.uid;

            return (
              <div
                key={item.uid}
                className="py-3.5 first:pt-2 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <img
                    src={sanitizeAvatarUrl(item.avatarUrl, item.displayName)}
                    alt={item.displayName}
                    className="w-11 h-11 rounded-xl object-cover border border-slate-200 shrink-0"
                  />

                  <div className="min-w-0">
                    <h4 className="text-sm font-bold text-slate-900 truncate">
                      {item.displayName}
                    </h4>
                    <p className="text-xs text-slate-600 truncate font-medium">
                      {item.currentRole} @ <strong className="text-slate-800">{item.company}</strong>
                    </p>
                    <div className="flex items-center gap-2 text-[11px] text-slate-400 mt-0.5">
                      <span>
                        {item.branchCode} &bull; Batch {item.graduationYear} ({item.departmentId})
                      </span>
                    </div>
                  </div>
                </div>

                <div className="self-end sm:self-center shrink-0">
                  {isConnected ? (
                    <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-bold">
                      <Check className="w-3.5 h-3.5" /> Connected
                    </span>
                  ) : isIncoming && conn ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setBusyUid(item.uid);
                        void onAcceptConnection(conn.requestId).finally(() => setBusyUid(null));
                      }}
                      className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                    >
                      Accept
                    </button>
                  ) : isPending && conn ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setBusyUid(item.uid);
                        void onCancelConnection(conn.requestId).finally(() => setBusyUid(null));
                      }}
                      className="px-3.5 py-1.5 rounded-lg bg-slate-100 text-slate-600 text-xs font-semibold hover:bg-slate-200 flex items-center gap-1 cursor-pointer disabled:opacity-60"
                    >
                      <Clock className="w-3 h-3 text-amber-500" />
                      <span>Pending</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setBusyUid(item.uid);
                        void onSendConnection(item).finally(() => setBusyUid(null));
                      }}
                      className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-white border border-[#164B91] text-[#164B91] hover:bg-[#164B91] hover:text-white text-xs font-bold shadow-2xs transition-all cursor-pointer disabled:opacity-60"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>{isBusy ? 'Sending...' : 'Connect'}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
