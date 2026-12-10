import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Mail, Lock, User as UserIcon, Loader2, Eye, EyeOff } from 'lucide-react';
import clsx from 'clsx';
import api, { wakeServer } from '../services/api';

export default function Register() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [showSlowMessage, setShowSlowMessage] = useState(false);

  const navigate = useNavigate();

  const slowTimerRef = useRef(null);

  const clearSlowTimer = () => {
    if (slowTimerRef.current) {
      clearTimeout(slowTimerRef.current);
      slowTimerRef.current = null;
    }
  };

  useEffect(() => {
    wakeServer();

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        wakeServer();
      }
    };
    const handlePageshow = () => {
      wakeServer();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pageshow', handlePageshow);

    return () => {
      clearSlowTimer();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pageshow', handlePageshow);
    };
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isLoading) return;
    setError(null);
    setSuccessMsg(null);

    // Initial Validation
    if (password !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }

    setIsLoading(true);
    setShowSlowMessage(false);

    slowTimerRef.current = setTimeout(() => {
      setShowSlowMessage(true);
    }, 5000);

    try {
      await api.post('/auth/register', { name, email, password });

      clearSlowTimer();
      setShowSlowMessage(false);
      setIsLoading(false);

      setSuccessMsg("Account successfully created! Redirecting to login...");

      setTimeout(() => {
        navigate('/login');
      }, 2000);

    } catch (err) {
      clearSlowTimer();
      setShowSlowMessage(false);
      setIsLoading(false);
      setError(err.response?.data?.message || 'Registration failed. Please try again.');
    }
  };

  return (
    <div className="relative flex h-dvh w-full items-center justify-center overflow-hidden bg-[#0b0b0b] p-4 text-white">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 bg-[radial-gradient(ellipse_at_bottom_right,rgba(16,185,129,0.18),transparent_55%),radial-gradient(ellipse_at_top_left,rgba(16,185,129,0.07),transparent_50%)]"
      />
      <section className="relative z-10 w-full max-w-xl max-h-full overflow-y-auto rounded-2xl border border-slate-800 bg-slate-900/60 p-7 shadow-xl backdrop-blur no-scrollbar sm:p-9">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#262626] to-[#121212] border border-slate-400/25 shadow-sm shadow-emerald-950/50 text-lg font-extrabold tracking-tighter leading-none select-none">
            <span className="text-white">T</span><span className="text-emerald-400">P</span>
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-white sm:text-2xl">Create account</h1>
          <p className="mt-1 text-sm text-slate-400">Join TaskPilot workspace today.</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 sm:space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 gap-x-4 gap-y-3 sm:gap-y-4">
            <div className="space-y-1.5">
              <label className="ml-1 block text-xs font-medium text-slate-300 sm:text-[13px] mb-1.5">Full Name</label>
              <div className="relative">
                <UserIcon className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  required
                  autoComplete="name"
                  disabled={isLoading}
                  className={clsx(
                    "block h-11 w-full truncate rounded-lg border border-slate-700 bg-slate-900/60 px-3.5 pl-10 text-base text-slate-200 placeholder:text-slate-500 outline-none focus:border-emerald-500/60 focus-visible:ring-2 focus-visible:ring-emerald-500/40",
                    isLoading && "opacity-50 cursor-not-allowed"
                  )}
                  placeholder="Your full name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="ml-1 block text-xs font-medium text-slate-300 sm:text-[13px] mb-1.5">Email Address</label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type="email"
                  required
                  autoComplete="email"
                  disabled={isLoading}
                  className={clsx(
                    "block h-11 w-full truncate rounded-lg border border-slate-700 bg-slate-900/60 px-3.5 pl-10 text-base text-slate-200 placeholder:text-slate-500 outline-none focus:border-emerald-500/60 focus-visible:ring-2 focus-visible:ring-emerald-500/40",
                    isLoading && "opacity-50 cursor-not-allowed"
                  )}
                  placeholder="name@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 gap-x-4 gap-y-3 sm:gap-y-4">
            <div className="space-y-1.5">
              <label className="ml-1 block text-xs font-medium text-slate-300 sm:text-[13px] mb-1.5">Password</label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  disabled={isLoading}
                  className={clsx(
                    "block h-11 w-full truncate rounded-lg border border-slate-700 bg-slate-900/60 px-3.5 pl-10 pr-10 text-base text-slate-200 placeholder:text-slate-500 outline-none focus:border-emerald-500/60 focus-visible:ring-2 focus-visible:ring-emerald-500/40",
                    isLoading && "opacity-50 cursor-not-allowed"
                  )}
                  placeholder="Create password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  disabled={isLoading}
                  className={clsx(
                    "absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center text-slate-500",
                    isLoading && "opacity-50 cursor-not-allowed"
                  )}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="ml-1 block text-xs font-medium text-slate-300 sm:text-[13px] mb-1.5">Confirm Password</label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  disabled={isLoading}
                  className={clsx(
                    "block h-11 w-full truncate rounded-lg border border-slate-700 bg-slate-900/60 px-3.5 pl-10 pr-10 text-base text-slate-200 placeholder:text-slate-500 outline-none focus:border-emerald-500/60 focus-visible:ring-2 focus-visible:ring-emerald-500/40",
                    isLoading && "opacity-50 cursor-not-allowed"
                  )}
                  placeholder="Re-enter password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  disabled={isLoading}
                  className={clsx(
                    "absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center text-slate-500",
                    isLoading && "opacity-50 cursor-not-allowed"
                  )}
                  aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                >
                  {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>
          </div>

          <div>
            <div className="min-h-[16px] space-y-1 text-xs" aria-live="polite">
              {error && <p className="text-red-400" role="alert">{error}</p>}
              {successMsg && <p className="text-emerald-400">{successMsg}</p>}
            </div>

            <button
              type="submit"
              disabled={isLoading || successMsg}
              className="mt-6 flex h-11 w-full items-center justify-center gap-2 rounded-lg text-sm font-medium text-white transition-colors duration-150 motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b0b0b] disabled:opacity-60 disabled:cursor-not-allowed bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />
                  Creating account...
                </>
              ) : (
                'Create account'
              )}
            </button>

            <div className="mt-2 min-h-[16px]">
              {showSlowMessage && (
                <p className="text-center text-xs font-medium text-emerald-300 animate-pulse motion-reduce:animate-none">
                  Connecting to server, please wait...
                </p>
              )}
            </div>
          </div>
        </form>

        <p className="mt-5 text-center text-sm text-slate-400">
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-emerald-400">
            Sign In
          </Link>
        </p>
      </section>
    </div>
  );
}