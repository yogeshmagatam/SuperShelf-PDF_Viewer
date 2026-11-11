import { and, eq, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { aiUsage } from '../db/schema.js';

export const today = () => new Date().toISOString().slice(0, 10);

export async function getUsage(orgId, day = today()) {
  const [row] = await db
    .select()
    .from(aiUsage)
    .where(and(eq(aiUsage.orgId, orgId), eq(aiUsage.day, day)));
  return row || { orgId, day, questions: 0, inputTokens: 0, outputTokens: 0 };
}

/** Atomically adds to today's counters. */
export async function addUsage(orgId, { questions = 0, inputTokens = 0, outputTokens = 0 }) {
  await db
    .insert(aiUsage)
    .values({ orgId, day: today(), questions, inputTokens, outputTokens })
    .onConflictDoUpdate({
      target: [aiUsage.orgId, aiUsage.day],
      set: {
        questions: sql`${aiUsage.questions} + ${questions}`,
        inputTokens: sql`${aiUsage.inputTokens} + ${inputTokens}`,
        outputTokens: sql`${aiUsage.outputTokens} + ${outputTokens}`
      }
    });
}
