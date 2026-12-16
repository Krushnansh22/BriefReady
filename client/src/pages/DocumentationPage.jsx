import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  Rocket,
  LayoutDashboard,
  ListChecks,
  FileText,
  Share2,
  Briefcase,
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
          'Register with your name, email, and password, then choose whether you are working as a client or a developer. Developer is the default role.',
          'Only developer accounts create analysed briefs. Client accounts are external reviewers: they post project requests, answer open questions, approve a named version, and send change requests.',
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
          'Drafts autosave to Projects by default. Use Save version to create a separate revision.',
          'Open Named versions and history to label a version for client approval.'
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
          'Open the source pane to read the original message. Evidence from a follow-up opens the matching reply.',
          'Use Show in request from any requirement card to jump straight to its evidence.'
        ]
      },
      {
        heading: 'Review workflow',
        body: [
          'Review scope starts with open items and links to their source wording.',
          'Resolve decisions collects client questions, replies, and team decisions.',
          'Finalize brief opens the draft, checklist, and PDF, Word, or Markdown downloads.',
          'Use Other views for decision history, developer feedback, and client preview.'
        ]
      },
      {
        heading: 'Editing and resolving',
        body: [
          'Evidence and actions are available on the cards. Your edits and decisions enter the user-confirmed state with a recorded reason.',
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
      'Use a public link for read-only status or invite a client to a private review.',
    blocks: [
      {
        heading: 'Share links',
        body: [
          'Create a share link from the Share dialog. Anyone with the link sees a read-only status view — no account required.',
          'Preview the saved brief before sharing. Revoking the public link disables that link.'
        ]
      },
      {
        heading: 'Private client review',
        body: [
          'Grant access to a registered client email in Share brief, then copy the private client review link.',
          'Clients sign in to answer open questions. The owner checks each reply and reviews proposed scope changes before applying them.',
          'Clients can approve a named version once its open decisions are resolved. The approval records who approved it and when.',
          'Client review is read-only beyond those actions. Inline editing of scope, title, deadline, budget, and definition of done is hidden, and brief-scope writes stay developer-only.',
          'Developers and clients answer each other in the same project thread. A client can answer a developer question inline from the client workspace or dashboard; the project owner resolves the thread once scope is agreed.'
        ]
      },
      {
        heading: 'Change requests',
        body: [
          'Clients use the separate Request a change form to tell the developer what should be different.',
          'A change request is feedback. It never edits the brief, never changes a confirmed requirement, and never promotes anything to Confirmed. The developer decides whether to act on it.'
        ]
      },
      {
        heading: 'Feedback',
        body: [
          'Developers submit written or voice feedback for individual sections. Clients and owners can reply in the same thread, and the owner resolves it.'
        ]
      }
    ]
  },
  {
    id: 'clients',
    label: 'Clients & requests',
    icon: Briefcase,
    title: 'Clients and project requests',
    intro:
      'Clients are external reviewers and project owners. They can describe what they need, create and share their own projects, answer questions, and preview the developer view without editing verified scope.',
    blocks: [
      {
        heading: 'Posting a project request',
        body: [
          'A client account opens Client Requests and posts a short brief: project title, what should be built, and an optional type, budget, and timeline.',
          'Developers browse the public board, then create the verified scope in their own workspace. The board never shows the client’s email or user ID.'
        ]
      },
      {
        heading: 'Starting work on a request',
        body: [
          'Each public card shows how many developers are active on that project. The count is an aggregate — developer names, IDs, and emails stay private.',
          'A signed-in developer selects Work on this. The request moves to in progress, the count increases once, and the workspace opens prefilled with the client’s title and summary.',
          'The analysed brief is saved under that developer’s own account. Several developers can build independent briefs from the same public request.'
        ]
      },
      {
        heading: 'Answering questions',
        body: [
          'Clients answer only the dedicated open questions from a private review link or a public share link.',
          'Answers arrive as pending client replies. The developer verifies and applies them or dismisses them. A client answer never becomes Confirmed on its own.'
        ]
      },
      {
        heading: 'Owning a project as a client',
        body: [
          'A client can create a project from the dashboard. The client becomes the owner and can share it with registered developers from the same Share dialog.',
          'A client-owned project keeps the client workspace read-only for scope. Developers invited to it can answer questions and review the brief, while brief-scope edits stay with the developer analysis pipeline.',
          'Ownership and account role are separate: a project can be owned by a client or a developer without merging the two identities.'
        ]
      },
      {
        heading: 'Requesting a change',
        body: [
          'If a client wants something changed, they use Request a change instead of editing the brief.',
          'The note reaches the developer as feedback. It cannot change scope, confirmed requirements, deadline, budget, or definition of done.'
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
          'The key stays in memory unless you choose to remember it in your browser. BriefReady sends it to the server for provider requests and does not save it there.',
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
      },
      {
        heading: 'Can a client edit the brief?',
        body: [
          'No. Clients answer dedicated questions, approve a named version, send a separate change request, and manage projects they own. Inline scope editing and brief-scope writes remain developer-only, so a client-owned project cannot rewrite confirmed scope.'
        ]
      },
      {
        heading: 'What happens when an AI provider fails?',
        body: [
          'BriefReady continues in conservative rules-only mode and shows a short, plain-language reason. Provider HTTP details and API-key information stay in server logs and are never displayed.'
        ]
      },
      {
        heading: 'A client action fails after an update. What should I do?',
        body: [
          'Restart the server so it loads the latest API routes, then refresh the page. Unknown API paths now return a clear JSON message instead of a silent HTML response.'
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
