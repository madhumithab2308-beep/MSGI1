# MSGI One — Institutional Verification Backend (Render + Firebase Spark)

This service hosts the institutional verification, roster import, and admin review endpoints on **Render (Node.js Free Tier)** so **Firebase project `msgi-app-b5dc8` remains on the Spark plan** (no Blaze upgrade or Cloud Functions deployment required), while preserving Firebase Auth, Cloud Firestore, and Firebase App Check.

---

## 1. Render Service Setup Instructions (Free Plan)
1. Create a Render account and select **New + → Web Service**.
2. Connect GitHub repository `madhumithab2308-beep/MSGI1` on branch `main`.
3. Configure service settings (matching [render.yaml](render.yaml)):
   - **Runtime:** Node
   - **Plan:** Free
   - **Root Directory:** `backend`
   - **Build Command:** `npm ci && npm run build`
   - **Start Command:** `npm start` (`node dist/server.js`, binding `0.0.0.0:$PORT`)
   - **Health Check Path:** `/health`
4. Add the required Environment Variables in Render Dashboard (never commit secrets).
5. Deploy and verify `GET https://<your-render-service>.onrender.com/health`.

---

## 2. Environment Variable Matrix
| Variable | Required | Secret | Where Configured | Purpose & Format Example | Behavior When Missing |
|---|---|---|---|---|---|
| `NODE_ENV` | Yes (prod) | No | `render.yaml` / Render | `production` (enforces `msgi-app-b5dc8` & App Check) | Defaults to `development` |
| `PORT` | Auto on Render | No | Render / Local `.env` | `8080` (TCP port bound on `0.0.0.0`) | Defaults to `8080` |
| `FIREBASE_PROJECT_ID` | Yes | No | `render.yaml` / Render | `msgi-app-b5dc8` | Startup fails closed |
| `FIREBASE_CLIENT_EMAIL` | Yes (unless JSON used) | No | Render Dashboard | `firebase-adminsdk-xxxx@msgi-app-b5dc8.iam.gserviceaccount.com` | Startup fails closed |
| `FIREBASE_PRIVATE_KEY` | Yes (unless JSON used) | **Yes** | Render Dashboard | `"-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"` | Startup fails closed |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Optional alt | **Yes** | Render Dashboard | Single-line service account JSON (`project_id`, `client_email`, `private_key`) | Ignored if `CLIENT_EMAIL` + `PRIVATE_KEY` set |
| `ROSTER_HASH_PEPPER` | Yes (prod) | **Yes** | Render Dashboard | 32+ byte random hex/base64 secret for HMAC-SHA256 | Startup fails closed in prod; requests fail `503` |
| `CORS_ORIGINS` | Yes (for Web) | No | `render.yaml` / Render | `https://msgi-app-b5dc8.web.app,https://msgi-app-b5dc8.firebaseapp.com` | In prod, empty rejects all browser `Origin`s (native mobile without `Origin` still works) |
| `APP_CHECK_ENFORCE` | Forced `true` in prod | No | `render.yaml` / Local | `"true"` | Always `true` when `NODE_ENV=production` |

### `FIREBASE_PRIVATE_KEY` Multiline vs Escaped `\n`
- In Render's Environment Variable editor, you may paste either the raw multiline PEM block or a single-line string with escaped `\n` sequences. `loadEnvironment()` normalizes `\\n` → `\n` automatically.

---

## 3. Firebase Admin IAM Setup (Least Privilege)

### A. Backend Runtime Service Account (Used by Render)
Create a dedicated service account in GCP (`msgi-app-b5dc8`) and grant **only** these three least-privilege roles (never `Owner`, `Editor`, `Project IAM Admin`, or Firebase Storage roles):

| IAM Role | Required Permission(s) | Backend Operations Covered |
|---|---|---|
| **Cloud Datastore User** (`roles/datastore.user`) | `datastore.entities.*`, `datastore.indexes.*` | Firestore transactional reads/writes (`users`, `verificationRequests`, `institutionalRoster`, `registerLocks`, `studentProfiles`, `alumniProfiles`, `userLocations`, `geoChapterSummaries`, `rateLimits`, `auditLogs`) |
| **Firebase Authentication Admin** (`roles/firebaseauth.admin`) | `firebaseauth.users.*` | `verifyIdToken(idToken, true)`, `getUser(uid)`, `setCustomUserClaims(uid, claims)`, `revokeRefreshTokens(uid)` |
| **Firebase App Check Token Verifier** (`roles/firebaseappcheck.tokenVerifier`) | `firebaseappcheck.appCheckTokens.verify` | `appCheck.verifyToken(token, { consume: true })` replay protection via `projects.verifyAppCheckToken` |

> **Important:** Do not assume a downloaded Firebase Admin SDK service-account JSON or a custom-created service account already has `roles/firebaseappcheck.tokenVerifier`. Explicitly verify and assign `roles/firebaseappcheck.tokenVerifier` in Google Cloud IAM.

