const TARGET_CHARS = 900;
const MAX_CHUNKS_PER_PAGE = 40;

/** Splits one page of text into chunks of roughly TARGET_CHARS, on paragraph then sentence boundaries. */
export function chunkPage(text, target = TARGET_CHARS) {
  const clean = String(text || '')
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim();
  if (!clean) return [];

  const paragraphs = clean
    .split(/\n{2,}|\n(?=[A-Z0-9•*#-])/)
    .map(p => p.replace(/\n/g, ' ').trim())
    .filter(Boolean);
  const pieces = [];
  for (const p of paragraphs) {
    if (p.length <= target) {
      pieces.push(p);
      continue;
    }
    // Long paragraph: split into sentences, then hard-split anything still too long.
    for (const s of p.match(/[^.!?]+[.!?]*\s*/g) || [p]) {
      let rest = s.trim();
      while (rest.length > target) {
        pieces.push(rest.slice(0, target));
        rest = rest.slice(target);
      }
      if (rest) pieces.push(rest);
    }
  }

  // Merge small neighbours so chunks carry enough context to be searchable.
  const chunks = [];
  let current = '';
  for (const piece of pieces) {
    if (current && current.length + piece.length + 1 > target) {
      chunks.push(current);
      current = piece;
    } else {
      current = current ? `${current} ${piece}` : piece;
    }
  }
  if (current) chunks.push(current);
  return chunks.slice(0, MAX_CHUNKS_PER_PAGE);
}

/** @param {string[]} pages text of each page (index 0 = page 1) */
export function chunkPages(pages) {
  const out = [];
  pages.forEach((text, i) => {
    chunkPage(text).forEach((content, idx) => out.push({ page: i + 1, idx, content }));
  });
  return out;
}
