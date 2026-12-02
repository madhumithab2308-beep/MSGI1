import React, { useState } from 'react';
import { Check, Clock, UserCheck, UserPlus, Users, X } from 'lucide-react';
import { ConnectionRequestDocument } from '../../types/connection';
import { NavTab } from '../layout/Sidebar';
import { sanitizeAvatarUrl } from '../../utils/urlSanitizer';
import { EmptyState } from '../common/StateViews';

interface RecentConnectionsProps {
  currentUid: string;
  connectionRequests: ConnectionRequestDocument[];
  onAcceptRequest: (requestId: string) => Promise<void>;
  onRejectRequest: (requestId: string) => Promise<void>;
  onCancelRequest: (requestId: string) => Promise<void>;
  onSelectTab: (tab: NavTab) => void;
}

export const RecentConnections: React.FC<RecentConnectionsProps> = ({
  currentUid,
  connectionRequests,
  onAcceptRequest,
  onRejectRequest,
  onCancelRequest,
  onSelectTab,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);

  const incomingPending = connectionRequests.filter(
    (r) => r.status === 'pending' && r.receiverUid === currentUid
  );
  const outgoingPending = connectionRequests.filter(
    (r) => r.status === 'pending' && r.senderUid === currentUid
  );
  const accepted = connectionRequests.filter((r) => r.status === 'accepted');

  const runAction = async (id: string, fn: () => Promise<void>) => {
    setBusyId(id);
    try {
      await fn();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/90 shadow-sm space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 border-b border-slate-100">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-blue-50 text-[#09285C] border border-blue-100">
            <Users className="w-5 h-5 text-[#164B91]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold text-slate-900 tracking-tight">
                Connections &amp; Network Requests
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#E9B52E]/20 text-[#09285C]">
                {accepted.length} Connected
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Manage incoming invitations, outgoing requests, and accepted MSGI connections
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onSelectTab('directory')}
          className="text-xs font-bold text-[#164B91] hover:text-[#09285C] flex items-center gap-1 self-start sm:self-auto hover:underline cursor-pointer"
        >
          <span>Browse Full Directory</span>
          <span>&rarr;</span>
        </button>
      </div>

      {/* Incoming Pending */}
      {incomingPending.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#09285C]">
            Incoming Requests ({incomingPending.length})
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {incomingPending.map((req) => (
              <div
                key={req.requestId}
                className="p-4 rounded-2xl bg-blue-50/40 border border-blue-200/80 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start gap-3">
                  <img
                    src={sanitizeAvatarUrl(req.senderAvatarUrl, req.senderName)}
                    alt={req.senderName}
                    className="w-11 h-11 rounded-xl object-cover border border-white shadow-xs"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-slate-900 truncate">{req.senderName}</p>
                    <p className="text-xs text-[#164B91] font-medium truncate">
                      {req.senderRole.toUpperCase()} &bull; {req.senderBranchCode} &bull;{' '}
                      {req.senderDepartmentId}
                    </p>
                    {req.message && (
                      <p className="text-xs text-slate-600 mt-1 line-clamp-2">{req.message}</p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busyId === req.requestId}
                    onClick={() =>
                      void runAction(req.requestId, () => onAcceptRequest(req.requestId))
                    }
                    className="flex-1 py-1.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-60"
                  >
                    <Check className="w-3.5 h-3.5" /> Accept
                  </button>
                  <button
                    type="button"
                    disabled={busyId === req.requestId}
                    onClick={() =>
                      void runAction(req.requestId, () => onRejectRequest(req.requestId))
                    }
                    className="py-1.5 px-3 rounded-xl bg-white border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-60"
                  >
                    <X className="w-3.5 h-3.5" /> Decline
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Outgoing Pending */}
      {outgoingPending.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Sent Pending Requests ({outgoingPending.length})
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {outgoingPending.map((req) => (
              <div
                key={req.requestId}
                className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={sanitizeAvatarUrl(req.receiverAvatarUrl, req.receiverName)}
                    alt={req.receiverName}
                    className="w-10 h-10 rounded-xl object-cover border border-white"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 truncate">{req.receiverName}</p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {req.receiverBranchCode} &bull; {req.receiverDepartmentId}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busyId === req.requestId}
                  onClick={() =>
                    void runAction(req.requestId, () => onCancelRequest(req.requestId))
                  }
                  className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-600 hover:text-rose-600 text-xs font-semibold flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-60"
                >
                  <Clock className="w-3.5 h-3.5 text-amber-500" />
                  <span>Cancel</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Accepted Connections */}
      {accepted.length > 0 ? (
        <div className="space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-700">
            Accepted Connections ({accepted.length})
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {accepted.slice(0, 6).map((conn) => {
              const isSender = conn.senderUid === currentUid;
              const name = isSender ? conn.receiverName : conn.senderName;
              const role = isSender ? conn.receiverRole : conn.senderRole;
              const branchCode = isSender ? conn.receiverBranchCode : conn.senderBranchCode;
              const dept = isSender ? conn.receiverDepartmentId : conn.senderDepartmentId;
              const avatar = isSender ? conn.receiverAvatarUrl : conn.senderAvatarUrl;
              const headline = isSender ? conn.receiverHeadline : conn.senderHeadline;

              return (
                <div
                  key={conn.requestId}
                  className="bg-slate-50/70 rounded-2xl p-4 border border-slate-200/80 flex items-start gap-3"
                >
                  <img
                    src={sanitizeAvatarUrl(avatar, name)}
                    alt={name}
                    className="w-12 h-12 rounded-xl object-cover border border-white shadow-xs shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-slate-900 truncate">{name}</p>
                    <p className="text-xs font-semibold text-[#164B91] truncate">
                      {headline || `${role.toUpperCase()} @ ${branchCode}`}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-1 flex items-center gap-1">
                      <UserCheck className="w-3 h-3 text-emerald-600" />
                      <span>
                        {branchCode} &bull; {dept}
                      </span>
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : incomingPending.length === 0 && outgoingPending.length === 0 ? (
        <EmptyState
          icon={<UserPlus className="w-6 h-6" />}
          title="No connections or requests yet"
          description="Explore the verified student and alumni directory to send your first connection request."
          actionLabel="Find MSGI Members"
          onAction={() => onSelectTab('directory')}
        />
      ) : null}
    </div>
  );
};
