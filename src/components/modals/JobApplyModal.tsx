import React, { useState } from 'react';
import { X, Briefcase, FileText, Building, Send, Sparkles } from 'lucide-react';
import { JobOpportunity } from '../../types';
import { PortalIdentity } from '../../types/auth';

interface JobApplyModalProps {
  job: JobOpportunity | null;
  identity: PortalIdentity;
  onClose: () => void;
  onSubmitApplication: (jobId: string, note: string) => void;
}

function buildDefaultPitch(identity: PortalIdentity): string {
  return `Hi! I am ${identity.displayName} (MSGI ${identity.deptShort} ${identity.batch}), currently ${identity.role} at ${identity.company}. My background aligns closely with this opportunity and I would welcome a referral conversation.`;
}

export const JobApplyModal: React.FC<JobApplyModalProps> = ({
  job,
  identity,
  onClose,
  onSubmitApplication,
}) => {
  const [pitchNote, setPitchNote] = useState(() => buildDefaultPitch(identity));
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!job) return null;

  const resumeSlug = identity.displayName.trim().replace(/\s+/g, '_') || 'Alumni';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setTimeout(() => {
      onSubmitApplication(job.id, pitchNote);
      setIsSubmitting(false);
      onClose();
    }, 500);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="p-6 bg-[#09285C] text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center border border-[#E9B52E]/40">
              <Briefcase className="w-5 h-5 text-[#E9B52E]" />
            </div>
            <div>
              <h3 className="text-lg font-bold">Apply via Alumni Referral</h3>
              <p className="text-xs text-blue-200">Fast-tracked review by MSGI alumni network</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Job Summary Banner */}
        <div className="p-5 bg-blue-50/60 border-b border-blue-100 flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center p-1.5 shadow-2xs shrink-0">
            {job.companyLogo ? (
              <img src={job.companyLogo} alt={job.company} className="w-full h-full object-contain" />
            ) : (
              <Building className="w-5 h-5 text-slate-400" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <h4 className="text-sm font-bold text-slate-900 truncate">{job.title}</h4>
            <p className="text-xs text-slate-600">
              {job.company} • {job.location} ({job.workMode})
            </p>
            <div className="flex items-center gap-2 mt-1">
              <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.2 rounded border border-emerald-200">
                {job.salary}
              </span>
              <span className="text-[11px] text-slate-500">
                Referral contact: {job.postedByAlumni.name}
              </span>
            </div>
          </div>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {/* Attached Resume Indicator */}
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <FileText className="w-5 h-5 text-[#164B91]" />
              <div>
                <p className="text-xs font-bold text-slate-800">
                  {resumeSlug}_MSGI_Resume.pdf
                </p>
                <p className="text-[10px] text-slate-500">MSGI Member Profile Resume</p>
              </div>
            </div>
            <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
              Ready
            </span>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Referral Note / Elevator Pitch to Alumnus
            </label>
            <textarea
              rows={4}
              value={pitchNote}
              onChange={(e) => setPitchNote(e.target.value)}
              className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-3 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91] resize-none"
              placeholder="Highlight your key achievements..."
            />
          </div>

          <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
            <Sparkles className="w-4 h-4 text-[#E9B52E] shrink-0 mt-0.5" />
            <p className="leading-snug">
              Alumni referrals on MSGI One have a <strong>4.8x higher interview callback rate</strong> compared to regular public portal submissions.
            </p>
          </div>

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#09285C] hover:bg-[#164B91] text-white text-xs font-bold shadow-md shadow-[#09285C]/20 transition-all active:scale-95"
            >
              <Send className="w-3.5 h-3.5 text-[#E9B52E]" />
              <span>{isSubmitting ? 'Submitting...' : 'Submit Referral Application'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
