import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin, getUserId, getAccessibleDeal } from '@/lib/apiAuth'
import { markStaleRunningRunsFailed } from '@/lib/dealOps'

function bodyRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

function minuteValue(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : 60
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const userId = await getUserId(req)
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const { id } = await params
    const { data: deal, error: dealError } = await getAccessibleDeal(id, userId)
    if (dealError) return NextResponse.json({ error: dealError.message }, { status: 500 })
    if (!deal) return NextResponse.json({ error: 'Deal not found' }, { status: 404 })
    const body = bodyRecord(await req.json().catch(() => ({})))
    const dryRun = body.dry_run !== false || body.confirm !== true
    const result = await markStaleRunningRunsFailed(supabaseAdmin, {
      dealId: id,
      olderThanMinutes: minuteValue(body.older_than_minutes),
      dryRun,
    })
    return NextResponse.json({ ...result, mutated: !dryRun })
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Failed to mark stale runs failed'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
