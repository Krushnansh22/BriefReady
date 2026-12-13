/**
 * Client-side brief export pipeline (PDF, DOCX, Markdown).
 *
 * Exports are generated entirely in the browser so they work offline and never
 * leak the raw request to a server. Confirmed requirements keep their verbatim
 * client quote; team decisions are always labelled separately.
 */

import {
  buildClientBriefMarkdown,
  deriveProjectTitle
} from './briefHelpers.js';
import { recomputeBriefState } from '../../../shared/briefState.js';

function clean(value, fallback = '') {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

function safeFilename(title) {
  return (
    clean(title, 'BriefReady Brief')
      .replace(/[^a-z0-9]+/gi, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'BriefReady-Brief'
  );
}

export function buildExportDocumentData(result, userOverrides = {}, ledger = [], meta = {}) {
  const live = recomputeBriefState({ result, userOverrides, assumptionLedger: ledger });
  const title = clean(userOverrides.projectTitle, deriveProjectTitle(result, userOverrides));
  const overview = live.brief?.overview || {};

  return {
    title,
    generatedAt: new Date().toISOString(),
    versionLabel: meta.version ? `Version v${meta.version}` : 'Draft for client review',
    mode: result?.flags?.degradedMode ? 'Rules-only verification' : 'AI-assisted verification',
    overview: [
      { label: 'Target deadline', value: overview.targetDeadline?.value || 'To be confirmed', decided: Boolean(userOverrides.targetDeadline) },
      { label: 'Budget', value: overview.budget?.value || 'To be confirmed', decided: Boolean(userOverrides.budget) },
      { label: 'Definition of done', value: overview.definitionOfDone?.value || 'To be confirmed', decided: Boolean(userOverrides.definitionOfDone) }
    ],
    confirmed: live.confirmedItems
      .filter((item) => !item.isExclusion && item.category !== 'exclusion')
      .map((item) => ({ id: item.id, text: item.description, quote: item.evidence?.quote || '' })),
    exclusions: live.confirmedItems
      .filter((item) => item.isExclusion || item.category === 'exclusion')
      .map((item) => ({ id: item.id, text: item.description, quote: item.evidence?.quote || '' })),
    userConfirmed: live.userConfirmedItems.map((item) => ({
      id: item.id,
      text: item.description,
      reason: item.reasonText || ''
    })),
    unclear: live.unclearItems.map((item) => ({
      id: item.id,
      text: item.description,
      reason: item.reasonText || ''
    })),
    missing: live.unresolvedMissing.map((gap) => ({
      id: gap.id,
      label: gap.label,
      why: gap.whyItMatters || ''
    })),
    resolvedMissing: live.resolvedMissing.map((gap) => gap.label),
    checklist: {
      confirmed: [
        ...(live.deliverablesChecklist?.confirmed || []),
        ...live.userConfirmedItems.map((item) => ({ id: item.id, text: item.description }))
      ],
      pending: [
        ...(live.deliverablesChecklist?.provisional || []),
        ...live.unresolvedMissing.map((gap) => ({
          id: gap.id,
          text: `Resolve: ${gap.label} (To be confirmed)`
        }))
      ]
    },
    questions: live.questions.map((question) => ({
      id: question.displayId,
      band: question.priorityBand,
      question: question.question,
      why: question.whyItMatters
    })),
    ledger: (ledger || []).map((entry) => ({
      field: entry.field || '',
      value: entry.value || '',
      reason: entry.reason || '',
      timestamp: entry.timestamp || ''
    })),
    counts: live.counts
  };
}

export function exportBriefAsMarkdown(result, userOverrides = {}, ledger = [], meta = {}) {
  const markdown = buildClientBriefMarkdown(result, userOverrides, ledger, meta.questions);
  const title = safeFilename(
    clean(userOverrides.projectTitle, deriveProjectTitle(result, userOverrides))
  );
  downloadBlob(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }), `${title}.md`);
  return markdown;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function pdfHeader(doc, data) {
  doc.setFillColor(17, 17, 17);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 74, 'F');
  doc.setTextColor(232, 255, 71);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('BriefReady', 40, 32);
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(11);
  doc.text(data.title.slice(0, 90), 40, 52);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(
    `${data.versionLabel} · ${data.mode} · Generated ${new Date(data.generatedAt).toLocaleString()}`,
    40,
    66
  );
  doc.setTextColor(17, 17, 17);
}

