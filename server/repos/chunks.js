import { asc, eq, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { documentChunks } from '../db/schema.js';

/** Replaces all chunks of a document. */
export async function replaceChunks(doc, chunks) {
  await db.delete(documentChunks).where(eq(documentChunks.documentId, doc.id));
  for (let i = 0; i < chunks.length; i += 500) {
    await db
      .insert(documentChunks)
      .values(chunks.slice(i, i + 500).map(c => ({ orgId: doc.orgId, documentId: doc.id, ...c })));
  }
  return chunks.length;
}

/** Distinct words (3+ letters/digits) of a question, for an OR-style full-text query. */
export function queryTerms(question) {
  const words =
    String(question || '')
      .toLowerCase()
      .match(/[a-z0-9]{3,}/g) || [];
  return [...new Set(words)].slice(0, 12);
}

/** Chunks ranked by full-text relevance to the question (best first). */
export async function searchChunks(documentId, question, limit = 8) {
  const terms = queryTerms(question);
  if (!terms.length) return [];
  const result = await db.execute(sql`
    SELECT page, idx, content, ts_rank(tsv, q) AS rank
    FROM document_chunks, to_tsquery('english', ${terms.join(' | ')}) AS q
    WHERE document_id = ${documentId} AND tsv @@ q
    ORDER BY rank DESC, page, idx
    LIMIT ${limit}`);
  return result.rows.map(r => ({ page: r.page, idx: r.idx, content: r.content, rank: Number(r.rank) }));
}

/** The first chunk of up to `count` pages spread evenly through the document (for overviews). */
export async function sampleChunks(documentId, count = 6) {
  const rows = await db
    .select({ page: documentChunks.page, idx: documentChunks.idx, content: documentChunks.content })
    .from(documentChunks)
    .where(eq(documentChunks.documentId, documentId))
    .orderBy(asc(documentChunks.page), asc(documentChunks.idx));
  const firstPerPage = [];
  const seen = new Set();
  for (const r of rows) {
    if (!seen.has(r.page)) {
      seen.add(r.page);
      firstPerPage.push(r);
    }
  }
  if (firstPerPage.length <= count) return firstPerPage;
  const step = firstPerPage.length / count;
  return Array.from({ length: count }, (_, i) => firstPerPage[Math.floor(i * step)]);
}

export async function countChunks(documentId) {
  const [row] = await db
    .select({ n: sql`count(*)::int` })
    .from(documentChunks)
    .where(eq(documentChunks.documentId, documentId));
  return row.n;
}
