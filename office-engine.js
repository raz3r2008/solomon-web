
const {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel
} = require('docx');

const ExcelJS = require('exceljs');
const pptxgen = require('pptxgenjs');
const { PDFDocument, StandardFonts } = require('pdf-lib');
const { PDFParse } = require('pdf-parse');

const MAX_TEXT_LENGTH = 100000;
const MAX_ROWS = 10000;
const MAX_SLIDES = 100;

function cleanText(value, max = MAX_TEXT_LENGTH) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, max);
}

function validateTitle(value, fallback) {
  return cleanText(value, 150) || fallback;
}

// ============================================
// WORD DOCUMENT
// ============================================

async function createWord(payload = {}) {
  const title = validateTitle(payload.title, 'Solomon Document');
  const paragraphs = Array.isArray(payload.paragraphs)
    ? payload.paragraphs.slice(0, 1000)
    : [];

  const children = [
    new Paragraph({
      text: title,
      heading: HeadingLevel.TITLE
    })
  ];

  for (const item of paragraphs) {
    if (typeof item === 'string') {
      children.push(new Paragraph({
        children: [new TextRun(cleanText(item))]
      }));
      continue;
    }

    if (!item || typeof item !== 'object') continue;

    const text = cleanText(item.text);

    if (!text) continue;

    if (item.heading === 1) {
      children.push(new Paragraph({
        text,
        heading: HeadingLevel.HEADING_1
      }));
    } else if (item.heading === 2) {
      children.push(new Paragraph({
        text,
        heading: HeadingLevel.HEADING_2
      }));
    } else {
      children.push(new Paragraph({
        children: [
          new TextRun({
            text,
            bold: Boolean(item.bold),
            italics: Boolean(item.italic)
          })
        ]
      }));
    }
  }

  const document = new Document({
    sections: [{
      properties: {},
      children
    }]
  });

  return Packer.toBuffer(document);
}

// ============================================
// EXCEL WORKBOOK
// ============================================

