import React, { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  LogIn,
  LogOut,
  Menu,
  X,
  ArrowRight,
  UserPlus,
  Settings,
  FolderKanban,
  Briefcase,
  LayoutDashboard,
  HelpCircle
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import ApiSettingsModal from './ApiSettingsModal.jsx';

export default function Navbar() {
  const { currentUser, customAiKey, logout, startOnboarding } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const navigate = useNavigate();
  const isClient = currentUser?.role === 'client';

  function handleLogout() {
    logout();
    setMobileOpen(false);
    navigate('/');
  }

  return (
    <header className="br-header">
      <div className="br-header-inner">
        <Link to="/" className="br-brand" onClick={() => setMobileOpen(false)}>
          <div className="br-logo-badge" aria-hidden="true">
            BR
          </div>
          <div>
            <div className="br-brand-title">BriefReady</div>
            <div className="br-brand-sub">The brief that shows its receipts.</div>
          </div>
        </Link>

        <nav className="br-nav-links" aria-label="Primary navigation">
          <NavLink
            to="/"
            end
            className={({ isActive }) => `br-nav-link ${isActive ? 'active' : ''}`}
          >
            Overview
          </NavLink>
          <NavLink
            to="/how-it-works"
            className={({ isActive }) => `br-nav-link ${isActive ? 'active' : ''}`}
          >
            How It Works
          </NavLink>
          <NavLink
            to="/docs"
            className={({ isActive }) => `br-nav-link ${isActive ? 'active' : ''}`}
          >
            Documentation
          </NavLink>
          {isClient ? (
            <>
              <NavLink
                to="/dashboard"
                className={({ isActive }) => `br-nav-link br-nav-workspace ${isActive ? 'active' : ''}`}
              >
                <LayoutDashboard size={14} /> Dashboard
              </NavLink>
              <NavLink
                to="/requests"
                className={({ isActive }) => `br-nav-link ${isActive ? 'active' : ''}`}
              >
                <Briefcase size={14} /> Request Board
              </NavLink>
              <NavLink
                to="/briefs"
                className={({ isActive }) => `br-nav-link ${isActive ? 'active' : ''}`}
              >
                <FolderKanban size={14} /> Projects
              </NavLink>
            </>
          ) : (
            <>
              <NavLink
                to="/workspace"
                className={({ isActive }) => `br-nav-link br-nav-workspace ${isActive ? 'active' : ''}`}
              >
                Workspace
              </NavLink>
              <NavLink
                to="/briefs"
                className={({ isActive }) => `br-nav-link ${isActive ? 'active' : ''}`}
              >
                <FolderKanban size={14} /> Projects
              </NavLink>
              <NavLink
                to="/requests"
                className={({ isActive }) => `br-nav-link ${isActive ? 'active' : ''}`}
              >
                <Briefcase size={14} /> Client Requests
              </NavLink>
            </>
          )}
        </nav>

        <div className="br-header-actions">
          {currentUser ? (
            <div className="br-user-controls">
              <span className="br-user-pill" title={currentUser.email}>
                {currentUser.name}
              </span>
              {!isClient && (
                <button
                  type="button"
                  className={`br-btn br-btn-sm ${customAiKey ? 'br-btn-primary' : ''}`}
                  onClick={() => setShowSettings(true)}
                  title="API Settings"
                >
                  <Settings size={14} /> Settings
                </button>
              )}
              <button
                type="button"
                className="br-btn br-btn-sm"
                onClick={handleLogout}
                title="Sign out"
              >
                <LogOut size={14} /> Sign Out
              </button>
            </div>
          ) : (
            <div className="br-user-controls">
              <Link to="/signin" className="br-btn br-btn-sm">
                <LogIn size={14} /> Sign In
              </Link>
              <Link to="/register" className="br-btn br-btn-primary br-btn-sm">
                <UserPlus size={14} /> Get Started
              </Link>
            </div>
          )}

          <button
            type="button"
            className="br-btn br-btn-sm br-mobile-menu-btn"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
          >
            {mobileOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </div>

      {currentUser && (
        <button
          type="button"
          className="br-tour-help-button"
          aria-label="Start the BriefReady tutorial"
          aria-describedby="br-tour-help-tooltip"
          onClick={() => {
            navigate(isClient ? '/dashboard' : '/workspace');
            startOnboarding();
          }}
        >
          <HelpCircle size={23} aria-hidden="true" />
          <span id="br-tour-help-tooltip" role="tooltip" className="br-tour-help-tooltip">
            Take the guided tour of your workspace and its features.
          </span>
        </button>
      )}

      {mobileOpen && (
        <div className="br-mobile-drawer">
          <NavLink to="/" end className="br-mobile-nav-item" onClick={() => setMobileOpen(false)}>
            Overview
          </NavLink>
          <NavLink to="/how-it-works" className="br-mobile-nav-item" onClick={() => setMobileOpen(false)}>
            How It Works
          </NavLink>
          <NavLink to="/docs" className="br-mobile-nav-item" onClick={() => setMobileOpen(false)}>
            Documentation
          </NavLink>
          {isClient ? (
            <>
              <NavLink to="/dashboard" className="br-mobile-nav-item" onClick={() => setMobileOpen(false)}>
                Dashboard <ArrowRight size={14} />
              </NavLink>
              <NavLink to="/requests" className="br-mobile-nav-item" onClick={() => setMobileOpen(false)}>
                Request Board
              </NavLink>
              <NavLink to="/briefs" className="br-mobile-nav-item" onClick={() => setMobileOpen(false)}>
                Projects
              </NavLink>
            </>
          ) : (
            <>
              <NavLink to="/workspace" className="br-mobile-nav-item" onClick={() => setMobileOpen(false)}>
                Workspace <ArrowRight size={14} />
              </NavLink>
              <NavLink to="/briefs" className="br-mobile-nav-item" onClick={() => setMobileOpen(false)}>
                Projects
              </NavLink>
              <NavLink to="/requests" className="br-mobile-nav-item" onClick={() => setMobileOpen(false)}>
                Client Requests
              </NavLink>
            </>
          )}
          <div className="br-mobile-auth-row">
            {currentUser ? (
              <>
                {!isClient && (
                  <button
                    type="button"
                    className="br-btn br-btn-sm"
                    onClick={() => {
                      setMobileOpen(false);
                      setShowSettings(true);
                    }}
                  >
                    <Settings size={14} /> Settings
                  </button>
                )}
                <button type="button" className="br-btn br-btn-sm" onClick={handleLogout}>
                  <LogOut size={14} /> Sign Out ({currentUser.name})
                </button>
              </>
            ) : (
              <>
                <Link to="/signin" className="br-btn br-btn-sm" onClick={() => setMobileOpen(false)}>
                  <LogIn size={14} /> Sign In
                </Link>
                <Link to="/register" className="br-btn br-btn-primary br-btn-sm" onClick={() => setMobileOpen(false)}>
                  <UserPlus size={14} /> Register
                </Link>
              </>
            )}
          </div>
        </div>
      )}
      {!isClient && (
        <ApiSettingsModal isOpen={showSettings} onClose={() => setShowSettings(false)} />
      )}
    </header>
  );
}
