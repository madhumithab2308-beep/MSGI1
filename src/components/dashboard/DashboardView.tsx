import React, { Suspense, lazy } from 'react';
import { Award, Compass, ShieldCheck } from 'lucide-react';
import {
  ActivityPost,
  AlumniEvent,
  AlumniProfile,
  JobOpportunity,
  NavTab,
} from '../../types';
import { PortalIdentity } from '../../types/auth';
import { sanitizeAvatarUrl } from '../../utils/urlSanitizer';
import { HeroSection } from './HeroSection';
import { StatCards } from './StatCards';
import { MsgiBranches } from './MsgiBranches';
import { RecentConnections } from './RecentConnections';
import { RecommendedConnections } from './RecommendedConnections';
import { CareerOpportunities } from './CareerOpportunities';
import { UpcomingEvents } from './UpcomingEvents';
import { ActivityFeed } from './ActivityFeed';
import { ErrorBoundary } from '../common/ErrorBoundary';
import { LoadingState } from '../common/StateViews';

const GlobalAlumniMap = lazy(() =>
  import('./GlobalAlumniMap').then((mod) => ({ default: mod.GlobalAlumniMap }))
);
const AnalyticsCharts = lazy(() =>
  import('./AnalyticsCharts').then((mod) => ({ default: mod.AnalyticsCharts }))
);

interface DashboardViewProps {
  identity: PortalIdentity;
  alumniList: AlumniProfile[];
  jobsList: JobOpportunity[];
  eventsList: AlumniEvent[];
  postsList: ActivityPost[];
  onSelectTab: (tab: NavTab) => void;
  onToggleConnect: (alumniId: string) => void;
  onOpenMessage: (alumni: AlumniProfile) => void;
  onApplyClick: (job: JobOpportunity) => void;
  onToggleSaveJob: (jobId: string) => void;
  onRegisterClick: (event: AlumniEvent) => void;
  onToggleLike: (postId: string) => void;
  onAddComment: (postId: string, text: string) => void;
  onSharePost: (postId: string) => void;
  onCreatePost: (content: string) => void;
  onFeatureNotice: (title: string, message: string) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  identity,
  alumniList,
  jobsList,
  eventsList,
  postsList,
  onSelectTab,
  onToggleConnect,
  onOpenMessage,
  onApplyClick,
  onToggleSaveJob,
  onRegisterClick,
  onToggleLike,
  onAddComment,
  onSharePost,
  onCreatePost,
  onFeatureNotice,
}) => {
  const batchShort = String(identity.batch).slice(-2);

  return (
    <div className="space-y-8">
      <div id="hero-section">
        <HeroSection
          onSelectTab={onSelectTab}
          onExploreMap={() => onSelectTab('map')}
        />
      </div>

      <div id="stats-section">
        <StatCards onSelectTab={onSelectTab} />
      </div>

      <MsgiBranches
        alumni={alumniList}
        onToggleConnect={onToggleConnect}
        onOpenMessage={onOpenMessage}
      />

      <div id="global-map-section">
        <ErrorBoundary>
          <Suspense fallback={<LoadingState compact label="Loading Global Alumni Map..." />}>
            <GlobalAlumniMap />
          </Suspense>
        </ErrorBoundary>
      </div>

      <div id="analytics-section">
        <ErrorBoundary>
          <Suspense fallback={<LoadingState compact label="Loading Network Analytics..." />}>
            <AnalyticsCharts />
          </Suspense>
        </ErrorBoundary>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-8 space-y-8">
          <div id="recent-connections-section">
            <RecentConnections
              alumni={alumniList}
              onToggleConnect={onToggleConnect}
              onOpenMessage={onOpenMessage}
              onSelectTab={onSelectTab}
            />
          </div>

          <div id="careers-section">
            <CareerOpportunities
              jobs={jobsList}
              onApplyClick={onApplyClick}
              onToggleSave={onToggleSaveJob}
              onSelectTab={onSelectTab}
            />
          </div>

          <div id="events-section">
            <UpcomingEvents
              events={eventsList}
              onRegisterClick={onRegisterClick}
              onSelectTab={onSelectTab}
            />
          </div>

          <div id="activity-feed-section">
            <ActivityFeed
              posts={postsList}
              currentUserName={identity.displayName}
              currentUserAvatar={identity.avatar}
              onToggleLike={onToggleLike}
              onAddComment={onAddComment}
              onSharePost={onSharePost}
              onCreatePost={onCreatePost}
              onFeatureNotice={onFeatureNotice}
            />
          </div>
        </div>

        <div className="lg:col-span-4 space-y-6">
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

            <div className="mt-3 py-2 px-3 rounded-xl bg-emerald-50 border border-emerald-200/80 text-[11px] font-semibold text-emerald-800">
              {identity.isDevelopmentSession
                ? 'MSGI Dev Session • View Full Profile'
                : 'MSGI Verified Member • View Profile'}
            </div>
          </div>

          <div id="recommended-connections-section">
            <RecommendedConnections
              alumni={alumniList}
              currentUserId={identity.uid}
              currentUserName={identity.displayName}
              currentUserDeptShort={identity.deptShort}
              currentUserBatch={identity.batch}
              onToggleConnect={onToggleConnect}
              onOpenMessage={onOpenMessage}
            />
          </div>

          <div className="bg-gradient-to-br from-[#09285C] to-[#164B91] rounded-3xl p-6 text-white border border-white/10 shadow-md">
            <div className="flex items-center gap-2 mb-3">
              <Award className="w-5 h-5 text-[#E9B52E]" />
              <span className="text-xs font-bold text-[#E9B52E] uppercase tracking-wider">
                MSGI Hall of Fame
              </span>
            </div>

            <h4 className="text-base font-bold">2026 Distinguished Alumnus Award</h4>
            <p className="text-xs text-blue-100/80 mt-1 leading-relaxed">
              Nominations are now open for the MSGI Lifetime Achievement &amp; Global Impact Alumni
              Awards to be presented at the Grand Reunion on Dec 19.
            </p>
          </div>

          <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-sm">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-100 mb-3">
              <Compass className="w-5 h-5 text-[#164B91]" />
              <h4 className="text-sm font-bold text-slate-900">Active City Chapters</h4>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                <div>
                  <p className="font-bold text-slate-800">Chennai Core Chapter</p>
                  <p className="text-slate-500">8,420 Alumni &bull; Kodambakkam</p>
                </div>
                <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                  Main Hub
                </span>
              </div>

              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                <div>
                  <p className="font-bold text-slate-800">Silicon Valley &amp; Bay Area</p>
                  <p className="text-slate-500">1,240 Alumni &bull; US Chapter</p>
                </div>
                <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-bold">
                  Active
                </span>
              </div>

              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                <div>
                  <p className="font-bold text-slate-800">London &amp; EMEA Chapter</p>
                  <p className="text-slate-500">620 Alumni &bull; UK Chapter</p>
                </div>
                <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-bold">
                  Active
                </span>
              </div>
            </div>
          </div>

          <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200/80 text-xs text-slate-600 space-y-1.5">
            <div className="flex items-center gap-2 font-bold text-slate-800">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Alumni Relations Office</span>
            </div>
            <p className="text-[11px] text-slate-500">
              Meenakshi Sundararajan Group of Institutions, Kodambakkam, Chennai
            </p>
            <p className="text-[11px] text-[#164B91] font-bold">
              alumni@msgi.edu.in &bull; +91 44 2480 1636
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
