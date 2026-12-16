import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, SkipForward } from 'lucide-react';

const TOUR_STEPS = {
  developer: [
    {
      title: 'Welcome to your workspace',
      description: 'This is where you turn a client request into a clear, reviewable project brief.',
      target: '[data-tour="workspace-intro"]',
      fallback: '[data-tour="workspace-summary"]'
    },
    {
      title: 'Add the client request',
      description: 'Paste the original message here. Keeping the source intact lets BriefReady link decisions back to what the client wrote.',
      target: '[data-tour="workspace-request"]',
      fallback: '[data-tour="workspace-input"]'
    },
    {
      title: 'Analyze the request',
      description: 'Start an analysis to separate confirmed scope from unclear details and missing decisions.',
      target: '[data-tour="workspace-analyze"]',
      fallback: '[data-tour="workspace-request"]'
    },
    {
      title: 'Review evidence and scope',
      description: 'After analysis, inspect confirmed requirements and their client evidence in Review scope.',
      target: '[data-tour="workspace-evidence"]',
      fallback: '[data-tour="workspace-analyze"]',
      fallbackTitle: 'Run an analysis to see evidence',
      fallbackDescription: 'After analysis, Review scope will show confirmed requirements and the client quotes behind them.'
    },
    {
      title: 'Resolve questions and decisions',
      description: 'Open Resolve decisions to work through prioritized client questions and record your decisions.',
      target: '[data-tour="workflow-questions"]',
      fallback: '[data-tour="workspace-analyze"]',
      fallbackTitle: 'Run an analysis to find open decisions',
      fallbackDescription: 'Resolve decisions will then show the prioritized client questions that need an answer.'
    },
    {
      title: 'Save, share, and return later',
      description: 'Use project actions to update settings, save versions, export or share the brief, and return to it later through history.',
      target: '[data-tour="workspace-actions"]',
      fallback: '[data-tour="workspace-history"]',
      fallbackTitle: 'Find saved projects in History',
      fallbackDescription: 'History reopens saved projects. After analysis, the project header also offers version, sharing, and export actions.'
    }
  ],
  client: [
    {
      title: 'Welcome to your workspace',
      description: 'Your dashboard brings together the projects you own, briefs shared with you, and requests for developers.',
      target: '[data-tour="dashboard-overview"]'
    },
    {
      title: 'Create a project',
      description: 'Start a client-owned project here. Add a request, then share it with developers when you are ready.',
      target: '[data-tour="dashboard-create"]'
    },
    {
      title: 'Manage projects you own',
      description: 'Open, share, preview, or delete your projects from this section. Deletion asks you to type the exact project name.',
      target: '[data-tour="dashboard-owned"]'
    },
    {
      title: 'Review shared briefs',
      description: 'Developers’ briefs appear here so you can review scope, answer questions, and leave feedback.',
      target: '[data-tour="dashboard-shared"]'
    },
    {
      title: 'Keep up with questions',
      description: 'The dashboard summarizes open questions and feedback. Reply in the project thread to clarify what you need.',
      target: '[data-tour="dashboard-questions"]',
      fallback: '[data-tour="dashboard-activity"]',
      fallbackTitle: 'Follow open questions',
      fallbackDescription: 'The dashboard tracks open questions and feedback here. When a developer asks for clarification, reply in the project thread.'
    },
    {
      title: 'Post a project request',
      description: 'Describe a project on the request board so developers can browse it and offer to start the brief.',
      target: '[data-tour="dashboard-requests"]'
    }
  ]
};

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

