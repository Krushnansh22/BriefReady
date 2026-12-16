// PDF and Word share an outline so section order and attribution stay consistent.
import { buildReportData, reportToMarkdown, safeReportFilename } from './reportContent.js';

const INK = '14243D';
const ACCENT = '254A77';
const SECONDARY = '46566D';
const LINE = 'C9D5E3';
const MARGIN = 52;

function record(title, ...details) {
  return { title, detail: details.filter(Boolean).join('\n') };
}

function label(value) {
  return String(value || '').replace(/[_-]+/g, ' ');
}

function reportOutline(data) {
  const scope = (item) => record(item.text, item.quote && `Client evidence: “${item.quote}”`);
  const deliverable = (item) => record(item.text || item.description, item.quote && `Client evidence: “${item.quote}”`);
  const parameter = (title, field) => {
    const value = data.overview[field];
    if (!value?.value || /^to be confirmed$/i.test(value.value)) return record(title, 'To be confirmed');
    const source = {
      user_confirmed: 'Team decision',
      confirmed: 'Confirmed by client evidence'
    }[value.status] || 'Pending verification';
    return record(title, `${value.value} · ${source}`, value.quote && value.status === 'confirmed' && `Client evidence: “${value.quote}”`);
  };
  const overview = [
    parameter('Budget', 'budget'),
    parameter('Target deadline', 'targetDeadline'),
    parameter('Acceptance criteria', 'definitionOfDone'),
    ...data.responsibilities.map((value) => record('Delivery responsibility', value))
  ];
  const group = (title, entries, empty) => ({ title, entries: entries.length ? entries : [record(empty)] });

  return [
    { title: 'Executive summary', groups: [
      { entries: [
        record(
          data.executiveSummary || 'Working brief for review.',
          `${data.counts.confirmed || 0} confirmed · ${data.unclear.length} unclear · ${data.missing.length} missing · ${data.questions.length} open ${data.questions.length === 1 ? 'question' : 'questions'}`
        )
      ] },
      { title: 'Project parameters', entries: overview }
    ] },
    { title: 'Scope and exclusions', groups: [
      group('Confirmed requirements', data.confirmed.map(scope), 'No confirmed requirements recorded.'),
      group('Out of scope', data.exclusions.map(scope), 'No explicit exclusions recorded.')
    ] },
    { title: 'Deliverables and handover', groups: [
      group('Verified deliverables', data.verifiedDeliverables.map(deliverable), 'No verified deliverables recorded.'),
      group('Provisional deliverables', data.provisionalDeliverables.map(deliverable), 'No provisional deliverables recorded.')
    ] },
    { title: 'Open decisions', groups: [
      group('Questions for the client', data.questions.map((item, index) =>
        record(`${index + 1}. ${item.question}`, item.band && `Priority: ${label(item.band)}`, item.why)), 'No open client questions.'),
      group('Unclear requirements', data.unclear.map((item) => record(item.text, item.reason)), 'No unclear requirements recorded.'),
      group('Missing information', data.missing.map((item) => record(item.label, item.why)), 'No missing essentials recorded.')
    ] },
    { title: 'Team decisions and decision history', groups: [
      group('Team confirmed', data.userConfirmed.map((item) => record(item.text, item.reason)), 'No team-confirmed requirements recorded.'),
      group('Decision history', data.ledger.map((entry) => record(
        [entry.field, entry.value].filter(Boolean).join(' — '),
        entry.reason,
        [entry.timestamp, label(entry.source)].filter(Boolean).join(' · ')
      )), 'No decision history recorded.')
    ] },
    { title: 'Planning and document control', groups: [
      group('Optional considerations', [
        ...data.considerations.map((item) => record(item.label, item.why)),
        ...data.suggestions.map((item) => record(item.title, item.question, item.why))
      ], 'No additional considerations recorded.'),
      { title: 'Verification', entries: [record(data.mode,
        data.mode === 'Rules-only verification'
          ? 'AI verification was unavailable for this brief.'
          : 'Confirmed requirements cite the client wording used to verify them.',
        'This report reflects the workspace at the time of export.')] }
    ] }
  ];
}

