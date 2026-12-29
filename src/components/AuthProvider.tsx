'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
} from 'firebase/auth';
import { getFirebaseAuth, googleProvider, isFirebaseConfigured } from '@/lib/firebase';
import { getOrCreateUserProfile } from '@/lib/store';
import { DEMO_EXECUTIVE_USER, SEED_USER_KEY } from '@/lib/seed';
import type { UserProfile, UserRole } from '@/types';

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  isDemoMode: boolean;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (params: {
    email: string;
    password: string;
    displayName: string;
    role: UserRole;
    department?: string;
  }) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signInAsDemo: (role: UserRole, email?: string, displayName?: string) => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const isDemoMode = !isFirebaseConfigured;

  useEffect(() => {
    const auth = getFirebaseAuth();
    if (!auth) {
      // Load local preview user if previously signed in
      try {
        const stored = window.localStorage.getItem(SEED_USER_KEY);
        if (stored) {
          setUser(JSON.parse(stored) as UserProfile);
        } else {
          setUser(null);
        }
      } catch {
        setUser(null);
      }
      setLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setUser(null);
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
        setUser({
          uid: fbUser.uid,
          email: (fbUser.email || '').toLowerCase(),
          displayName: fbUser.displayName || 'Tranquilo User',
          role: 'attendee',
          createdAt: new Date().toISOString(),
        });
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
      return;
    }
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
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
      role,
      department = '',
    }: {
      email: string;
      password: string;
      displayName: string;
      role: UserRole;
      department?: string;
    }) => {
      const auth = getFirebaseAuth();
      if (!auth) {
        const normalized = email.trim().toLowerCase();
        const demoProfile: UserProfile = {
          uid: `demo_${Date.now()}`,
          email: normalized,
          displayName: displayName.trim(),
          role,
          department: department.trim(),
          createdAt: new Date().toISOString(),
        };
        window.localStorage.setItem(SEED_USER_KEY, JSON.stringify(demoProfile));
        setUser(demoProfile);
        return;
      }
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await updateProfile(cred.user, { displayName: displayName.trim() });
      const profile = await getOrCreateUserProfile(
        cred.user.uid,
        cred.user.email || email,
        displayName.trim(),
        role,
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
      return;
    }
    const cred = await signInWithPopup(auth, googleProvider);
    const profile = await getOrCreateUserProfile(
      cred.user.uid,
      cred.user.email || '',
      cred.user.displayName || 'Tranquilo User'
    );
    setUser(profile);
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
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isDemoMode,
        signInWithEmail,
        signUpWithEmail,
        signInWithGoogle,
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
