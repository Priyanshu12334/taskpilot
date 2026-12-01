import React, { useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { useNavigate, Link, Navigate } from 'react-router-dom'
import { Mail, Lock, ArrowRight, Loader2, Eye, EyeOff } from 'lucide-react'
import clsx from 'clsx'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const { login, user } = useAuth()
  const navigate = useNavigate()

  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('reason') === 'blocked') {
      setError('Your account has been blocked by an administrator.');
    }
  }, []);

  if (user) {
    return <Navigate to="/dashboard" replace />
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError(null)
    setIsSubmitting(true)
    
    const result = await login(email, password)
    
    if (result.success) {
      // Redirect all users to dashboard after login
      navigate('/dashboard', { replace: true });
    } else {
      setError(result.message)
    }
    setIsSubmitting(false)
  }

  return (
    <div className="min-h-screen bg-slate-900 text-white flex items-center justify-center p-2 sm:p-5 lg:p-6 relative overflow-hidden">

      {/* Subtle Green Ambient Glows - Top-Left & Bottom-Right */}
      <div className="pointer-events-none fixed -top-32 -left-32 w-80 sm:w-[480px] h-80 sm:h-[480px] bg-emerald-500/10 rounded-full blur-3xl z-0" />
      <div className="pointer-events-none fixed -bottom-32 -right-32 w-80 sm:w-[480px] h-80 sm:h-[480px] bg-emerald-500/10 rounded-full blur-3xl z-0" />

      <div className="relative z-10 grid w-full max-w-6xl grid-cols-1 items-center gap-5 lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)] lg:gap-8">
        <section className="relative hidden h-[540px] w-full flex-col justify-center overflow-hidden rounded-3xl border border-slate-700/60 bg-gradient-to-br from-slate-800 via-slate-800 to-slate-900 p-8 lg:flex xl:p-10">
          <div className="pointer-events-none absolute -right-24 -top-28 h-72 w-72 rounded-full border border-emerald-400/10 auth-panel-orbit" />
          <div className="pointer-events-none absolute -bottom-40 -left-24 h-80 w-80 rounded-full border border-emerald-400/10 auth-panel-orbit-slow" />
          <div className="relative z-10 max-w-xl auth-panel-copy">
            <p className="mb-5 text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-400">YOUR TEAM'S WORK, IN ONE PLACE</p>
            <h2 className="mb-5 max-w-lg text-[2.35rem] font-bold leading-[1.08] tracking-[-0.035em] text-white xl:text-[2.65rem]">From scattered tasks to seamless<br />teamwork.</h2>
            <p className="max-w-lg text-[15px] leading-[1.8] tracking-[0.005em] text-slate-400">TaskPilot brings task assignments, team collaboration and real-time progress together in one organized workspace.</p>
            <p className="mt-7 text-sm font-medium leading-6 tracking-normal text-emerald-300">Know what's next. Know who's on it. Keep moving forward.</p>
          </div>
        </section>

      <div className="w-full max-w-[500px] justify-self-center rounded-2xl border border-slate-700/70 bg-slate-800/80 p-4 shadow-2xl shadow-black/30 ring-1 ring-emerald-500/10 backdrop-blur-xl sm:p-8 lg:justify-self-center">
        <div className="text-center mb-4 sm:mb-5">
          <div className="bg-gradient-to-br from-slate-700 to-slate-700 w-10 h-10 sm:w-12 sm:h-12 rounded-3xl mx-auto flex items-center justify-center mb-2 sm:mb-3 shadow-lg shadow-black/50 border border-slate-700/50">
            <span className="text-[14px] font-black tracking-widest text-white">T<span className="text-emerald-600">P</span></span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-emerald-400 tracking-tight mb-1">Welcome Back</h1>
          <p className="text-slate-400 text-sm font-semibold">Login to your TaskPilot account</p>
        </div>

        {error && (
          <div className="bg-red-500/10 border border-red-500/50 text-red-500 px-3 py-2 rounded-lg mb-4 text-sm text-center">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-5">
          <div className="space-y-1 sm:space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-400 ml-1">Email Address</label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Mail className="h-3.5 w-3.5 text-slate-500" />
              </div>
              <input
                type="email"
                required
                className="block w-full pl-9 pr-3 py-2.5 sm:py-3 text-sm font-medium bg-slate-900/60 border border-slate-700/80 rounded-xl text-slate-200 placeholder-slate-600 transition-all outline-none focus:border-emerald-500/60"
                placeholder="you@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1 sm:space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-400 ml-1">Password</label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Lock className="h-3.5 w-3.5 text-slate-500" />
              </div>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                className="block w-full pl-9 pr-12 py-2.5 sm:py-3 text-sm font-medium bg-slate-900/60 border border-slate-700/80 rounded-xl text-slate-200 placeholder-slate-600 transition-all outline-none focus:border-emerald-500/60"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-1 top-1/2 -translate-y-1/2 h-10 w-10 flex items-center justify-center text-slate-500 hover:text-emerald-400 transition-colors sm:right-3 sm:h-auto sm:w-auto"
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className={clsx(
              "w-full flex items-center justify-center gap-2 py-2.5 sm:py-3 px-4 mt-1 sm:mt-2 rounded-xl text-white text-sm font-bold transition-all shadow-lg",
              isSubmitting ? "bg-emerald-600/70 cursor-not-allowed" : "bg-gradient-to-r from-emerald-600 to-indigo-600 hover:from-emerald-500 hover:to-indigo-500 hover:shadow-blue-500/20 active:scale-[0.98]"
            )}
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Signing in...
              </>
            ) : (
              <>
                Sign In <ArrowRight className="w-3.5 h-3.5 ml-1 opacity-80" />
              </>
            )}
          </button>
        </form>

        <p className="mt-4 sm:mt-6 text-center text-xs sm:text-sm text-slate-400">
          Don't have an account?{' '}
          <Link to="/register" className="text-emerald-400 font-semibold hover:text-emerald-300 transition-colors">
            Sign Up
          </Link>
        </p>
      </div>
      </div>
    </div>
  )
}