export async function buildPdf(data) {
  const [{ jsPDF }, { default: regular }, { default: bold }] = await Promise.all([
    import('jspdf'),
    import('../assets/report-fonts/Lato-Regular.ttf?inline'),
    import('../assets/report-fonts/Lato-Bold.ttf?inline')
  ]);
  const doc = new jsPDF({ unit: 'pt', format: 'a4', putOnlyUsedFonts: true, compress: true });
  for (const [style, font] of [['normal', regular], ['bold', bold]]) {
    doc.addFileToVFS(`Lato-${style}.ttf`, font.split(',')[1]);
    doc.addFont(`Lato-${style}.ttf`, 'Lato', style);
  }
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  let y = MARGIN + 6;

  function reserve(points) {
    if (y + points > height - MARGIN - 6) {
      doc.addPage();
      y = MARGIN + 6;
    }
  }

  function write(value, { size = 10.5, bold = false, color = INK, after = 6, indent = 0 } = {}) {
    if (!value) return;
    const lineHeight = size * 1.35;
    doc.setFont('Lato', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.setTextColor(`#${color}`);
    const lines = doc.splitTextToSize(value, width - MARGIN * 2 - indent);
    for (const line of lines) {
      reserve(lineHeight);
      doc.text(line, MARGIN + indent, y, { baseline: 'top' });
      y += lineHeight;
    }
    y += after;
  }

  doc.setProperties({ title: data.reportTitle, creator: 'BriefReady' });

  // Cover page: project-specific details first, separated by a clear rule.
  const cover = data.cover || {};
  write('PROJECT REPORT', { size: 10, bold: true, color: ACCENT, after: 4 });
  write(data.title, { size: 28, bold: true, after: 12 });
  write(`Prepared for ${cover.clientName || data.clientName}`, { size: 12, color: SECONDARY, after: cover.preparedBy ? 4 : 22 });
  if (cover.preparedBy) {
    write(`Prepared by ${cover.preparedBy}`, { size: 10.5, color: SECONDARY, after: 22 });
  }

  const coverRows = [
    ['Client', cover.clientName || data.clientName],
    ['Project type', cover.projectTypeLabel || data.projectTypeLabel],
    ['Domains', cover.domainsLabel || data.domainsLabel],
    ['Version', cover.versionLabel || data.versionLabel],
    ['Prepared', cover.generatedLabel || data.generatedLabel],
    ['Target deadline', cover.targetDeadline || data.targetDeadline],
    ['Budget', cover.budget || data.budget],
    ['Verification', cover.mode || data.mode],
    ['Status', cover.statusLine || '']
  ];
  const rowHeight = 22;
  const boxTop = y;
  const boxHeight = coverRows.length * rowHeight + 22;
  doc.setDrawColor(`#${LINE}`);
  doc.setLineWidth(1);
  doc.rect(MARGIN, boxTop, width - MARGIN * 2, boxHeight);
  coverRows.forEach(([rowLabel, rowValue], index) => {
    const rowY = boxTop + 13 + index * rowHeight;
    doc.setFont('Lato', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(`#${ACCENT}`);
    doc.text(rowLabel.toUpperCase(), MARGIN + 14, rowY, { baseline: 'top' });
    doc.setFont('Lato', 'normal');
    doc.setFontSize(10.5);
    doc.setTextColor(`#${INK}`);
    const lines = doc.splitTextToSize(String(rowValue || 'Not stated'), width - MARGIN * 2 - 190);
    doc.text((lines[0] || 'Not stated'), MARGIN + 150, rowY, { baseline: 'top' });
  });
  y = boxTop + boxHeight + 20;

  doc.setDrawColor(`#${ACCENT}`);
  doc.setLineWidth(2);
  doc.line(MARGIN, y, width - MARGIN, y);
  doc.setLineWidth(1);
  y += 16;
  write('This report records the verified scope and open decisions. Confirmed facts quote client evidence; team decisions are labelled separately.', {
    size: 10,
    color: SECONDARY,
    after: 0
  });

  // Sections begin on a new page so the cover reads as a distinct document page.
  doc.addPage();
  y = MARGIN + 6;

  for (const [index, section] of reportOutline(data).entries()) {
    reserve(section.groups[0].title ? 88 : 65);
    doc.setDrawColor(`#${LINE}`);
    doc.line(MARGIN, y - 7, width - MARGIN, y - 7);
    write(`${index + 1}. ${section.title}`, { size: 15, bold: true, color: ACCENT, after: 9 });

    for (const group of section.groups) {
      if (group.title) {
        reserve(53);
        write(group.title, { size: 11, bold: true, color: ACCENT });
      }
      for (const entry of group.entries) {
        reserve(entry.detail ? 30 : 15);
        write(entry.title, { bold: Boolean(entry.detail), after: entry.detail ? 2 : 8 });
        write(entry.detail, { size: 10, color: SECONDARY, after: 9, indent: 10 });
      }
    }
    y += 13;
  }

  const pageCount = doc.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    doc.setFont('Lato', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(`#${SECONDARY}`);
    doc.setDrawColor(`#${LINE}`);
    doc.line(MARGIN, height - 43, width - MARGIN, height - 43);
    doc.text('BriefReady  |  Project brief', MARGIN, height - 28);
    doc.text(`Page ${page} of ${pageCount}`, width - MARGIN, height - 28, { align: 'right' });
  }
  return doc;
}

export async function buildDocx(data) {
  const { Document, Paragraph, TextRun, HeadingLevel, Footer, PageNumber, AlignmentType, BorderStyle, PageBreak } = await import('docx');

  function paragraph(value, options = {}) {
    const lines = String(value).split('\n');
    return new Paragraph({
      heading: options.heading,
      keepNext: options.keepNext,
      indent: options.indent ? { left: 200 } : undefined,
      spacing: { before: options.before || 0, after: options.after ?? 120, line: 285 },
      border: options.rule
        ? { top: { style: BorderStyle.SINGLE, color: LINE, size: 6, space: 8 } }
        : options.bottomRule
          ? { bottom: { style: BorderStyle.SINGLE, color: ACCENT, size: 12, space: 8 } }
          : undefined,
      children: lines.map((line, index) => new TextRun({
        text: line,
        break: index ? 1 : undefined,
        font: 'Calibri',
        color: options.color || INK,
        size: options.size || 21,
        bold: Boolean(options.bold)
      }))
    });
  }

  const cover = data.cover || {};
  const coverRows = [
    ['Client', cover.clientName || data.clientName],
    ['Project type', cover.projectTypeLabel || data.projectTypeLabel],
    ['Domains', cover.domainsLabel || data.domainsLabel],
    ['Version', cover.versionLabel || data.versionLabel],
    ['Prepared', cover.generatedLabel || data.generatedLabel],
    ['Target deadline', cover.targetDeadline || data.targetDeadline],
    ['Budget', cover.budget || data.budget],
    ['Verification', cover.mode || data.mode],
    ['Status', cover.statusLine || '']
  ];

  const children = [
    paragraph('PROJECT REPORT', { size: 20, color: ACCENT, bold: true, keepNext: true }),
    paragraph(data.title, { heading: HeadingLevel.TITLE, size: 52, bold: true, keepNext: true }),
    paragraph(`Prepared for ${cover.clientName || data.clientName}`, { size: 22, color: SECONDARY, keepNext: true }),
    ...(cover.preparedBy
      ? [paragraph(`Prepared by ${cover.preparedBy}`, { size: 19, color: SECONDARY })]
      : []),
    paragraph('Project details', {
      heading: HeadingLevel.HEADING_2,
      size: 24,
      color: ACCENT,
      bold: true,
      before: 220,
      keepNext: true
    }),
    ...coverRows.map(([rowLabel, rowValue]) =>
      paragraph(`${rowLabel}: ${rowValue || 'Not stated'}`, {
        size: 21,
        keepNext: true,
        after: 60
      })
    ),
    paragraph('This report records the verified scope and open decisions. Confirmed facts quote client evidence; team decisions are labelled separately.', {
      size: 19,
      color: SECONDARY,
      before: 120,
      after: 120,
      bottomRule: true
    }),
    new Paragraph({ children: [new PageBreak()] })
  ];
  reportOutline(data).forEach((section, index) => {
    children.push(paragraph(`${index + 1}. ${section.title}`, {
      heading: HeadingLevel.HEADING_1, size: 30, color: ACCENT, bold: true,
      before: 300, keepNext: true, rule: true
    }));
    section.groups.forEach((group) => {
      if (group.title) children.push(paragraph(group.title, {
        heading: HeadingLevel.HEADING_2, size: 22, color: ACCENT, bold: true,
        before: 100, keepNext: true
      }));
      group.entries.forEach((entry) => {
        children.push(paragraph(entry.title, {
          bold: Boolean(entry.detail), keepNext: Boolean(entry.detail), after: entry.detail ? 30 : 120
        }));
        if (entry.detail) children.push(paragraph(entry.detail, { color: SECONDARY, indent: true }));
      });
    });
  });

  return new Document({
    title: data.reportTitle,
    creator: 'BriefReady',
    sections: [{
      properties: {
        page: {
          size: { width: 11906, height: 16838 },
          margin: { top: 1040, bottom: 1040, left: 1040, right: 1040 }
        }
      },
      footers: { default: new Footer({
        children: [new Paragraph({
          alignment: AlignmentType.RIGHT,
          children: [new TextRun({
            font: 'Calibri', color: SECONDARY, size: 17,
            children: ['BriefReady  |  Page ', PageNumber.CURRENT, ' of ', PageNumber.TOTAL_PAGES]
          })]
        })]
      }) },
      children
    }]
  });
}

export function buildExportDocumentData(result, userOverrides = {}, ledger = [], meta = {}) {
  return buildReportData(result, userOverrides, ledger, meta);
}

export function exportBriefAsMarkdown(result, userOverrides = {}, ledger = [], meta = {}) {
  const data = buildReportData(result, userOverrides, ledger, meta);
  const markdown = reportToMarkdown(data);
  downloadBlob(
    new Blob([markdown], { type: 'text/markdown;charset=utf-8' }),
    `${safeReportFilename(data.reportTitle)}.md`
  );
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

export async function exportBriefAsPdf(result, userOverrides = {}, ledger = [], meta = {}) {
  const data = buildReportData(result, userOverrides, ledger, meta);
  const doc = await buildPdf(data);
  doc.save(`${safeReportFilename(data.reportTitle)}.pdf`);
  return data;
}

export async function exportBriefAsDocx(result, userOverrides = {}, ledger = [], meta = {}) {
  const data = buildReportData(result, userOverrides, ledger, meta);
  const doc = await buildDocx(data);
  const { Packer } = await import('docx');
  const blob = await Packer.toBlob(doc);
  downloadBlob(blob, `${safeReportFilename(data.reportTitle)}.docx`);
  return data;
}
