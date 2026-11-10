import fs from 'fs';
import path from 'path';
import { getDocumentProxy, extractText } from 'unpdf';

import { UPLOADS_DIR } from './paths.js';

export class PdfService {
  static ensureUploadsDir() {
    if (!fs.existsSync(UPLOADS_DIR)) {
      fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    }
  }

  static getFilePath(filename) {
    // Stored filenames are flat; refuse anything that could escape the uploads directory
    if (typeof filename !== 'string' || !filename || filename !== path.basename(filename) || filename.startsWith('.')) {
      throw new Error('Invalid stored document filename');
    }
    return path.join(UPLOADS_DIR, filename);
  }

  /**
   * Parse PDF buffer to extract page count, info and text
   */
  /** True when the buffer starts with the PDF magic bytes (allowing a little leading junk, as readers do). */
  static looksLikePdf(buffer) {
    if (!Buffer.isBuffer(buffer) || buffer.length < 8) return false;
    return buffer.subarray(0, 1024).includes(Buffer.from('%PDF-'));
  }

  /**
   * Parse a PDF buffer to extract page count, info and text.
   */
  static async inspectPdf(buffer) {
    try {
      const pdf = await getDocumentProxy(new Uint8Array(buffer));
      const { totalPages, text } = await extractText(pdf, { mergePages: true });
      let info = {};
      try { info = (await pdf.getMetadata())?.info || {}; } catch { /* optional */ }
      try { await pdf.cleanup?.(); } catch { /* ignore */ }
      return {
        numPages: totalPages || 1,
        text: text || '',
        info,
        version: info.PDFFormatVersion || '1.4'
      };
    } catch (err) {
      console.warn('PDF inspection failed, falling back to a basic page count:', err.message);
      const str = buffer.toString('binary');
      const matches = str.match(/\/Type\s*\/Page\b/g);
      return {
        numPages: matches ? matches.length : 1,
        text: '',
        info: {},
        version: '1.4'
      };
    }
  }

