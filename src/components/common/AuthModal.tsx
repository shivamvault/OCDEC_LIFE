import { Cloud, Lock, Mail, User as UserIcon, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  isGoogleAuthEnabled,
  isSupabaseConfigured,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
} from '../../services/supabaseClient';
import { useAppStore } from '../../store/useAppStore';

const MAX_ATTEMPTS = 5;
const COOLDOWN_MS = 15_000;

export function AuthModal() {
  const { authModalOpen, setAuthModalOpen, showToast } = useAppStore();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [googleEnabled, setGoogleEnabled] = useState<boolean | null>(null);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockedUntil, setLockedUntil] = useState(0);

  useEffect(() => {
    if (!authModalOpen) return;
    isGoogleAuthEnabled().then(setGoogleEnabled);
  }, [authModalOpen]);

  if (!authModalOpen) return null;

  const configured = isSupabaseConfigured();

  const dismissModal = () => {
    sessionStorage.setItem('ocdec_auth_prompted', '1');
    setAuthModalOpen(false);
  };

  const storeBrowserCredential = async (userEmail: string, userPassword: string, name?: string) => {
    try {
      const win = window as unknown as {
        PasswordCredential?: new (init: { id: string; password: string; name?: string }) => Credential;
      };
      if (win.PasswordCredential && navigator.credentials?.store) {
        const cred = new win.PasswordCredential({
          id: userEmail,
          password: userPassword,
          name: name || userEmail,
        });
        await navigator.credentials.store(cred);
      }
    } catch {
      // Credential Management API is optional
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const now = Date.now();
    if (now < lockedUntil) {
      const secs = Math.ceil((lockedUntil - now) / 1000);
      setError(`Too many attempts. Please wait ${secs}s before trying again.`);
      return;
    }

    const cleanEmail = email.trim();
    const cleanName = displayName.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setError(null);
    setLoading(true);
    try {
      if (mode === 'signin') {
        await signInWithEmail(cleanEmail, password);
        await storeBrowserCredential(cleanEmail, password);
        setFailedAttempts(0);
        sessionStorage.setItem('ocdec_auth_prompted', '1');
        showToast('Signed in! Syncing your workspace...');
        setAuthModalOpen(false);
      } else {
        await signUpWithEmail(cleanEmail, password, cleanName || 'User');
        await storeBrowserCredential(cleanEmail, password, cleanName || 'User');
        setFailedAttempts(0);
        sessionStorage.setItem('ocdec_auth_prompted', '1');
        showToast('Account created! Your workspace is now synced.');
        setAuthModalOpen(false);
      }
    } catch (err) {
      const nextAttempts = failedAttempts + 1;
      setFailedAttempts(nextAttempts);
      if (nextAttempts >= MAX_ATTEMPTS) {
        setLockedUntil(Date.now() + COOLDOWN_MS);
        setFailedAttempts(0);
      }
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setError(null);
    if (googleEnabled === false) {
      setError('Google sign-in is not enabled in Supabase yet. Enable Google under Authentication → Providers, or sign in with Email below.');
      return;
    }
    setLoading(true);
    try {
      sessionStorage.setItem('ocdec_auth_prompted', '1');
      await signInWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed');
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="OCDEC Account Login"
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={dismissModal}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-modal-pop w-full max-w-sm rounded-3xl bg-white dark:bg-[#131C19] text-[#1C1917] dark:text-[#FAF8F5] border border-[#E6E0D6] dark:border-white/12 shadow-2xl p-6 space-y-4 text-xs"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Cloud className="w-4 h-4 text-[#B85D38] dark:text-[#E2A26E]" />
            <h2 className="text-sm font-semibold">
              {mode === 'signin' ? 'Sign In to OCDEC - LIFE' : 'Create Your Account'}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close login modal"
            onClick={dismissModal}
            className="p-1 rounded-lg text-[#8A8279] hover:bg-[#F3EFE9] dark:hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!configured ? (
          <div className="space-y-3 py-2 text-center">
            <p className="text-xs text-[#57534E] dark:text-[#B8B0A4] leading-relaxed">
              Cloud login is offline in this environment. You can continue using OCDEC locally on this device.
            </p>
            <button
              type="button"
              onClick={dismissModal}
              className="w-full py-2 rounded-xl bg-[#1C1917] dark:bg-[#E2A26E] text-white dark:text-[#141210] font-semibold"
            >
              Continue Locally
            </button>
          </div>
        ) : (
          <>
            <button
              type="button"
              disabled={loading}
              onClick={handleGoogle}
              className="w-full py-2.5 rounded-xl border border-[#E6E0D6] dark:border-white/14 bg-[#FAF8F5] dark:bg-white/[0.05] hover:bg-[#F3EFE9] dark:hover:bg-white/10 font-medium flex items-center justify-center gap-2.5 transition-colors disabled:opacity-50"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
              </svg>
              <span>Continue with Google</span>
            </button>

            <div className="flex items-center gap-2 text-[10px] text-[#8A8279]">
              <div className="flex-1 h-px bg-[#EAE4DC] dark:bg-white/10" />
              <span>OR</span>
              <div className="flex-1 h-px bg-[#EAE4DC] dark:bg-white/10" />
            </div>

            <form method="post" onSubmit={handleSubmit} className="space-y-2.5">
              {mode === 'signup' && (
                <div className="relative">
                  <UserIcon className="w-3.5 h-3.5 text-[#8A8279] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    required
                    name="name"
                    autoComplete="name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Your name"
                    className="w-full pl-8 pr-3 py-2 rounded-xl border border-[#E6E0D6] dark:border-white/12 bg-[#FAF8F5] dark:bg-white/[0.04] outline-none focus:border-[#B85D38]"
                  />
                </div>
              )}

              <div className="relative">
                <Mail className="w-3.5 h-3.5 text-[#8A8279] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  required
                  type="email"
                  name="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email address"
                  className="w-full pl-8 pr-3 py-2 rounded-xl border border-[#E6E0D6] dark:border-white/12 bg-[#FAF8F5] dark:bg-white/[0.04] outline-none focus:border-[#B85D38]"
                />
              </div>

              <div className="relative">
                <Lock className="w-3.5 h-3.5 text-[#8A8279] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  required
                  minLength={6}
                  type="password"
                  name="password"
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password (min 6 chars)"
                  className="w-full pl-8 pr-3 py-2 rounded-xl border border-[#E6E0D6] dark:border-white/12 bg-[#FAF8F5] dark:bg-white/[0.04] outline-none focus:border-[#B85D38]"
                />
              </div>

              {error && (
                <div role="alert" className="text-[11px] text-[#A94D4D] bg-[#A94D4D]/10 rounded-lg px-2.5 py-1.5">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 rounded-xl bg-[#1C1917] dark:bg-[#E2A26E] text-white dark:text-[#141210] font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity"
              >
                {loading
                  ? 'Please wait...'
                  : mode === 'signin'
                    ? 'Sign In'
                    : 'Create Account'}
              </button>
            </form>

            <div className="flex items-center justify-between text-[11px] text-[#8A8279] pt-1">
              {mode === 'signin' ? (
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setError(null);
                  }}
                  className="hover:underline text-[#1C1917] dark:text-[#FAF8F5] font-medium"
                >
                  Create account
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setError(null);
                  }}
                  className="hover:underline text-[#1C1917] dark:text-[#FAF8F5] font-medium"
                >
                  Already have an account?
                </button>
              )}

              <button type="button" onClick={dismissModal} className="hover:underline">
                Continue offline
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
