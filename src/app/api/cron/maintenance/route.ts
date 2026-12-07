import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/apiAuth'
import { isCronRequest } from '@/lib/cronAuth'
import { markStaleRunningRunsFailed } from '@/lib/dealOps'

// Daily: fail underwriting runs stuck in running/queued for over 2 hours, across all deals.
// Replaces the manual per-deal POST /api/deals/[id]/ops/mark-stale-runs-failed.
export async function GET(req: NextRequest) {
  if (!isCronRequest(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const result = await markStaleRunningRunsFailed(supabaseAdmin, { olderThanMinutes: 120, dryRun: false })
    return NextResponse.json({ status: 'ok', stale_runs_failed: result.runs.length })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('maintenance cron failed:', message)
    return NextResponse.json({ status: 'failed', error: message }, { status: 500 })
  }
}