async function buildPdf(data) {
  const { jsPDF } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable');
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  pdfHeader(doc, data);

  let y = 96;
  const heading = (label) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(label, 40, y);
    y += 8;
  };

  heading('1. Project overview');
  autoTable(doc, {
    startY: y,
    head: [['Parameter', 'Value', 'Source']],
    body: data.overview.map((row) => [row.label, row.value, row.decided ? 'Team decided' : 'From request']),
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 4 },
    headStyles: { fillColor: [17, 17, 17], textColor: [232, 255, 71] },
    margin: { left: 40, right: 40 }
  });
  y = doc.lastAutoTable.finalY + 22;

  heading('2. Confirmed requirements (client wrote)');
  autoTable(doc, {
    startY: y,
    head: [['ID', 'Requirement', 'Client quote']],
    body:
      data.confirmed.length > 0
        ? data.confirmed.map((item) => [item.id, item.text, `“${item.quote}”`])
        : [['—', 'None confirmed verbatim yet', '—']],
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 4, overflow: 'linebreak' },
    headStyles: { fillColor: [20, 83, 45], textColor: [255, 255, 255] },
    margin: { left: 40, right: 40 }
  });
  y = doc.lastAutoTable.finalY + 22;

  if (data.exclusions.length > 0) {
    heading('3. Confirmed exclusions (out of scope)');
    autoTable(doc, {
      startY: y,
      head: [['ID', 'Exclusion', 'Client quote']],
      body: data.exclusions.map((item) => [item.id, item.text, `“${item.quote}”`]),
      theme: 'grid',
      styles: { fontSize: 8, cellPadding: 4, overflow: 'linebreak' },
      headStyles: { fillColor: [136, 19, 55], textColor: [255, 255, 255] },
      margin: { left: 40, right: 40 }
    });
    y = doc.lastAutoTable.finalY + 22;
  }

  heading('4. Deliverables checklist');
  autoTable(doc, {
    startY: y,
    head: [['Done', 'Deliverable']],
    body: [
      ...data.checklist.confirmed.map((item) => ['[x]', item.text]),
      ...data.checklist.pending.map((item) => ['[ ]', item.text])
    ],
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 4, overflow: 'linebreak' },
    headStyles: { fillColor: [17, 17, 17], textColor: [232, 255, 71] },
    margin: { left: 40, right: 40 }
  });
  y = doc.lastAutoTable.finalY + 22;

  if (data.userConfirmed.length > 0) {
    heading('5. Decided by team (Assumption Ledger)');
    autoTable(doc, {
      startY: y,
      head: [['ID', 'Decision', 'Reason']],
      body: data.userConfirmed.map((item) => [item.id, item.text, item.reason]),
      theme: 'grid',
      styles: { fontSize: 8, cellPadding: 4, overflow: 'linebreak' },
      headStyles: { fillColor: [30, 58, 138], textColor: [255, 255, 255] },
      margin: { left: 40, right: 40 }
    });
    y = doc.lastAutoTable.finalY + 22;
  }

  heading('6. Still open');
  autoTable(doc, {
    startY: y,
    head: [['Type', 'Item', 'Why it matters']],
    body: [
      ...data.unclear.map((item) => ['Unclear', item.text, item.reason]),
      ...data.missing.map((item) => ['Missing', item.label, item.why])
    ],
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 4, overflow: 'linebreak' },
    headStyles: { fillColor: [120, 53, 15], textColor: [255, 255, 255] },
    margin: { left: 40, right: 40 }
  });
  y = doc.lastAutoTable.finalY + 22;

  if (data.questions.length > 0) {
    heading('7. Prioritised questions for the client');
    autoTable(doc, {
      startY: y,
      head: [['#', 'Priority', 'Question', 'Why it matters']],
      body: data.questions.map((q) => [q.id, q.band, q.question, q.why]),
      theme: 'grid',
      styles: { fontSize: 8, cellPadding: 4, overflow: 'linebreak' },
      headStyles: { fillColor: [17, 17, 17], textColor: [232, 255, 71] },
      margin: { left: 40, right: 40 }
    });
    y = doc.lastAutoTable.finalY + 22;
  }

  if (data.ledger.length > 0) {
    heading('8. Assumption Ledger audit trail');
    autoTable(doc, {
      startY: y,
      head: [['Field', 'Value', 'Reason', 'Time']],
      body: data.ledger.map((entry) => [entry.field, entry.value, entry.reason, entry.timestamp]),
      theme: 'grid',
      styles: { fontSize: 8, cellPadding: 4, overflow: 'linebreak' },
      headStyles: { fillColor: [17, 17, 17], textColor: [232, 255, 71] },
      margin: { left: 40, right: 40 }
    });
  }

  return doc;
}

