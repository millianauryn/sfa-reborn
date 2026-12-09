import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Radio, LoaderCircle } from 'lucide-react';
import { api } from '../api';
import { useAuthStore } from '../stores/auth';

export default function Login() {
  const navigate = useNavigate();
  const login = useAuthStore((s) => s.login);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await api.post<{ user: any }>('/api/auth/login', { username, password });
      login(res.user);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login gagal');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-map-ground flex items-center justify-center p-6">
      <div className="w-full max-w-[400px]">
        {/* Brand */}
        <div className="flex items-center gap-3 mb-6">
          <span className="w-10 h-10 rounded-md bg-obsidian-charcoal flex items-center justify-center">
            <Radio size={20} className="text-electric-lime" />
          </span>
          <div>
            <h1 className="text-headline-md text-light-primary">SFA Return</h1>
            <p className="text-label-md text-light-on-surface-variant">
              Sales Force Automation — Incentive System
            </p>
          </div>
        </div>

        <form
          onSubmit={submit}
          className="bg-pure-white rounded-lg hud-shadow p-8 space-y-5"
        >
          <div>
            <h2 className="text-headline-md text-light-primary">Masuk</h2>
            <p className="text-body-sm text-light-on-surface-variant mt-1">
              Gunakan akun yang terdaftar di sistem incentive.
            </p>
          </div>

          <label className="block">
            <span className="text-label-lg text-light-primary">Username</span>
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              autoFocus
              required
              className="mt-1.5 w-full h-10 px-3 rounded-sm border border-light-outline bg-pure-white text-body-md text-light-primary outline-none focus:border-royal-cobalt focus:ring-2 focus:ring-enterprise-blue/20"
            />
          </label>

          <label className="block">
            <span className="text-label-lg text-light-primary">Password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
              className="mt-1.5 w-full h-10 px-3 rounded-sm border border-light-outline bg-pure-white text-body-md text-light-primary outline-none focus:border-royal-cobalt focus:ring-2 focus:ring-enterprise-blue/20"
            />
          </label>

          {error && (
            <div className="rounded-sm bg-crimson-red-soft px-3 py-2.5 text-body-sm text-crimson-red">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading || !username || !password}
            className="w-full h-10 rounded-dock bg-electric-lime text-on-electric-lime text-label-lg font-semibold flex items-center justify-center gap-2 hover:brightness-95 disabled:opacity-50 disabled:cursor-not-allowed transition-[filter,opacity]"
          >
            {loading ? <LoaderCircle size={16} className="animate-spin" /> : 'Masuk'}
          </button>
        </form>
      </div>
    </div>
  );
}
