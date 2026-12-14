/**
 * Client-side report export pipeline (PDF, DOCX, Markdown).
 *
 * Exports are generated entirely in the browser so they work offline and never
 * leak the raw request to a server. The document is a formal, black-and-white
 * project report: a header block on the first page, descriptive prose in seven
 * sections, and no reliance on colour or dense tables.
 */

import { buildReportData, reportToMarkdown, safeReportFilename } from './reportContent.js';

const PAGE = {
  width: 595.28,
  height: 841.89,
  margin: 56,
  bottom: 62
};

/**
 * jsPDF's built-in Times font only supports WinAnsi characters. Replace
 * anything outside that range (for example the rupee sign) so the text is not
 * rendered as corrupted, spaced-out glyphs.
 */
function pdfSafe(value) {
  return String(value ?? '')
    .replace(/\u20b9/g, 'INR ')
    .replace(/[\u2010-\u2015]/g, '-')
    .replace(/[\u2018\u2019\u201a\u201b]/g, "'")
    .replace(/[\u201c\u201d\u201e\u201f]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/[\u2022\u25cf]/g, '-')
    .replace(/\u00a0/g, ' ')
    .replace(/[^\x09\x0a\x0d\x20-\xff]/g, '');
}

function createCursor(doc) {
  return { doc, y: PAGE.margin };
}

function addPage(ctx) {
  ctx.doc.addPage();
  ctx.y = PAGE.margin;
}

function ensureSpace(ctx, needed) {
  if (ctx.y + needed > PAGE.height - PAGE.bottom) addPage(ctx);
}

function writeBlock(ctx, text, options = {}) {
  const value = String(text ?? '').trim();
  if (!value) return;
  const doc = ctx.doc;
  const size = options.size || 11;
  const style = options.style || 'normal';
  const lineHeight = size * (options.lineHeight || 1.34);
  const contentWidth = PAGE.width - PAGE.margin * 2;
  doc.setFont('times', style);
  doc.setFontSize(size);
  const lines = doc.splitTextToSize(pdfSafe(value), contentWidth);
  ctx.y += options.before || 0;
  lines.forEach((line) => {
    ensureSpace(ctx, lineHeight);
    doc.text(line, PAGE.margin, ctx.y);
    ctx.y += lineHeight;
  });
  ctx.y += options.after ?? 7;
}

function drawRule(ctx, offset = 0, weight = 0.8) {
  const doc = ctx.doc;
  doc.setLineWidth(weight);
  doc.line(PAGE.margin, ctx.y + offset, PAGE.width - PAGE.margin, ctx.y + offset);
}

function drawFirstPageHeader(ctx, data) {
  const doc = ctx.doc;

  doc.setFont('times', 'bold');
  doc.setFontSize(22);
  doc.text('BriefReady', PAGE.margin, 58);

  drawRule(ctx, 0, 0.9);
  ctx.y = 92;

  writeBlock(ctx, data.reportTitle, { size: 17, style: 'bold', after: 12, lineHeight: 1.2 });

  const rows = [
    ['Project', data.title],
    ['Version', data.versionLabel],
    ['Client', data.clientName],
    ['Prepared', data.generatedLabel],
    ['Project type', data.projectTypeLabel],
    ['Domains', data.domainsLabel],
    ['Delivery model', data.deliveryModelLabel],
    ['Method', data.mode]
  ];

  const labelWidth = 92;
  const valueWidth = PAGE.width - PAGE.margin * 2 - labelWidth;
  rows.forEach(([label, value]) => {
    const lines = doc.splitTextToSize(pdfSafe(value), valueWidth);
    doc.setFont('times', 'bold');
    doc.setFontSize(9.5);
    doc.text(`${label}:`, PAGE.margin, ctx.y);
    doc.setFont('times', 'normal');
    lines.forEach((line, index) => {
      doc.text(line, PAGE.margin + labelWidth, ctx.y + index * 12);
    });
    ctx.y += Math.max(12, lines.length * 12);
  });

  ctx.y += 8;
  drawRule(ctx, 0, 0.9);
  ctx.y += 24;
}

function renderSection(ctx, number, section) {
  ensureSpace(ctx, 90);
  writeBlock(ctx, `${number}. ${section.title}`, {
    size: 13.5,
    style: 'bold',
    before: 4,
    after: 8
  });

  section.blocks.forEach((block) => {
    if (block.heading) {
      ensureSpace(ctx, 60);
      writeBlock(ctx, block.heading, {
        size: 11.5,
        style: 'bold',
        before: 3,
        after: 4
      });
    }
    block.paragraphs.forEach((paragraph) => {
      writeBlock(ctx, paragraph, { size: 11, after: 7 });
    });
  });

  ctx.y += 4;
}

