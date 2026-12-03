# MSGI One Verification Backend — API Reference

Base URL: `https://<render-service>.onrender.com`

## Common Headers (Protected Routes)
- `Content-Type: application/json`
- `Authorization: Bearer <FIREBASE_ID_TOKEN>`
- `X-Firebase-AppCheck: <FIREBASE_APP_CHECK_TOKEN>` (required when `APP_CHECK_ENFORCE=true`, always `true` in production)

## Error Response Format
```json
{
  "ok": false,
  "error": {
    "code": "unauthenticated | failed-precondition | permission-denied | invalid-argument | already-exists | not-found | resource-exhausted | appcheck/missing-token | appcheck/invalid-token | appcheck/token-already-consumed | internal",
    "message": "Human-readable error message"
  }
}
```

---

## 1. `GET /health`
Public health check for Render.
- **Response `200`:**
```json
{
  "ok": true,
  "service": "msgi-one-verification-backend",
  "projectId": "msgi-app-b5dc8",
  "appCheckEnforced": true
}
```

---

## 2. `POST /api/v1/verification/submit`
Submits an institutional verification request, checks `institutionalRoster` eligibility, enforces `registerLocks`, provisions `studentProfiles` / `alumniProfiles`, and syncs custom claims.
- **Auth:** Verified Firebase ID token (`email_verified: true`, active user).
- **App Check:** **Required with replay protection** (`verifyToken(token, { consume: true })`; rejects `alreadyConsumed: true`).
- **Rate limit:** `5` attempts per `15` minutes per UID.
- **Request Body:**
```json
{
  "requestedRole": "student",
  "fullName": "Shanmugam S",
  "institutionalEmail": "243115106121@msec.edu.in",
  "registerNumber": "243115106121",
  "branchCode": "MSEC",
  "departmentId": "ECE",
  "admissionYear": 2024,
  "graduationYear": 2028,
  "currentAcademicYear": 3
}
```
- **Response `200`:**
```json
{
  "ok": true,
  "data": {
    "ok": true,
    "verificationStatus": "verified",
    "role": "student",
    "autoVerified": true,
    "matchedRosterId": "MSEC_<hmac>"
  }
}
```

---

## 3. `POST /api/v1/admin/roster/import`
Imports up to `200` institutional roster records with HMAC-SHA256 hashed register numbers.
- **Auth:** Verified Admin (`role === 'admin'`, `verificationStatus === 'verified'`, `isActive === true` in both claims and Firestore `users/{uid}`).
- **App Check:** Required (`verifyToken(token)`).
- **Rate limit:** `10` imports per `10` minutes per admin UID.
- **Request Body:**
```json
{
  "records": [
    {
      "email": "243115106121@msec.edu.in",
      "registerNumber": "243115106121",
      "branchCode": "MSEC",
      "departmentId": "ECE",
      "batchId": "MSEC-2024-2028",
      "expectedRole": "student",
      "eligible": true
    }
  ]
}
```
- **Response `200`:** `{ "ok": true, "data": { "ok": true, "importedCount": 1 } }`

---

## 4. `POST /api/v1/admin/verification/:requestId/approve`
Approves a pending or rejected verification request, promotes `registerLocks`, provisions/activates role profile, revokes alumni location sharing if role is not `alumni`, and syncs custom claims.
- **Auth:** Verified Admin.
- **App Check:** Required.
- **Request Body:** `{ "role": "student", "note": "Optional admin note" }`
- **Response `200`:** `{ "ok": true, "data": { "ok": true, "uid": "...", "role": "student", "verificationStatus": "verified" } }`

---

## 5. `POST /api/v1/admin/verification/:requestId/reject`
Rejects a verification request, deactivates role profiles, releases any pending `registerLocks` owned by `:requestId`, revokes refresh tokens, and cleans up uploaded verification documents.
- **Auth:** Verified Admin.
- **App Check:** Required.
- **Request Body:** `{ "reason": "Reason (5–500 chars)" }`
- **Response `200`:** `{ "ok": true, "data": { "ok": true, "uid": "...", "verificationStatus": "rejected", "documentCleanedUp": true } }`

---

## 6. `POST /api/v1/careers/jobs`
Creates a career job posting (`draft` or `published`) on behalf of a verified `alumni` or `admin` caller.
- **Auth:** Verified `alumni` or `admin` (`isActive === true`, active profile owner for alumni).
- **App Check:** Required (`verifyToken(token)`, standard verification).
- **Rate limit:** `15` requests per `15` minutes per UID (`10`-minute cooldown).
- **Request Body:**
```json
{
  "title": "Software Engineer Intern",
  "companyName": "Acme Corp",
  "description": "Full job description of at least 20 characters...",
  "responsibilities": ["Build backend APIs"],
  "qualifications": ["B.E. / B.Tech in CSE or ECE"],
  "requiredSkills": ["TypeScript", "Node.js"],
  "employmentType": "full_time",
  "experienceLevel": "graduate",
  "experienceMin": 0,
  "experienceMax": 2,
  "workMode": "hybrid",
  "location": "Bengaluru",
  "applicationDeadlineMs": 1798761599000,
  "applicationMethod": "msgi_apply",
  "publishImmediately": true
}
```
- **Response `200`:** `{ "ok": true, "data": { "ok": true, "jobId": "...", "status": "published" } }`

