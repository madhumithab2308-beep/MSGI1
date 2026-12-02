import {
  ActivityPost,
  AlumniEvent,
  AlumniProfile,
  ConnectionStatus,
  DirectMessage,
  JobOpportunity,
  MessageThread,
  MsgiBranchCode,
  NotificationItem,
  PostComment,
} from '../types';
import { PortalIdentity } from '../types/auth';

export interface DirectoryQuery {
  branchCode?: MsgiBranchCode;
  department?: string;
  batch?: number;
  search?: string;
  onlyMentors?: boolean;
  onlyPermittedContacts?: boolean;
  limit?: number;
  cursor?: string;
}

export interface OpportunityQuery {
  type?: 'Full-time' | 'Internship' | 'Contract';
  workMode?: 'Remote' | 'Hybrid' | 'On-site';
  search?: string;
  limit?: number;
}

export interface IUserRepository {
  getIdentity(uid: string): Promise<PortalIdentity | null>;
  updateProfileBio(uid: string, bio: string): Promise<void>;
  updateMentorshipAvailability(uid: string, isMentor: boolean): Promise<void>;
  updateContactPermission(uid: string, contactPermitted: boolean): Promise<void>;
}

export interface IDirectoryRepository {
  listAlumni(query?: DirectoryQuery): Promise<AlumniProfile[]>;
  getAlumnusById(uid: string): Promise<AlumniProfile | null>;
}

export interface IConnectionRepository {
  toggleConnection(targetUid: string, nextStatus: ConnectionStatus, introNote?: string): Promise<void>;
  inviteByIdentifier(identifier: string, introNote: string): Promise<void>;
}

export interface IMentorshipRepository {
  listMentors(branchCode?: MsgiBranchCode): Promise<AlumniProfile[]>;
  requestSession(mentorUid: string, topic: string, note?: string): Promise<void>;
}

export interface IMessagingRepository {
  listThreads(uid: string): Promise<MessageThread[]>;
  sendMessage(threadId: string, text: string): Promise<DirectMessage>;
  startConversation(recipientUid: string): Promise<MessageThread>;
}

export interface IOpportunityRepository {
  listOpportunities(query?: OpportunityQuery): Promise<JobOpportunity[]>;
  submitApplication(opportunityId: string, pitchNote: string): Promise<void>;
  toggleBookmark(opportunityId: string, saved: boolean): Promise<void>;
}

export interface IFeedRepository {
  listPosts(): Promise<ActivityPost[]>;
  createPost(content: string): Promise<ActivityPost>;
  toggleLike(postId: string, liked: boolean): Promise<void>;
  addComment(postId: string, text: string): Promise<PostComment>;
}

export interface IEventRepository {
  listEvents(): Promise<AlumniEvent[]>;
  registerForEvent(eventId: string, guestCount: number, dietary: string): Promise<void>;
  cancelRegistration(eventId: string): Promise<void>;
}

export interface INotificationRepository {
  listNotifications(uid: string): Promise<NotificationItem[]>;
  markAsRead(notificationId: string): Promise<void>;
  markAllAsRead(uid: string): Promise<void>;
}
