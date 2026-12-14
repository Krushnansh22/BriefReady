import { describe, it, expect } from 'vitest';
import { deriveProjectTitle } from '../shared/projectMeta.js';
import { buildReportData, reportToMarkdown } from '../client/src/utils/reportContent.js';
import { buildPdf, buildDocx } from '../client/src/utils/exportBrief.js';

const RESULT = {
  originalRequest:
    'Must have a very minimal UI, a terminal-fashion UI, with very low processing overhead. Budget: ₹40,000 – ₹1,00,000. Target timeline: within 1 month.',
  context: { domains: ['mobile'], projectShape: 'new_build', deliveryModel: 'fixed_scope' },
  flags: { degradedMode: false },
  items: [
    {
      id: 'cand_2',
      status: 'confirmed',
      category: 'scope',
      description:
        'Must have a very minimal UI, a terminal-fashion UI, with very low processing overhead',
      evidence: { quote: 'have a very minimal UI' }
    },
    {
      id: 'cand_3',
      status: 'unclear',
      description: 'Budget range and payment schedule',
      reasonText: 'The request states a range but not a payment schedule.'
    }
  ],
  missingEssentials: [
    {
      id: 'm_dod',
      label: 'Definition of done',
      whyItMatters: 'Without an acceptance definition the project cannot be signed off.'
    }
  ],
  brief: {
    overview: {
      targetDeadline: { value: 'within 1 month' },
      budget: { value: '₹40,000 – ₹1,00,000' },
      definitionOfDone: { value: 'Production deployment with documentation.' },
      responsibilities: [{ value: 'Client supplies content' }]
    }
  },
  deliverablesChecklist: {
    confirmed: [{ id: 'd1', text: 'Terminal-style interface', quote: 'a terminal-fashion UI' }],
    provisional: [{ id: 'd2', text: 'Voice calling flow' }]
  },
  recommendedConsiderations: [
    { label: 'Offline behaviour', whyItMatters: 'Users may lose connectivity during a call.' }
  ],
  suggestions: [],
  questions: []
};

describe('Project report content and exports', () => {
  it('keeps generated titles short and free of repeated words', () => {
    const title = deriveProjectTitle(RESULT, {});
    const words = title.toLowerCase().split(/\s+/);
    expect(title.length).toBeGreaterThan(2);
    expect(title.length).toBeLessThanOrEqual(48);
    expect(words.length).toBeLessThanOrEqual(5);
    expect(new Set(words).size).toBe(words.length);
  });

  it('builds a descriptive report with an explicit document header and seven sections', () => {
    const data = buildReportData(RESULT, {}, [], {
      version: 2,
      clientName: 'Asha Rao',
      projectTitle: ''
    });

    expect(data.reportTitle).toBe(`${data.title} - Project Report`);
    expect(data.clientName).toBe('Asha Rao');
    expect(data.versionLabel).toContain('Version 2');
    expect(data.sections).toHaveLength(7);

    const markdown = reportToMarkdown(data);
    expect(markdown).toContain('# ');
    expect(markdown).toContain(' - Project Report');
    expect(markdown).toContain('**BriefReady**');
    expect(markdown).toContain('## 1. Project Overview');
    expect(markdown).not.toContain('| Parameter |');
    expect(markdown.length).toBeGreaterThan(2000);
  });

  it('renders both PDF and DOCX from the same report model', async () => {
    const data = buildReportData(RESULT, {}, [], {
      version: 1,
      clientName: 'Asha Rao'
    });

    const pdf = await buildPdf(data);
    const pdfBytes = new Uint8Array(pdf.output('arraybuffer'));
    expect(pdfBytes.length).toBeGreaterThan(2000);
    expect(String.fromCharCode(...pdfBytes.slice(0, 4))).toBe('%PDF');
    expect(pdf.getNumberOfPages()).toBeGreaterThanOrEqual(1);

    const docx = await buildDocx(data);
    expect(docx).toBeTruthy();
  });
});
