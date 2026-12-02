import React from 'react';
import { ArrowRight, GraduationCap, ShieldCheck, Sparkles, Users } from 'lucide-react';
import { NavTab } from '../layout/Sidebar';
import { MsgiLogo } from '../common/MsgiLogo';

interface HeroSectionProps {
  totalVerifiedMembers?: number;
  onSelectTab: (tab: NavTab) => void;
  onExploreProfile: () => void;
}

export const HeroSection: React.FC<HeroSectionProps> = ({
  totalVerifiedMembers,
  onSelectTab,
  onExploreProfile,
}) => {
  return (
    <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#09285C] via-[#0d3475] to-[#164B91] text-white p-6 sm:p-8 lg:p-10 shadow-xl border border-white/10">
      <div className="absolute top-0 right-0 w-96 h-96 bg-[#E9B52E]/10 rounded-full blur-3xl -mr-20 -mt-20 pointer-events-none" />
      <div className="absolute bottom-0 right-1/4 w-80 h-80 bg-blue-400/10 rounded-full blur-2xl pointer-events-none" />
      <div className="absolute inset-0 bg-[linear-gradient(to_right,#ffffff0a_1px,transparent_1px),linear-gradient(to_bottom,#ffffff0a_1px,transparent_1px)] bg-[size:32px_32px] pointer-events-none opacity-40" />

      <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-8">
        <div className="flex-1 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2.5 mb-5">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#E9B52E]/20 text-[#E9B52E] border border-[#E9B52E]/40 backdrop-blur-xs">
              <Sparkles className="w-3.5 h-3.5 text-[#E9B52E]" />
              <span className="font-brand tracking-wider">MSGI One</span>
              <span>&bull; Alumni Network</span>
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-white/10 text-blue-100 border border-white/15 backdrop-blur-xs">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span className="font-brand tracking-wide">
                Meenakshi Sundararajan Group of Institutions
              </span>
            </span>
          </div>

          <h1 className="text-2xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-white leading-tight">
            One Institution. <span className="text-[#E9B52E]">Verified Connections.</span> One
            Community.
          </h1>

          <p className="mt-4 text-sm sm:text-base lg:text-lg text-blue-100/90 max-w-2xl font-normal leading-relaxed">
            Connect directly with verified MSGI alumni and students across all 5 constituent
            institutions for mentorship, referrals, and career guidance.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3 sm:gap-4">
            <button
              type="button"
              onClick={() => onSelectTab('directory')}
              className="flex items-center gap-2 px-5 py-3 rounded-xl bg-[#E9B52E] hover:bg-[#d8a21c] text-[#09285C] font-bold text-sm shadow-lg shadow-[#E9B52E]/25 transition-all cursor-pointer"
            >
              <Users className="w-4 h-4" />
              <span>Explore Directory</span>
              <ArrowRight className="w-4 h-4 ml-0.5" />
            </button>

            <button
              type="button"
              onClick={() => onSelectTab('mentorship')}
              className="flex items-center gap-2 px-5 py-3 rounded-xl bg-white/15 hover:bg-white/20 text-white font-semibold text-sm backdrop-blur-md border border-white/25 transition-all cursor-pointer"
            >
              <GraduationCap className="w-4 h-4 text-[#E9B52E]" />
              <span>Find a Mentor</span>
            </button>

            <button
              type="button"
              onClick={onExploreProfile}
              className="flex items-center gap-2 px-5 py-3 rounded-xl bg-[#09285C]/80 hover:bg-[#09285C] text-blue-100 hover:text-white font-semibold text-sm border border-blue-400/30 transition-all cursor-pointer"
            >
              <span>Complete My Profile</span>
            </button>
          </div>

          <div className="mt-8 pt-6 border-t border-white/15 flex flex-wrap items-center justify-between gap-4 text-xs text-blue-200/80">
            <span>
              {typeof totalVerifiedMembers === 'number'
                ? `${totalVerifiedMembers} active institutionally verified members in Firestore`
                : 'Institutionally verified MSGI alumni & student portal'}
            </span>
            <span className="text-blue-100 font-medium">Kodambakkam Campus &bull; Chennai</span>
          </div>
        </div>

        <div className="hidden md:flex shrink-0 items-center justify-center">
          <div className="rounded-2xl bg-[#FAF9F6] px-7 py-6 border-2 border-[#C6A25A]/75 shadow-2xl ring-4 ring-white/10">
            <MsgiLogo variant="full" theme="light" />
          </div>
        </div>
      </div>
    </div>
  );
};
