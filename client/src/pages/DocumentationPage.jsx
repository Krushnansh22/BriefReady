import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  Rocket,
  LayoutDashboard,
  ListChecks,
  FileText,
  Share2,
  FolderKanban,
  KeyRound,
  ShieldCheck,
  LifeBuoy,
  ArrowRight
} from 'lucide-react';

const SECTIONS = [
  {
    id: 'getting-started',
    label: 'Getting started',
    icon: Rocket,
    title: 'Getting started',
    intro:
      'BriefReady turns a client’s request into a project brief where every confirmed item is traceable to the exact words they wrote.',
    blocks: [
      {
        heading: 'Create an account',
        body: [
          'Register with your name, email, and password, then choose whether you are working as a client or a developer.',
          'All saved projects are private to your account until you explicitly share them.'
        ]
      },
      {
        heading: 'Run your first analysis',
        body: [
          'Open the Workspace, paste the client request, and select Analyze request.',
          'BriefReady extracts requirements, verifies every quote, names the missing decisions, and ranks the questions worth asking first.'
        ]
      },
      {
        heading: 'Save the project',
        body: [
          'Use Save to store the brief and its version history in Projects.',
          'Every save creates a new version so you can compare changes and see who changed what.'
        ]
      }
    ]
  },
  {
    id: 'workspace',
    label: 'Workspace',
    icon: LayoutDashboard,
    title: 'The Workspace',
    intro:
      'The Workspace is where a request becomes a brief. It keeps the source text, the analysis, and your edits side by side.',
    blocks: [
      {
        heading: 'Source request',
        body: [
          'The original request stays visible and frozen on the right. Hovering a requirement highlights the exact sentence it came from.',
          'Use Show in request from any requirement card to jump straight to its evidence.'
        ]
      },
      {
        heading: 'Tabs',
        body: [
          'Requirements — confirmed, unclear, missing, and your own decisions.',
          'Brief — the full document, plus PDF and DOCX export.',
          'Questions — prioritised client questions you can copy or send.',
          'Ledger — every assumption you recorded, with its reason.',
          'Access — who can view or comment on the project.',
          'Client view — a preview of what a share link shows.',
          'Developer view — the implementation hand-off for the build team.'
        ]
      },
      {
        heading: 'Editing and resolving',
        body: [
          'Hover a card to reveal its evidence and actions. Any requirement you edit or decision you record moves into the user-confirmed state and is never presented as client wording.',
          'Use the status filters to focus on one category at a time.'
        ]
      }
    ]
  },
  {
    id: 'requirements',
    label: 'Requirements & states',
    icon: ListChecks,
    title: 'Requirements and their states',
    intro:
      'Every item belongs to exactly one of four states. The state tells you how much trust to put in it.',
    blocks: [
      {
        heading: 'Confirmed',
        body: [
          'The client wrote it, the quote was located in the original text, and all verification gates passed.',
          'Only confirmed items are safe to treat as fixed scope.'
        ]
      },
      {
        heading: 'Unclear',
        body: [
          'The quote exists but is vague, conditional, negated, or adds detail the client never wrote.',
          'Unclear items stay open until a person resolves them — BriefReady never silently upgrades them.'
        ]
      },
      {
        heading: 'Missing',
        body: [
          'An essential decision is absent from the request, such as budget, deadline, or definition of done.',
          'Each missing decision generates a specific question for the client.'
        ]
      },
      {
        heading: 'User-confirmed',
        body: [
          'Something you decided or edited. It is labelled as your decision and kept separate from client evidence in the brief and exports.'
        ]
      }
    ]
  },
  {
    id: 'brief-and-exports',
    label: 'Brief & exports',
    icon: FileText,
    title: 'The brief and exports',
    intro:
      'The brief is the client-ready document generated from the analysis. It is structured, not a wall of AI text.',
    blocks: [
      {
        heading: 'What the brief contains',
        body: [
          'An executive summary, confirmed requirements, explicit exclusions, open decisions and questions, next steps, and an appendix of evidence.',
          'Placeholders such as “To be confirmed” are used whenever the source does not justify a fact.'
        ]
      },
      {
        heading: 'Export formats',
        body: [
          'Export the brief as PDF or DOCX from the Brief tab. Both formats include the same narrative sections and preserve the evidence trail.'
        ]
      }
    ]
  },
  {
    id: 'sharing',
    label: 'Sharing & feedback',
    icon: Share2,
    title: 'Sharing and feedback',
    intro:
      'Share a read-only view with clients, or invite developers to review and comment.',
    blocks: [
      {
        heading: 'Share links',
        body: [
          'Create a share link from the Share dialog. Anyone with the link sees a read-only status view — no account required.',
          'You can revoke a link at any time. Revoking immediately stops access.'
        ]
      },
      {
        heading: 'Roles',
        body: [
          'Client access is read-only. Developer access can review the brief and submit feedback.',
          'Only the project owner can edit, save versions, or change access.'
        ]
      },
      {
        heading: 'Feedback',
        body: [
          'Developers can submit written or voice feedback for individual sections. Feedback stays attached to the project for the owner to review.'
        ]
      }
    ]
  },
  {
    id: 'projects',
    label: 'Projects & versions',
    icon: FolderKanban,
    title: 'Projects and versions',
    intro:
      'Projects keeps every saved brief in one directory, each with its own project ID.',
    blocks: [
      {
        heading: 'The project directory',
        body: [
          'Search and filter saved projects by status, type, or date. Cards show the project ID, status, version, and open-item counts.',
          'Open a project to resume exactly where you left off.'
        ]
      },
      {
        heading: 'Version history',
        body: [
          'Every save creates a version. Each version records what changed, so you can review the progression of the brief or restore an earlier state.'
        ]
      }
    ]
  },
  {
    id: 'account-and-api',
    label: 'Account & API settings',
    icon: KeyRound,
    title: 'Account and API settings',
    intro:
      'Connect your own Gemini or Groq key when you want to use your own quota and model choice.',
    blocks: [
      {
        heading: 'Choosing a provider',
        body: [
          'Open Settings from the header. Pick Google Gemini or Groq, paste your key, then select Fetch Models.',
          'BriefReady lists every model the key can access. Choose one and run Test Connection before saving.'
        ]
      },
      {
        heading: 'Where keys are stored',
        body: [
          'Your key is stored in your browser and sent only with your own analysis requests. It is not saved on the server.',
          'Use Reset Default to remove your key and return to the server configuration.'
        ]
      }
    ]
  },
  {
    id: 'verification',
    label: 'How verification works',
    icon: ShieldCheck,
    title: 'How verification works',
    intro:
      'AI output is treated as untrusted until deterministic code proves it against the source text.',
    blocks: [
      {
        heading: 'Evidenced, not asserted',
        body: [
          'Each proposed requirement must include a verbatim quote and its character offsets. If the quote cannot be located, the item cannot be confirmed.',
          'Checks catch negation, dropped conditions, invented numbers or owners, and vague qualifiers.'
        ]
      },
      {
        heading: 'Fail safe',
        body: [
          'If a provider fails or no key is configured, BriefReady falls back to conservative rules and marks unverified items as unclear rather than guessing.'
        ]
      }
    ]
  },
  {
    id: 'faq',
    label: 'FAQ',
    icon: LifeBuoy,
    title: 'Frequently asked questions',
    intro: 'Short answers to the questions people ask most often.',
    blocks: [
      {
        heading: 'Does BriefReady invent requirements?',
        body: [
          'No. Proposals that cannot be traced to a client quote are demoted or rejected before they appear as confirmed. Anything uncertain is shown as unclear or missing.'
        ]
      },
      {
        heading: 'Can I use it without an API key?',
        body: [
          'Yes. The server’s default configuration is used when no personal key is saved. If no provider is available at all, the workspace still runs in a conservative rules-only mode.'
        ]
      },
      {
        heading: 'Can I edit a confirmed requirement?',
        body: [
          'Yes, but your edit becomes user-confirmed rather than client-confirmed. The audit trail is preserved.'
        ]
      },
      {
        heading: 'Who can see my projects?',
        body: [
          'Only you, until you create a share link or grant access to a specific person.'
        ]
      }
    ]
  }
];

