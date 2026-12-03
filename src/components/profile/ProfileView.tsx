import React, { useCallback, useEffect, useState } from 'react';
import {
  Briefcase,
  CheckCircle2,
  Edit3,
  ExternalLink,
  GraduationCap,
  Lock,
  MapPin,
  Save,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  calculateProfileCompletion,
  profileRepository,
} from '../../services/firestore/profileRepository';
import {
  alumniPrivateContactSchema,
  alumniProfileEditSchema,
  formatValidationError,
  studentProfileEditSchema,
} from '../../services/validationSchemas';
import { ToastMessage } from '../../types';
import { AlumniProfileDocument, PortalIdentity, StudentProfileDocument } from '../../types/auth';
import {
  AlumniEditableProfileInput,
  AlumniPrivateContact,
  StudentEditableProfileInput,
} from '../../types/profile';
import { sanitizeAvatarUrl, sanitizeHttpsUrl } from '../../utils/urlSanitizer';
import { ErrorState, LoadingState } from '../common/StateViews';

interface ProfileViewProps {
  identity: PortalIdentity;
  onProfileSaved: () => Promise<void>;
  onToggleMentorship: () => Promise<void>;
  onNotice?: (title: string, message: string, type?: ToastMessage['type']) => void;
}

function splitCommaList(value: string, maxItems: number): string[] {
  return Array.from(
    new Set(
      value
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    )
  ).slice(0, maxItems);
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  identity,
  onProfileSaved,
  onToggleMentorship,
  onNotice,
}) => {
  const isStudent = identity.userRole === 'student';
  const [studentDoc, setStudentDoc] = useState<StudentProfileDocument | null>(null);
  const [alumniDoc, setAlumniDoc] = useState<AlumniProfileDocument | null>(null);
  const [privateContact, setPrivateContact] = useState<AlumniPrivateContact>({
    personalEmail: '',
    phone: '',
    linkedinUrl: '',
  });
  const [isLoadingProfile, setIsLoadingProfile] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Student form fields
  const [studentForm, setStudentForm] = useState<StudentEditableProfileInput>({
    displayName: identity.displayName,
    avatarUrl: sanitizeHttpsUrl(identity.avatar) ?? '',
    headline: identity.headline,
    bio: identity.bio,
    skills: identity.skills,
    careerInterests: identity.careerInterests ?? [],
    seekingMentorship: Boolean(identity.seekingMentorship),
    seekingInternship: Boolean(identity.seekingInternship),
    networkingOpen: identity.networkingOpen !== false,
    currentEducation: identity.currentEducation ?? '',
    linkedinUrl: identity.linkedinUrl ?? '',
    githubUrl: identity.githubUrl ?? '',
  });
  const [skillsText, setSkillsText] = useState(identity.skills.join(', '));
  const [interestsText, setInterestsText] = useState((identity.careerInterests ?? []).join(', '));

  // Alumni form fields
  const [alumniForm, setAlumniForm] = useState<AlumniEditableProfileInput>({
    displayName: identity.displayName,
    avatarUrl: sanitizeHttpsUrl(identity.avatar) ?? '',
    headline: identity.headline,
    bio: identity.bio,
    currentRole: identity.role,
    company: identity.company,
    industry: identity.industry ?? '',
    location: identity.location,
    country: identity.country ?? 'India',
    experienceSummary: identity.experienceSummary ?? '',
    skills: identity.skills,
    isMentor: identity.isMentor,
    mentorTopics: identity.mentorTopics,
    openToInternships: Boolean(identity.openToInternships),
    contactPermitted: identity.contactPermitted,
    linkedinUrl: identity.linkedinUrl ?? '',
  });
  const [mentorTopicsText, setMentorTopicsText] = useState(identity.mentorTopics.join(', '));
  const [contactForm, setContactForm] = useState<AlumniPrivateContact>({
    personalEmail: '',
    phone: '',
    linkedinUrl: '',
  });

  const loadOwnProfile = useCallback(async () => {
    setIsLoadingProfile(true);
    setLoadError(null);
    try {
      if (isStudent) {
        const docData = await profileRepository.getStudentProfile(identity.uid);
        setStudentDoc(docData);
        if (docData) {
          setStudentForm({
            displayName: docData.displayName || identity.displayName,
            avatarUrl: docData.avatarUrl || '',
            headline: docData.headline || '',
            bio: docData.bio || '',
            skills: docData.skills ?? [],
            careerInterests: docData.careerInterests ?? [],
            seekingMentorship: Boolean(docData.seekingMentorship),
            seekingInternship: Boolean(docData.seekingInternship),
            networkingOpen: docData.networkingOpen !== false,
            currentEducation: docData.currentEducation || '',
            linkedinUrl: docData.linkedinUrl || '',
            githubUrl: docData.githubUrl || '',
          });
          setSkillsText((docData.skills ?? []).join(', '));
          setInterestsText((docData.careerInterests ?? []).join(', '));
        }
      } else {
        const [docData, contactData] = await Promise.all([
          profileRepository.getAlumniProfile(identity.uid),
          profileRepository.getAlumniPrivateContact(identity.uid),
        ]);
        setAlumniDoc(docData);
        if (docData) {
          setAlumniForm({
            displayName: docData.displayName || identity.displayName,
            avatarUrl: docData.avatarUrl || '',
            headline: docData.headline || '',
            bio: docData.bio || '',
            currentRole: docData.currentRole || '',
            company: docData.company || '',
            industry: docData.industry || '',
            location: docData.location || '',
            country: docData.country || 'India',
            experienceSummary: docData.experienceSummary || '',
            skills: docData.skills ?? [],
            isMentor: Boolean(docData.isMentor),
            mentorTopics: docData.mentorTopics ?? [],
            openToInternships: Boolean(docData.openToInternships),
            contactPermitted: Boolean(docData.contactPermitted),
            linkedinUrl: docData.linkedinUrl || '',
          });
          setSkillsText((docData.skills ?? []).join(', '));
          setMentorTopicsText((docData.mentorTopics ?? []).join(', '));
        }
        const resolvedContact = contactData ?? {
          personalEmail: '',
          phone: '',
          linkedinUrl: docData?.linkedinUrl || '',
        };
        setPrivateContact(resolvedContact);
        setContactForm(resolvedContact);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load profile details.');
    } finally {
      setIsLoadingProfile(false);
    }
  }, [identity.displayName, identity.uid, isStudent]);

  useEffect(() => {
    void Promise.resolve().then(() => loadOwnProfile());
  }, [loadOwnProfile]);

  const completion = calculateProfileCompletion(identity);

  const companyInitials =
    identity.company
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => word[0]?.toUpperCase() ?? '')
      .join('') || 'MS';

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setIsSaving(true);

    try {
      if (isStudent) {
        const payload: StudentEditableProfileInput = {
          ...studentForm,
          skills: splitCommaList(skillsText, 20),
          careerInterests: splitCommaList(interestsText, 15),
        };
        const parsed = studentProfileEditSchema.safeParse(payload);
        if (!parsed.success) {
          setFormError(formatValidationError(parsed.error));
          return;
        }
        await profileRepository.updateStudentProfile(identity.uid, parsed.data, {
          branchCode: studentDoc?.branchCode ?? identity.branchCode,
          departmentId: studentDoc?.departmentId ?? identity.department,
          batchId: studentDoc?.batchId ?? `${identity.branchCode}-${identity.batchLabel}`,
        });
      } else if (alumniDoc) {
        const payload: AlumniEditableProfileInput = {
          ...alumniForm,
          skills: splitCommaList(skillsText, 20),
          mentorTopics: splitCommaList(mentorTopicsText, 15),
        };
        const parsed = alumniProfileEditSchema.safeParse(payload);
        if (!parsed.success) {
          setFormError(formatValidationError(parsed.error));
          return;
        }
        const parsedContact = alumniPrivateContactSchema.safeParse(contactForm);
        if (!parsedContact.success) {
          setFormError(formatValidationError(parsedContact.error));
          return;
        }
        await profileRepository.updateAlumniProfile(identity.uid, parsed.data, {
          branchCode: alumniDoc.branchCode ?? identity.branchCode,
          departmentId: alumniDoc.departmentId ?? identity.department,
          batchId: alumniDoc.batchId ?? `${identity.branchCode}-${identity.batchLabel}`,
        });
        await profileRepository.saveAlumniPrivateContact(identity.uid, parsedContact.data);
        setPrivateContact(parsedContact.data);
      } else {
        // Admin without a separate alumniProfiles doc: update core users/{uid} fields only
        await profileRepository.updateBasicUserProfile(
          identity.uid,
          alumniForm.displayName,
          alumniForm.avatarUrl
        );
      }

      await onProfileSaved();
      await loadOwnProfile();
      setIsEditing(false);
      onNotice?.('Profile Updated', 'Your Firestore profile has been saved.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save profile.';
      setFormError(msg);
      onNotice?.('Save Failed', msg, 'warning');
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoadingProfile) {
    return <LoadingState label="Loading your Firestore profile..." />;
  }

  if (loadError) {
    return (
      <ErrorState
        title="Unable to Load Profile"
        message={loadError}
        onRetry={() => void loadOwnProfile()}
      />
    );
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Profile Header Card */}
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm overflow-hidden">
        <div className="h-44 sm:h-52 bg-gradient-to-r from-[#09285C] via-[#164B91] to-[#0d3475] relative">
          <div className="absolute inset-0 bg-[linear-gradient(to_right,#ffffff0a_1px,transparent_1px),linear-gradient(to_bottom,#ffffff0a_1px,transparent_1px)] bg-[size:24px_24px] pointer-events-none opacity-50" />
          <div className="absolute top-4 right-4 bg-white/10 backdrop-blur-md px-3 py-1 rounded-full text-xs font-semibold text-white border border-white/20">
            MSGI Verified Profile
          </div>
        </div>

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
                    Verified {identity.userRole.toUpperCase()}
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
                  setFormError(null);
                  setIsEditing((prev) => !prev);
                }}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-colors shadow-2xs cursor-pointer"
              >
                {isEditing ? <X className="w-3.5 h-3.5" /> : <Edit3 className="w-3.5 h-3.5" />}
                <span>{isEditing ? 'Cancel Editing' : 'Edit Profile'}</span>
              </button>
            </div>
          </div>

          {/* Profile Completion Bar */}
          <div className="mb-5 p-4 rounded-2xl bg-blue-50/50 border border-blue-100 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-[#09285C] flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-[#164B91]" />
                Profile Completion ({completion.completedCount}/{completion.totalCount})
              </span>
              <span className="font-extrabold text-[#164B91]">{completion.percentage}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-blue-100 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#09285C] to-[#164B91] rounded-full transition-all duration-300"
                style={{ width: `${completion.percentage}%` }}
              />
            </div>
            {completion.missingFields.length > 0 && (
              <p className="text-[11px] text-slate-600">
                Add to reach 100%: {completion.missingFields.join(' • ')}
              </p>
            )}
          </div>

          {isEditing ? (
            <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-5">
              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                  {formError}
                </div>
              )}

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-[11px] text-slate-600 flex items-center gap-2">
                <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>
                  Institutional identity fields (Branch: <strong>{identity.branchCode}</strong>,
                  Department: <strong>{identity.department}</strong>, Batch:{' '}
                  <strong>{identity.batchLabel}</strong>, Role:{' '}
                  <strong className="uppercase">{identity.userRole}</strong>) are server-verified
                  and locked.
                </span>
              </div>

              {isStudent ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Full Name</label>
                    <input
                      type="text"
                      value={studentForm.displayName}
                      onChange={(e) =>
                        setStudentForm((p) => ({ ...p, displayName: e.target.value }))
                      }
                      className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2.5"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Avatar Image HTTPS URL
                    </label>
                    <input
                      type="url"
                      placeholder="https://..."
                      value={studentForm.avatarUrl}
                      onChange={(e) =>
                        setStudentForm((p) => ({ ...p, avatarUrl: e.target.value }))
                      }
                      className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2.5"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 mb-1">Headline</label>
                    <input
                      type="text"
                      value={studentForm.headline}
                      onChange={(e) =>
                        setStudentForm((p) => ({ ...p, headline: e.target.value }))
                      }
                      className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2.5"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Current Education Details
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. B.E. CSE Final Year • Focus on Distributed Systems"
                      value={studentForm.currentEducation}
                      onChange={(e) =>
                        setStudentForm((p) => ({ ...p, currentEducation: e.target.value }))
                      }
                      className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2.5"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 mb-1">About Me</label>
                    <textarea
                      rows={3}
                      value={studentForm.bio}
                      onChange={(e) => setStudentForm((p) => ({ ...p, bio: e.target.value }))}
                      className="w-full text-xs bg-white border border-slate-200 rounded-xl p-3"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Skills (comma-separated)
                    </label>
                    <input
                      type="text"
                      placeholder="TypeScript, React, Python"
                      value={skillsText}
                      onChange={(e) => setSkillsText(e.target.value)}
                      className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2.5"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Career Interests (comma-separated)
                    </label>
                    <input
                      type="text"
                      placeholder="Backend Engineering, Cloud Architecture"
                      value={interestsText}
                      onChange={(e) => setInterestsText(e.target.value)}
                      className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2.5"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      LinkedIn URL (https://)
                    </label>
                    <input
                      type="url"
                      placeholder="https://linkedin.com/in/..."
                      value={studentForm.linkedinUrl}
                      onChange={(e) =>
                        setStudentForm((p) => ({ ...p, linkedinUrl: e.target.value }))
                      }
                      className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2.5"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      GitHub URL (https://)
                    </label>
                    <input
                      type="url"
                      placeholder="https://github.com/..."
                      value={studentForm.githubUrl}
                      onChange={(e) =>
                        setStudentForm((p) => ({ ...p, githubUrl: e.target.value }))
                      }
                      className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2.5"
                    />
                  </div>
                  <div className="md:col-span-2 flex flex-wrap gap-4 pt-1">
                    <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={studentForm.seekingMentorship}
                        onChange={(e) =>
                          setStudentForm((p) => ({ ...p, seekingMentorship: e.target.checked }))
                        }
                      />
                      <span>Seeking Alumni Mentorship</span>
                    </label>
                    <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={studentForm.seekingInternship}
                        onChange={(e) =>
                          setStudentForm((p) => ({ ...p, seekingInternship: e.target.checked }))
                        }
                      />
                      <span>Seeking Internship Opportunities</span>
                    </label>
                    <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={studentForm.networkingOpen}
                        onChange={(e) =>
                          setStudentForm((p) => ({ ...p, networkingOpen: e.target.checked }))
                        }
                      />
                      <span>Open to Networking Requests</span>
                    </label>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Full Name</label>
                    <input
                      type="text"
                      value={alumniForm.displayName}
                      onChange={(e) =>
                        setAlumniForm((p) => ({ ...p, displayName: e.target.value }))
                      }
                      className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2.5"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Avatar Image HTTPS URL
                    </label>
                    <input
                      type="url"
                      placeholder="https://..."
                      value={alumniForm.avatarUrl}
                      onChange={(e) =>
                        setAlumniForm((p) => ({ ...p, avatarUrl: e.target.value }))
                      }
                      className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2.5"
                    />
                  </div>

                  {alumniDoc && (
                    <>
                      <div className="md:col-span-2">
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Headline
                        </label>
                        <input
                          type="text"
                          value={alumniForm.headline}
                          onChange={(e) =>
                            setAlumniForm((p) => ({ ...p, headline: e.target.value }))
                          }
                          className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2.5"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Current Job Title
                        </label>
                        <input
                          type="text"
                          value={alumniForm.currentRole}
                          onChange={(e) =>
                            setAlumniForm((p) => ({ ...p, currentRole: e.target.value }))
                          }
                          className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2.5"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Company / Organization
                        </label>
                        <input
                          type="text"
                          value={alumniForm.company}
                          onChange={(e) =>
                            setAlumniForm((p) => ({ ...p, company: e.target.value }))
                          }
                          className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2.5"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Industry
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. Software & Cloud"
                          value={alumniForm.industry}
                          onChange={(e) =>
                            setAlumniForm((p) => ({ ...p, industry: e.target.value }))
                          }
                          className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2.5"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            City / Location
                          </label>
                          <input
                            type="text"
                            value={alumniForm.location}
                            onChange={(e) =>
                              setAlumniForm((p) => ({ ...p, location: e.target.value }))
                            }
                            className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2.5"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Country
                          </label>
                          <input
                            type="text"
                            value={alumniForm.country}
                            onChange={(e) =>
                              setAlumniForm((p) => ({ ...p, country: e.target.value }))
                            }
                            className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2.5"
                          />
                        </div>
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Professional Experience Summary
                        </label>
                        <textarea
                          rows={2}
                          placeholder="Brief overview of your experience & teams led..."
                          value={alumniForm.experienceSummary}
                          onChange={(e) =>
                            setAlumniForm((p) => ({ ...p, experienceSummary: e.target.value }))
                          }
                          className="w-full text-xs bg-white border border-slate-200 rounded-xl p-3"
                        />
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          About Me
                        </label>
                        <textarea
                          rows={3}
                          value={alumniForm.bio}
                          onChange={(e) => setAlumniForm((p) => ({ ...p, bio: e.target.value }))}
                          className="w-full text-xs bg-white border border-slate-200 rounded-xl p-3"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Skills (comma-separated)
                        </label>
                        <input
                          type="text"
                          value={skillsText}
                          onChange={(e) => setSkillsText(e.target.value)}
                          className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2.5"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Mentor Topics (comma-separated)
                        </label>
                        <input
                          type="text"
                          placeholder="Resume Reviews, System Design, MS Applications"
                          value={mentorTopicsText}
                          onChange={(e) => setMentorTopicsText(e.target.value)}
                          className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2.5"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          LinkedIn URL (https://)
                        </label>
                        <input
                          type="url"
                          placeholder="https://linkedin.com/in/..."
                          value={alumniForm.linkedinUrl}
                          onChange={(e) =>
                            setAlumniForm((p) => ({ ...p, linkedinUrl: e.target.value }))
                          }
                          className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2.5"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-4 pt-5">
                        <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={alumniForm.isMentor}
                            onChange={(e) =>
                              setAlumniForm((p) => ({ ...p, isMentor: e.target.checked }))
                            }
                          />
                          <span>Available as Mentor</span>
                        </label>
                        <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={alumniForm.openToInternships}
                            onChange={(e) =>
                              setAlumniForm((p) => ({ ...p, openToInternships: e.target.checked }))
                            }
                          />
                          <span>Open to Internship Referrals</span>
                        </label>
                        <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={alumniForm.contactPermitted}
                            onChange={(e) =>
                              setAlumniForm((p) => ({ ...p, contactPermitted: e.target.checked }))
                            }
                          />
                          <span>Share Permitted Contact Info</span>
                        </label>
                      </div>

                      <div className="md:col-span-2 p-4 rounded-2xl bg-slate-50 border border-slate-200/80 grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="md:col-span-2 text-xs font-bold text-slate-800">
                          Protected Contact Details (shared only when Contact Sharing is enabled)
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-600 mb-1">
                            Preferred Contact Email
                          </label>
                          <input
                            type="email"
                            value={contactForm.personalEmail}
                            onChange={(e) =>
                              setContactForm((p) => ({ ...p, personalEmail: e.target.value }))
                            }
                            className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-600 mb-1">
                            Phone Number
                          </label>
                          <input
                            type="text"
                            value={contactForm.phone}
                            onChange={(e) =>
                              setContactForm((p) => ({ ...p, phone: e.target.value }))
                            }
                            className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2"
                          />
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#09285C] hover:bg-[#164B91] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5 text-[#E9B52E]" />
                  <span>{isSaving ? 'Saving Changes...' : 'Save Profile Changes'}</span>
                </button>
              </div>
            </form>
          ) : (
            <>
              {/* Bio Section */}
              <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/80">
                <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                  About Me
                </h3>
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                  {identity.bio || 'No bio added yet. Click Edit Profile to introduce yourself.'}
                </p>
              </div>

              {/* Quick Mentorship Availability Toggle (Alumni & Admin with Alumni profile) */}
              {!isStudent && alumniDoc && (
                <div className="mt-4 p-4 rounded-2xl bg-amber-50/60 border border-amber-200/80 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <Sparkles className="w-5 h-5 text-[#E9B52E] shrink-0" />
                    <div>
                      <h4 className="text-xs font-bold text-slate-900">Mentorship Availability</h4>
                      <p className="text-[11px] text-slate-600">
                        {identity.isMentor
                          ? 'You are currently listed in Mentorship discovery and accepting student requests'
                          : 'Mentorship requests are currently paused on your profile'}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void onToggleMentorship()}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 ${
                      identity.isMentor
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {identity.isMentor ? 'Accepting Requests' : 'Paused'}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Grid: Academic & Career / Networking */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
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
              <div className="space-y-1">
                <h4 className="text-xs font-bold text-slate-900">
                  {identity.branchName} ({identity.branchCode})
                </h4>
                <p className="text-xs text-slate-600 font-medium">{identity.department}</p>
                {isStudent && identity.currentEducation && (
                  <p className="text-xs text-[#164B91] font-medium">{identity.currentEducation}</p>
                )}
                <p className="text-[11px] text-slate-400">
                  Batch {identity.batchLabel} &bull; {identity.email}
                </p>
              </div>
            </div>

            {isStudent && studentDoc && (
              <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-2 text-[11px]">
                <span className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 font-semibold text-slate-700">
                  Mentorship: {studentDoc.seekingMentorship ? 'Seeking' : 'Not Seeking'}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 font-semibold text-slate-700">
                  Internships: {studentDoc.seekingInternship ? 'Seeking' : 'Not Seeking'}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 font-semibold text-slate-700">
                  Networking: {studentDoc.networkingOpen !== false ? 'Open' : 'Quiet'}
                </span>
              </div>
            )}

            <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
              <Lock className="w-3 h-3 shrink-0" />
              <span>Private academic register identifiers remain encrypted/protected.</span>
            </p>
          </div>
        </div>

        <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-sm space-y-4">
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
            <Briefcase className="w-5 h-5 text-indigo-600" />
            <h3 className="text-sm font-bold text-slate-900">
              {isStudent ? 'Skills, Interests & Links' : 'Career Experience & Mentorship'}
            </h3>
          </div>

          <div className="space-y-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-100 flex items-center justify-center font-bold text-xs text-emerald-800 shrink-0">
                {companyInitials}
              </div>
              <div className="min-w-0 flex-1 space-y-1.5">
                <h4 className="text-xs font-bold text-slate-900">{identity.role}</h4>
                <p className="text-xs text-[#164B91] font-medium">
                  {identity.company} &bull; {identity.location}
                  {!isStudent && identity.industry ? ` (${identity.industry})` : ''}
                </p>

                {!isStudent && identity.experienceSummary && (
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {identity.experienceSummary}
                  </p>
                )}

                {identity.skills.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-1">
                    {identity.skills.map((skill) => (
                      <span
                        key={skill}
                        className="text-[10px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded font-medium"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                )}

                {isStudent && (identity.careerInterests?.length ?? 0) > 0 && (
                  <div className="flex flex-wrap gap-1 pt-1">
                    {identity.careerInterests?.map((interest) => (
                      <span
                        key={interest}
                        className="text-[10px] bg-blue-50 text-[#164B91] px-2 py-0.5 rounded border border-blue-100 font-medium"
                      >
                        {interest}
                      </span>
                    ))}
                  </div>
                )}

                {!isStudent && identity.mentorTopics.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-1">
                    {identity.mentorTopics.map((topic) => (
                      <span
                        key={topic}
                        className="text-[10px] bg-amber-50 text-amber-900 px-2 py-0.5 rounded border border-amber-200 font-medium"
                      >
                        {topic}
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap gap-3 pt-1 text-xs">
                  {sanitizeHttpsUrl(identity.linkedinUrl) && (
                    <a
                      href={sanitizeHttpsUrl(identity.linkedinUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[#164B91] hover:underline font-semibold"
                    >
                      <ExternalLink className="w-3 h-3" /> LinkedIn
                    </a>
                  )}
                  {isStudent && sanitizeHttpsUrl(identity.githubUrl) && (
                    <a
                      href={sanitizeHttpsUrl(identity.githubUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-slate-700 hover:underline font-semibold"
                    >
                      <ExternalLink className="w-3 h-3" /> GitHub
                    </a>
                  )}
                </div>

                {!isStudent && (privateContact.personalEmail || privateContact.phone) && (
                  <p className="text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                    Contact Sharing ({identity.contactPermitted ? 'Visible to Verified Members' : 'Hidden'}):{' '}
                    {[privateContact.personalEmail, privateContact.phone].filter(Boolean).join(' • ')}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
