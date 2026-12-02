import React from 'react';
import { Users, GraduationCap, Globe2, ArrowRight, Sparkles, Award, ShieldCheck } from 'lucide-react';
import { NavTab } from '../layout/Sidebar';
import { MsgiLogo } from '../common/MsgiLogo';

interface HeroSectionProps {
  onSelectTab: (tab: NavTab) => void;
  onExploreMap: () => void;
}

export const HeroSection: React.FC<HeroSectionProps> = ({ onSelectTab, onExploreMap }) => {
  return (
    <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#09285C] via-[#0d3475] to-[#164B91] text-white p-6 sm:p-8 lg:p-10 shadow-xl border border-white/10">
      {/* Decorative Background Elements */}
      <div className="absolute top-0 right-0 w-96 h-96 bg-[#E9B52E]/10 rounded-full blur-3xl -mr-20 -mt-20 pointer-events-none" />
      <div className="absolute bottom-0 right-1/4 w-80 h-80 bg-blue-400/10 rounded-full blur-2xl pointer-events-none" />

      {/* Decorative Grid Lines */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,#ffffff0a_1px,transparent_1px),linear-gradient(to_bottom,#ffffff0a_1px,transparent_1px)] bg-[size:32px_32px] pointer-events-none opacity-40" />

      <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-8">
        <div className="flex-1 max-w-3xl">
          {/* Top Badges */}
          <div className="flex flex-wrap items-center gap-2.5 mb-5">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#E9B52E]/20 text-[#E9B52E] border border-[#E9B52E]/40 backdrop-blur-xs">
              <Sparkles className="w-3.5 h-3.5 text-[#E9B52E]" />
              <span className="font-brand tracking-wider">MSGI One</span>
              <span>• Alumni Network</span>
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-white/10 text-blue-100 border border-white/15 backdrop-blur-xs">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span className="font-brand tracking-wide">Meenakshi Sundararajan Group of Institutions</span>
            </span>
          </div>

          {/* Main Headline */}
          <h1 className="text-2xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-white leading-tight">
            One Institution. <span className="text-[#E9B52E]">Thousands of Connections.</span> One Community.
          </h1>

          {/* Subtitle */}
          <p className="mt-4 text-sm sm:text-base lg:text-lg text-blue-100/90 max-w-2xl font-normal leading-relaxed">
            Reconnect with your roots, discover opportunities, and grow together with the MSGI alumni network.
          </p>

          {/* Quick Action Buttons */}
          <div className="mt-8 flex flex-wrap items-center gap-3 sm:gap-4">
            <button
              onClick={() => onSelectTab('directory')}
              className="flex items-center gap-2 px-5 py-3 rounded-xl bg-[#E9B52E] hover:bg-[#d8a21c] text-[#09285C] font-bold text-sm shadow-lg shadow-[#E9B52E]/25 transition-all hover:scale-102 active:scale-98"
            >
              <Users className="w-4 h-4" />
              <span>Explore Alumni</span>
              <ArrowRight className="w-4 h-4 ml-0.5" />
            </button>

            <button
              onClick={() => onSelectTab('mentorship')}
              className="flex items-center gap-2 px-5 py-3 rounded-xl bg-white/15 hover:bg-white/20 text-white font-semibold text-sm backdrop-blur-md border border-white/25 transition-all hover:scale-102 active:scale-98"
            >
              <GraduationCap className="w-4 h-4 text-[#E9B52E]" />
              <span>Find a Mentor</span>
            </button>

            <button
              onClick={onExploreMap}
              className="flex items-center gap-2 px-5 py-3 rounded-xl bg-[#09285C]/80 hover:bg-[#09285C] text-blue-100 hover:text-white font-semibold text-sm border border-blue-400/30 transition-all hover:scale-102 active:scale-98"
            >
              <Globe2 className="w-4 h-4 text-blue-300" />
              <span>View Global Network</span>
            </button>
          </div>

          {/* Bottom Social Proof Bar */}
          <div className="mt-8 pt-6 border-t border-white/15 flex flex-wrap items-center justify-between gap-4 text-xs text-blue-200/80">
            <div className="flex items-center gap-3">
              <div className="flex -space-x-2">
                <img
                  src="https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=80&q=80"
                  alt="Alum"
                  className="w-7 h-7 rounded-full border-2 border-[#09285C] object-cover"
                />
                <img
                  src="https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=80&q=80"
                  alt="Alum"
                  className="w-7 h-7 rounded-full border-2 border-[#09285C] object-cover"
                />
                <img
                  src="https://images.unsplash.com/photo-1580489944761-15a19d654956?auto=format&fit=crop&w=80&q=80"
                  alt="Alum"
                  className="w-7 h-7 rounded-full border-2 border-[#09285C] object-cover"
                />
                <img
                  src="https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=80&q=80"
                  alt="Alum"
                  className="w-7 h-7 rounded-full border-2 border-[#09285C] object-cover"
                />
              </div>
              <span>
                Joined by <strong className="text-white font-semibold">1,240+</strong> alumni this quarter
              </span>
            </div>

            <div className="flex items-center gap-4 text-blue-100 font-medium">
              <span className="flex items-center gap-1.5">
                <Award className="w-4 h-4 text-[#E9B52E]" /> Grand Reunion: <strong>Dec 19, 2026</strong>
              </span>
              <span className="hidden md:inline text-white/30">•</span>
              <span className="hidden md:inline">Kodambakkam Campus</span>
            </div>
          </div>
        </div>

        {/* Official Institutional Crest Emblem */}
        <div className="hidden md:flex shrink-0 items-center justify-center">
          <div className="rounded-2xl bg-[#FAF9F6] px-7 py-6 border-2 border-[#C6A25A]/75 shadow-2xl ring-4 ring-white/10">
            <MsgiLogo variant="full" theme="light" />
          </div>
        </div>
      </div>
    </div>
  );
};