### B. Optional Resume Storage Access (`/api/v1/careers/applications/:applicationId/resume-access`)
- Storage is initialized **lazily** (`admin.storage(app).bucket(...)` is only invoked on resume-access or failed-application resume cleanup). Non-resume Careers, Networking, Verification, Roster, and Admin routes never touch Cloud Storage.
- Resume access enforces `resumes/{uid}/...` path ownership, a `10 MB` size cap, and `%PDF-` magic-byte validation.
- In production, V4 signed URL generation (`signed_url`, 3-minute TTL) requires `iam.serviceAccounts.signBlob` (e.g., `roles/iam.serviceAccountTokenCreator` on the Render runtime service account) plus bucket read access (`roles/storage.objectViewer`). If signing is unavailable, the endpoint falls back to `inline_base64` when Storage object reads succeed.
- **Firebase Spark Caveat:** On Spark projects without Cloud Storage enabled or without a configured bucket, all Verification, Roster, Admin, Networking, and non-resume Careers endpoints continue working normally, while `/resume-access` fails closed with `503 failed-precondition`.

### C. Human Administrator Setup Permissions (One-Time Setup Only — Never on Render)
The human GCP administrator performing initial setup needs `roles/iam.serviceAccountAdmin`, `roles/iam.serviceAccountKeyAdmin`, `roles/resourcemanager.projectIamAdmin` (to create the service account, bind the 3 runtime roles, and create its key), and `roles/serviceusage.serviceUsageAdmin` (to enable the Play Integrity API). Never attach these administrative roles to the Render runtime service account.

---

## 4. Secret Handling & `ROSTER_HASH_PEPPER` Procedure
- Never commit service-account JSON or `ROSTER_HASH_PEPPER` to Git, `render.yaml`, or client `.env` files.
- Before generating a new `ROSTER_HASH_PEPPER`, confirm whether `institutionalRoster` or `registerLocks` records already exist in `msgi-app-b5dc8`. Changing the pepper invalidates all existing HMAC-SHA256 `registerNumberHash` values and deterministic document IDs (`${branchCode}_${hash}`).

---

## 5. Android Configuration (`mobile/`)
1. Set `EXPO_PUBLIC_API_BASE_URL=https://<your-render-service>.onrender.com` in `mobile/.env` (must be `https://` in release builds; `http://` is permitted only in `__DEV__`).
2. Rebuild `MSGI-One-Android.apk`:
   ```powershell
   cd mobile/android
   .\gradlew.bat assembleRelease --no-daemon "-PreactNativeArchitectures=arm64-v8a,armeabi-v7a"
   ```
3. Ensure **Play Integrity API** is enabled in GCP (`msgi-app-b5dc8`) and `com.msgi.one` + its signing SHA-256 fingerprint are registered in Firebase Console → **App Check**.

---

## 6. Web Configuration (`src/`)
1. Set `VITE_API_BASE_URL=https://<your-render-service>.onrender.com` (must be `https://` in production builds).
2. Add your hosted web origin(s) to `CORS_ORIGINS` on Render.
3. Build with `npm run build` (`vite build`).

---

## 7. Health-Check Verification
```powershell
Invoke-RestMethod -Uri "https://<your-render-service>.onrender.com/health"
```
Expected `200 OK`:
`{"ok":true,"service":"msgi-one-verification-backend","projectId":"msgi-app-b5dc8","appCheckEnforced":true}`

---

## 8. Physical-Device Testing Checklist
- [ ] `GET /health` returns `200 OK`.
- [ ] Android release APK installed on physical phone with Google Play Services.
- [ ] Sign in with Firebase Auth (`243115106121@msec.edu.in`) reaches Verification Gate.
- [ ] Submit Verification succeeds with valid ID token + limited-use Play Integrity App Check token.
- [ ] Replayed App Check token returns `401 appcheck/token-already-consumed`.
- [ ] Admin Approve / Reject updates `users/{uid}`, `verificationRequests/{uid}`, profiles, and custom claims.

---

## 9. Cold-Start Limitations (Render Free Tier)
- Render free instances sleep after 15 minutes of inactivity and take ~20–40 seconds to wake. Both Android and Web clients configure a 45-second timeout and surface a clear retry prompt on timeout.

---

## 10. Rollback & Troubleshooting
- **Rollback:** Revert `EXPO_PUBLIC_API_BASE_URL` / `VITE_API_BASE_URL` or suspend the Render web service in Render Dashboard (no Firebase Spark billing or Firestore rules were modified).
- **`401 appcheck/invalid-token`:** Confirm Play Integrity API is enabled in GCP and the APK signing SHA-256 matches Firebase Console → App Check.
- **`503 failed-precondition`:** Confirm `ROSTER_HASH_PEPPER` is set in Render Environment Variables.
