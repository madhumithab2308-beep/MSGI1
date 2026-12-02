import React, { useState } from 'react';
import {
  GraduationCap,
  Briefcase,
  MapPin,
  Sparkles,
  ShieldCheck,
  Edit3,
} from 'lucide-react';
import { PortalIdentity } from '../../types/auth';
import { sanitizeAvatarUrl } from '../../utils/urlSanitizer';

interface ProfileViewProps {
  identity: PortalIdentity;
  onUpdateBio: (bio: string) => void;
  onToggleMentorship: () => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  identity,
  onUpdateBio,
  onToggleMentorship,
}) => {
  const [isEditingBio, setIsEditingBio] = useState(false);
  const [bioText, setBioText] = useState(identity.bio);

  const companyInitials = identity.company
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('') || 'MS';

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Profile Header Card */}
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm overflow-hidden">
        {/* Banner with MSGI Colors */}
        <div className="h-44 sm:h-52 bg-gradient-to-r from-[#09285C] via-[#164B91] to-[#0d3475] relative">
          <div className="absolute inset-0 bg-[linear-gradient(to_right,#ffffff0a_1px,transparent_1px),linear-gradient(to_bottom,#ffffff0a_1px,transparent_1px)] bg-[size:24px_24px] pointer-events-none opacity-50" />
          <div className="absolute top-4 right-4 bg-white/10 backdrop-blur-md px-3 py-1 rounded-full text-xs font-semibold text-white border border-white/20">
            MSGI Verified Profile
          </div>
        </div>

        {/* Profile Info Row */}
        <div className="px-6 sm:px-8 pb-8 pt-0 relative">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 -mt-16 sm:-mt-20 mb-6">
            <div className="flex flex-col sm:flex-row sm:items-end gap-4">
              <div className="relative">
                <img
                  src={sanitizeAvatarUrl(identity.avatar, identity.displayName)}
                  alt={identity.displayName}
                  className="w-28 h-28 sm:w-36 sm:h-36 rounded-3xl object-cover border-4 border-white shadow-xl bg-white"
                />
                <span className="absolute bottom-1 right-1 w-5 h-5 rounded-full bg-emerald-500 border-2 border-white" />
              </div>

              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                    {identity.displayName}
                  </h1>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#E9B52E]/20 text-[#09285C] border border-[#E9B52E]/40 flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                    {identity.isDevelopmentSession ? 'Dev Session Profile' : 'Verified Member'}
                  </span>
                </div>

                <p className="text-xs sm:text-sm font-semibold text-[#164B91] mt-0.5">
                  {identity.headline}
                </p>

                <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-1">
                  <MapPin className="w-3.5 h-3.5 text-slate-400" />
                  <span>{identity.location}</span>
                  <span>•</span>
                  <span>
                    Batch {identity.batchLabel} ({identity.deptShort})
                  </span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => {
                  if (!isEditingBio) {
                    setBioText(identity.bio);
                  }
                  setIsEditingBio(!isEditingBio);
                }}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-colors shadow-2xs cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Profile</span>
              </button>
            </div>
          </div>

          {/* Bio Section */}
          <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/80">
            <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
              About Me
            </h3>
            {isEditingBio ? (
              <div className="space-y-2">
                <textarea
                  value={bioText}
                  onChange={(e) => setBioText(e.target.value)}
                  className="w-full text-xs bg-white border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-1 focus:ring-[#164B91]"
                  rows={3}
                />
                <button
                  type="button"
                  onClick={() => {
                    onUpdateBio(bioText);
                    setIsEditingBio(false);
                  }}
                  className="px-4 py-1.5 bg-[#09285C] text-white text-xs font-bold rounded-lg cursor-pointer"
                >
                  Save Bio
                </button>
              </div>
            ) : (
              <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">{identity.bio}</p>
            )}
          </div>

          {/* Mentorship Status Badge (Alumni & Admin only) */}
          {identity.userRole !== 'student' && (
            <div className="mt-4 p-4 rounded-2xl bg-amber-50/60 border border-amber-200/80 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Sparkles className="w-5 h-5 text-[#E9B52E]" />
                <div>
                  <h4 className="text-xs font-bold text-slate-900">Mentorship Availability</h4>
                  <p className="text-[11px] text-slate-600">
                    {identity.isMentor
                      ? 'You are currently accepting 1:1 mentorship bookings from junior students and alumni'
                      : 'Mentorship requests are currently paused on your profile'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onToggleMentorship}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  identity.isMentor
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-200 text-slate-600'
                }`}
              >
                {identity.isMentor ? 'Accepting Requests' : 'Paused'}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Grid: Education & Experience */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* MSGI Education Record */}
        <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-sm space-y-4">
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
            <GraduationCap className="w-5 h-5 text-[#164B91]" />
            <h3 className="text-sm font-bold text-slate-900">Academic Background</h3>
          </div>

          <div className="space-y-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center font-bold text-xs text-[#09285C] shrink-0">
                {identity.branchCode}
              </div>
              <div>
                <h4 className="text-xs font-bold text-slate-900">
                  {identity.branchName} ({identity.branchCode})
                </h4>
                <p className="text-xs text-slate-600 font-medium">{identity.department}</p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Batch {identity.batchLabel} &bull; {identity.email}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Professional Experience */}
        <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-sm space-y-4">
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
            <Briefcase className="w-5 h-5 text-indigo-600" />
            <h3 className="text-sm font-bold text-slate-900">Career Experience</h3>
          </div>

          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-100 flex items-center justify-center font-bold text-xs text-emerald-800 shrink-0">
                {companyInitials}
              </div>
              <div>
                <h4 className="text-xs font-bold text-slate-900">{identity.role}</h4>
                <p className="text-xs text-[#164B91] font-medium">
                  {identity.company} &bull; {identity.location}
                </p>
                {identity.skills.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {identity.skills.map((skill) => (
                      <span
                        key={skill}
                        className="text-[10px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
