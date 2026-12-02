import React from 'react';
import { Sparkles, UserPlus, Clock } from 'lucide-react';
import { AlumniProfile } from '../../types';
import { sanitizeAvatarUrl } from '../../utils/urlSanitizer';

interface RecommendedConnectionsProps {
  alumni: AlumniProfile[];
  currentUserId: string;
  currentUserName: string;
  currentUserDeptShort: string;
  currentUserBatch: number;
  onToggleConnect: (id: string) => void;
  onOpenMessage: (alumni: AlumniProfile) => void;
}

export const RecommendedConnections: React.FC<RecommendedConnectionsProps> = ({
  alumni,
  currentUserId,
  currentUserName,
  currentUserDeptShort,
  currentUserBatch,
  onToggleConnect,
  onOpenMessage,
}) => {
  // Select recommended alumni with high match scores (excluding active user)
  const recommendations = alumni
    .filter((a) => a.id !== currentUserId && a.matchScore && a.matchScore >= 85)
    .slice(0, 4);

  return (
    <div className="bg-white rounded-3xl p-6 sm:p-7 border border-slate-200/90 shadow-sm">
      {/* Header */}
      <div className="flex items-center justify-between pb-4 border-b border-slate-100">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-amber-50 text-amber-700">
            <Sparkles className="w-5 h-5 text-[#E9B52E]" />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-bold text-slate-900">
              Recommended Connections
            </h3>
            <p className="text-xs text-slate-500">
              Suggested for {currentUserName} based on {currentUserDeptShort} batch &apos;
              {String(currentUserBatch).slice(-2)}
            </p>
          </div>
        </div>

        <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-50 text-slate-600 border border-slate-200">
          Smart AI Match
        </span>
      </div>

      {/* Recommended List */}
      <div className="mt-4 divide-y divide-slate-100">
        {recommendations.map((item) => {
          const isPending = item.connectionStatus === 'pending';
          const isConnected = item.connectionStatus === 'connected';

          return (
            <div
              key={item.id}
              className="py-3.5 first:pt-2 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3 group"
            >
              <div className="flex items-start gap-3">
                <img
                  src={sanitizeAvatarUrl(item.avatar, item.name)}
                  alt={item.name}
                  className="w-11 h-11 rounded-xl object-cover border border-slate-200 shrink-0 group-hover:scale-105 transition-transform"
                />

                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h4 className="text-sm font-bold text-slate-900 hover:text-[#164B91] cursor-pointer">
                      {item.name}
                    </h4>
                    <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-amber-50 text-amber-800 border border-amber-200">
                      {item.matchScore}% Match
                    </span>
                  </div>

                  <p className="text-xs text-slate-600 truncate font-medium">
                    {item.role} @ <strong className="text-slate-800">{item.company}</strong>
                  </p>

                  <div className="flex items-center gap-2 text-[11px] text-slate-400 mt-0.5">
                    <span>Batch of {item.batch} ({item.deptShort})</span>
                    <span>•</span>
                    <span className="text-blue-600 font-medium">
                      {item.mutualConnections} mutual MSGI alumni
                    </span>
                  </div>
                </div>
              </div>

              {/* Action Button */}
              <div className="self-end sm:self-center shrink-0">
                {isConnected ? (
                  <button
                    onClick={() => onOpenMessage(item)}
                    className="px-3.5 py-1.5 rounded-lg bg-blue-50 text-[#164B91] text-xs font-bold hover:bg-blue-100 transition-colors"
                  >
                    Message
                  </button>
                ) : isPending ? (
                  <button
                    onClick={() => onToggleConnect(item.id)}
                    className="px-3.5 py-1.5 rounded-lg bg-slate-100 text-slate-500 text-xs font-semibold hover:bg-slate-200 transition-colors flex items-center gap-1"
                  >
                    <Clock className="w-3 h-3 text-amber-500" />
                    <span>Pending</span>
                  </button>
                ) : (
                  <button
                    onClick={() => onToggleConnect(item.id)}
                    className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-white border border-[#164B91] text-[#164B91] hover:bg-[#164B91] hover:text-white text-xs font-bold shadow-2xs transition-all active:scale-95"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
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
