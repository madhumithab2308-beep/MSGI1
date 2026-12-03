# MSGI One

MSGI One is an institutional mobile platform for **MSEC, MSSM, MCW, IIET, and NEST** providing role-based student, alumni, and admin workflows—including institutional verification, an alumni directory, mentorship & connection requests, and a career board.

---

## Tech Stack

### Mobile Application (`mobile/`)
- **Framework & Navigation:** Expo (`~58.1.1`), Expo Router (`~58.0.34`), React Native (`0.88.1`), React (`19.3.0`)
- **Language:** TypeScript (`~6.0.3`)
- **Backend Client:** Firebase JS SDK (`^12.19.0`) — Auth (with `@react-native-async-storage/async-storage` persistence), Firestore, Storage, Functions
- **UI & Native Modules:** `lucide-react-native`, `react-native-svg`, `react-native-screens`, `react-native-safe-area-context`, `expo-secure-store`, `expo-document-picker`, `expo-image-picker`, `expo-sharing`, `expo-web-browser`
- **Validation:** Zod (`^4.6.7`) via `@shared/*`

### REST Verification Backend (`backend/`)
- **Runtime & Framework:** Node.js (`>=20.0.0`), Express (`^5.1.0`), TypeScript (`^5.8.3`)
- **Firebase Integration:** `firebase-admin` (`^13.4.0`)
- **Security & Validation:** `helmet` (`^8.1.0`), `cors` (`^2.8.5`), Zod (`^4.0.0`)
- **Dev & Testing:** `tsx`, Vitest (`^3.1.1`), Supertest (`^7.1.0`)

### Cloud Functions & Firebase Infrastructure (`functions/`, root)
- **Serverless:** Cloud Functions for Firebase (`^6.3.2`, Node.js `22`), `firebase-admin` (`^13.4.0`), TypeScript (`^5.8.3`), Zod (`^4.0.0`)
- **Data & Security:** Cloud Firestore (`firestore.rules`, `firestore.indexes.json`), Cloud Storage (`storage.rules`)
- **Local Emulators:** Firebase Emulator Suite (`firebase.json`) — Auth (`9099`), Functions (`5001`), Firestore (`8080`), Storage (`9199`), Emulator UI (`4000`)

### Shared Modules & Tooling (`shared/`, `tests/`, `.github/workflows/`)
- **Shared Logic:** TypeScript (`~7.0.2`) + Zod (`^4.6.7`) schemas, types, branch definitions, directory filtering, and search-keyword utilities
- **Testing & Linting:** Vitest (`^5.1.2`), `@firebase/rules-unit-testing` (`^5.0.2`), `jsdom`, Oxlint (`^1.90.0`)
- **CI/CD:** GitHub Actions (Node.js `22`, Temurin Java `21`) with parallel `verify-backend`, `verify-mobile`, and `verify-shared-and-firebase` jobs

---

## Repository Structure

```text
.
├── mobile/                 # Expo Router React Native app ((auth), (student), (alumni), (admin))
├── backend/                # Express + Firebase Admin verification & API server
├── functions/              # Firebase Cloud Functions v2 (provisioning, moderation, search keywords, etc.)
├── shared/                 # Shared TypeScript types, Zod validation schemas, and utilities
├── tests/                  # Root unit tests, Firestore/Storage rules tests, and emulator integration tests
├── scripts/                # Test runner helpers (Vitest & Firebase Emulator runners)
├── firestore.rules         # Firestore security rules
├── firestore.indexes.json  # Firestore composite indexes
├── storage.rules           # Cloud Storage security rules
├── firebase.json           # Firebase CLI & local emulator configuration
└── .github/workflows/ci.yml
```

---

## Prerequisites

- **Node.js** `20+` (`22` recommended to match CI and Cloud Functions)
- **Java JDK `21`** (required by the Firebase Local Emulator Suite)
- **Firebase CLI** (`firebase-tools`, included in root `devDependencies`)
- **Expo / Android tooling** (for running the mobile app on an Android emulator or device)

---

## Installation

Install dependencies in each package using its lockfile:

```bash
# Root shared & test dependencies
npm ci

# Mobile app dependencies
npm --prefix mobile ci

# REST backend dependencies
npm --prefix backend ci

# Cloud Functions dependencies
npm --prefix functions ci
```

---

## Local Development

### 1. Start Firebase Emulators
```bash
npx firebase emulators:start
```
Emulator ports configured in `firebase.json`:
- **Auth:** `0.0.0.0:9099`
- **Firestore:** `0.0.0.0:8080`
- **Storage:** `0.0.0.0:9199`
- **Functions:** `5001`
- **Emulator UI:** `http://localhost:4000`

### 2. Run the REST Backend
```bash
npm --prefix backend run dev
```

### 3. Run the Mobile App (Expo)
```bash
npm --prefix mobile run start
# or target a platform directly:
npm --prefix mobile run android
npm --prefix mobile run ios
npm --prefix mobile run web
```

---

## Verification, Linting & Tests

### Root & Shared
```bash
npm run typecheck                  # Typecheck shared modules
npm run lint                       # Oxlint across shared/ and tests/
npm test                           # Root unit tests (Vitest)
```

### Mobile
```bash
npm --prefix mobile exec tsc -- --noEmit
EXPO_NO_TELEMETRY=1 npx --prefix mobile expo config --type public
```

### Backend
```bash
npm --prefix backend run typecheck
npm --prefix backend run build
npm --prefix backend test          # Backend unit tests (Vitest)
npm --prefix backend run test:emulator
```

### Cloud Functions & Emulator Suites (requires Java 21)
```bash
npm --prefix functions run typecheck
npm run functions:build
npm run test:rules                 # Firestore & Storage Security Rules tests
npm run test:functions             # Cloud Functions Emulator integration tests
npm run test:functions:secrets     # Cloud Functions missing-secrets fail-closed tests
```

---

## Continuous Integration

GitHub Actions (`.github/workflows/ci.yml`) runs three parallel jobs on pushes and pull requests to `main`:
- **`verify-backend`**: Backend install, TypeScript check, build, and unit tests.
- **`verify-mobile`**: Root + mobile install, mobile/shared TypeScript check, and Expo public config validation.
- **`verify-shared-and-firebase`**: Root, Functions, and mobile install; shared & Functions TypeScript checks; Functions build; unit tests; and Firebase Emulator rules/functions suites.