async function createExcel(payload = {}) {
  const workbook = new ExcelJS.Workbook();

  workbook.creator = 'Solomon AI';
  workbook.created = new Date();
  workbook.modified = new Date();

  const sheets = Array.isArray(payload.sheets) && payload.sheets.length
    ? payload.sheets.slice(0, 30)
    : [{
        name: 'Sheet1',
        columns: [{ header: 'Column 1', key: 'column1', width: 25 }],
        rows: []
      }];

  let totalRows = 0;

  for (const sheetData of sheets) {
    const name = cleanText(sheetData.name, 31) || `Sheet${workbook.worksheets.length + 1}`;
    const sheet = workbook.addWorksheet(name);

    const columns = Array.isArray(sheetData.columns)
      ? sheetData.columns.slice(0, 100)
      : [];

    if (columns.length) {
      sheet.columns = columns.map((column, index) => ({
        header: cleanText(column.header, 100) || `Column ${index + 1}`,
        key: cleanText(column.key, 100) || `column${index + 1}`,
        width: Math.min(Math.max(Number(column.width) || 18, 8), 60)
      }));
    }

    const rows = Array.isArray(sheetData.rows)
      ? sheetData.rows.slice(0, MAX_ROWS - totalRows)
      : [];

    totalRows += rows.length;

    for (const row of rows) {
      if (Array.isArray(row)) {
        sheet.addRow(row.slice(0, 100));
      } else if (row && typeof row === 'object') {
        sheet.addRow(row);
      }
    }

    if (sheet.rowCount > 0) {
      sheet.getRow(1).font = { bold: true };
      sheet.views = [{ state: 'frozen', ySplit: 1 }];
    }

    sheet.columns.forEach(column => {
      column.width = Math.min(Math.max(column.width || 18, 8), 60);
    });
  }

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

// ============================================
// POWERPOINT PRESENTATION
// ============================================

async function createPowerPoint(payload = {}) {
  const pptx = new pptxgen();

  pptx.layout = 'LAYOUT_WIDE';
  pptx.author = 'Solomon AI';
  pptx.subject = 'Presentation created with Solomon AI';
  pptx.title = validateTitle(payload.title, 'Solomon Presentation');
  pptx.company = 'Solomon AI';

  const slides = Array.isArray(payload.slides)
    ? payload.slides.slice(0, MAX_SLIDES)
    : [];

  if (!slides.length) {
    slides.push({
      title: pptx.title,
      body: 'Created with Solomon AI.'
    });
  }

  for (const item of slides) {
    const slide = pptx.addSlide();

    const heading = cleanText(item?.title, 300);
    const body = cleanText(item?.body, 5000);

    slide.background = { color: 'FFFFFF' };

    if (heading) {
      slide.addText(heading, {
        x: 0.6,
        y: 0.45,
        w: 12.1,
        h: 0.8,
        fontFace: 'Arial',
        fontSize: 28,
        bold: true,
        color: '17365D',
        margin: 0.05
      });
    }

    if (body) {
      slide.addText(body, {
        x: 0.8,
        y: 1.55,
        w: 11.7,
        h: 5.0,
        fontFace: 'Arial',
        fontSize: 19,
        color: '333333',
        breakLine: false,
        valign: 'top',
        margin: 0.08,
        paraSpaceAfterPt: 12,
        fit: 'shrink'
      });
    }

    slide.addText('Solomon AI', {
      x: 10.9,
      y: 7.05,
      w: 1.7,
      h: 0.2,
      fontFace: 'Arial',
      fontSize: 9,
      color: '888888',
      align: 'right'
    });
  }

  return pptx.write({ outputType: 'nodebuffer' });
}

// ============================================
// PDF DOCUMENT
// ============================================

async function createPdf(payload = {}) {
  const pdf = await PDFDocument.create();

  pdf.setTitle(validateTitle(payload.title, 'Solomon PDF'));
  pdf.setAuthor('Solomon AI');
  pdf.setCreator('Solomon AI');

  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdf.embedFont(StandardFonts.HelveticaBold);

  const title = validateTitle(payload.title, 'Solomon Document');
  const content = cleanText(payload.content);

  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const margin = 55;
  const fontSize = 11;
  const lineHeight = 16;
  const maxWidth = pageWidth - margin * 2;

  function wrapText(text, maxChars = 95) {
    const lines = [];

    for (const paragraph of text.split(/\r?\n/)) {
      if (!paragraph.trim()) {
        lines.push('');
        continue;
      }

      let current = '';

      for (const word of paragraph.split(/\s+/)) {
        const candidate = current ? `${current} ${word}` : word;

        if (candidate.length > maxChars && current) {
          lines.push(current);
          current = word;
        } else {
          current = candidate;
        }
      }

      if (current) lines.push(current);
    }

    return lines;
  }

  const lines = wrapText(content);
  let page = pdf.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;

  page.drawText(title, {
    x: margin,
    y,
    size: 20,
    font: boldFont,
    maxWidth
  });

  y -= 38;

  for (const line of lines) {
    if (y < margin) {
      page = pdf.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin;
    }

    if (line) {
      page.drawText(line, {
        x: margin,
        y,
        size: fontSize,
        font,
        maxWidth
      });
    }

    y -= lineHeight;
  }

  return Buffer.from(await pdf.save());
}

// ============================================
// MERGE EXISTING PDF FILES
// ============================================

async function mergePdfFiles(filePaths = []) {
  if (!Array.isArray(filePaths) || filePaths.length < 2) {
    throw new Error('Pumili ng hindi bababa sa dalawang PDF files.');
  }

  if (filePaths.length > 20) {
    throw new Error('Maximum na 20 PDF files lang ang puwedeng pagsamahin.');
  }

  const merged = await PDFDocument.create();

  for (const filePath of filePaths) {
    const buffer = await require('node:fs/promises').readFile(filePath);

    if (buffer.length > 30 * 1024 * 1024) {
      throw new Error('May PDF file na lumampas sa 30 MB.');
    }

    const source = await PDFDocument.load(buffer);
    const pages = await merged.copyPages(source, source.getPageIndices());

    for (const page of pages) {
      merged.addPage(page);
    }
  }

  return Buffer.from(await merged.save());
}

// ============================================
// READ PDF TEXT
// ============================================

async function readPdf(filePath) {
  const buffer = await require('node:fs/promises').readFile(filePath);

  if (!buffer.length || buffer.length > 30 * 1024 * 1024) {
    throw new Error('Invalid PDF o lumampas sa 30 MB ang file.');
  }

  const parser = new PDFParse({ data: buffer });

  try {
    const result = await parser.getText();

    return {
      text: cleanText(result.text, 30000),
      pages: result.total || 0
    };
  } finally {
    await parser.destroy();
  }
}

module.exports = {
  createWord,
  createExcel,
  createPowerPoint,
  createPdf,
  mergePdfFiles,
  readPdf
};
