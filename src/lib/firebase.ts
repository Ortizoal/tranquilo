import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  initializeAuth,
  browserLocalPersistence,
  indexedDBLocalPersistence,
  browserSessionPersistence,
  browserPopupRedirectResolver,
  GoogleAuthProvider,
  type Auth,
} from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.authDomain &&
    firebaseConfig.projectId &&
    firebaseConfig.appId
);

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;

export function getFirebaseApp(): FirebaseApp | null {
  if (!isFirebaseConfigured) return null;
  if (!appInstance) {
    appInstance = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  }
  return appInstance;
}

export function getFirebaseAuth(): Auth | null {
  if (!isFirebaseConfigured) return null;
  if (!authInstance) {
    const app = getFirebaseApp();
    if (!app) return null;
    if (typeof window !== 'undefined') {
      try {
        // Put localStorage persistence first to avoid the 2.5s IndexedDB DB_TIMEOUT
        // regression in firebase@13.5.x (@firebase/auth@1.13.12+) on mobile devices.
        authInstance = initializeAuth(app, {
          popupRedirectResolver: browserPopupRedirectResolver,
          persistence: [
            browserLocalPersistence,
            indexedDBLocalPersistence,
            browserSessionPersistence,
          ],
        });
      } catch {
        // Reuse existing instance during HMR if already initialized
        authInstance = getAuth(app);
      }
    } else {
      authInstance = getAuth(app);
    }
  }
  return authInstance;
}

export function getFirebaseDb(): Firestore | null {
  if (!isFirebaseConfigured) return null;
  if (!dbInstance) {
    const app = getFirebaseApp();
    if (!app) return null;
    dbInstance = getFirestore(app);
  }
  return dbInstance;
}

export const googleProvider = new GoogleAuthProvider();
