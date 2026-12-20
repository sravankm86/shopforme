import { NextResponse } from 'next/server';

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: 'shopforme-web',
    configured: {
      database: Boolean(process.env.DATABASE_URL),
      auth: Boolean(process.env.AUTH_SECRET && process.env.AUTH_GOOGLE_ID),
      r2: Boolean(process.env.R2_ACCOUNT_ID && process.env.R2_ACCESS_KEY_ID),
      gemini: Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY),
      workerEventKey: Boolean(process.env.INNGEST_EVENT_KEY),
      workerSigningKey: Boolean(process.env.INNGEST_SIGNING_KEY),
    },
  });
}