---

## 7. `POST /api/v1/careers/jobs/:jobId/status`
Transitions a career job status (`draft` → `published`/`archived`, `published` → `closed`/`archived`, `closed` → `published`/`archived`). Idempotent if `targetStatus === currentStatus`.
- **Auth:** Verified job owner (`alumni` or `admin`) or `admin`.
- **App Check:** Required (`verifyToken(token)`).
- **Rate limit:** `40` requests per `15` minutes per UID (`5`-minute cooldown).
- **Request Body:** `{ "targetStatus": "closed" }` (`published | closed | archived`)
- **Response `200`:** `{ "ok": true, "data": { "ok": true, "jobId": "...", "status": "closed" } }`

---

## 8. `POST /api/v1/careers/jobs/:jobId/apply`
Submits an in-app career application (`msgi_apply`) for a `published`, non-expired job. Enforces `careerApplicationLocks/{jobId}__{uid}` uniqueness, increments `applicantCount`, validates `resumes/{uid}/...` when provided or required, and enqueues an in-app notification for the publisher.
- **Auth:** Verified `student` or `alumni` (`isActive === true`); cannot apply to own job.
- **App Check:** Required (`verifyToken(token)`).
- **Rate limit:** `20` requests per `15` minutes per UID (`10`-minute cooldown).
- **Request Body:**
```json
{
  "resumeStoragePath": "resumes/<uid>/resume.pdf",
  "coverLetter": "Optional cover letter",
  "screeningAnswers": [
    { "question": "Why are you interested?", "answer": "Strong backend fit." }
  ]
}
```
- **Response `200`:** `{ "ok": true, "data": { "ok": true, "applicationId": "...", "status": "submitted" } }`

---

## 9. `POST /api/v1/careers/applications/:applicationId/withdraw`
Withdraws an applicant's career application (`submitted` / `under_review` / `shortlisted` / `interview` → `withdrawn`), decrements `applicantCount`, and sets the active lock to `withdrawn`. Idempotent when already `withdrawn`.
- **Auth:** Verified applicant owner (`applicantUid === caller.uid`).
- **App Check:** Required (`verifyToken(token)`).
- **Rate limit:** `30` requests per `15` minutes per UID (`5`-minute cooldown).
- **Request Body:** `{ "reason": "Optional reason", "deleteResume": false }`
- **Response `200`:** `{ "ok": true, "data": { "ok": true, "applicationId": "...", "status": "withdrawn", "alreadyWithdrawn": false } }`

---

## 10. `POST /api/v1/careers/applications/:applicationId/status`
Updates an application's review status (`under_review`, `shortlisted`, `interview`, `rejected`, `accepted`), optional `employerFeedback`, and publisher-private `review.internalNotes`, and notifies the applicant on status change.
- **Auth:** Verified job publisher (`publisherUid === caller.uid`) or `admin`.
- **App Check:** Required (`verifyToken(token)`).
- **Rate limit:** `60` requests per `15` minutes per UID (`5`-minute cooldown).
- **Request Body:** `{ "targetStatus": "shortlisted", "employerFeedback": "Optional feedback", "internalNotes": "Optional private notes" }`
- **Response `200`:** `{ "ok": true, "data": { "ok": true, "applicationId": "...", "status": "shortlisted", "alreadySet": false } }`

---

## 11. `POST /api/v1/careers/applications/:applicationId/resume-access`
Authorizes resume access for a career application, verifies `resumes/{applicantUid}/...`, checks `<= 10 MB` and `%PDF-` magic bytes, logs an `auditLogs` entry (when accessed by publisher/admin), and returns either a 3-minute V4 signed URL (`signed_url`) or an `inline_base64` PDF fallback. Returns `503 failed-precondition` if Storage/bucket is unavailable.
- **Auth:** Verified applicant owner, verified job publisher (when application is not `withdrawn`), or verified `admin`.
- **App Check:** Required (`verifyToken(token)`).
- **Rate limit:** `60` requests per `5` minutes per UID (`2`-minute cooldown).
- **Request Body:** `{}`
- **Response `200`:**
```json
{
  "ok": true,
  "data": {
    "mode": "signed_url",
    "contentType": "application/pdf",
    "fileName": "resume.pdf",
    "signedUrl": "https://...",
    "expiresAtMs": 1735689780000
  }
}
```
(When `mode === "inline_base64"`, `base64Data` is returned instead of `signedUrl`.)

---

## 12. `POST /api/v1/networking/connections/request`
Creates a connection request (`connectionRequests`), acquires a deterministic `connectionActiveLocks/{pairKey}` lock, enforces `userBlocks` in both directions, and enqueues an in-app notification for the receiver.
- **Auth:** Verified `student` or `alumni` with an active `studentProfiles` or `alumniProfiles` document (`isActive === true`).
- **App Check:** Required (`verifyToken(token)`).
- **Rate limit:** `20` requests per `15` minutes per UID (`5`-minute cooldown).
- **Request Body:** `{ "receiverUid": "...", "message": "Optional message (max 500 chars)" }`
- **Response `200`:** `{ "ok": true, "data": { "ok": true, "requestId": "...", "status": "pending" } }`
