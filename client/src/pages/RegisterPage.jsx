import React, { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { UserPlus, ArrowRight, CheckCircle2, Briefcase, Code2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { ACCOUNT_ROLES, ACCOUNT_ROLE_LABELS, EMAIL_REGEX, isRealName } from '../../../shared/authRules.js';

const ROLE_ICONS = { client: Briefcase, developer: Code2 };

export default function RegisterPage() {
  const { register, currentUser } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = location.state?.from || null;

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [role, setRole] = useState('developer');
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    if (!isRealName(name)) {
      setError('Enter your full real name (2–80 letters).');
      return;
    }
    if (!EMAIL_REGEX.test(email.trim())) {
      setError('Enter a valid email address, e.g. priya@agency.com.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const user = await register({ name: name.trim(), email: email.trim().toLowerCase(), password, role });
      navigate(redirectTo || (user.role === 'client' ? '/dashboard' : '/workspace'), { replace: true });
    } catch (err) {
      setError(err.message || 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="br-page br-auth-page">
      <div className="br-auth-layout">
        <div className="br-auth-info">
          <span className="br-mono-tag">NEW ACCOUNT</span>
          <h1>Create your account</h1>
          <p>Save verified briefs and reload them into the workspace anytime.</p>
          <div className="br-auth-perks">
            <div className="br-auth-perk">
              <CheckCircle2 size={16} />
              <span>Save &amp; search scoped briefs</span>
            </div>
            <div className="br-auth-perk">
              <CheckCircle2 size={16} />
              <span>Preserve Assumption Ledger history</span>
            </div>
          </div>
        </div>

        <div className="br-card br-auth-card">
          {currentUser ? (
            <div className="br-auth-signed-in">
              <span className="br-badge br-badge-confirmed">SIGNED IN</span>
              <h2>Signed in as {currentUser.name}</h2>
              <p><code>{currentUser.email}</code></p>
              <Link
                to={currentUser.role === 'client' ? '/dashboard' : '/workspace'}
                className="br-btn br-btn-primary"
              >
                {currentUser.role === 'client' ? 'Open Dashboard' : 'Open Workspace'}{' '}
                <ArrowRight size={15} />
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="br-auth-form">
              <div className="br-card-header-row">
                <h2><UserPlus size={18} /> Register</h2>
                <span className="br-mono-tag">FREE</span>
              </div>

              <label className="br-field-label" htmlFor="reg-name">Full Name (Real Name)</label>
              <input
                id="reg-name"
                type="text"
                className="br-input"
                placeholder="e.g. Priya Sharma"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                minLength={2}
                maxLength={80}
                autoComplete="name"
              />

              <span className="br-field-label">Account Role</span>
              <div className="br-role-grid" role="radiogroup" aria-label="Account role">
                {ACCOUNT_ROLES.map((value) => {
                  const Icon = ROLE_ICONS[value];
                  return (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={role === value}
                      className={`br-role-card ${role === value ? 'is-selected' : ''}`}
                      onClick={() => setRole(value)}
                    >
                      <Icon size={16} />
                      <strong>{ACCOUNT_ROLE_LABELS[value]}</strong>
                      <span>
                        {value === 'developer'
                          ? 'Create verified briefs, manage versions, and share client links'
                          : 'Review shared briefs, answer open questions, and leave feedback'}
                      </span>
                    </button>
                  );
                })}
              </div>

              <label className="br-field-label" htmlFor="reg-email">Email</label>
              <input
                id="reg-email"
                type="email"
                className="br-input"
                placeholder="you@agency.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
              />

              <label className="br-field-label" htmlFor="reg-password">Password</label>
              <input
                id="reg-password"
                type="password"
                className="br-input"
                placeholder="Min. 6 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
                autoComplete="new-password"
              />

              <label className="br-field-label" htmlFor="reg-confirm">Confirm Password</label>
              <input
                id="reg-confirm"
                type="password"
                className="br-input"
                placeholder="Re-enter password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                minLength={6}
                autoComplete="new-password"
              />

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
                {submitting ? 'Creating account…' : 'Create Account'}
              </button>

              <p className="br-auth-switch">
                Already have an account? <Link to="/signin" state={{ from: redirectTo || undefined }}>Sign in</Link>
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
