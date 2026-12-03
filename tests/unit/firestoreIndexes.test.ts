import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('firebase/firestore', () => ({
  where: (field: string, op: string, value: unknown) => ({ type: 'where', field, op, value }),
  orderBy: (field: string, dir: string) => ({ type: 'orderBy', field, dir }),
  query: vi.fn(),
  collection: vi.fn(),
  limit: vi.fn(),
  startAfter: vi.fn(),
  getDocs: vi.fn(),
}));

import { buildCollectionDirectoryConstraints } from '../../src/services/firestore/directoryRepository';
import { DirectoryFilters } from '../../src/types/directory';

interface IndexField {
  fieldPath: string;
  order?: 'ASCENDING' | 'DESCENDING';
  arrayConfig?: 'CONTAINS';
}

interface CompositeIndex {
  collectionGroup: string;
  queryScope: string;
  fields: IndexField[];
}

function signatureFromIndex(idx: CompositeIndex): string {
  const equalities: string[] = [];
  const arrays: string[] = [];
  const orders: string[] = [];

  for (const field of idx.fields) {
    if (field.arrayConfig === 'CONTAINS') {
      arrays.push(field.fieldPath);
    } else if (orders.length > 0 || field.order === 'DESCENDING') {
      // Any trailing sort field after equalities/arrays (or explicit DESC)
      orders.push(`${field.fieldPath}:${field.order ?? 'ASCENDING'}`);
    } else {
      // Wait to classify trailing orderBy field when parsing query; for index definitions,
      // the last ascending field in our composite directory indexes is displayName, or submittedAt/country/batchId.
      equalities.push(`${field.fieldPath}:${field.order ?? 'ASCENDING'}`);
    }
  }

  // Normalize all non-array fields for composite index matching against constraints:
  // In Firestore, composite index equality fields are order-independent and always precede array-contains and trailing orderBy.
  const allNonArray = idx.fields.filter((f) => f.arrayConfig !== 'CONTAINS');
  const orderField = allNonArray[allNonArray.length - 1];
  const eqFields = allNonArray
    .slice(0, -1)
    .map((f) => f.fieldPath)
    .sort();

  return JSON.stringify({
    collectionGroup: idx.collectionGroup,
    eqFields,
    arrayFields: [...arrays].sort(),
    orderField: orderField ? `${orderField.fieldPath}:${orderField.order ?? 'ASCENDING'}` : '',
  });
}

function signatureFromConstraints(
  collectionGroup: string,
  constraints: Array<{ type: string; field: string; op?: string; dir?: string }>
): string {
  const eqFields: string[] = [];
  const arrayFields: string[] = [];
  const orderFields: string[] = [];

  for (const c of constraints) {
    if (c.type === 'where') {
      if (c.op === 'array-contains') {
        arrayFields.push(c.field);
      } else if (c.op === '==') {
        eqFields.push(c.field);
      }
    } else if (c.type === 'orderBy') {
      orderFields.push(`${c.field}:${c.dir?.toUpperCase() === 'DESC' ? 'DESCENDING' : 'ASCENDING'}`);
    }
  }

  return JSON.stringify({
    collectionGroup,
    eqFields: eqFields.sort(),
    arrayFields: arrayFields.sort(),
    orderField: orderFields[0] ?? '',
  });
}