export default function DocumentationPage() {
  const [activeId, setActiveId] = useState(SECTIONS[0].id);

  useEffect(() => {
    const elements = SECTIONS.map((section) => document.getElementById(section.id)).filter(Boolean);
    if (elements.length === 0) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target?.id) setActiveId(visible[0].target.id);
      },
      { rootMargin: '-15% 0px -70% 0px', threshold: 0 }
    );
    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  return (
    <div className="br-page br-docs-page">
      <section className="br-page-hero br-docs-hero">
        <span className="br-mono-tag">DOCUMENTATION</span>
        <h1 className="br-page-title">BriefReady documentation</h1>
        <p className="br-page-lead">
          Everything you need to run an analysis, read a brief, and hand it to a client or build team.
        </p>
      </section>

      <div className="br-docs-layout">
        <aside className="br-docs-sidebar" aria-label="Documentation contents">
          <div className="br-docs-sidebar-inner">
            <div className="br-docs-sidebar-title">
              <BookOpen size={15} /> Contents
            </div>
            <nav>
              {SECTIONS.map((section) => {
                const Icon = section.icon;
                return (
                  <a
                    key={section.id}
                    href={`#${section.id}`}
                    className={`br-docs-link ${activeId === section.id ? 'active' : ''}`}
                    onClick={() => setActiveId(section.id)}
                  >
                    <Icon size={14} /> {section.label}
                  </a>
                );
              })}
            </nav>
            <Link to="/workspace" className="br-btn br-btn-primary br-btn-sm br-docs-cta">
              Open Workspace <ArrowRight size={14} />
            </Link>
          </div>
        </aside>

        <article className="br-docs-content">
          {SECTIONS.map((section) => (
            <section key={section.id} id={section.id} className="br-docs-section">
              <h2>{section.title}</h2>
              <p className="br-docs-intro">{section.intro}</p>
              {section.blocks.map((block) => (
                <div key={block.heading} className="br-docs-block">
                  <h3>{block.heading}</h3>
                  {block.body.map((paragraph) => (
                    <p key={paragraph}>{paragraph}</p>
                  ))}
                </div>
              ))}
            </section>
          ))}
        </article>
      </div>
    </div>
  );
}
