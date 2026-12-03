import React from 'react';
import { Settings, ShieldCheck, Lock, Sparkles, LogOut, RefreshCw } from 'lucide-react';
import { PortalIdentity } from '../../types/auth';

interface SettingsViewProps {
  identity: PortalIdentity;
  isEmailVerified: boolean;
  onRefreshClaims: () => Promise<void>;
  onToggleContactPermission: () => void;
  onToggleMentorship: () => void;
  onLogoutClick: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  identity,
  isEmailVerified,
  onRefreshClaims,
  onToggleContactPermission,
  onToggleMentorship,
  onLogoutClick,
}) => {
  const canManageAlumniVisibility =
    identity.userRole === 'alumni' ||
    (identity.userRole === 'admin' && Boolean(identity.hasAlumniProfile));
  const isAdminWithoutAlumniProfile =
    identity.userRole === 'admin' && !identity.hasAlumniProfile;

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/90 shadow-sm flex items-center gap-3">
        <div className="p-2.5 rounded-2xl bg-blue-50 text-[#09285C] border border-blue-100">
          <Settings className="w-6 h-6 text-[#164B91]" />
        </div>
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Account Settings</h1>
          <p className="text-xs sm:text-sm text-slate-500">
            Manage directory privacy, mentorship preferences, and Firebase session controls
          </p>
        </div>
      </div>

      {canManageAlumniVisibility && (
        <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-sm space-y-5">
          <h2 className="text-sm font-bold text-slate-900 pb-3 border-b border-slate-100">
            Directory &amp; Privacy Preferences
          </h2>

          <div className="flex items-center justify-between gap-4 p-4 rounded-2xl bg-slate-50 border border-slate-200/80">
            <div className="flex items-start gap-3">
              <Lock className="w-5 h-5 text-[#164B91] shrink-0 mt-0.5" />
              <div>
                <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                  Show Contact Details in MSGI Directory
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Allow verified MSGI members to view your permitted contact details.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onToggleContactPermission}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors shrink-0 cursor-pointer ${
                identity.contactPermitted
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-200 text-slate-700'
              }`}
            >
              {identity.contactPermitted ? 'Visible' : 'Restricted'}
            </button>
          </div>

          <div className="flex items-center justify-between gap-4 p-4 rounded-2xl bg-slate-50 border border-slate-200/80">
            <div className="flex items-start gap-3">
              <Sparkles className="w-5 h-5 text-[#E9B52E] shrink-0 mt-0.5" />
              <div>
                <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                  1:1 Mentorship Availability
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Appear in the MSGI Mentorship catalog for students and early-career alumni.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onToggleMentorship}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors shrink-0 cursor-pointer ${
                identity.isMentor
                  ? 'bg-[#09285C] text-white'
                  : 'bg-slate-200 text-slate-700'
              }`}
            >
              {identity.isMentor ? 'Accepting' : 'Paused'}
            </button>
          </div>
        </div>
      )}

      {isAdminWithoutAlumniProfile && (
        <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-sm space-y-2">
          <h2 className="text-sm font-bold text-slate-900">
            Directory &amp; Mentorship Preferences
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Your administrator account does not have a public alumni directory profile. Contact
            visibility and 1:1 mentorship availability toggles apply only to accounts with an active
            alumni profile.
          </p>
        </div>
      )}

      <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-sm space-y-4">
        <h2 className="text-sm font-bold text-slate-900 pb-3 border-b border-slate-100">
          Firebase Authentication &amp; Claims
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-1">
            <div className="flex items-center gap-1.5 font-bold text-emerald-900">
              <ShieldCheck className="w-4 h-4 text-emerald-700" />
              <span>Verified Portal Account</span>
            </div>
            <p className="text-emerald-800 leading-relaxed">
              Signed in as <strong>{identity.displayName}</strong> ({identity.email}). Role:{' '}
              <strong className="uppercase">{identity.userRole}</strong> &bull; Email:{' '}
              <strong>{isEmailVerified ? 'Verified' : 'Unverified'}</strong>.
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col justify-between gap-2">
            <div>
              <p className="font-bold text-slate-800">Custom Claims Synchronization</p>
              <p className="text-slate-600 mt-0.5">
                Refresh your Firebase ID token if an administrator recently updated your role.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void onRefreshClaims()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-[#164B91] hover:bg-slate-100 self-start cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh Claims</span>
            </button>
          </div>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="button"
            onClick={onLogoutClick}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out of MSGI One</span>
          </button>
        </div>
      </div>
    </div>
  );
};