describe('Firestore Composite Indexes Coverage & Uniqueness', () => {
  const indexFilePath = path.resolve(process.cwd(), 'firestore.indexes.json');
  const parsed = JSON.parse(fs.readFileSync(indexFilePath, 'utf8')) as {
    indexes: CompositeIndex[];
  };

  it('keeps total indexes well within Phase 3 budget (<= 120 of 200 Firestore limit) with zero duplicates', () => {
    expect(parsed.indexes.length).toBeGreaterThan(20);
    expect(parsed.indexes.length).toBeLessThanOrEqual(120);

    const exactSeen = new Set<string>();
    const semanticSeen = new Set<string>();

    for (const idx of parsed.indexes) {
      const exact = JSON.stringify(idx);
      expect(exactSeen.has(exact)).toBe(false);
      exactSeen.add(exact);

      const semantic = signatureFromIndex(idx);
      expect(semanticSeen.has(semantic)).toBe(false);
      semanticSeen.add(semantic);
    }
  });

  it('provides a matching composite index for every reachable directory query combination', () => {
    const indexSignatures = new Set(parsed.indexes.map(signatureFromIndex));

    const branchOptions: Array<DirectoryFilters['branchCode']> = [undefined, 'All', 'MSEC'];
    const deptOptions: Array<string | undefined> = [undefined, 'All', 'CSE'];
    const yearOptions: Array<DirectoryFilters['graduationYear']> = [undefined, 'All', 2022];
    const batchOptions: Array<string | undefined> = [undefined, 'MSEC-2018-2022'];
    const searchOptions: Array<string | undefined> = [undefined, 'CloudScale', 'Go'];
    const companyOptions: Array<string | undefined> = [undefined, 'Acme'];
    const industryOptions: Array<string | undefined> = [undefined, 'All', 'Software'];
    const skillOptions: Array<string | undefined> = [undefined, 'TypeScript'];
    const mentorOptions = [false, true];
    const contactOptions = [false, true];

    // Check every combination for alumniProfiles
    for (const branchCode of branchOptions) {
      for (const departmentId of deptOptions) {
        for (const graduationYear of yearOptions) {
          for (const batchId of batchOptions) {
            for (const search of searchOptions) {
              for (const company of companyOptions) {
                for (const industry of industryOptions) {
                  for (const skill of skillOptions) {
                    for (const onlyMentors of mentorOptions) {
                      for (const onlyPermittedContacts of contactOptions) {
                        const filters: DirectoryFilters = {
                          audience: 'alumni',
                          branchCode,
                          departmentId,
                          graduationYear,
                          batchId,
                          search,
                          company,
                          industry,
                          skill,
                          onlyMentors,
                          onlyPermittedContacts,
                        };
                        const constraints = buildCollectionDirectoryConstraints(
                          'alumni',
                          filters
                        ) as unknown as Array<{
                          type: string;
                          field: string;
                          op?: string;
                          dir?: string;
                        }>;
                        const sig = signatureFromConstraints('alumniProfiles', constraints);
                        expect(indexSignatures.has(sig)).toBe(true);
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }

    // Check every combination for studentProfiles
    for (const branchCode of branchOptions) {
      for (const departmentId of deptOptions) {
        for (const graduationYear of yearOptions) {
          for (const batchId of batchOptions) {
            for (const search of searchOptions) {
              for (const skill of skillOptions) {
                const filters: DirectoryFilters = {
                  audience: 'students',
                  branchCode,
                  departmentId,
                  graduationYear,
                  batchId,
                  search,
                  skill,
                };
                const constraints = buildCollectionDirectoryConstraints(
                  'student',
                  filters
                ) as unknown as Array<{
                  type: string;
                  field: string;
                  op?: string;
                  dir?: string;
                }>;
                const sig = signatureFromConstraints('studentProfiles', constraints);
                expect(indexSignatures.has(sig)).toBe(true);
              }
            }
          }
        }
      }
    }
  });

  it('includes all required composite indexes for verification, requests, notifications, and auditLogs', () => {
    const indexSignatures = new Set(parsed.indexes.map(signatureFromIndex));

    const nonDirectoryQueries: Array<[string, Array<{ type: string; field: string; op?: string; dir?: string }>]> = [
      [
        'verificationRequests',
        [
          { type: 'where', field: 'status', op: '==' },
          { type: 'orderBy', field: 'submittedAt', dir: 'desc' },
        ],
      ],
      [
        'connectionRequests',
        [
          { type: 'where', field: 'participantUids', op: 'array-contains' },
          { type: 'orderBy', field: 'updatedAt', dir: 'desc' },
        ],
      ],
      [
        'mentorshipRequests',
        [
          { type: 'where', field: 'participantUids', op: 'array-contains' },
          { type: 'orderBy', field: 'updatedAt', dir: 'desc' },
        ],
      ],
      [
        'notifications',
        [
          { type: 'where', field: 'recipientUid', op: '==' },
          { type: 'orderBy', field: 'createdAt', dir: 'desc' },
        ],
      ],
      [
        'auditLogs',
        [
          { type: 'where', field: 'actorUid', op: '==' },
          { type: 'orderBy', field: 'createdAt', dir: 'desc' },
        ],
      ],
      [
        'auditLogs',
        [
          { type: 'where', field: 'action', op: '==' },
          { type: 'orderBy', field: 'createdAt', dir: 'desc' },
        ],
      ],
      [
        'contentReports',
        [
          { type: 'where', field: 'status', op: '==' },
          { type: 'orderBy', field: 'createdAt', dir: 'desc' },
        ],
      ],
      [
        'contentReports',
        [
          { type: 'where', field: 'reporterUid', op: '==' },
          { type: 'orderBy', field: 'createdAt', dir: 'desc' },
        ],
      ],
      [
        'userLocations',
        [
          { type: 'where', field: 'eligible', op: '==' },
          { type: 'where', field: 'sharingEnabled', op: '==' },
          { type: 'orderBy', field: 'displayName', dir: 'asc' },
        ],
      ],
      [
        'userLocations',
        [
          { type: 'where', field: 'eligible', op: '==' },
          { type: 'where', field: 'sharingEnabled', op: '==' },
          { type: 'where', field: 'countryCode', op: '==' },
          { type: 'orderBy', field: 'displayName', dir: 'asc' },
        ],
      ],
      [
        'userLocations',
        [
          { type: 'where', field: 'eligible', op: '==' },
          { type: 'where', field: 'sharingEnabled', op: '==' },
          { type: 'where', field: 'countryCode', op: '==' },
          { type: 'where', field: 'regionCode', op: '==' },
          { type: 'orderBy', field: 'displayName', dir: 'asc' },
        ],
      ],
      [
        'userLocations',
        [
          { type: 'where', field: 'eligible', op: '==' },
          { type: 'where', field: 'sharingEnabled', op: '==' },
          { type: 'where', field: 'cityId', op: '==' },
          { type: 'orderBy', field: 'displayName', dir: 'asc' },
        ],
      ],
      [
        'userLocations',
        [
          { type: 'where', field: 'eligible', op: '==' },
          { type: 'where', field: 'sharingEnabled', op: '==' },
          { type: 'where', field: 'branchCode', op: '==' },
          { type: 'orderBy', field: 'displayName', dir: 'asc' },
        ],
      ],
      [
        'userLocations',
        [
          { type: 'where', field: 'eligible', op: '==' },
          { type: 'where', field: 'sharingEnabled', op: '==' },
          { type: 'where', field: 'onlyMentors', op: '==' },
          { type: 'orderBy', field: 'displayName', dir: 'asc' },
        ],
      ],
      [
        'geoChapterSummaries',
        [
          { type: 'where', field: 'visible', op: '==' },
          { type: 'orderBy', field: 'eligibleAlumniCount', dir: 'desc' },
        ],
      ],
    ];

    for (const [col, constraints] of nonDirectoryQueries) {
      expect(indexSignatures.has(signatureFromConstraints(col, constraints))).toBe(true);
    }
  });
});
