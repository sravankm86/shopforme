import { google } from '@ai-sdk/google';
import { generateObject } from 'ai';
import { z } from 'zod';
import { inngest } from './client';
import { withTenantContext } from '@/db';
import { activityLog } from '@/db/schema';
import { eq } from 'drizzle-orm';

/**
 * Provider-agnostic model selector.
 * Defaults to Google Gemini (1 API key for Flash intake, Pro styling, Search, Nano Banana try-on).
 * Swap any tier to OpenAI, Grok, or Meta Muse by changing one line here.
 */
export function getModel(tier: 'intake' | 'style') {
  const name =
    tier === 'intake'
      ? process.env.GEMINI_INTAKE_MODEL || 'gemini-3.1-flash-lite'
      : process.env.GEMINI_STYLE_MODEL || 'gemini-3.1-pro';
  return google(name);
}

const EasyIntakeSchema = z.object({
  brandName: z.string().default(''),
  name: z.string(),
  category: z.enum([
    'Shirts', 'Sweaters', 'Pants', 'Shorts', 'Outerwear',
    'One-pieces', 'Sets', 'Shoes', 'Accessories',
  ]),
  layer: z.enum(['Base', 'Shoes', 'Dress Jacket', 'Warm', 'Insulation']),
  color: z.string().default(''),
  sizeLabel: z.string().default(''),
  priceCents: z.number().int().nonnegative().nullable().default(null),
  currency: z.string().length(3).default('USD'),
  needsClarification: z.string().nullable().default(null),
});

/**
 * Phase 1 durable workflow skeleton: Easy Add from Link/Text (Jobs 9 & 11).
 * Runs durably outside Vercel's HTTP request timeout and logs exact tokens to activity_log.
 */
export const easyIntakeJob = inngest.createFunction(
  { id: 'easy-intake-item', retries: 2 },
  { event: 'wardrobe/item.intake' },
  async ({ event, step }) => {
    const { runId, householdId, userId, rawInput, stage } = event.data as {
      runId: string;
      householdId: string;
      userId: string;
      rawInput: string;
      stage: 'owned' | 'watchlist';
    };

    const parsed = await step.run('parse-item-with-gemini', async () => {
      const result = await generateObject({
        model: getModel('intake'),
        schema: EasyIntakeSchema,
        system:
          'Extract exact garment facts from the provided product note or URL snippet. ' +
          'Never invent unconfirmed colorway, size, or weather mode; leave unknown strings empty.',
        prompt: `Stage: ${stage}\nInput: ${rawInput}`,
      });
      return {
        object: result.object,
        inputTokens: result.usage.promptTokens,
        outputTokens: result.usage.completionTokens,
      };
    });

    await step.run('record-agent-run', async () => {
      await withTenantContext(householdId, userId, async (tx) => {
        await tx
          .update(activityLog)
          .set({
            status: 'succeeded',
            payload: { parsed: parsed.object, stage },
            inputTokens: parsed.inputTokens,
            outputTokens: parsed.outputTokens,
            finishedAt: new Date(),
          })
          .where(eq(activityLog.id, runId));
      });
    });

    return parsed.object;
  },
);

export const functions = [easyIntakeJob];
