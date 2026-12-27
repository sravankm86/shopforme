import { NextRequest, NextResponse } from 'next/server';
import { originOf, resourceMetadata } from '@/lib/mcp/oauth';

export async function GET(req: NextRequest) { return NextResponse.json(resourceMetadata(originOf(req))); }