export async function buildPdf(data) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  doc.setFont('times', 'normal');
  doc.setTextColor(0, 0, 0);

  const ctx = createCursor(doc);
  drawFirstPageHeader(ctx, data);
  data.sections.forEach((section, index) => renderSection(ctx, index + 1, section));

  const pageCount = doc.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    doc.setTextColor(0, 0, 0);
    doc.setFont('times', 'normal');
    doc.setFontSize(8);
    doc.text(
      pdfSafe(`${data.reportTitle}  |  ${data.clientName}`),
      PAGE.margin,
      PAGE.height - 30
    );
    doc.text(`Page ${page} of ${pageCount}`, PAGE.width - PAGE.margin, PAGE.height - 30, {
      align: 'right'
    });

    if (page > 1) {
      doc.setFont('times', 'italic');
      doc.setFontSize(8.5);
      doc.text(pdfSafe(data.reportTitle), PAGE.margin, 34);
      doc.setLineWidth(0.4);
      doc.line(PAGE.margin, 42, PAGE.width - PAGE.margin, 42);
    }
  }

  return doc;
}

export async function buildDocx(data) {
  const docx = await import('docx');
  const {
    Document,
    Paragraph,
    TextRun,
    HeadingLevel,
    Header,
    Footer,
    PageNumber,
    AlignmentType,
    BorderStyle
  } = docx;

  const body = (text, options = {}) =>
    new Paragraph({
      alignment: options.alignment,
      spacing: { after: options.after ?? 140, line: 300 },
      children: [
        new TextRun({
          text,
          bold: Boolean(options.bold),
          italics: Boolean(options.italics),
          font: 'Times New Roman',
          size: options.size || 22
        })
      ]
    });

  const children = [
    new Paragraph({
      spacing: { after: 40 },
      children: [
        new TextRun({ text: 'BriefReady', bold: true, font: 'Times New Roman', size: 20 })
      ]
    }),
    new Paragraph({
      spacing: { after: 120 },
      children: [
        new TextRun({ text: data.reportTitle, bold: true, font: 'Times New Roman', size: 36 })
      ]
    }),
    body(`Project: ${data.title}`, { bold: true, size: 22, after: 60 }),
    body(`Version: ${data.versionLabel}`, { size: 20, after: 40 }),
    body(`Client: ${data.clientName}`, { size: 20, after: 40 }),
    body(`Prepared: ${data.generatedLabel}`, { size: 20, after: 40 }),
    body(`Project type: ${data.projectTypeLabel}    Domains: ${data.domainsLabel}`, {
      size: 20,
      after: 40
    }),
    body(`Delivery model: ${data.deliveryModelLabel}`, { size: 20, after: 40 }),
    body(`Method: ${data.mode}`, { size: 20, after: 160 }),
    new Paragraph({
      spacing: { after: 260 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 8, color: '000000' } },
      children: [new TextRun({ text: '', font: 'Times New Roman', size: 8 })]
    })
  ];

  data.sections.forEach((section, index) => {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 260, after: 160 },
        children: [
          new TextRun({
            text: `${index + 1}. ${section.title}`,
            bold: true,
            font: 'Times New Roman',
            size: 27
          })
        ]
      })
    );

    section.blocks.forEach((block) => {
      if (block.heading) {
        children.push(
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            spacing: { before: 180, after: 100 },
            children: [
              new TextRun({
                text: block.heading,
                bold: true,
                font: 'Times New Roman',
                size: 23
              })
            ]
          })
        );
      }
      block.paragraphs.forEach((paragraph) => {
        children.push(body(paragraph, { size: 22, after: 140 }));
      });
    });
  });

  const header = new Header({
    children: [
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        children: [
          new TextRun({
            text: `BriefReady  |  ${data.reportTitle}`,
            font: 'Times New Roman',
            size: 16
          })
        ]
      })
    ]
  });

  const footer = new Footer({
    children: [
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        children: [
          new TextRun({
            text: 'Page ',
            font: 'Times New Roman',
            size: 16
          }),
          new TextRun({
            children: [PageNumber.CURRENT],
            font: 'Times New Roman',
            size: 16
          }),
          new TextRun({
            text: ' of ',
            font: 'Times New Roman',
            size: 16
          }),
          new TextRun({
            children: [PageNumber.TOTAL_PAGES],
            font: 'Times New Roman',
            size: 16
          })
        ]
      })
    ]
  });

  return new Document({
    styles: {
      default: {
        document: {
          run: { font: 'Times New Roman', size: 22, color: '000000' }
        }
      }
    },
    sections: [
      {
        properties: {},
        headers: { default: header },
        footers: { default: footer },
        children
      }
    ]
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
