import React from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { NavTab, NotificationItem } from '../../types';
import { EmptyState, ErrorState } from '../common/StateViews';

interface NotificationsViewProps {
  notifications: NotificationItem[];
  error?: string | null;
  onRetry?: () => void;
  onMarkAsRead: (id: string) => void;
  onMarkAllAsRead: () => void;
  onNavigate: (tab: NavTab) => void;
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  notifications,
  error,
  onRetry,
  onMarkAsRead,
  onMarkAllAsRead,
  onNavigate,
}) => {
  const unreadCount = notifications.filter((n) => n.unread).length;

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/90 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-blue-50 text-[#09285C] border border-blue-100">
            <Bell className="w-6 h-6 text-[#164B91]" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Notifications</h1>
            <p className="text-xs sm:text-sm text-slate-500">
              {unreadCount > 0
                ? `${unreadCount} unread updates across your MSGI network`
                : 'You are all caught up'}
            </p>
          </div>
        </div>

        {unreadCount > 0 && (
          <button
            type="button"
            onClick={onMarkAllAsRead}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#09285C] hover:bg-[#164B91] text-white text-xs font-bold transition-colors self-start sm:self-auto cursor-pointer"
          >
            <CheckCheck className="w-4 h-4 text-[#E9B52E]" />
            <span>Mark All as Read</span>
          </button>
        )}
      </div>

      {error && notifications.length === 0 ? (
        <ErrorState
          title="Unable to Sync Notifications"
          message={error}
          onRetry={onRetry}
        />
      ) : notifications.length > 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm divide-y divide-slate-100 overflow-hidden">
          {notifications.map((item) => (
            <div
              key={item.id}
              onClick={() => {
                onMarkAsRead(item.id);
                if (item.targetTab) {
                  onNavigate(item.targetTab);
                }
              }}
              className={`p-5 flex items-start justify-between gap-4 cursor-pointer transition-colors ${
                item.unread ? 'bg-blue-50/60 hover:bg-blue-50' : 'hover:bg-slate-50'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  {item.unread && <span className="w-2 h-2 rounded-full bg-[#164B91] shrink-0" />}
                  <p className="text-sm font-semibold text-slate-900">{item.title}</p>
                </div>
                {item.message && <p className="text-xs text-slate-600">{item.message}</p>}
                <p className="text-[11px] text-slate-400">{item.time}</p>
              </div>

              {item.targetTab && (
                <span className="text-xs font-bold text-[#164B91] shrink-0">Open &rarr;</span>
              )}
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<Bell className="w-6 h-6" />}
          title="No notifications"
          description="Activity from connections, mentorships, referrals, and events will appear here."
        />
      )}
    </div>
  );
};
