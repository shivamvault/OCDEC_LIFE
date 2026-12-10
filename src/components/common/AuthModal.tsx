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

export function AuthModal() {
  const { authModalOpen, setAuthModalOpen, navigate, showToast } = useAppStore();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [googleEnabled, setGoogleEnabled] = useState(false);

  useEffect(() => {
    if (!authModalOpen) return;
    isGoogleAuthEnabled().then(setGoogleEnabled);
  }, [authModalOpen]);

  if (!authModalOpen) return null;

  const configured = isSupabaseConfigured();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'signin') {
        await signInWithEmail(email.trim(), password);
        showToast('Signed in! Syncing your workspace...');
        setAuthModalOpen(false);
      } else {
        await signUpWithEmail(email.trim(), password, displayName.trim() || 'OCDEC User');
        showToast('Account created! Check your email or sign in.');
        setAuthModalOpen(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setError(null);
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed');
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={() => setAuthModalOpen(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-modal-pop w-full max-w-sm rounded-3xl bg-white dark:bg-[#131C19] text-[#1C1917] dark:text-[#FAF8F5] border border-[#E6E0D6] dark:border-white/12 shadow-2xl p-6 space-y-4 text-xs"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Cloud className="w-4 h-4 text-[#B85D38] dark:text-[#E2A26E]" />
            <h2 className="text-sm font-semibold">
              {mode === 'signin' ? 'Sign In to OCDEC - LIFE' : 'Create Your Workspace'}
            </h2>
          </div>
          <button
            onClick={() => setAuthModalOpen(false)}
            className="p-1 rounded-lg text-[#8A8279] hover:bg-[#F3EFE9] dark:hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!configured ? (
          <div className="space-y-3 py-2">
            <p className="text-xs text-[#57534E] leading-relaxed">
              Connect your Supabase project URL &amp; Anon Key in <strong>Sync &amp; Backup</strong>{' '}
              (or set <code className="font-mono-num">VITE_SUPABASE_URL</code> and{' '}
              <code className="font-mono-num">VITE_SUPABASE_ANON_KEY</code>) to enable cloud login,
              isolated user workspaces, and the live leaderboard.
            </p>
            <button
              onClick={() => {
                setAuthModalOpen(false);
                navigate('settings');
              }}
              className="w-full py-2 rounded-xl bg-[#1C1917] dark:bg-[#E2A26E] text-white dark:text-[#141210] font-semibold"
            >
              Open Sync &amp; Backup Setup
            </button>
          </div>
        ) : (
          <>
            {googleEnabled && (
              <>
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleGoogle}
                  className="w-full py-2 rounded-xl border border-[#E6E0D6] dark:border-white/14 bg-[#FAF8F5] dark:bg-white/[0.05] hover:bg-[#F3EFE9] dark:hover:bg-white/10 font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                >
                  <span>Continue with Google</span>
                </button>

                <div className="flex items-center gap-2 text-[10px] text-[#8A8279]">
                  <div className="flex-1 h-px bg-[#EAE4DC]" />
                  <span>OR EMAIL</span>
                  <div className="flex-1 h-px bg-[#EAE4DC]" />
                </div>
              </>
            )}

            <form onSubmit={handleSubmit} className="space-y-2.5">
              {mode === 'signup' && (
                <div className="relative">
                  <UserIcon className="w-3.5 h-3.5 text-[#8A8279] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Display name"
                    className="w-full pl-8 pr-3 py-2 rounded-xl border border-[#E6E0D6] dark:border-white/12 bg-[#FAF8F5] dark:bg-white/[0.04] outline-none focus:border-[#B85D38]"
                  />
                </div>
              )}

              <div className="relative">
                <Mail className="w-3.5 h-3.5 text-[#8A8279] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  required
                  type="email"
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
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password (min 6 chars)"
                  className="w-full pl-8 pr-3 py-2 rounded-xl border border-[#E6E0D6] dark:border-white/12 bg-[#FAF8F5] dark:bg-white/[0.04] outline-none focus:border-[#B85D38]"
                />
              </div>

              {error && (
                <div className="text-[11px] text-[#A94D4D] bg-[#A94D4D]/10 rounded-lg px-2.5 py-1.5">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2 rounded-xl bg-[#1C1917] dark:bg-[#E2A26E] text-white dark:text-[#141210] font-semibold hover:opacity-90 disabled:opacity-50"
              >
                {loading
                  ? 'Please wait...'
                  : mode === 'signin'
                    ? 'Sign In'
                    : 'Create Account'}
              </button>
            </form>

            <div className="text-center text-[11px] text-[#8A8279]">
              {mode === 'signin' ? (
                <button
                  onClick={() => {
                    setMode('signup');
                    setError(null);
                  }}
                  className="hover:underline"
                >
                  New to OCDEC? Create an account
                </button>
              ) : (
                <button
                  onClick={() => {
                    setMode('signin');
                    setError(null);
                  }}
                  className="hover:underline"
                >
                  Already have an account? Sign in
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
