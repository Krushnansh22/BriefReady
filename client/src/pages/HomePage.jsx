import React, { lazy, Suspense } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  HelpCircle,
  CircleDashed,
  Sparkles,
  ShieldCheck,
  History,
  Share2,
  IndianRupee,
  ClipboardPaste,
  ListChecks,
  Send
} from 'lucide-react';

// `three` is heavy, so the WebGL scene loads after the hero copy paints.
const HeroScene3D = lazy(() => import('../components/HeroScene3D.jsx'));

const STEPS = [
  {
    icon: ClipboardPaste,
    title: 'Paste the request',
    body: 'Drop in a client email, WhatsApp message, or a one-line goal.'
  },
  {
    icon: ListChecks,
    title: 'Review the brief',
    body: 'See what was said, what is unclear, and what is still missing.'
  },
  {
    icon: Send,
    title: 'Share or export',
    body: 'Send a clean, client-ready brief or a ranked list of questions.'
  }
];

const OUTCOMES = [
  {
    icon: CheckCircle2,
    title: 'Scope with receipts',
    body: 'Every confirmed line links back to the exact words the client wrote.'
  },
  {
    icon: CircleDashed,
    title: 'Missing decisions, surfaced',
    body: 'Budget, deadline, and acceptance gaps are flagged before work starts.'
  },
  {
    icon: HelpCircle,
    title: 'Questions that matter',
    body: 'A short, ranked list of the questions most likely to change the project.'
  }
];

const TRUST = [
  { icon: ShieldCheck, label: 'No invented scope' },
  { icon: History, label: 'Versioned history' },
  { icon: Share2, label: 'Safe client sharing' },
  { icon: IndianRupee, label: 'Budgets in INR' }
];

export default function HomePage() {
  return (
    <div className="br-page br-page-airy">
      {/* HERO */}
      <section className="br-hero br-hero-simple">
        <div className="br-hero-grid">
          <div className="br-hero-copy">
            <div className="br-eyebrow">
              <ShieldCheck size={14} /> CLIENT BRIEFS, VERIFIED
            </div>
            <h1 className="br-hero-title">
              Turn a client message into a brief you can <span className="br-highlight-lime">trust.</span>
            </h1>
            <p className="br-hero-lead">
              Paste one message and get a clear scope, the open decisions, and the questions worth
              asking — all grounded in what the client actually said.
            </p>

            <div className="br-hero-ctas">
              <Link to="/workspace" className="br-btn br-btn-primary br-btn-lg">
                Start a brief <ArrowRight size={16} />
              </Link>
              <Link to="/how-it-works" className="br-btn br-btn-lg">
                How it works
              </Link>
            </div>

            <div className="br-hero-trust">
              {TRUST.map(({ icon: Icon, label }) => (
                <span key={label} className="br-hero-trust-item">
                  <Icon size={14} /> {label}
                </span>
              ))}
            </div>
          </div>

          <div className="br-hero-visual">
            <Suspense
              fallback={
                <div className="br-hero-3d-shell" aria-hidden="true">
                  <div className="br-hero-3d-topbar">
                    <span className="br-mono-tag">PRODUCT PREVIEW</span>
                    <span className="br-hero-3d-dot" />
                  </div>
                  <div className="br-hero-3d-canvas" />
                </div>
              }
            >
              <HeroScene3D />
            </Suspense>
          </div>
        </div>
      </section>

      {/* THREE STEPS */}
      <section className="br-section">
        <div className="br-section-header">
          <span className="br-mono-tag">HOW IT WORKS</span>
          <h2 className="br-section-title">From message to project, in three steps.</h2>
        </div>

        <div className="br-step-grid">
          {STEPS.map(({ icon: Icon, title, body }, index) => (
            <article key={title} className="br-card br-step-card">
              <span className="br-step-number">{index + 1}</span>
              <Icon size={20} />
              <h3>{title}</h3>
              <p>{body}</p>
            </article>
          ))}
        </div>
      </section>

      {/* WHAT YOU GET */}
      <section className="br-section">
        <div className="br-section-header">
          <span className="br-mono-tag">WHAT YOU GET</span>
          <h2 className="br-section-title">Clarity before the kickoff call.</h2>
        </div>

        <div className="br-three-grid">
          {OUTCOMES.map(({ icon: Icon, title, body }) => (
            <article key={title} className="br-card br-outcome-card">
              <div className="br-outcome-icon">
                <Icon size={18} />
              </div>
              <h3>{title}</h3>
              <p>{body}</p>
            </article>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="br-section">
        <div className="br-cta-banner">
          <div>
            <span className="br-mono-tag">READY WHEN YOU ARE</span>
            <h2>Start your next project with a clear brief.</h2>
            <p>No credit card. Bring a client message and see the gaps in seconds.</p>
          </div>
          <div className="br-cta-actions">
            <Link to="/workspace" className="br-btn br-btn-primary br-btn-lg">
              <Sparkles size={16} /> Start a brief
            </Link>
            <Link to="/briefs" className="br-btn br-btn-lg">
              View projects
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
