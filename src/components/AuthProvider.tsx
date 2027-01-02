'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
  sendEmailVerification,
} from 'firebase/auth';
import { getFirebaseAuth, googleProvider, isFirebaseConfigured } from '@/lib/firebase';
import { getOrCreateUserProfile } from '@/lib/store';
import { DEMO_EXECUTIVE_USER, SEED_USER_KEY } from '@/lib/seed';
import type { UserProfile, UserRole } from '@/types';

interface AuthContextValue {
  user: UserProfile | null;
  emailVerified: boolean;
  loading: boolean;
  isDemoMode: boolean;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (params: {
    email: string;
    password: string;
    displayName: string;
    department?: string;
  }) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshAuthStatus: () => Promise<boolean>;
  signInAsDemo: (role: UserRole, email?: string, displayName?: string) => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function buildFallbackProfile(
  fbUser: { uid: string; email: string | null; displayName: string | null },
  displayNameOverride?: string,
  department = ''
): UserProfile {
  return {
    uid: fbUser.uid,
    email: (fbUser.email || '').trim().toLowerCase(),
    displayName: displayNameOverride || fbUser.displayName || 'Tranquilo User',
    role: 'attendee',
    department,
    createdAt: new Date().toISOString(),
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [emailVerified, setEmailVerified] = useState(true);
  const [loading, setLoading] = useState(true);
  const isDemoMode = !isFirebaseConfigured;

  useEffect(() => {
    const auth = getFirebaseAuth();
    if (!auth) {
      // Defer local preview hydration to a microtask to satisfy react-hooks/set-state-in-effect and keep SSR consistent
      let active = true;
      queueMicrotask(() => {
        if (!active) return;
        try {
          const stored = window.localStorage.getItem(SEED_USER_KEY);
          setUser(stored ? (JSON.parse(stored) as UserProfile) : null);
        } catch {
          setUser(null);
        }
        setEmailVerified(true);
        setLoading(false);
      });
      return () => {
        active = false;
      };
    }

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setUser(null);
        setEmailVerified(true);
        setLoading(false);
        return;
      }
      setEmailVerified(fbUser.emailVerified);
      if (!fbUser.emailVerified) {
        // Keep unverified email/password accounts in memory until email verification completes
        setUser(buildFallbackProfile(fbUser));
        setLoading(false);
        return;
      }
      try {
        const profile = await getOrCreateUserProfile(
          fbUser.uid,
          fbUser.email || '',
          fbUser.displayName || 'Tranquilo User'
        );
        setUser(profile);
      } catch (err) {
        console.error('Failed to load user profile:', err);
        setUser(buildFallbackProfile(fbUser));
      } finally {
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    const auth = getFirebaseAuth();
    if (!auth) {
      const normalized = email.trim().toLowerCase();
      const role: UserRole =
        normalized.includes('exec') || normalized.includes('admin')
          ? 'executive'
          : normalized.includes('vol')
            ? 'volunteer'
            : 'attendee';
      const demoProfile: UserProfile = {
        uid: `demo_${normalized.replace(/[^a-z0-9]/g, '_')}`,
        email: normalized,
        displayName: normalized.split('@')[0].replace(/[._-]/g, ' '),
        role,
        department: 'Computer Science',
        createdAt: new Date().toISOString(),
      };
      window.localStorage.setItem(SEED_USER_KEY, JSON.stringify(demoProfile));
      setUser(demoProfile);
      setEmailVerified(true);
      return;
    }
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    setEmailVerified(cred.user.emailVerified);
    if (!cred.user.emailVerified) {
      setUser(
        buildFallbackProfile(
          cred.user,
          cred.user.displayName || email.split('@')[0]
        )
      );
      return;
    }
    const profile = await getOrCreateUserProfile(
      cred.user.uid,
      cred.user.email || email,
      cred.user.displayName || email.split('@')[0]
    );
    setUser(profile);
  }, []);

  const signUpWithEmail = useCallback(
    async ({
      email,
      password,
      displayName,
      department = '',
    }: {
      email: string;
      password: string;
      displayName: string;
      department?: string;
    }) => {
      const auth = getFirebaseAuth();
      if (!auth) {
        const normalized = email.trim().toLowerCase();
        const demoProfile: UserProfile = {
          uid: `demo_${Date.now()}`,
          email: normalized,
          displayName: displayName.trim(),
          role: 'attendee',
          department: department.trim(),
          createdAt: new Date().toISOString(),
        };
        window.localStorage.setItem(SEED_USER_KEY, JSON.stringify(demoProfile));
        setUser(demoProfile);
        setEmailVerified(true);
        return;
      }
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await updateProfile(cred.user, { displayName: displayName.trim() });
      try {
        await sendEmailVerification(cred.user);
      } catch (err) {
        console.error('Failed to send verification email:', err);
      }
      setEmailVerified(cred.user.emailVerified);
      // Defer Firestore /users/{uid} creation until email_verified is true (enforced by rules)
      if (!cred.user.emailVerified) {
        setUser(buildFallbackProfile(cred.user, displayName.trim(), department.trim()));
        return;
      }
      const profile = await getOrCreateUserProfile(
        cred.user.uid,
        cred.user.email || email,
        displayName.trim(),
        department.trim()
      );
      setUser(profile);
    },
    []
  );

  const signInWithGoogle = useCallback(async () => {
    const auth = getFirebaseAuth();
    if (!auth) {
      window.localStorage.setItem(SEED_USER_KEY, JSON.stringify(DEMO_EXECUTIVE_USER));
      setUser(DEMO_EXECUTIVE_USER);
      setEmailVerified(true);
      return;
    }
    const cred = await signInWithPopup(auth, googleProvider);
    setEmailVerified(cred.user.emailVerified);
    if (!cred.user.emailVerified) {
      setUser(buildFallbackProfile(cred.user));
      return;
    }
    const profile = await getOrCreateUserProfile(
      cred.user.uid,
      cred.user.email || '',
      cred.user.displayName || 'Tranquilo User'
    );
    setUser(profile);
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    const auth = getFirebaseAuth();
    if (!auth?.currentUser) return;
    await sendEmailVerification(auth.currentUser);
  }, []);

  const refreshAuthStatus = useCallback(async (): Promise<boolean> => {
    const auth = getFirebaseAuth();
    if (!auth?.currentUser) return false;
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true);
    const verified = auth.currentUser.emailVerified;
    setEmailVerified(verified);
    if (verified) {
      try {
        const profile = await getOrCreateUserProfile(
          auth.currentUser.uid,
          auth.currentUser.email || '',
          auth.currentUser.displayName || 'Tranquilo User'
        );
        setUser(profile);
      } catch (err) {
        console.error('Failed to persist verified user profile:', err);
      }
    }
    return verified;
  }, []);

  const signInAsDemo = useCallback(
    (role: UserRole, email?: string, displayName?: string) => {
      const defaults: Record<UserRole, { email: string; name: string; uid: string }> = {
        executive: {
          email: 'exec@department.edu',
          name: 'Department Executive',
          uid: 'demo_exec_1',
        },
        volunteer: {
          email: 'volunteer@department.edu',
          name: 'Check-In Volunteer',
          uid: 'demo_vol_1',
        },
        attendee: {
          email: 'kwame.boateng@student.edu',
          name: 'Kwame Boateng',
          uid: 'demo_att_1',
        },
      };
      const chosen = defaults[role];
      const profile: UserProfile = {
        uid: chosen.uid,
        email: (email || chosen.email).toLowerCase(),
        displayName: displayName || chosen.name,
        role,
        department: 'Computer Science',
        createdAt: new Date().toISOString(),
      };
      window.localStorage.setItem(SEED_USER_KEY, JSON.stringify(profile));
      setUser(profile);
      setEmailVerified(true);
    },
    []
  );

  const signOut = useCallback(async () => {
    const auth = getFirebaseAuth();
    if (auth) {
      await firebaseSignOut(auth);
    } else {
      window.localStorage.removeItem(SEED_USER_KEY);
    }
    setUser(null);
    setEmailVerified(true);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        emailVerified,
        loading,
        isDemoMode,
        signInWithEmail,
        signUpWithEmail,
        signInWithGoogle,
        resendVerificationEmail,
        refreshAuthStatus,
        signInAsDemo,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
