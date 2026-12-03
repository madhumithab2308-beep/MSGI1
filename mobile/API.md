# MSGI One Android — Render REST API Integration

## Configuration
- **Base URL env var:** `EXPO_PUBLIC_API_BASE_URL` (e.g., `https://<render-service>.onrender.com`, no trailing slash).
- **HTTPS Requirement:** `https://` is strictly enforced in release builds (`!__DEV__`). `http://` is permitted only in local `__DEV__` builds. Missing or malformed URLs fail closed with `BackendApiError('failed-precondition', ..., 503)` without falling back to Firebase Functions.

## Shared API Client (`src/services/apiClient.ts`)
- **Authentication Header:** `Authorization: Bearer <FIREBASE_ID_TOKEN>` from `getMobileAuth().currentUser.getIdToken(...)`.
- **App Check Header:** `X-Firebase-AppCheck: <APP_CHECK_TOKEN>` from `getMobileAppCheckTokenHeader(app, limitedUse)` (native Play Integrity bridge `MsgiAppCheck`; standard token for Careers/Networking, limited-use token for verification submission).
- **Timeout:** `45,000 ms` (`45s`) via `AbortController` to accommodate Render Free cold starts; aborts with `BackendApiError('deadline-exceeded', ..., 504, true)`.
- **401 Refresh & Retry:** On HTTP `401` with `code === 'unauthenticated'`, `callBackendApi` refreshes the Firebase ID token once (`getIdToken(true)`) and retries the request once. A second `401` fails immediately without looping.
- **Response Envelope:** Expects `{ "ok": true, "data": <TResult> }` and unwraps `data`, or maps `{ "ok": false, "error": { "code", "message" } }` / HTTP status codes into `BackendApiError`.

## Migrated Endpoints (Stage 2B)
- **Careers (`src/repositories/careerRepository.ts`):**
  - `createJob` → `POST /api/v1/careers/jobs`
  - `transitionJobStatus` → `POST /api/v1/careers/jobs/:jobId/status`
  - `submitApplication` → `POST /api/v1/careers/jobs/:jobId/apply`
  - `withdrawApplication` → `POST /api/v1/careers/applications/:applicationId/withdraw`
  - `updateApplicationStatus` → `POST /api/v1/careers/applications/:applicationId/status`
  - `getResumeAccess` → `POST /api/v1/careers/applications/:applicationId/resume-access`
- **Networking (`src/repositories/directoryRepository.ts`):**
  - `sendConnectionRequest` → `POST /api/v1/networking/connections/request`

## Resume Access Modes
`getResumeAccess` supports both backend delivery modes returned in `CareerResumeAccessResult`:
- `mode: "signed_url"` (`signedUrl`, `fileName`, `contentType`, `expiresAtMs`)
- `mode: "inline_base64"` (`base64Data`, `fileName`, `contentType`, `expiresAtMs`)

Resume uploads continue to use Firebase Storage (`resumes/{uid}/...`) with `deleteObject` cleanup if application submission fails.
