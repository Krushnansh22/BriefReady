import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, HelpCircle, Quote } from 'lucide-react';
import { Link } from 'react-router-dom';

const sampleMessage = 'We need Home, Menu, and Contact pages for our bakery website. Please include a contact form. We do not need online payments. Our designer will send the logo. We would like to launch by 15 March if the copy is ready.';
const evidence = 'We need Home, Menu, and Contact pages for our bakery website.';

export function SamplePreview() {
  const [showEvidence, setShowEvidence] = useState(false);

  return (
    <div className="br-sample-card">
      <div className="br-sample-heading">
        <span className="br-mono-tag">Example project</span>
        <h2>Bakery website</h2>
      </div>
      <div className="br-sample-row">
        <span className="br-badge br-badge-confirmed"><CheckCircle2 size={14} /> Confirmed</span>
        <p>Home, Menu, and Contact pages</p>
        <button type="button" className="br-btn br-btn-sm" aria-expanded={showEvidence}
          onClick={() => setShowEvidence((visible) => !visible)}>
          <Quote size={14} /> {showEvidence ? 'Hide client quote' : 'Show client quote'}
        </button>
        {showEvidence && <blockquote>{evidence}</blockquote>}
      </div>
      <div className="br-sample-row">
        <span className="br-badge br-badge-unclear"><HelpCircle size={14} /> Needs clarification</span>
        <p>Is 15 March a firm launch date if the copy arrives late?</p>
      </div>
    </div>
  );
}

export default function SampleBriefPage() {
  return (
    <main className="br-page br-page-airy">
      <header className="br-section-header">
        <h1 className="br-page-title">Sample project brief</h1>
        <p className="br-hero-lead">See how a client message becomes scope, exclusions, and decisions to resolve.</p>
      </header>
      <div className="br-sample-grid">
        <section className="br-sample-card br-sample-row">
          <h2>Original message</h2>
          <blockquote>{sampleMessage}</blockquote>
        </section>
        <SamplePreview />
      </div>
      <section className="br-section br-two-grid">
        <div className="br-sample-card br-sample-row">
          <h2>Scope and responsibilities</h2>
          <ul>
            <li>Include a contact form.</li>
            <li>Exclude online payments.</li>
            <li>The client’s designer supplies the logo.</li>
          </ul>
        </div>
        <div className="br-sample-card br-sample-row">
          <h2>Questions for the client</h2>
          <ol>
            <li>What budget should the estimate stay within?</li>
            <li>Who will supply the copy, and when will it be ready?</li>
            <li>How will you accept the site for launch?</li>
          </ol>
        </div>
      </section>
      <Link to="/workspace" className="br-btn br-btn-primary">Start your own brief <ArrowRight size={16} /></Link>
    </main>
  );
}
