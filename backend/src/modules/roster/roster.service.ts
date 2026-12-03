import * as admin from 'firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { AuthenticatedCaller } from '../../middleware/authenticateFirebase';
import { enforceRateLimit } from '../../middleware/rateLimit';
import { assertAdminCaller, buildAuditLogPayload } from '../../shared/authorization';
import { hashRegisterNumber } from '../../shared/hashing';
import { normalizeEmail } from '../../shared/normalization';
import { AppError } from '../../shared/response';
import { ImportInstitutionalRosterInput } from './roster.schema';

export class RosterService {
  constructor(
    private readonly db: admin.firestore.Firestore,
    private readonly rosterHashPepper?: string
  ) {}

  async importRoster(
    caller: AuthenticatedCaller,
    input: ImportInstitutionalRosterInput
  ): Promise<{ ok: true; importedCount: number }> {
    await assertAdminCaller(caller, this.db);
    await enforceRateLimit(this.db, caller.uid, 'importInstitutionalRoster');

    const prepared = input.records.map((record) => {
      const normalizedEmail = normalizeEmail(record.email);
      const regHash = hashRegisterNumber(record.registerNumber, this.rosterHashPepper);
      const docId = `${record.branchCode}_${regHash}`;
      return {
        docId,
        normalizedEmail,
        regHash,
        record,
      };
    });

    const seenDocIds = new Set<string>();
    for (const item of prepared) {
      if (seenDocIds.has(item.docId)) {
        throw new AppError(
          400,
          'invalid-argument',
          'Duplicate register number detected within roster import batch.'
        );
      }
      seenDocIds.add(item.docId);
    }

    await this.db.runTransaction(async (tx) => {
      const docRefs = prepared.map((item) =>
        this.db.collection('institutionalRoster').doc(item.docId)
      );
      const existingSnaps = await Promise.all(docRefs.map((ref) => tx.get(ref)));
      const now = FieldValue.serverTimestamp();

      for (let i = 0; i < prepared.length; i += 1) {
        const item = prepared[i];
        const snap = existingSnaps[i];
        const existingData = snap.exists ? snap.data() : undefined;

        tx.set(
          docRefs[i],
          {
            normalizedEmail: item.normalizedEmail,
            registerNumberHash: item.regHash,
            branchCode: item.record.branchCode,
            departmentId: item.record.departmentId,
            batchId: item.record.batchId,
            expectedRole: item.record.expectedRole,
            eligible: item.record.eligible,
            claimStatus: existingData?.claimStatus ?? 'unclaimed',
            claimedByUid: existingData?.claimedByUid ?? null,
            claimedAt: existingData?.claimedAt ?? null,
            updatedAt: now,
            importedByUid: caller.uid,
          },
          { merge: true }
        );
      }

      tx.set(
        this.db.collection('auditLogs').doc(),
        buildAuditLogPayload({
          actorUid: caller.uid,
          actorRole: 'admin',
          action: 'ROSTER_IMPORTED',
          targetType: 'institutionalRoster',
          targetId: 'batch',
          metadata: { count: prepared.length },
        })
      );
    });

    return { ok: true, importedCount: prepared.length };
  }
}
