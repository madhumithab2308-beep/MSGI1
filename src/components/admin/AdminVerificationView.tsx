import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
  Upload,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { userRepository } from '../../repositories/userRepository';
import {
  formatValidationError,
  rosterCsvRecordSchema,
} from '../../services/validationSchemas';
import {
  approveUserVerification,
  importInstitutionalRoster,
  rejectUserVerification,
  setUserActiveStatus,
  setUserRole,
  type RosterImportRecord,
} from '../../services/verificationService';
import { UserRole, VerificationStatus } from '../../types';
import { UserDocument, VerificationRequestDocument } from '../../types/auth';
import { EmptyState, ErrorState, LoadingState } from '../common/StateViews';

interface AdminVerificationViewProps {
  currentAdminUid: string;
  onNotice: (title: string, message: string, type?: 'success' | 'info' | 'warning') => void;
}

export const AdminVerificationView: React.FC<AdminVerificationViewProps> = ({
  currentAdminUid,
  onNotice,
}) => {
  const [statusFilter, setStatusFilter] = useState<VerificationStatus>('pending');
  const [requests, setRequests] = useState<VerificationRequestDocument[]>([]);
  const [users, setUsers] = useState<UserDocument[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rejectReasonByUid, setRejectReasonByUid] = useState<Record<string, string>>({});
  const [busyUid, setBusyUid] = useState<string | null>(null);

  // Roster import CSV lines: email,registerNumber,branchCode,departmentId,batchId,expectedRole
  const [rosterInput, setRosterInput] = useState('');
  const [isImportingRoster, setIsImportingRoster] = useState(false);

  const fetchAdminData = useCallback(async (status: VerificationStatus) => {
    const [reqs, userList] = await Promise.all([
      userRepository.listVerificationRequests(status),
      userRepository.listUsersForAdmin(),
    ]);
    return { reqs, userList };
  }, []);

  const loadAdminData = useCallback(
    async (status: VerificationStatus = statusFilter) => {
      setIsLoading(true);
      setError(null);
      try {
        const { reqs, userList } = await fetchAdminData(status);
        setRequests(reqs);
        setUsers(userList);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load admin verification queue.');
      } finally {
        setIsLoading(false);
      }
    },
    [fetchAdminData, statusFilter]
  );

  useEffect(() => {
    let active = true;
    fetchAdminData(statusFilter)
      .then(({ reqs, userList }) => {
        if (!active) return;
        setRequests(reqs);
        setUsers(userList);
        setError(null);
        setIsLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load admin verification queue.');
        setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchAdminData, statusFilter]);

  const handleApprove = async (req: VerificationRequestDocument) => {
    setBusyUid(req.uid);
    try {
      await approveUserVerification({
        targetUid: req.uid,
        role: req.requestedRole,
      });
      onNotice(
        'User Verified',
        `${req.fullName} approved as ${req.requestedRole}. Custom claims updated.`,
        'success'
      );
      await loadAdminData();
    } catch (err) {
      onNotice(
        'Approval Failed',
        err instanceof Error ? err.message : 'Unable to approve user.',
        'warning'
      );
    } finally {
      setBusyUid(null);
    }
  };

  const handleReject = async (req: VerificationRequestDocument) => {
    const reason = (rejectReasonByUid[req.uid] || '').trim();
    if (reason.length < 5) {
      onNotice(
        'Reason Required',
        'Please enter a rejection reason of at least 5 characters.',
        'warning'
      );
      return;
    }

    setBusyUid(req.uid);
    try {
      await rejectUserVerification({ targetUid: req.uid, reason });
      onNotice('Request Rejected', `${req.fullName}'s request was declined.`, 'info');
      await loadAdminData();
    } catch (err) {
      onNotice(
        'Rejection Failed',
        err instanceof Error ? err.message : 'Unable to reject request.',
        'warning'
      );
    } finally {
      setBusyUid(null);
    }
  };

  const handleRoleChange = async (targetUid: string, nextRole: UserRole) => {
    setBusyUid(targetUid);
    try {
      await setUserRole({ targetUid, role: nextRole });
      onNotice('Role Updated', `User role set to ${nextRole}.`, 'success');
      await loadAdminData();
    } catch (err) {
      onNotice(
        'Role Update Failed',
        err instanceof Error ? err.message : 'Unable to update user role.',
        'warning'
      );
    } finally {
      setBusyUid(null);
    }
  };

  const handleToggleActive = async (targetUser: UserDocument) => {
    setBusyUid(targetUser.uid);
    try {
      await setUserActiveStatus({
        targetUid: targetUser.uid,
        isActive: !targetUser.isActive,
      });
      onNotice(
        targetUser.isActive ? 'Account Deactivated' : 'Account Activated',
        `${targetUser.displayName} is now ${targetUser.isActive ? 'disabled' : 'active'}.`,
        'info'
      );
      await loadAdminData();
    } catch (err) {
      onNotice(
        'Status Change Failed',
        err instanceof Error ? err.message : 'Unable to change account status.',
        'warning'
      );
    } finally {
      setBusyUid(null);
    }
  };

  const handleImportRoster = async (e: React.FormEvent) => {
    e.preventDefault();
    const lines = rosterInput
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length === 0) {
      onNotice('No Records', 'Enter CSV lines before importing.', 'warning');
      return;
    }

    try {
      const records: RosterImportRecord[] = lines.map((line, index) => {
        const parts = line.split(',').map((s) => s.trim());
        if (parts.length !== 6) {
          throw new Error(
            `Row ${index + 1}: expected 6 comma-separated columns (email,registerNumber,branchCode,departmentId,batchId,expectedRole).`
          );
        }
        const [email, registerNumber, branchCode, departmentId, batchId, expectedRole] = parts;
        const parsed = rosterCsvRecordSchema.safeParse({
          email,
          registerNumber,
          branchCode,
          departmentId,
          batchId,
          expectedRole,
          eligible: true,
        });
        if (!parsed.success) {
          throw new Error(`Row ${index + 1}: ${formatValidationError(parsed.error)}`);
        }
        return parsed.data;
      });

      setIsImportingRoster(true);
      const res = await importInstitutionalRoster(records);
      setRosterInput('');
      onNotice('Roster Imported', `Imported ${res.importedCount} roster record(s).`, 'success');
    } catch (err) {
      onNotice(
        'Roster Import Failed',
        err instanceof Error ? err.message : 'Invalid CSV format or permissions.',
        'warning'
      );
    } finally {
      setIsImportingRoster(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/90 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-blue-50 text-[#09285C] border border-blue-100">
            <ShieldCheck className="w-6 h-6 text-[#164B91]" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
              Admin Verification &amp; RBAC Console
            </h1>
            <p className="text-xs sm:text-sm text-slate-500">
              Review institutional verification requests, manage roles, and update the roster
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadAdminData()}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 self-start sm:self-auto cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Verification Queue */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <h2 className="text-base font-bold text-slate-900">Institutional Verification Queue</h2>
          <div className="flex items-center gap-2">
            {(['pending', 'verified', 'rejected'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => {
                  setIsLoading(true);
                  setStatusFilter(status);
                }}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold capitalize cursor-pointer ${
                  statusFilter === status
                    ? 'bg-[#09285C] text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {status}
              </button>
            ))}
          </div>
        </div>

        {isLoading ? (
          <LoadingState compact label="Loading verification requests..." />
        ) : error ? (
          <ErrorState message={error} onRetry={() => void loadAdminData()} />
        ) : requests.length === 0 ? (
          <EmptyState
            icon={<UserCheck className="w-6 h-6" />}
            title={`No ${statusFilter} verification requests`}
            description="Submitted student and alumni verification requests appear here."
          />
        ) : (
          <div className="divide-y divide-slate-100">
            {requests.map((req) => (
              <div
                key={req.uid}
                className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-bold text-slate-900">{req.fullName}</span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-[#164B91] uppercase">
                      {req.requestedRole}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700">
                      {req.branchCode} &bull; {req.departmentId} &bull; {req.batchId}
                    </span>
                    {(req.emailMismatch ||
                      (req.email &&
                        req.email.toLowerCase() !== req.institutionalEmail.toLowerCase())) && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                        Auth Email Mismatch ({req.email})
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500">{req.institutionalEmail}</p>
                  {req.rejectionReason && (
                    <p className="text-xs text-rose-600 font-medium">
                      Rejection reason: {req.rejectionReason}
                    </p>
                  )}
                </div>

                {statusFilter !== 'verified' && (
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <input
                      type="text"
                      value={rejectReasonByUid[req.uid] || ''}
                      onChange={(e) =>
                        setRejectReasonByUid((prev) => ({
                          ...prev,
                          [req.uid]: e.target.value,
                        }))
                      }
                      placeholder="Rejection reason (if rejecting)"
                      className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                    />
                    <button
                      type="button"
                      disabled={busyUid === req.uid}
                      onClick={() => void handleApprove(req)}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Approve</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyUid === req.uid}
                      onClick={() => void handleReject(req)}
                      className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Reject</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Role Management & Account Status */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-sm space-y-4">
        <h2 className="text-base font-bold text-slate-900 pb-3 border-b border-slate-100">
          User Role &amp; Activation Management
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-slate-500 border-b border-slate-100">
              <tr>
                <th className="py-2 pr-4 font-bold">Member</th>
                <th className="py-2 pr-4 font-bold">Branch / Dept</th>
                <th className="py-2 pr-4 font-bold">Verification</th>
                <th className="py-2 pr-4 font-bold">Role</th>
                <th className="py-2 font-bold">Account Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.uid}>
                  <td className="py-3 pr-4">
                    <p className="font-bold text-slate-900">{u.displayName}</p>
                    <p className="text-slate-500">{u.email}</p>
                  </td>
                  <td className="py-3 pr-4 text-slate-600">
                    {u.branchCode} &bull; {u.departmentId}
                  </td>
                  <td className="py-3 pr-4 capitalize font-semibold">{u.verificationStatus}</td>
                  <td className="py-3 pr-4">
                    <select
                      aria-label={`Role for ${u.displayName}`}
                      value={u.role}
                      disabled={busyUid === u.uid}
                      onChange={(e) => void handleRoleChange(u.uid, e.target.value as UserRole)}
                      className="px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold"
                    >
                      <option value="student">student</option>
                      <option value="alumni">alumni</option>
                      <option value="admin">admin</option>
                    </select>
                  </td>
                  <td className="py-3">
                    <button
                      type="button"
                      disabled={busyUid === u.uid || u.uid === currentAdminUid}
                      onClick={() => void handleToggleActive(u)}
                      className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer disabled:opacity-50 ${
                        u.isActive
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-rose-50 text-rose-700 border border-rose-200'
                      }`}
                    >
                      {u.isActive ? 'Active' : 'Deactivated'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Institutional Roster Import */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-sm space-y-3">
        <h2 className="text-base font-bold text-slate-900">Import Institutional Roster</h2>
        <p className="text-xs text-slate-500">
          Paste CSV rows formatted as{' '}
          <code>email,registerNumber,branchCode,departmentId,batchId,expectedRole</code> (one record
          per line). Register numbers are HMAC-hashed server-side.
        </p>
        <form onSubmit={handleImportRoster} className="space-y-3">
          <textarea
            rows={4}
            value={rosterInput}
            onChange={(e) => setRosterInput(e.target.value)}
            placeholder="student@msgi.edu.in,311521104001,MSEC,CSE,MSEC-2021-2025,student"
            className="w-full p-3 text-xs font-mono bg-slate-50 border border-slate-200 rounded-xl"
          />
          <button
            type="submit"
            disabled={isImportingRoster}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#09285C] hover:bg-[#164B91] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
          >
            <Upload className="w-3.5 h-3.5 text-[#E9B52E]" />
            <span>{isImportingRoster ? 'Importing Roster...' : 'Import Roster Records'}</span>
          </button>
        </form>
      </div>
    </div>
  );
};
