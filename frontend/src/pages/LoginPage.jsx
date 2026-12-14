import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Button, useToast } from '../components/common';
import { getToken, setStoredUser, setToken } from '../utils/authStorage';

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { showToast } = useToast();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  if (getToken()) {
    return <Navigate to="/dashboard" replace />;
  }

  const destination = location.state?.from?.pathname || '/dashboard';

  const enterShellPreview = (previewEmail) => {
    // STAGE 2 MOCK TOKEN: replaced by real POST /api/auth/login JWT in Stage 4
    setToken('stage2-preview-token');
    setStoredUser({
      name: 'Stage 2 Preview',
      email: previewEmail || 'preview@marketpulse.local',
      role: 'Shell Mode',
    });
    showToast('Entered Stage 2 shell preview (mock token). Real JWT auth comes in Stage 4.', 'info');
    navigate(destination, { replace: true });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) {
      showToast('Please enter email and password (or use Preview Shell below).', 'warning');
      return;
    }
    enterShellPreview(email.trim());
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-900 px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-white p-6 shadow-2xl sm:p-8">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-amber-500 text-lg font-bold text-slate-950">
            MP
          </div>
          <h1 className="text-2xl font-bold text-slate-900">Sign in to MarketPulse</h1>
          <p className="mt-1 text-sm text-slate-500">Jewellery ERP Sales Intelligence</p>
        </div>

        <div className="mb-5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
          <strong>Stage 2 Placeholder:</strong> Backend JWT authentication is wired in Stage 4.
          Submitting or clicking Preview sets a local mock token so you can inspect the App Shell.
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="login-email" className="block text-sm font-medium text-slate-700">
              Email
            </label>
            <input
              id="login-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="priya@marketpulse.in"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
            />
          </div>

          <div>
            <label htmlFor="login-password" className="block text-sm font-medium text-slate-700">
              Password
            </label>
            <div className="relative mt-1">
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 pr-16 text-sm focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-500 hover:text-slate-800"
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          <Button type="submit" variant="primary" className="w-full">
            Sign In
          </Button>
        </form>

        <div className="mt-3">
          <Button
            type="button"
            variant="accent"
            className="w-full"
            onClick={() => enterShellPreview('preview@marketpulse.local')}
          >
            Preview App Shell (Stage 2 Mock Token)
          </Button>
        </div>

        <p className="mt-6 text-center text-sm text-slate-600">
          New to the team?{' '}
          <Link to="/register" className="font-semibold text-amber-600 hover:text-amber-500">
            Create Account
          </Link>
        </p>
      </div>
    </div>
  );
}
