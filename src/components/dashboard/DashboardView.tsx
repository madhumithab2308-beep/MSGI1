import React from 'react';
import { Award, CheckCircle2, Compass, ShieldCheck, Sparkles } from 'lucide-react';
import { DashboardNetworkSummary } from '../../services/firestore/dashboardRepository';
import { calculateProfileCompletion } from '../../services/firestore/profileRepository';
import { NavTab } from '../../types';
import { PortalIdentity } from '../../types/auth';
import { ConnectionRequestDocument } from '../../types/connection';
import { DirectoryMemberCard } from '../../types/directory';
import { MentorshipRequestDocument } from '../../types/mentorship';
import { sanitizeAvatarUrl } from '../../utils/urlSanitizer';
import { ErrorState } from '../common/StateViews';
import { HeroSection } from './HeroSection';
import { MsgiBranches } from './MsgiBranches';
import { RecentConnections } from './RecentConnections';
import { RecommendedConnections } from './RecommendedConnections';
import { StatCards } from './StatCards';

interface DashboardViewProps {
  identity: PortalIdentity;
  summary: DashboardNetworkSummary | null;
  isLoadingSummary: boolean;
  summaryError: string | null;
  onRetrySummary: () => void;
  connectionRequests: ConnectionRequestDocument[];
  mentorshipRequests: MentorshipRequestDocument[];
  connectionsByPartnerUid: Record<string, ConnectionRequestDocument>;
  onSelectTab: (tab: NavTab) => void;
  onSendConnection: (member: DirectoryMemberCard) => Promise<void>;
  onAcceptConnection: (requestId: string) => Promise<void>;
  onRejectConnection: (requestId: string) => Promise<void>;
  onCancelConnection: (requestId: string) => Promise<void>;
  onBookMentorship?: (member: DirectoryMemberCard) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  identity,
  summary,
  isLoadingSummary,
  summaryError,
  onRetrySummary,
  connectionRequests,
  mentorshipRequests,
  connectionsByPartnerUid,
  onSelectTab,
  onSendConnection,
  onAcceptConnection,
  onRejectConnection,
  onCancelConnection,
  onBookMentorship,
}) => {
  const batchShort = String(identity.batch).slice(-2);
  const completion = calculateProfileCompletion(identity);

  const acceptedConnectionsCount = connectionRequests.filter(
    (r) => r.status === 'accepted'
  ).length;
  const pendingConnectionsCount = connectionRequests.filter((r) => r.status === 'pending').length;
  const pendingMentorshipsCount = mentorshipRequests.filter((r) => r.status === 'pending').length;
  const acceptedMentorshipsCount = mentorshipRequests.filter((r) => r.status === 'accepted').length;

  const totalVerifiedMembers = summary
    ? summary.verifiedAlumniCount + summary.verifiedStudentsCount
    : undefined;

  const emptyBranchCounts = {
    MSEC: 0,
    MSSM: 0,
    MCW: 0,
    IIET: 0,
    NEST: 0,
  };

  return (
    <div className="space-y-8">
      <div id="hero-section">
        <HeroSection
          totalVerifiedMembers={totalVerifiedMembers}
          onSelectTab={onSelectTab}
          onExploreProfile={() => onSelectTab('profile')}
        />
      </div>

      {summaryError && (
        <ErrorState
          title="Could Not Load Network Summary"
          message={summaryError}
          onRetry={onRetrySummary}
        />
      )}

      <div id="stats-section">
        <StatCards
          verifiedAlumniCount={summary?.verifiedAlumniCount ?? 0}
          verifiedStudentsCount={summary?.verifiedStudentsCount ?? 0}
          activeMentorsCount={summary?.activeMentorsCount ?? 0}
          acceptedConnectionsCount={acceptedConnectionsCount}
          pendingConnectionsCount={pendingConnectionsCount}
          isLoading={isLoadingSummary}
          onSelectTab={onSelectTab}
        />
      </div>

      <MsgiBranches
        currentUid={identity.uid}
        branchCounts={summary?.branchCounts ?? emptyBranchCounts}
        connectionsByPartnerUid={connectionsByPartnerUid}
        onSendConnection={onSendConnection}
        onAcceptConnection={onAcceptConnection}
        onCancelConnection={onCancelConnection}
        onBookMentorship={onBookMentorship}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-8 space-y-8">
          <div id="recent-connections-section">
            <RecentConnections
              currentUid={identity.uid}
              connectionRequests={connectionRequests}
              onAcceptRequest={onAcceptConnection}
              onRejectRequest={onRejectConnection}
              onCancelRequest={onCancelConnection}
              onSelectTab={onSelectTab}
            />
          </div>

          {/* Personalized Mentorship & Opportunities Summary */}
          <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/90 shadow-sm space-y-4">
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-amber-50 border border-amber-200/70">
                  <Sparkles className="w-5 h-5 text-[#E9B52E]" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    {identity.userRole === 'student'
                      ? 'Student Mentorship & Career Status'
                      : 'Alumni Mentoring & Networking Activity'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Live Firestore status for your authenticated MSGI account
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onSelectTab('mentorship')}
                className="text-xs font-bold text-[#164B91] hover:underline cursor-pointer"
              >
                Open Mentorship &rarr;
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80">
                <p className="text-slate-500 font-semibold">Pending Mentorship</p>
                <p className="text-2xl font-extrabold text-[#09285C] mt-1">
                  {pendingMentorshipsCount}
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80">
                <p className="text-slate-500 font-semibold">Active Mentorships</p>
                <p className="text-2xl font-extrabold text-emerald-700 mt-1">
                  {acceptedMentorshipsCount}
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80">
                <p className="text-slate-500 font-semibold">
                  {identity.userRole === 'student' ? 'Seeking Support' : 'Mentor Listing'}
                </p>
                <p className="text-sm font-bold text-slate-900 mt-2">
                  {identity.userRole === 'student'
                    ? identity.seekingMentorship || identity.seekingInternship
                      ? [
                          identity.seekingMentorship ? 'Mentorship' : null,
                          identity.seekingInternship ? 'Internships' : null,
                        ]
                          .filter(Boolean)
                          .join(' & ')
                      : 'Update preferences in Profile'
                    : identity.isMentor
                      ? 'Accepting 1:1 Requests'
                      : 'Currently Paused'}
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-4 space-y-6">
          {/* Profile Card + Completion */}
          <div
            id="profile-card-section"
            onClick={() => onSelectTab('profile')}
            className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-sm text-center relative overflow-hidden cursor-pointer hover:border-[#164B91]/40 transition-colors"
          >
            <div className="h-16 -mx-6 -mt-6 bg-gradient-to-r from-[#09285C] to-[#164B91]" />
            <div className="relative -mt-10 mb-3 inline-block">
              <img
                src={sanitizeAvatarUrl(identity.avatar, identity.displayName)}
                alt={identity.displayName}
                className="w-20 h-20 rounded-2xl object-cover border-4 border-white shadow-md mx-auto"
              />
              <span className="absolute bottom-1 right-1 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-white" />
            </div>
            <h3 className="text-base font-extrabold text-slate-900">{identity.displayName}</h3>
            <p className="text-xs font-semibold text-[#164B91] mt-0.5">{identity.role}</p>
            <p className="text-xs text-slate-500">
              {identity.company} &bull; {identity.deptShort} &apos;{batchShort}
            </p>

            <div className="mt-4 p-3 rounded-xl bg-blue-50/70 border border-blue-100 text-left space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-[#09285C]">
                <span className="flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#164B91]" />
                  Profile Completion
                </span>
                <span>{completion.percentage}%</span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-blue-100 overflow-hidden">
                <div
                  className="h-full bg-[#164B91] rounded-full"
                  style={{ width: `${completion.percentage}%` }}
                />
              </div>
            </div>
          </div>

          <div id="recommended-connections-section">
            <RecommendedConnections
              suggestions={summary?.suggestedProfiles ?? []}
              currentUserId={identity.uid}
              currentUserName={identity.displayName}
              currentUserBranchCode={identity.branchCode}
              connectionsByPartnerUid={connectionsByPartnerUid}
              onSendConnection={onSendConnection}
              onAcceptConnection={onAcceptConnection}
              onCancelConnection={onCancelConnection}
            />
          </div>

          <div className="bg-gradient-to-br from-[#09285C] to-[#164B91] rounded-3xl p-6 text-white border border-white/10 shadow-md">
            <div className="flex items-center gap-2 mb-3">
              <Award className="w-5 h-5 text-[#E9B52E]" />
              <span className="text-xs font-bold text-[#E9B52E] uppercase tracking-wider">
                Phase 3 Modules Roadmap
              </span>
            </div>
            <h4 className="text-base font-bold">Jobs, Events &amp; Direct Chat</h4>
            <p className="text-xs text-blue-100/80 mt-1 leading-relaxed">
              Alumni referral postings, event RSVPs, and encrypted direct messaging are scheduled
              for Phase 3 Firestore integration.
            </p>
          </div>

          <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-sm space-y-2.5 text-xs">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
              <Compass className="w-4 h-4 text-[#164B91]" />
              <h4 className="text-sm font-bold text-slate-900">Alumni Relations Office</h4>
            </div>
            <div className="flex items-center gap-2 font-bold text-slate-800">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Meenakshi Sundararajan Group of Institutions</span>
            </div>
            <p className="text-[11px] text-slate-500">Kodambakkam, Chennai, Tamil Nadu</p>
            <p className="text-[11px] text-[#164B91] font-bold">
              alumni@msgi.edu.in &bull; +91 44 2480 1636
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
