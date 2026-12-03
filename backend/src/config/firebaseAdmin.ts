import * as admin from 'firebase-admin';
import { BackendEnvironment } from './environment';

interface ServiceAccountShape {
  project_id?: string;
  client_email?: string;
  private_key?: string;
}

export interface FirebaseAdminContext {
  app: admin.app.App;
  auth: admin.auth.Auth;
  db: admin.firestore.Firestore;
  appCheck: admin.appCheck.AppCheck;
}

function buildCredential(env: BackendEnvironment): admin.credential.Credential | undefined {
  if (env.isEmulator) {
    return undefined;
  }

  if (env.firebaseServiceAccountJson) {
    let parsed: ServiceAccountShape;
    try {
      parsed = JSON.parse(env.firebaseServiceAccountJson) as ServiceAccountShape;
    } catch {
      throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON.');
    }
    if (!parsed.project_id || !parsed.client_email || !parsed.private_key) {
      throw new Error(
        'FIREBASE_SERVICE_ACCOUNT_JSON must contain project_id, client_email, and private_key.'
      );
    }
    if (parsed.project_id !== env.firebaseProjectId) {
      throw new Error(
        `Service account project_id (${parsed.project_id}) does not match FIREBASE_PROJECT_ID (${env.firebaseProjectId}).`
      );
    }
    return admin.credential.cert({
      projectId: parsed.project_id,
      clientEmail: parsed.client_email,
      privateKey: parsed.private_key.replace(/\\n/g, '\n'),
    });
  }

  if (env.firebaseClientEmail && env.firebasePrivateKey) {
    return admin.credential.cert({
      projectId: env.firebaseProjectId,
      clientEmail: env.firebaseClientEmail,
      privateKey: env.firebasePrivateKey,
    });
  }

  throw new Error('Firebase Admin service account credentials are missing.');
}

export function initializeFirebaseAdmin(env: BackendEnvironment): FirebaseAdminContext {
  const existing = admin.apps.find((candidate) => candidate?.name === '[DEFAULT]');
  if (existing) {
    const projectId = existing.options.projectId;
    if (projectId && projectId !== env.firebaseProjectId) {
      throw new Error(
        `Initialized Firebase Admin projectId (${projectId}) mismatches configured project (${env.firebaseProjectId}).`
      );
    }
    return {
      app: existing,
      auth: admin.auth(existing),
      db: admin.firestore(existing),
      appCheck: admin.appCheck(existing),
    };
  }

  const credential = buildCredential(env);
  const app = admin.initializeApp({
    ...(credential ? { credential } : {}),
    projectId: env.firebaseProjectId,
  });

  return {
    app,
    auth: admin.auth(app),
    db: admin.firestore(app),
    appCheck: admin.appCheck(app),
  };
}
