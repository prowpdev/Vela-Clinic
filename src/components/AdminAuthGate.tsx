import type { User } from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  LogIn,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useState } from 'react';
import { signInWithGoogle, signOutClinic } from '../firebase';
import { registerAdminWithToken, verifyAdminToken } from '../services/clinicService';
import type { AdminToken } from '../types/clinic';

interface AdminAuthGateProps {
  currentUser: User | null;
  onAdminRegistered: () => Promise<void>;
  onReturnCustomerPortal: () => void;
}

export function AdminAuthGate({
  currentUser,
  onAdminRegistered,
  onReturnCustomerPortal,
}: AdminAuthGateProps) {
  const [mode, setMode] = useState<'register' | 'signin'>('register');
  const [tokenInput, setTokenInput] = useState('');
  const [checkingToken, setCheckingToken] = useState(false);
  const [verifiedToken, setVerifiedToken] = useState<AdminToken | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleVerifyToken = async () => {
    setErrorMsg('');
    setVerifiedToken(null);
    if (!tokenInput.trim()) {
      setErrorMsg('Please enter the registration token provided by the developer.');
      return;
    }

    setCheckingToken(true);
    try {
      const result = await verifyAdminToken(tokenInput);
      if (!result.valid || !result.token) {
        setErrorMsg(result.reason || 'Invalid or already used admin token.');
        return;
      }
      setVerifiedToken(result.token);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to verify token.');
    } finally {
      setCheckingToken(false);
    }
  };

  const handleRegisterWithGoogle = async () => {
    setErrorMsg('');
    setSubmitting(true);
    try {
      // First re-verify token before initiating Google Sign-In
      const check = await verifyAdminToken(tokenInput);
      if (!check.valid || !check.token) {
        setVerifiedToken(null);
        setErrorMsg(check.reason || 'This token is no longer valid or is already in use.');
        return;
      }

      const authedUser = currentUser || (await signInWithGoogle());
      await registerAdminWithToken(authedUser, check.token.tokenCode);
      await onAdminRegistered();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to complete admin registration.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleExistingAdminSignIn = async () => {
    setErrorMsg('');
    setSubmitting(true);
    try {
      await signInWithGoogle();
      await onAdminRegistered();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to sign in with Google.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="py-10 sm:py-14">
      <div className="max-w-xl mx-auto">
        <div className="text-center mb-6">
          <h1 className="font-display text-3xl font-bold text-[#0B1F51] tracking-tight">
            Clinic Administration Portal
          </h1>
          <p className="text-sm text-slate-600 mt-2">
            Restricted to authorized clinic administrators. Customers cannot access administrative schedules or patient directories.
          </p>
        </div>

        {/* Customer Access Blocked Banner when signed in as a Customer */}
        {currentUser && (
          <div className="mb-6 rounded-[24px] border border-amber-200 bg-amber-50/80 p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-amber-800 shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <h2 className="font-display text-base font-bold text-amber-950">
                  Signed in as Customer ({currentUser.email})
                </h2>
                <p className="text-xs sm:text-sm text-amber-900 mt-1 leading-relaxed">
                  Customer accounts do not have permission to access admin routes. Return to your Patient Portal to view your bookings, or enter a developer-issued Admin Token below if you are registering as clinic staff.
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={onReturnCustomerPortal}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#0B1F51] text-white text-xs font-semibold hover:bg-[#132d6e] transition-colors"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Return to Customer Portal</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => signOutClinic()}
                    className="px-4 py-2 rounded-full bg-white border border-amber-300 text-amber-950 text-xs font-semibold hover:bg-amber-100 transition-colors"
                  >
                    Sign Out & Switch Account
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Main Auth / Token Registration Card */}
        <div className="bg-[#F7F9FC] rounded-[24px] border border-[#E2E8F0] shadow-[0_14px_40px_rgba(11,31,81,0.08)] p-6 sm:p-8">
          {/* Segmented Mode Switch */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-white border border-slate-200 rounded-full mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setErrorMsg('');
              }}
              className={`py-2.5 px-4 rounded-full text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                mode === 'register'
                  ? 'bg-[#C5DFFF] text-[#0B1F51]'
                  : 'text-slate-600 hover:text-[#0B1F51]'
              }`}
            >
              Register with Token
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setErrorMsg('');
              }}
              className={`py-2.5 px-4 rounded-full text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                mode === 'signin'
                  ? 'bg-[#C5DFFF] text-[#0B1F51]'
                  : 'text-slate-600 hover:text-[#0B1F51]'
              }`}
            >
              Admin Sign In
            </button>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs sm:text-sm text-red-800"
            >
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {mode === 'register' ? (
            <div className="space-y-5">
              <div>
                <h2 className="font-display text-lg font-bold text-[#0B1F51]">
                  Admin Token Registration
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  Enter the single-use token provided by the developer. We verify that the token exists and is not already in use before completing Google registration.
                </p>
              </div>

              <div>
                <label
                  htmlFor="admin-token-input"
                  className="block text-xs font-medium text-slate-600 mb-1.5"
                >
                  Developer Registration Token
                </label>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <div className="relative flex-1">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="admin-token-input"
                      type="text"
                      value={tokenInput}
                      onChange={(e) => {
                        setTokenInput(e.target.value.toUpperCase());
                        setVerifiedToken(null);
                        setErrorMsg('');
                      }}
                      placeholder="VELA-ADM-XXXX-XXXX"
                      maxLength={64}
                      className="w-full rounded-xl bg-white border border-slate-200 pl-10 pr-4 py-3 text-sm font-mono uppercase tracking-wider text-[#0B1F51] placeholder:text-slate-400 focus:border-[#0B1F51] focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={checkingToken}
                    onClick={handleVerifyToken}
                    className="px-5 py-3 rounded-xl bg-[#C5DFFF] text-[#0B1F51] text-xs sm:text-sm font-semibold hover:bg-[#b1d2fc] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                  >
                    {checkingToken ? 'Checking...' : 'Verify Token'}
                  </button>
                </div>
              </div>

              {verifiedToken && (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/80 p-4 flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                  <div className="text-xs text-emerald-950 space-y-1">
                    <p className="font-semibold">
                      Token verified & available ({verifiedToken.label})
                    </p>
                    <p className="text-emerald-800">
                      Click below to authenticate with Google and claim this admin seat.
                    </p>
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={!verifiedToken || submitting}
                onClick={handleRegisterWithGoogle}
                className="w-full py-3.5 px-6 rounded-full bg-[#0B1F51] text-white text-sm font-semibold hover:bg-[#132d6e] disabled:opacity-45 disabled:cursor-not-allowed transition-colors inline-flex items-center justify-center gap-2.5"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {submitting
                    ? 'Registering Admin Account...'
                    : currentUser
                      ? `Activate Admin Role for ${currentUser.email}`
                      : 'Register Admin with Google'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="space-y-5 text-center py-2">
              <div>
                <h2 className="font-display text-lg font-bold text-[#0B1F51]">
                  Sign In to Admin Workspace
                </h2>
                <p className="text-xs text-slate-600 mt-1 max-w-sm mx-auto">
                  Use your registered administrator Google account. New admins must first register using a developer token.
                </p>
              </div>

              <button
                type="button"
                disabled={submitting}
                onClick={handleExistingAdminSignIn}
                className="w-full py-3.5 px-6 rounded-full bg-[#0B1F51] text-white text-sm font-semibold hover:bg-[#132d6e] disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2"
              >
                <LogIn className="w-4 h-4" />
                <span>{submitting ? 'Signing In...' : 'Sign In with Google'}</span>
              </button>

              <button
                type="button"
                onClick={onReturnCustomerPortal}
                className="text-xs font-medium text-slate-600 hover:text-[#0B1F51] underline underline-offset-4"
              >
                Looking to book a visit as a patient? Go to Patient Portal
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
