import { MsgiBranchCode, UserRole } from './index';

export type ConnectionRequestStatus = 'pending' | 'accepted' | 'rejected' | 'cancelled';

export interface ConnectionRequestDocument {
  requestId: string;
  pairLockId?: string;
  participantUids: string[];
  senderUid: string;
  receiverUid: string;
  senderName: string;
  senderRole: UserRole;
  senderBranchCode: MsgiBranchCode;
  senderDepartmentId: string;
  senderBatchId: string;
  senderAvatarUrl: string;
  senderHeadline?: string;
  receiverName: string;
  receiverRole: UserRole;
  receiverBranchCode: MsgiBranchCode;
  receiverDepartmentId: string;
  receiverBatchId: string;
  receiverAvatarUrl: string;
  receiverHeadline?: string;
  status: ConnectionRequestStatus;
  message: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  respondedAt?: unknown;
}

export interface SendConnectionRequestInput {
  receiverUid: string;
  message?: string;
}

export interface RespondConnectionRequestInput {
  requestId: string;
  decision: 'accept' | 'reject';
}

export interface CancelConnectionRequestInput {
  requestId: string;
}
