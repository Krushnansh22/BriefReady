import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, Lock } from 'lucide-react';

export default function Footer() {
  return (
    <footer className="br-footer">
      <div className="br-footer-inner">
        <div className="br-footer-brand-col">
          <div className="br-brand">
            <div className="br-logo-badge" aria-hidden="true">
              BR
            </div>
            <div>
              <div className="br-brand-title">BriefReady</div>
              <div className="br-brand-sub">The brief that shows its receipts.</div>
            </div>
          </div>
          <p className="br-footer-tagline">
            Evidence-grounded requirement intelligence. Zero invented scope.
          </p>
          <div className="br-footer-badges">
            {/* <span className="br-badge br-badge-confirmed">
              <ShieldCheck size={12} /> 6 Invariants
            </span>
            <span className="br-badge br-badge-user">
              <Lock size={12} /> Zero-Retention
            </span> */}
          </div>
        </div>

        <div className="br-footer-col">
          <h3 className="br-footer-heading">Platform</h3>
          <ul className="br-footer-links">
            <li><Link to="/">Overview</Link></li>
            <li><Link to="/workspace">Workspace</Link></li>
            <li><Link to="/how-it-works">How It Works</Link></li>
            <li><Link to="/docs">Documentation</Link></li>
          </ul>
        </div>

        <div className="br-footer-col">
          <h3 className="br-footer-heading">Account</h3>
          <ul className="br-footer-links">
            <li><Link to="/briefs">Projects</Link></li>
            <li><Link to="/signin">Sign In</Link></li>
            <li><Link to="/register">Register</Link></li>
          </ul>
        </div>

        <div className="br-footer-col">
          <h3 className="br-footer-heading">Team Wandenreich</h3>
          <p className="br-footer-meta">Rohan Kokatare · Krushnansh Meher · Atharv Rahate</p>
          <p className="br-footer-meta">MIT License</p>
        </div>
      </div>

      <div className="br-footer-bottom">
        <span>BriefReady &mdash; a brief without evidence is just a guess.</span>
        <span>Evidence-grounded · Human-led · Versioned</span>
      </div>
    </footer>
  );
}