  /**
   * Generates a fully compliant, self-contained multi-page PDF buffer without external dependencies.
   */
  static createDocumentPdf({ title, subtitle, author, pages }) {
    // Basic PDF 1.4 generator in pure JavaScript
    const objects = [];
    let objCount = 0;

    function addObj(content) {
      objCount++;
      objects.push({ id: objCount, content });
      return objCount;
    }

    // 1: Catalog
    // 2: Pages container
    // 3: Font Helvetica
    // 4: Font Helvetica-Bold
    const catalogId = 1;
    const pagesId = 2;
    const fontNormalId = 3;
    const fontBoldId = 4;

    const pageObjectIds = [];

    // Pre-reserve standard objects
    objects.push({ id: catalogId, content: `<< /Type /Catalog /Pages ${pagesId} 0 R >>` });
    objCount = 2; // placeholder for pages

    const fontNormal = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>`;
    const fontBold = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>`;
    objects.push({ id: fontNormalId, content: fontNormal });
    objects.push({ id: fontBoldId, content: fontBold });
    objCount = 4;

    for (let pIdx = 0; pIdx < pages.length; pIdx++) {
      const pageData = pages[pIdx];
      const streamLines = [];

      // Background header bar
      streamLines.push(`0.05 0.08 0.15 rg 0 740 595 102 re f`); // Dark top banner
      streamLines.push(`0.38 0.40 0.94 rg 0 736 595 4 re f`);   // Indigo accent stripe

      // Header Text
      streamLines.push(`BT`);
      streamLines.push(`/F2 18 Tf 1 1 1 rg 40 780 Td (${escapePdfText(title)}) Tj`);
      streamLines.push(`/F1 10 Tf 0.7 0.75 0.9 rg 40 755 Td (${escapePdfText(subtitle || 'SuperShelf Confidential Whitepaper')} | Page ${pIdx + 1} of ${pages.length}) Tj`);
      streamLines.push(`ET`);

      // Page Title
      streamLines.push(`BT`);
      streamLines.push(`/F2 16 Tf 0.1 0.12 0.2 rg 40 690 Td (${escapePdfText(pageData.heading)}) Tj`);
      streamLines.push(`ET`);

      // Page Body Lines
      let y = 650;
      for (const line of pageData.body) {
        if (line.startsWith('## ')) {
          y -= 12;
          streamLines.push(`BT`);
          streamLines.push(`/F2 12 Tf 0.2 0.25 0.45 rg 40 ${y} Td (${escapePdfText(line.replace('## ', ''))}) Tj`);
          streamLines.push(`ET`);
          y -= 18;
        } else if (line.startsWith('* ')) {
          streamLines.push(`0.38 0.40 0.94 rg 45 ${y + 3} 4 4 re f`); // bullet dot
          streamLines.push(`BT`);
          streamLines.push(`/F1 10 Tf 0.25 0.28 0.35 rg 58 ${y} Td (${escapePdfText(line.replace('* ', ''))}) Tj`);
          streamLines.push(`ET`);
          y -= 16;
        } else {
          streamLines.push(`BT`);
          streamLines.push(`/F1 10 Tf 0.2 0.2 0.25 rg 40 ${y} Td (${escapePdfText(line)}) Tj`);
          streamLines.push(`ET`);
          y -= 15;
        }
      }

      // Footer
      streamLines.push(`0.85 0.88 0.92 rg 40 40 515 1 re f`); // divider
      streamLines.push(`BT`);
      streamLines.push(`/F1 8 Tf 0.5 0.55 0.6 rg 40 26 Td (Protected by SuperShelf Document Cloud -- Unauthorized distribution strictly prohibited) Tj`);
      streamLines.push(`/F1 8 Tf 0.5 0.55 0.6 rg 490 26 Td (Page ${pIdx + 1} of ${pages.length}) Tj`);
      streamLines.push(`ET`);

      const contentStream = streamLines.join('\n');
      const contentId = addObj(`<< /Length ${Buffer.byteLength(contentStream, 'utf-8')} >>\nstream\n${contentStream}\nendstream`);

      const pageId = addObj(`<<
  /Type /Page
  /Parent ${pagesId} 0 R
  /MediaBox [0 0 595 842]
  /Resources <<
    /Font <<
      /F1 ${fontNormalId} 0 R
      /F2 ${fontBoldId} 0 R
    >>
  >>
  /Contents ${contentId} 0 R
>>`);
      pageObjectIds.push(pageId);
    }

    // Now insert the Pages container at id=2
    const pagesObjContent = `<<
  /Type /Pages
  /Kids [${pageObjectIds.map(id => `${id} 0 R`).join(' ')}]
  /Count ${pageObjectIds.length}
>>`;
    const pagesObjIdx = objects.findIndex(o => o.id === pagesId);
    if (pagesObjIdx >= 0) {
      objects[pagesObjIdx].content = pagesObjContent;
    } else {
      objects.splice(1, 0, { id: pagesId, content: pagesObjContent });
    }

    // Sort objects by ID
    objects.sort((a, b) => a.id - b.id);

    // Assemble PDF file
    let pdfStr = `%PDF-1.4\n%\xE2\xE3\xCF\xD3\n`;
    const xrefOffsets = [0];

    for (const obj of objects) {
      xrefOffsets[obj.id] = Buffer.byteLength(pdfStr, 'utf-8');
      pdfStr += `${obj.id} 0 obj\n${obj.content}\nendobj\n`;
    }

    const startXref = Buffer.byteLength(pdfStr, 'utf-8');
    pdfStr += `xref\n0 ${objects.length + 1}\n`;
    pdfStr += `0000000000 65535 f \n`;
    for (let i = 1; i <= objects.length; i++) {
      const offset = (xrefOffsets[i] || 0).toString().padStart(10, '0');
      pdfStr += `${offset} 00000 n \n`;
    }

    pdfStr += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${startXref}\n%%EOF\n`;

    return Buffer.from(pdfStr, 'binary');
  }
}

function escapePdfText(text) {
  if (!text) return '';
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

