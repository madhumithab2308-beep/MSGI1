import { MsgiBranchCode } from './index';

export type MentorshipRequestStatus =
  | 'pending'
  | 'accepted'
  | 'rejected'
  | 'cancelled'
  | 'completed';

export type MentorshipSessionFormat = '1:1 Video' | 'Career Review' | 'Mock Interview' | 'Async Q&A';

export interface MentorshipRequestDocument {
  requestId: string;
  participantUids: string[];
  menteeUid: string;
  menteeName: string;
  menteeRole: 'student' | 'alumni' | 'admin';
  menteeBranchCode: MsgiBranchCode;
  menteeDepartmentId: string;
  menteeBatchId: string;
  menteeAvatarUrl: string;
  mentorUid: string;
  mentorName: string;
  mentorHeadline: string;
  mentorCompany: string;
  mentorBranchCode: MsgiBranchCode;
  mentorDepartmentId: string;
  mentorBatchId: string;
  mentorAvatarUrl: string;
  topic: string;
  preferredFormat: MentorshipSessionFormat;
  message: string;
  status: MentorshipRequestStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
  respondedAt?: unknown;
  responseNote?: string | null;
}

export interface SubmitMentorshipRequestInput {
  mentorUid: string;
  topic: string;
  preferredFormat: MentorshipSessionFormat;
  message: string;
}

export interface RespondMentorshipRequestInput {
  requestId: string;
  decision: 'accept' | 'reject' | 'complete';
  responseNote?: string;
}

export interface CancelMentorshipRequestInput {
  requestId: string;
}
