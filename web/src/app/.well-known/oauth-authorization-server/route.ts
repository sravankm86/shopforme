import { NextRequest, NextResponse } from 'next/server';
import { authServerMetadata, originOf } from '@/lib/mcp/oauth';

export async function GET(req: NextRequest) { return NextResponse.json(authServerMetadata(originOf(req))); }