export default function OnboardingTour({ role, onComplete }) {
  const steps = role === 'client' ? TOUR_STEPS.client : TOUR_STEPS.developer;
  const [stepIndex, setStepIndex] = useState(0);
  const [position, setPosition] = useState(null);
  const [usesFallback, setUsesFallback] = useState(false);
  const overlayRef = useRef(null);
  const cardRef = useRef(null);
  const step = steps[stepIndex];
  const isLastStep = stepIndex === steps.length - 1;
  const title = usesFallback && step.fallbackTitle ? step.fallbackTitle : step.title;
  const description = usesFallback && step.fallbackDescription ? step.fallbackDescription : step.description;

  useLayoutEffect(() => {
    let observer;
    let timeout;

    function updatePosition() {
      const primaryTarget = document.querySelector(step.target);
      const target = primaryTarget || (step.fallback ? document.querySelector(step.fallback) : null);
      setUsesFallback(!primaryTarget);
      if (!target) {
        setPosition(null);
        return false;
      }

      target.scrollIntoView?.({ block: 'center', behavior: 'auto' });

      const rect = target.getBoundingClientRect();
      const cardRect = cardRef.current?.getBoundingClientRect();
      const cardWidth = cardRect?.width || Math.min(380, window.innerWidth - 32);
      const cardHeight = cardRect?.height || 220;
      const placeBelow = rect.bottom + cardHeight + 22 <= window.innerHeight;
      const left = clamp(
        rect.left + rect.width / 2 - cardWidth / 2,
        16,
        Math.max(16, window.innerWidth - cardWidth - 16)
      );
      const top = placeBelow
        ? clamp(rect.bottom + 18, 12, window.innerHeight - cardHeight - 12)
        : clamp(rect.top - cardHeight - 18, 12, window.innerHeight - cardHeight - 12);

      setPosition({
        target: {
          top: Math.max(4, rect.top - 6),
          left: Math.max(4, rect.left - 6),
          width: Math.min(rect.width + 12, window.innerWidth - 8),
          height: Math.min(rect.height + 12, window.innerHeight - 8)
        },
        card: {
          top,
          left,
          arrowLeft: clamp(rect.left + rect.width / 2 - left, 20, cardWidth - 20)
        },
        placement: placeBelow ? 'below' : 'above'
      });
      return true;
    }

    if (!updatePosition()) {
      observer = new MutationObserver(() => {
        if (updatePosition()) {
          observer.disconnect();
          clearTimeout(timeout);
        }
      });
      observer.observe(document.querySelector('.br-app-content') || document.body, {
        childList: true,
        subtree: true
      });
      timeout = setTimeout(() => observer.disconnect(), 5000);
    }

    window.addEventListener('resize', updatePosition);
    return () => {
      observer?.disconnect();
      clearTimeout(timeout);
      window.removeEventListener('resize', updatePosition);
    };
  }, [step]);

  useEffect(() => {
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    overlayRef.current?.querySelector('[data-tour-next]')?.focus();

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onComplete();
        return;
      }
      if (event.key !== 'Tab') return;

      const focusable = overlayRef.current?.querySelectorAll('button:not(:disabled)');
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
        previousFocus.focus({ preventScroll: true });
      }
    };
  }, [onComplete]);

  function advance() {
    if (isLastStep) onComplete();
    else setStepIndex((index) => index + 1);
  }

  return (
    <div ref={overlayRef} className="br-tour-overlay" role="dialog" aria-modal="true" aria-labelledby="br-tour-title">
      <div className="br-tour-scrim" aria-hidden="true" />
      {position && (
        <div
          className="br-tour-spotlight"
          aria-hidden="true"
          style={{
            top: position.target.top,
            left: position.target.left,
            width: position.target.width,
            height: position.target.height
          }}
        />
      )}
      <section
        ref={cardRef}
        className={`br-tour-card ${position ? `is-${position.placement}` : 'is-centered'}`}
        style={position ? {
          top: position.card.top,
          left: position.card.left,
          '--br-tour-arrow-left': `${position.card.arrowLeft}px`
        } : undefined}
      >
        <div className="br-tour-card-head">
          <div>
            <span className="br-mono-tag">GETTING STARTED</span>
            <p className="br-onboarding-progress" role="status">
              Step {stepIndex + 1} of {steps.length}
            </p>
          </div>
          <button type="button" className="br-btn br-btn-sm" onClick={onComplete}>
            <SkipForward size={14} /> Skip tour
          </button>
        </div>
        <div className="br-tour-card-body">
          <h2 id="br-tour-title">{title}</h2>
          <p>{description}</p>
          <div className="br-onboarding-actions">
            {stepIndex > 0 ? (
              <button
                type="button"
                className="br-btn"
                onClick={() => setStepIndex((index) => index - 1)}
              >
                <ArrowLeft size={14} /> Back
              </button>
            ) : <span />}
            <button type="button" className="br-btn br-btn-primary" data-tour-next onClick={advance}>
              {isLastStep ? 'Finish tour' : 'Next'}
              {isLastStep ? <ArrowDown size={14} /> : <ArrowRight size={14} />}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
