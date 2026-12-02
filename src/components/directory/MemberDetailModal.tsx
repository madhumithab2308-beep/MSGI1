import React, { useEffect, useState } from 'react';
import {
  Briefcase,
  Check,
  Clock,
  ExternalLink,
  GraduationCap,
  Lock,
  Mail,
  MapPin,
  Phone,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react';
import { profileRepository } from '../../services/firestore/profileRepository';
import { ConnectionRequestDocument } from '../../types/connection';
import { DirectoryMemberCard } from '../../types/directory';
import { AlumniPrivateContact } from '../../types/profile';
import {
  sanitizeAvatarUrl,
  sanitizeHttpsUrl,
  sanitizeMailtoEmail,
} from '../../utils/urlSanitizer';

interface MemberDetailModalProps {
  member: DirectoryMemberCard | null;
  currentUid: string;
  connection?: ConnectionRequestDocument;
  onClose: () => void;
  onSendConnection: (member: DirectoryMemberCard) => void;
  onCancelConnection: (requestId: string) => void;
  onAcceptConnection: (requestId: string) => void;
  onRejectConnection?: (requestId: string) => void;
  onBookMentorship?: (member: DirectoryMemberCard) => void;
}

export const MemberDetailModal: React.FC<MemberDetailModalProps> = ({
  member,
  currentUid,
  connection,
  onClose,
  onSendConnection,
  onCancelConnection,
  onAcceptConnection,
  onRejectConnection,
  onBookMentorship,
}) => {
  const [contact, setContact] = useState<AlumniPrivateContact | null>(null);
  const [loadingContact, setLoadingContact] = useState(false);

  useEffect(() => {
    let active = true;
    if (!member || member.memberType !== 'alumni' || !member.contactPermitted) {
      return;
    }

    void Promise.resolve().then(async () => {
      if (!active) return;
      setLoadingContact(true);
      try {
        const res = await profileRepository.getAlumniPrivateContact(member.uid);
        if (active) setContact(res);
      } finally {
        if (active) setLoadingContact(false);
      }
    });

    return () => {
      active = false;
    };
  }, [member]);

  if (!member) return null;

  const isSelf = member.uid === currentUid;
  const isIncomingPending =
    connection?.status === 'pending' && connection.receiverUid === currentUid;
  const isOutgoingPending =
    connection?.status === 'pending' && connection.senderUid === currentUid;
  const isConnected = connection?.status === 'accepted';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div className="bg-white rounded-3xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col">
        {/* Top Banner */}
        <div className="p-6 bg-gradient-to-r from-[#09285C] to-[#164B91] text-white flex items-start justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <img
              src={sanitizeAvatarUrl(member.avatarUrl, member.displayName)}
              alt={member.displayName}
              className="w-16 h-16 rounded-2xl object-cover border-2 border-white shadow-md shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-lg font-extrabold truncate">{member.displayName}</h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-[#E9B52E] text-[#09285C]">
                  {member.memberType}
                </span>
              </div>
              <p className="text-xs text-blue-100 mt-0.5 truncate">{member.headline}</p>
              <p className="text-[11px] text-blue-200 mt-1">
                {member.branchCode} &bull; {member.departmentId} &bull; Batch{' '}
                {member.admissionYear}-{member.graduationYear}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close member profile"
            className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-6 space-y-5 overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-slate-700">
                <Briefcase className="w-3.5 h-3.5 text-[#164B91]" />
                <span>{member.memberType === 'alumni' ? 'Current Role' : 'Academic Status'}</span>
              </div>
              <p className="font-semibold text-slate-900">{member.currentRole}</p>
              <p className="text-slate-600">{member.company}</p>
              {member.industry && (
                <p className="text-[11px] text-slate-500">Industry: {member.industry}</p>
              )}
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-slate-700">
                <MapPin className="w-3.5 h-3.5 text-[#164B91]" />
                <span>Location &amp; Institution</span>
              </div>
              <p className="font-semibold text-slate-900">
                {member.location}
                {member.country ? `, ${member.country}` : ''}
              </p>
              <p className="text-slate-600 flex items-center gap-1">
                <GraduationCap className="w-3.5 h-3.5 text-slate-400" />
                <span>{member.branchName}</span>
              </p>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/80 space-y-1.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">About</h4>
            <p className="text-xs text-slate-700 leading-relaxed">
              {member.bio || 'No bio shared yet.'}
            </p>
            {member.experienceSummary && (
              <p className="text-xs text-slate-600 pt-2 border-t border-slate-200/60">
                <strong>Experience:</strong> {member.experienceSummary}
              </p>
            )}
          </div>

          {member.skills.length > 0 && (
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                Skills
              </h4>
              <div className="flex flex-wrap gap-1.5">
                {member.skills.map((skill) => (
                  <span
                    key={skill}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-medium"
                  >
                    {skill}
                  </span>
                ))}
              </div>
            </div>
          )}

          {member.memberType === 'alumni' && member.isMentor && member.mentorTopics.length > 0 && (
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-amber-800 mb-2">
                Mentorship Topics
              </h4>
              <div className="flex flex-wrap gap-1.5">
                {member.mentorTopics.map((topic) => (
                  <span
                    key={topic}
                    className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium"
                  >
                    {topic}
                  </span>
                ))}
              </div>
            </div>
          )}

          {member.memberType === 'student' && member.careerInterests.length > 0 && (
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                Career Interests
              </h4>
              <div className="flex flex-wrap gap-1.5">
                {member.careerInterests.map((interest) => (
                  <span
                    key={interest}
                    className="px-2.5 py-1 rounded-lg bg-blue-50 text-[#164B91] text-xs font-medium"
                  >
                    {interest}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Permitted Private Contact Section */}
          {member.memberType === 'alumni' && (
            <div className="rounded-2xl border p-4 text-xs space-y-1.5 bg-slate-50 border-slate-200">
              {member.contactPermitted ? (
                loadingContact ? (
                  <p className="text-slate-500">Loading permitted contact details...</p>
                ) : contact && (contact.personalEmail || contact.phone || contact.linkedinUrl) ? (
                  <>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                      Permitted Contact Details
                    </p>
                    {sanitizeMailtoEmail(contact.personalEmail) && (
                      <a
                        href={`mailto:${sanitizeMailtoEmail(contact.personalEmail)}`}
                        className="flex items-center gap-1.5 text-slate-700 hover:text-[#164B91]"
                      >
                        <Mail className="w-3.5 h-3.5 text-emerald-700" />
                        <span>{contact.personalEmail}</span>
                      </a>
                    )}
                    {contact.phone && (
                      <div className="flex items-center gap-1.5 text-slate-700">
                        <Phone className="w-3.5 h-3.5 text-emerald-700" />
                        <span>{contact.phone}</span>
                      </div>
                    )}
                    {sanitizeHttpsUrl(contact.linkedinUrl) && (
                      <a
                        href={sanitizeHttpsUrl(contact.linkedinUrl)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1.5 text-[#164B91] hover:underline"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>LinkedIn Profile</span>
                      </a>
                    )}
                  </>
                ) : (
                  <p className="text-slate-500">
                    Contact sharing is enabled, but this alumnus has not added contact fields yet.
                  </p>
                )
              ) : (
                <div className="flex items-center gap-2 text-slate-500">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span>Contact details restricted by alumni privacy preference.</span>
                </div>
              )}
            </div>
          )}

          {(sanitizeHttpsUrl(member.linkedinUrl) || sanitizeHttpsUrl(member.githubUrl)) && (
            <div className="flex items-center gap-4 text-xs">
              {sanitizeHttpsUrl(member.linkedinUrl) && (
                <a
                  href={sanitizeHttpsUrl(member.linkedinUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-bold text-[#164B91] hover:underline"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> LinkedIn
                </a>
              )}
              {sanitizeHttpsUrl(member.githubUrl) && (
                <a
                  href={sanitizeHttpsUrl(member.githubUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-bold text-slate-700 hover:underline"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> GitHub
                </a>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        {!isSelf && (
          <div className="p-4 border-t border-slate-100 bg-slate-50 flex flex-wrap items-center justify-end gap-2">
            {member.memberType === 'alumni' && member.isMentor && onBookMentorship && (
              <button
                type="button"
                onClick={() => onBookMentorship(member)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-bold cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Request Mentorship</span>
              </button>
            )}

            {isConnected ? (
              <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold">
                <Check className="w-3.5 h-3.5" />
                <span>Connected</span>
              </span>
            ) : isIncomingPending && connection ? (
              <>
                <button
                  type="button"
                  onClick={() => onAcceptConnection(connection.requestId)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Accept Connection Request</span>
                </button>
                {onRejectConnection && (
                  <button
                    type="button"
                    onClick={() => onRejectConnection(connection.requestId)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-bold cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Decline</span>
                  </button>
                )}
              </>
            ) : isOutgoingPending && connection ? (
              <button
                type="button"
                onClick={() => onCancelConnection(connection.requestId)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
              >
                <Clock className="w-3.5 h-3.5 text-amber-600" />
                <span>Cancel Pending Request</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onSendConnection(member)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#09285C] hover:bg-[#164B91] text-white text-xs font-bold cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5 text-[#E9B52E]" />
                <span>Send Connection Request</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
