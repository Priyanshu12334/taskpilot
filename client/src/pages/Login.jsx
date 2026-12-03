import React, { useState, useEffect, useRef, useCallback } from 'react'
import { useAuth } from '../context/AuthContext'
import { useNavigate, Link, Navigate } from 'react-router-dom'
import { Mail, Lock, ArrowRight, Loader2, Eye, EyeOff, X } from 'lucide-react'
import clsx from 'clsx'
import api, { wakeServer } from '../services/api'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState(null)
  const [waitStage, setWaitStage] = useState(0)
  const [showOverlay, setShowOverlay] = useState(false)
  const { login, user } = useAuth()
  const navigate = useNavigate()

  const timer3sRef = useRef(null)
  const timer8sRef = useRef(null)
  const overlayDelayRef = useRef(null)
  const abortControllerRef = useRef(null)
  const previousActiveElementRef = useRef(null)
  const cardRef = useRef(null)

  const clearTimers = useCallback(() => {
    if (timer3sRef.current) {
      clearTimeout(timer3sRef.current)
      timer3sRef.current = null
    }
    if (timer8sRef.current) {
      clearTimeout(timer8sRef.current)
      timer8sRef.current = null
    }
    if (overlayDelayRef.current) {
      clearTimeout(overlayDelayRef.current)
      overlayDelayRef.current = null
    }
  }, [])

  const hideOverlay = useCallback(() => {
    setShowOverlay(false)
    if (previousActiveElementRef.current) {
      previousActiveElementRef.current.focus()
      previousActiveElementRef.current = null
    }
    document.body.style.overflow = ''
  }, [])

  const resetWaitState = useCallback(() => {
    setWaitStage(0)
    clearTimers()
    hideOverlay()
  }, [clearTimers, hideOverlay])

  const handleCancel = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort()
    }
    resetWaitState()
  }, [resetWaitState])

  const handleKeyDown = useCallback((e) => {
    if (e.key === 'Escape' && showOverlay) {
      handleCancel()
    }
    if (e.key === 'Tab' && showOverlay && cardRef.current) {
      const focusableElements = cardRef.current.querySelectorAll(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      )
      const firstElement = focusableElements[0]
      const lastElement = focusableElements[focusableElements.length - 1]
      if (e.shiftKey && document.activeElement === firstElement) {
        e.preventDefault()
        lastElement.focus()
      } else if (!e.shiftKey && document.activeElement === lastElement) {
        e.preventDefault()
        firstElement.focus()
      }
    }
  }, [showOverlay, handleCancel])

  useEffect(() => {
    if (showOverlay) {
      previousActiveElementRef.current = document.activeElement
      document.body.style.overflow = 'hidden'
      cardRef.current?.focus()
      window.addEventListener('keydown', handleKeyDown)
    }
    return () => {
      document.body.style.overflow = ''
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [showOverlay, handleKeyDown])

  useEffect(() => {
    wakeServer()

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        wakeServer()
      }
    }
    const handlePageshow = () => {
      wakeServer()
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('pageshow', handlePageshow)

    return () => {
      clearTimers()
      if (abortControllerRef.current) {
        abortControllerRef.current.abort()
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('pageshow', handlePageshow)
    }
  }, [clearTimers])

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

    abortControllerRef.current = new AbortController()

    overlayDelayRef.current = setTimeout(() => {
      setShowOverlay(true)
    }, 400)

    timer3sRef.current = setTimeout(() => {
      setWaitStage(1)
    }, 3000)

    timer8sRef.current = setTimeout(() => {
      setWaitStage(2)
    }, 8000)

    try {
      const result = await login(email, password, abortControllerRef.current.signal)
      
      clearTimers()
      hideOverlay()

      if (result.success) {
        navigate('/dashboard', { replace: true });
      } else {
        setError(result.message)
        resetWaitState()
      }
    } catch (err) {
      clearTimers()
      if (err.name === 'AbortError' || err.code === 'ERR_CANCELED') {
        resetWaitState()
        return
      }
      setError(err.response?.data?.message || 'Login failed')
      resetWaitState()
    }
  }

  const getWaitMessage = () => {
    if (waitStage === 0) return 'Signing in...'
    if (waitStage === 1) return 'Connecting to server...'
    return 'Waking up the server, this can take a moment...'
  }

  return (
    <div className="relative flex h-dvh w-full items-center justify-center overflow-hidden bg-[#0b0b0b] p-4 text-white">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 bg-[radial-gradient(ellipse_at_bottom_right,rgba(16,185,129,0.18),transparent_55%),radial-gradient(ellipse_at_top_left,rgba(16,185,129,0.07),transparent_50%)]"
      />
      <section className="relative z-10 w-full max-w-md max-h-full overflow-y-auto rounded-2xl border border-slate-800 bg-slate-900/60 p-7 shadow-xl backdrop-blur no-scrollbar sm:p-9">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-2 flex h-9 w-9 items-center justify-center rounded-full border border-slate-700 bg-slate-800">
            <span className="text-xs font-black tracking-widest text-white">T<span className="text-emerald-400">P</span></span>
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-white sm:text-2xl">Welcome back</h1>
          <p className="mt-1 text-sm text-slate-400">Login to your TaskPilot account</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="ml-1 block text-xs font-medium text-slate-300 sm:text-[13px] mb-1.5">Email Address</label>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="email"
                required
                autoComplete="email"
                disabled={showOverlay}
                className={clsx(
                  "block h-11 w-full truncate rounded-lg border border-slate-700 bg-slate-900/60 px-3.5 pl-10 text-base text-slate-200 placeholder:text-slate-500 outline-none focus:border-emerald-500/60 focus-visible:ring-2 focus-visible:ring-emerald-500/40",
                  showOverlay && "opacity-50 cursor-not-allowed"
                )}
                placeholder="name@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="ml-1 block text-xs font-medium text-slate-300 sm:text-[13px] mb-1.5">Password</label>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                disabled={showOverlay}
                className={clsx(
                  "block h-11 w-full truncate rounded-lg border border-slate-700 bg-slate-900/60 px-3.5 pl-10 pr-10 text-base text-slate-200 placeholder:text-slate-500 outline-none focus:border-emerald-500/60 focus-visible:ring-2 focus-visible:ring-emerald-500/40",
                  showOverlay && "opacity-50 cursor-not-allowed"
                )}
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                disabled={showOverlay}
                className={clsx(
                  "absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center text-slate-500",
                  showOverlay && "opacity-50 cursor-not-allowed"
                )}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <div>
            <div className="min-h-[16px] text-xs text-red-400" role="alert" aria-live="polite">
              {error}
            </div>

            <button
              type="submit"
              disabled={showOverlay}
              className="group mt-6 flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-medium text-white transition-colors duration-150 motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b0b0b] disabled:opacity-60 disabled:cursor-not-allowed bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 shadow-sm shadow-emerald-900/30 ring-1 ring-inset ring-white/10"
            >
              {showOverlay ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />
                  {waitStage === 0 ? 'Signing in...' : waitStage === 1 ? 'Connecting to server...' : 'Waking up...'}
                </>
              ) : (
                <>
                  Sign In
                  <ArrowRight className="h-4 w-4 opacity-80 transition-transform group-hover:translate-x-0.5" />
                </>
              )}
            </button>
          </div>
        </form>

        <p className="mt-5 text-center text-sm text-slate-400">
          Don't have an account?{' '}
          <Link to="/register" className="font-medium text-emerald-400">
            Sign Up
          </Link>
        </p>
      </section>

      {showOverlay && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm transition-opacity duration-200 motion-reduce:transition-none"
          role="status"
          aria-live="polite"
        >
          <div
            ref={cardRef}
            tabIndex={-1}
            className="relative w-full max-w-xs rounded-2xl border border-slate-800 bg-slate-900/90 px-6 py-5 shadow-xl text-center transition-all duration-300 motion-reduce:transition-none"
          >
            <div className="mx-auto mb-3 flex h-8 w-8 items-center justify-center">
              <svg className="h-8 w-8 animate-spin motion-reduce:animate-none text-emerald-600" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <p
              className="text-sm font-medium text-white min-h-[20px] transition-all duration-300 motion-reduce:transition-none"
              id="wait-message"
            >
              {getWaitMessage()}
            </p>
            {waitStage === 2 && (
              <p className="mt-2 text-xs text-slate-400 animate-pulse motion-reduce:animate-none">
                Waking up the server, this can take a moment...
              </p>
            )}
            <button
              type="button"
              onClick={handleCancel}
              className="mt-4 text-sm text-slate-400 hover:text-slate-200 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900 rounded"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  )
}