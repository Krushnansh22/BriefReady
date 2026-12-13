import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, Lock, Server, Globe, ArrowRight, CheckCircle2 } from 'lucide-react';

const INVARIANTS = [
  ['INV-01', 'No Confirmed item without a verified span & all gates passing.'],
  ['INV-02', 'No Confirmed item contradicted by negation or dropped condition.'],
  ['INV-03', 'No system text inside a client quotation block.'],
  ['INV-04', 'No Missing item attributed to the client.'],
  ['INV-05', 'User edits become User-confirmed, never client authority.'],
  ['INV-06', 'Insufficient evidence always resolves to Unclear.']
];

const EXCEPTIONS = [
  ['Empty input', 'Inline validation; zero AI calls.'],
  ['Extremely vague', 'Low-signal banner; To be confirmed placeholders.'],
  ['Already complete', '"Covers essentials" banner; <= 2 gaps.'],
  ['Quantity conflict', 'Both demoted to Unclear; P0 disambiguation question.'],
  ['Multi-domain', 'Union of up to 3 domains + general, deduplicated.'],
  ['Non-project text', 'Notice with optional general-domain override.'],
  ['Provider failure', 'Retry -> secondary provider -> rules-only fallback.'],
  ['Invalid JSON', 'Ajv repair once -> secondary -> degraded mode.'],
  ['Fabricated quote', 'Demoted to Unclear (UNLOCATED); quote hidden.'],
  ['Prompt injection', 'Delimited as data; zero tools; gates enforce invariants.']
];

export default function FeaturesPage() {
  return (
    <div className="br-page br-page-airy">
      <section className="br-page-hero">
        <span className="br-mono-tag">GUARANTEES &amp; SECURITY</span>
        <h1 className="br-page-title">Enforced Invariants</h1>
        <p className="br-page-lead">
          AI output is treated as untrusted data, gated by schemas and deterministic code.
        </p>
      </section>

      <section className="br-section">
        <div className="br-section-header">
          <span className="br-mono-tag">CORE RULES</span>
          <h2 className="br-section-title">
            <ShieldCheck size={20} /> Six System Invariants
          </h2>
        </div>

        <div className="br-three-grid">
          {INVARIANTS.map(([id, text]) => (
            <div key={id} className="br-card br-invariant-card">
              <div className="br-pipe-num">{id}</div>
              <p style={{ marginTop: '0.65rem' }}>{text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="br-section">
        <div className="br-section-header">
          <span className="br-mono-tag">TRUST BOUNDARIES</span>
          <h2 className="br-section-title">
            <Lock size={20} /> Three Isolated Zones
          </h2>
        </div>

        <div className="br-three-grid">
          <div className="br-card br-engine-card">
            <div className="br-engine-tag">BROWSER</div>
            <h3><Globe size={18} /> Untrusted UI</h3>
            <ul className="br-clean-list">
              <li>Zero API keys</li>
              <li>Escaped text only</li>
              <li>Opt-in local draft</li>
            </ul>
          </div>

          <div className="br-card br-engine-card">
            <div className="br-engine-tag">EXPRESS API</div>
            <h3><Server size={18} /> Trusted Core</h3>
            <ul className="br-clean-list">
              <li>CSP &amp; security headers</li>
              <li>Per-IP rate limiting</li>
              <li>No request logging</li>
            </ul>
          </div>

          <div className="br-card br-engine-card">
            <div className="br-engine-tag">AI PROVIDER</div>
            <h3><ShieldCheck size={18} /> Untrusted Output</h3>
            <ul className="br-clean-list">
              <li><code>temperature: 0</code>, no tools</li>
              <li>Ajv schema validation</li>
              <li>EGRV gate enforcement</li>
            </ul>
          </div>
        </div>
      </section>

      <section className="br-section">
        <div className="br-section-header">
          <span className="br-mono-tag">RELIABILITY</span>
          <h2 className="br-section-title">10 Exception Paths</h2>
        </div>

        <div className="br-card br-table-wrap">
          <table className="br-table">
            <thead>
              <tr>
                <th>Condition</th>
                <th>Behaviour</th>
              </tr>
            </thead>
            <tbody>
              {EXCEPTIONS.map(([cond, beh]) => (
                <tr key={cond}>
                  <td>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <CheckCircle2 size={14} className="br-icon-confirmed" />
                      <strong>{cond}</strong>
                    </span>
                  </td>
                  <td>{beh}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="br-section">
        <div className="br-cta-banner">
          <div>
            <h2>Test it yourself.</h2>
            <p>Run edge cases or prompt injections live in the workspace.</p>
          </div>
          <Link to="/workspace" className="br-btn br-btn-primary br-btn-lg">
            Open Workspace <ArrowRight size={16} />
          </Link>
        </div>
      </section>
    </div>
  );
}
