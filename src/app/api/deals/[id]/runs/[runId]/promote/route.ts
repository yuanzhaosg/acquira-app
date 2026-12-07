import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin, getUserId, getAccessibleDeal } from '@/lib/apiAuth'
import { promoteUnderwritingRun } from '@/lib/underwritingRuns'
import type { UnderwritingRun } from '@/types/runs'

function migrationMessage(error: { message?: string } | null) {
  if (!error?.message) return null
  if (/underwriting_runs|current_run_id|relation .* does not exist|schema cache/i.test(error.message)) {
    return 'Underwriting run history is not migrated yet. Apply the underwriting_runs Supabase migration and retry.'
  }
  return error.message
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; runId: string }> },
) {
  try {
    const userId = await getUserId(req)
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { id, runId } = await params
    const { data: deal, error: dealError } = await getAccessibleDeal(id, userId)
    if (dealError) return NextResponse.json({ error: dealError.message }, { status: 500 })
    if (!deal) return NextResponse.json({ error: 'Deal not found' }, { status: 404 })

    const { data: run, error: runError } = await supabaseAdmin
      .from('underwriting_runs')
      .select('*')
      .eq('id', runId)
      .eq('deal_id', id)
      .maybeSingle()

    const runMigrationError = migrationMessage(runError)
    if (runMigrationError) return NextResponse.json({ error: runMigrationError }, { status: 500 })
    if (runError) return NextResponse.json({ error: runError.message }, { status: 500 })
    if (!run) return NextResponse.json({ error: 'Underwriting run not found' }, { status: 404 })
    if (run.status !== 'completed') return NextResponse.json({ error: 'Only completed underwriting runs can be promoted' }, { status: 400 })
    if (!run.extracted || !run.scored || !run.workflow) {
      return NextResponse.json({ error: 'Run is missing extracted, scored, or workflow snapshots' }, { status: 400 })
    }

    const promotedRun = await promoteUnderwritingRun(supabaseAdmin, run as UnderwritingRun)
    return NextResponse.json({
      deal: { id, current_run_id: promotedRun.id },
      run: promotedRun,
    })
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Failed to promote underwriting run'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
