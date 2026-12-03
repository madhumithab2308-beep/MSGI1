import { NativeModules, Platform } from 'react-native';
import { FirebaseApp } from 'firebase/app';
import {
  AppCheck,
  CustomProvider,
  getLimitedUseToken,
  getToken,
  initializeAppCheck,
} from 'firebase/app-check';
import { getMobileFirebaseConfig } from './firebase';

interface NativeAppCheckTokenResult {
  token: string;
  expireTimeMillis: number;
}

interface MsgiAppCheckNativeModule {
  configure(config: {
    apiKey: string;
    appId: string;
    projectId: string;
    storageBucket?: string;
    messagingSenderId?: string;
  }): Promise<boolean>;
  getAppCheckToken(forceRefresh: boolean): Promise<NativeAppCheckTokenResult>;
  getLimitedUseAppCheckToken(): Promise<NativeAppCheckTokenResult>;
}

const nativeAppCheck = (
  Platform.OS === 'android' ? NativeModules.MsgiAppCheck : undefined
) as MsgiAppCheckNativeModule | undefined;

let cachedAppCheck: AppCheck | null = null;
let nativeConfigurePromise: Promise<void> | null = null;

export function isNativeAppCheckAvailable(): boolean {
  return Boolean(
    nativeAppCheck &&
      typeof nativeAppCheck.configure === 'function' &&
      typeof nativeAppCheck.getAppCheckToken === 'function' &&
      typeof nativeAppCheck.getLimitedUseAppCheckToken === 'function'
  );
}

async function ensureNativeConfigured(): Promise<void> {
  if (!nativeAppCheck) {
    throw new Error(
      'Native Android App Check bridge (MsgiAppCheck) is unavailable in this build.'
    );
  }
  if (!nativeConfigurePromise) {
    const cfg = getMobileFirebaseConfig();
    nativeConfigurePromise = nativeAppCheck
      .configure({
        apiKey: cfg.apiKey,
        appId: cfg.appId,
        projectId: cfg.projectId,
        storageBucket: cfg.storageBucket,
        messagingSenderId: cfg.messagingSenderId,
      })
      .then(() => undefined)
      .catch((err) => {
        nativeConfigurePromise = null;
        throw err;
      });
  }
  await nativeConfigurePromise;
}

class AndroidPlayIntegrityAppCheckProvider extends CustomProvider {
  constructor() {
    super({
      getToken: async () => {
        await ensureNativeConfigured();
        return nativeAppCheck!.getAppCheckToken(false);
      },
    });
  }

  // @firebase/app-check's getLimitedUseToken() invokes provider.getToken(true).
  // Forwarding isLimitedUse ensures replay-protected callables receive a fresh
  // single-use Play Integrity token instead of a cached standard token.
  async getToken(isLimitedUse?: boolean) {
    await ensureNativeConfigured();
    const nativeToken = isLimitedUse
      ? await nativeAppCheck!.getLimitedUseAppCheckToken()
      : await nativeAppCheck!.getAppCheckToken(false);

    return {
      token: nativeToken.token,
      expireTimeMillis: nativeToken.expireTimeMillis,
      issuedAtTimeMillis: Date.now(),
    };
  }
}

export function ensureMobileAppCheckInitialized(app: FirebaseApp): AppCheck | null {
  if (cachedAppCheck) {
    return cachedAppCheck;
  }
  if (!isNativeAppCheckAvailable()) {
    return null;
  }
  try {
    cachedAppCheck = initializeAppCheck(app, {
      provider: new AndroidPlayIntegrityAppCheckProvider(),
      isTokenAutoRefreshEnabled: true,
    });
    return cachedAppCheck;
  } catch (err) {
    const code = (err as { code?: string })?.code ?? '';
    if (code === 'appCheck/already-initialized' || code === 'already-initialized') {
      return cachedAppCheck;
    }
    throw err;
  }
}

export async function getMobileAppCheckTokenHeader(
  app: FirebaseApp,
  limitedUse: boolean
): Promise<string | null> {
  const appCheck = ensureMobileAppCheckInitialized(app);
  if (!appCheck) {
    return null;
  }
  const result = limitedUse
    ? await getLimitedUseToken(appCheck)
    : await getToken(appCheck, false);
  return result.token || null;
}
