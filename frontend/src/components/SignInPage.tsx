'use client';

import React, { useState } from 'react';
import { Eye, EyeOff, Lock, Mail, AlertCircle, Loader2 } from 'lucide-react';
import { api, Role, setAuthToken } from '@/lib/api';

interface SignInPageProps {
  onSuccess: (user: { email: string; role: Role; name?: string }, token: string, remember: boolean) => void;
}

export default function SignInPage({ onSuccess }: SignInPageProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!email.trim() || !email.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res =
        mode === 'signup'
          ? await api.register(fullName.trim() || email.split('@')[0], email.trim(), password)
          : await api.login(email.trim(), password);
      setAuthToken(res.token);
      onSuccess(res.user, res.token, rememberMe);
    } catch (err) {
      setError((err as Error).message || 'Authentication failed. Please check your credentials.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-2 bg-slate-50">
      {/* Left Branded Section */}
      <div
        className="relative hidden lg:flex flex-col justify-between p-12 text-white overflow-hidden"
        style={{ background: 'linear-gradient(145deg, #032d60 0%, #014486 55%, #0176d3 100%)' }}
      >
        {/* Subtle Geometric Elements */}
        <div
          className="absolute -top-24 -right-24 w-96 h-96 rounded-full opacity-10 pointer-events-none"
          style={{ background: 'radial-gradient(circle, #ffffff 0%, transparent 70%)' }}
        />
        <div
          className="absolute -bottom-32 -left-20 w-[420px] h-[420px] rounded-full opacity-10 pointer-events-none border border-white/30"
        />

        <div className="relative z-10 flex items-center gap-3">
          <div className="bg-white rounded-lg p-1.5 shadow-sm">
            <img src="/sns_square_logo.png" alt="SNS Square" className="h-8 w-auto" />
          </div>
          <div>
            <div className="text-lg font-bold tracking-tight text-white">SNS Square</div>
            <div className="text-xs text-blue-100 font-medium">Client Engagement Platform</div>
          </div>
        </div>

        <div className="relative z-10 max-w-lg space-y-5">
          <h1 className="text-4xl font-bold leading-tight tracking-tight text-white">
            Welcome to SNS Square
          </h1>
          <p className="text-base text-blue-100 leading-relaxed">
            Manage client relationships, campaigns and engagement through one intelligent platform.
          </p>
          <div className="grid grid-cols-3 gap-4 pt-4 border-t border-white/15 text-xs text-blue-100">
            <div>
              <div className="font-semibold text-white text-sm">Location Intel</div>
              <div className="mt-1 opacity-85">Regional festival &amp; audience matching</div>
            </div>
            <div>
              <div className="font-semibold text-white text-sm">AI Studio</div>
              <div className="mt-1 opacity-85">Workbench-powered campaign copy</div>
            </div>
            <div>
              <div className="font-semibold text-white text-sm">Governance</div>
              <div className="mt-1 opacity-85">RBAC, consent &amp; durable queuing</div>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-xs text-blue-200/80">
          © {new Date().getFullYear()} SNS Square Consulting. Enterprise Client Engagement Platform.
        </div>
      </div>

      {/* Right Authentication Section */}
      <div className="flex items-center justify-center p-6 sm:p-10 bg-slate-50">
        <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-sm p-8 space-y-6">
          <div className="flex items-center gap-3">
            <img src="/sns_square_logo.png" alt="SNS Square" className="h-9 w-auto" />
            <div>
              <div className="text-sm font-bold text-[#032d60]">SNS Square</div>
              <div className="text-xs text-slate-500">Client Engagement Platform</div>
            </div>
          </div>

          <div>
            <h2 className="text-2xl font-bold text-slate-900">
              {mode === 'signup' ? 'Create your account' : 'Sign in to your account'}
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              {mode === 'signup'
                ? 'Register with your snssquare.com or snsgroups.com email.'
                : 'Enter your credentials to continue.'}
            </p>
          </div>

          {error && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form key={mode} onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Email address
              </label>
              <div className="flex items-center gap-2.5 px-3 py-2.5 border border-slate-300 rounded-lg bg-white focus-within:ring-2 focus-within:ring-[#0176d3] focus-within:border-transparent">
                <Mail className="w-4 h-4 text-slate-500 shrink-0" />
                <input
                  type="email"
                  required
                  autoComplete={mode === 'signup' ? 'off' : 'email'}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@snssquare.com"
                  className="w-full text-sm bg-transparent border-0 outline-none focus:ring-0 p-0"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Password
              </label>
              <div className="flex items-center gap-2.5 px-3 py-2.5 border border-slate-300 rounded-lg bg-white focus-within:ring-2 focus-within:ring-[#0176d3] focus-within:border-transparent">
                <Lock className="w-4 h-4 text-slate-500 shrink-0" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full text-sm bg-transparent border-0 outline-none focus:ring-0 p-0"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="text-slate-400 hover:text-slate-600 shrink-0"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs">
              <label className="flex items-center gap-2 text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="rounded border-slate-300 text-[#0176d3] focus:ring-[#0176d3]"
                />
                Remember me
              </label>
              <a href="/forgot-password" className="text-[#0176d3] font-medium hover:underline">
                Forgot password?
              </a>
            </div>

            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Full Name</label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your full name"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0176d3]"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full flex items-center justify-center gap-2 bg-[#0176d3] hover:bg-[#014486] text-white text-sm font-semibold py-2.5 px-4 rounded-lg transition-colors disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {mode === 'signup' ? 'Creating account...' : 'Signing in...'}
                </>
              ) : (
                mode === 'signup' ? 'Create Account' : 'Sign In'
              )}
            </button>
          </form>

          <div className="mt-4 text-center text-xs text-slate-500">
            {mode === 'signin' ? (
              <>
                New team member?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setEmail('');
                    setPassword('');
                    setFullName('');
                    setError(null);
                  }}
                  className="text-[#0176d3] font-semibold hover:underline"
                >
                  Create Account
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setEmail('');
                    setPassword('');
                    setFullName('');
                    setError(null);
                  }}
                  className="text-[#0176d3] font-semibold hover:underline"
                >
                  Sign In
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
