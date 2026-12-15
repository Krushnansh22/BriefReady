import React, { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { LogIn, ArrowRight, ShieldCheck, Lock, Briefcase, Code2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { ACCOUNT_ROLES, ACCOUNT_ROLE_LABELS, EMAIL_REGEX } from '../../../shared/authRules.js';

const ROLE_ICONS = { client: Briefcase, developer: Code2 };

export default function SignInPage() {
  const { login, currentUser } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = location.state?.from || '/workspace';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('');
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    if (!EMAIL_REGEX.test(email.trim())) {
      setError('Enter a valid email address, e.g. priya@agency.com.');
      return;
    }
    setSubmitting(true);
    try {
      await login({ email: email.trim().toLowerCase(), password, ...(role ? { role } : {}) });
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(err.message || 'Could not sign in.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="br-page br-auth-page">
      <div className="br-auth-layout">
        <div className="br-auth-info">
          <span className="br-mono-tag">ACCOUNT</span>
          <h1>Sign in to BriefReady</h1>
          <p>Access your saved briefs and reload analyses anytime.</p>
          <div className="br-auth-perks">
            <div className="br-auth-perk">
              <ShieldCheck size={16} />
              <span>User-scoped saved briefs</span>
            </div>
            <div className="br-auth-perk">
              <Lock size={16} />
              <span>Sign in to analyze requests, save briefs, and share status links</span>
            </div>
          </div>
        </div>

        <div className="br-card br-auth-card">
          {currentUser ? (
            <div className="br-auth-signed-in">
              <span className="br-badge br-badge-confirmed">SIGNED IN</span>
              <h2>Welcome, {currentUser.name}</h2>
              <p><code>{currentUser.email}</code></p>
              <div className="br-hero-ctas">
                <Link to="/workspace" className="br-btn br-btn-primary">
                  Workspace <ArrowRight size={15} />
                </Link>
                <Link to="/briefs" className="br-btn">
                  Projects
                </Link>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="br-auth-form">
              <div className="br-card-header-row">
                <h2><LogIn size={18} /> Sign In</h2>
                <span className="br-mono-tag">JWT</span>
              </div>

              <label className="br-field-label" htmlFor="signin-email">Email</label>
              <input
                id="signin-email"
                type="email"
                className="br-input"
                placeholder="you@agency.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
              />

              <label className="br-field-label" htmlFor="signin-password">Password</label>
              <input
                id="signin-password"
                type="password"
                className="br-input"
                placeholder="Your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
                autoComplete="current-password"
              />

              <span className="br-field-label">Account Role</span>
              <div className="br-role-grid" role="radiogroup" aria-label="Sign-in role">
                {ACCOUNT_ROLES.map((value) => {
                  const Icon = ROLE_ICONS[value];
                  return (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={role === value}
                      className={`br-role-card ${role === value ? 'is-selected' : ''}`}
                      onClick={() => setRole(role === value ? '' : value)}
                      title={role === value ? 'Clear role selection' : undefined}
                    >
                      <Icon size={16} />
                      <strong>{ACCOUNT_ROLE_LABELS[value]}</strong>
                      <span>
                        {value === 'client'
                          ? 'Manage projects and share links'
                          : 'Review shared projects and leave feedback'}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="br-muted-note" style={{ margin: 0 }}>
                Role is optional. Leave it blank to sign in without a role check.
              </p>

              {error && (
                <div className="br-banner br-banner-error" role="alert">
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                className="br-btn br-btn-primary br-btn-lg"
                disabled={submitting}
                style={{ width: '100%', justifyContent: 'center', marginTop: 8 }}
              >
                {submitting ? 'Signing in…' : 'Sign In'}
              </button>

              <p className="br-auth-switch">
                New here? <Link to="/register" state={{ from: redirectTo }}>Create an account</Link>
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
