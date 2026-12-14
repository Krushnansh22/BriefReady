import React from 'react';
import { Link } from 'react-router-dom';
import {
  ClipboardPaste,
  Sparkles,
  ShieldCheck,
  FileText,
  ArrowRight,
  CircleCheck,
  CircleHelp,
  CircleDashed
} from 'lucide-react';

const STEPS = [
  {
    icon: ClipboardPaste,
    title: 'Paste the client request',
    body: 'Drop in the email, call notes, or brief you received. BriefReady freezes the exact wording so nothing drifts later.'
  },
  {
    icon: Sparkles,
    title: 'Models propose',
    body: 'AI suggests requirements, spotlights missing decisions, and drafts follow-up questions — but every proposal stays a proposal.'
  },
  {
    icon: ShieldCheck,
    title: 'Code verifies the receipts',
    body: 'Each claim is checked against the exact quote: is it really there, is it negated or conditional, does it add scope the client never wrote?'
  },
  {
    icon: FileText,
    title: 'You get an honest brief',
    body: 'Everything lands in one document: confirmed facts, open decisions, ranked questions, and a clean audit trail.'
  }
];

const OUTCOMES = [
  {
    icon: CircleCheck,
    tone: 'confirmed',
    label: 'Confirmed',
    body: 'The client said it, and the exact wording was found in the original request. Safe to plan and estimate.'
  },
  {
    icon: CircleDashed,
    tone: 'missing',
    label: 'Missing',
    body: 'An essential decision was never mentioned. BriefReady names it and writes the question to ask.'
  },
  {
    icon: CircleHelp,
    tone: 'unclear',
    label: 'Unclear',
    body: 'The wording is vague, conditional, or adds scope. It stays open until a human resolves it.'
  }
];

export default function HowItWorksPage() {
  return (
    <div className="br-page br-page-airy">
      <section className="br-page-hero">
        <span className="br-mono-tag">HOW IT WORKS</span>
        <h1 className="br-page-title">From a fuzzy request to a brief you can trust</h1>
        <p className="br-page-lead">
          BriefReady separates what the client actually wrote from what everyone merely assumed.
        </p>
      </section>

      <section className="br-section">
        <div className="br-pipeline-grid">
          {STEPS.map((step, index) => {
            const Icon = step.icon;
            return (
              <div key={step.title} className="br-card br-pipe-step">
                <div className="br-pipe-num">{String(index + 1).padStart(2, '0')}</div>
                <h3>
                  <Icon size={16} /> {step.title}
                </h3>
                <p>{step.body}</p>
              </div>
            );
          })}
        </div>
      </section>

      <section className="br-section">
        <div className="br-section-header">
          <span className="br-mono-tag">THE HONESTY RULE</span>
          <h2 className="br-section-title">Every item has one of three states</h2>
        </div>
        <div className="br-outcome-grid">
          {OUTCOMES.map((outcome) => {
            const Icon = outcome.icon;
            return (
              <div key={outcome.label} className={`br-card br-outcome-card is-${outcome.tone}`}>
                <span className={`br-badge br-badge-${outcome.tone}`}>
                  <Icon size={13} /> {outcome.label}
                </span>
                <p>{outcome.body}</p>
              </div>
            );
          })}
        </div>
      </section>

      <section className="br-section">
        <div className="br-card br-degraded-callout">
          <div className="br-card-header-row">
            <span className="br-badge br-badge-unclear">SAFE BY DEFAULT</span>
            <Link to="/workspace" className="br-btn br-btn-primary br-btn-sm">
              Try the Workspace <ArrowRight size={14} />
            </Link>
          </div>
          <h3>If the AI is unavailable, the checks still run</h3>
          <p className="br-muted-note">
            No key or a provider timeout never becomes a silent guess. BriefReady falls back to
            conservative rules and marks anything it cannot verify as Unclear.
          </p>
        </div>
      </section>
    </div>
  );
}