export async function exportBriefAsPdf(result, userOverrides = {}, ledger = [], meta = {}) {
  const data = buildExportDocumentData(result, userOverrides, ledger, meta);
  const doc = await buildPdf(data);
  doc.save(`${safeFilename(data.title)}.pdf`);
  return data;
}

async function buildDocx(data) {
  const docx = await import('docx');
  const {
    Document,
    Packer,
    Paragraph,
    TextRun,
    Table,
    TableRow,
    TableCell,
    WidthType,
    HeadingLevel,
    AlignmentType
  } = docx;

  const heading = (text, level = HeadingLevel.HEADING_1) =>
    new Paragraph({ text, heading: level, spacing: { before: 240, after: 100 } });

  const body = (text, opts = {}) =>
    new Paragraph({
      children: [new TextRun({ text, bold: opts.bold, italics: opts.italics, color: opts.color })],
      spacing: { after: 60 }
    });

  const table = (headers, rows) =>
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          tableHeader: true,
          children: headers.map(
            (header) =>
              new TableCell({
                shading: { fill: '111111' },
                children: [new Paragraph({ children: [new TextRun({ text: header, bold: true, color: 'E8FF47' })] })]
              })
          )
        }),
        ...rows.map(
          (row) =>
            new TableRow({
              children: row.map(
                (cell) => new TableCell({ children: [new Paragraph(String(cell ?? ''))] })
              )
            })
        )
      ]
    });

  const children = [
    new Paragraph({
      children: [new TextRun({ text: 'BriefReady', bold: true, size: 40, color: '111111' })],
      spacing: { after: 40 }
    }),
    new Paragraph({
      children: [new TextRun({ text: data.title, bold: true, size: 28 })],
      spacing: { after: 60 }
    }),
    body(`${data.versionLabel} · ${data.mode} · Generated ${new Date(data.generatedAt).toLocaleString()}`, {
      italics: true,
      color: '6E6B64'
    }),
    heading('1. Project overview'),
    table(['Parameter', 'Value', 'Source'], data.overview.map((row) => [row.label, row.value, row.decided ? 'Team decided' : 'From request'])),
    heading('2. Confirmed requirements (client wrote)'),
    table(
      ['ID', 'Requirement', 'Client quote'],
      data.confirmed.length > 0
        ? data.confirmed.map((item) => [item.id, item.text, `“${item.quote}”`])
        : [['—', 'None confirmed verbatim yet', '—']]
    )
  ];

  if (data.exclusions.length > 0) {
    children.push(heading('3. Confirmed exclusions (out of scope)'));
    children.push(table(['ID', 'Exclusion', 'Client quote'], data.exclusions.map((item) => [item.id, item.text, `“${item.quote}”`])));
  }

  children.push(heading('4. Deliverables checklist'));
  children.push(
    table(
      ['Done', 'Deliverable'],
      [
        ...data.checklist.confirmed.map((item) => ['[x]', item.text]),
        ...data.checklist.pending.map((item) => ['[ ]', item.text])
      ]
    )
  );

  if (data.userConfirmed.length > 0) {
    children.push(heading('5. Decided by team (Assumption Ledger)'));
    children.push(table(['ID', 'Decision', 'Reason'], data.userConfirmed.map((item) => [item.id, item.text, item.reason])));
  }

  children.push(heading('6. Still open'));
  children.push(
    table(
      ['Type', 'Item', 'Why it matters'],
      [
        ...data.unclear.map((item) => ['Unclear', item.text, item.reason]),
        ...data.missing.map((item) => ['Missing', item.label, item.why])
      ]
    )
  );

  if (data.questions.length > 0) {
    children.push(heading('7. Prioritised questions for the client'));
    children.push(table(['#', 'Priority', 'Question', 'Why'], data.questions.map((q) => [q.id, q.band, q.question, q.why])));
  }

  if (data.ledger.length > 0) {
    children.push(heading('8. Assumption Ledger audit trail'));
    children.push(table(['Field', 'Value', 'Reason', 'Time'], data.ledger.map((entry) => [entry.field, entry.value, entry.reason, entry.timestamp])));
  }

  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 300 },
      children: [new TextRun({ text: 'Generated by BriefReady — verified facts stay separate from team decisions.', size: 16, color: '6E6B64' })]
    })
  );

  return { Document, Packer, doc: new Document({ sections: [{ children }] }) };
}

export async function exportBriefAsDocx(result, userOverrides = {}, ledger = [], meta = {}) {
  const data = buildExportDocumentData(result, userOverrides, ledger, meta);
  const { Packer, doc } = await buildDocx(data);
  const blob = await Packer.toBlob(doc);
  downloadBlob(blob, `${safeFilename(data.title)}.docx`);
  return data;
}
