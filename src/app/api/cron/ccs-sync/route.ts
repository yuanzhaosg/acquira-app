import { NextRequest, NextResponse } from 'next/server'
import { createHash } from 'crypto'
import { inflateRawSync } from 'zlib'
import { supabaseAdmin } from '@/lib/apiAuth'
import { isCronRequest } from '@/lib/cronAuth'
import {
  CCS_BASE, CCS_INDEX_PATH, checkAgainstPrevious, findDataTablesUrl, findLatestReport,
  findXlsxUrl, parseCcsWorkbook,
} from '@/lib/ccsQuarterly'

export const maxDuration = 60

const UA = { 'User-Agent': 'Acquira/1.0 (acquira-app.vercel.app; CCS quarterly sync)' }

async function getText(url: string): Promise<string> {
  const res = await fetch(url, { headers: UA, cache: 'no-store' })
  if (!res.ok) throw new Error(`fetch ${res.status} ${url}`)
  return res.text()
}

// Weekly: load the newest Child Care Subsidy data report if it is not already live.
export async function GET(req: NextRequest) {
  if (!isCronRequest(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const latest = findLatestReport(await getText(`${CCS_BASE}${CCS_INDEX_PATH}`))
  if (!latest) return NextResponse.json({ error: 'No report found on index page' }, { status: 502 })

  const { data: existing } = await supabaseAdmin
    .from('ccs_releases').select('status').eq('quarter_end', latest.quarterEnd).maybeSingle()
  if (existing?.status === 'live') {
    return NextResponse.json({ status: 'up_to_date', quarter: latest.label })
  }

  let xlsxUrl = ''
  let sha = ''
  try {
    const tablesUrl = findDataTablesUrl(await getText(latest.reportUrl))
    if (!tablesUrl) throw new Error('data tables link not found on report page')
    xlsxUrl = findXlsxUrl(await getText(tablesUrl)) ?? ''
    if (!xlsxUrl) throw new Error('xlsx link not found on data tables page')

    const res = await fetch(xlsxUrl, { headers: UA, cache: 'no-store' })
    if (!res.ok) throw new Error(`xlsx fetch ${res.status}`)
    const buf = new Uint8Array(await res.arrayBuffer())
    sha = createHash('sha256').update(buf).digest('hex')

    const parsed = await parseCcsWorkbook(buf, d => new Uint8Array(inflateRawSync(d)))

    const { data: prev } = await supabaseAdmin
      .from('ccs_releases').select('children_0_5_total').eq('status', 'live')
      .order('quarter_end', { ascending: false }).limit(1).maybeSingle()
    const drift = checkAgainstPrevious(parsed.sa3, prev?.children_0_5_total ?? null)
    if (drift) throw new Error(drift)

    const total = parsed.sa3.reduce((s, r) => s + (r.children_0_5 ?? 0), 0)
    // Write rows first under a failed marker, then flip to live only once all rows are in.
    const base = {
      quarter_end: latest.quarterEnd, quarter_label: latest.label, report_url: latest.reportUrl,
      xlsx_url: xlsxUrl, file_sha256: sha, sa3_rows: parsed.sa3.length, children_0_5_total: total,
    }
    const up1 = await supabaseAdmin.from('ccs_releases')
      .upsert({ ...base, status: 'failed', error: 'loading', retrieved_at: new Date().toISOString() })
    if (up1.error) throw new Error(up1.error.message)
    const rows = parsed.sa3.map(r => ({ quarter_end: latest.quarterEnd, ...r }))
    const up2 = await supabaseAdmin.from('ccs_sa3_quarterly').upsert(rows)
    if (up2.error) throw new Error(up2.error.message)
    const up3 = await supabaseAdmin.from('ccs_releases')
      .update({ status: 'live', error: null }).eq('quarter_end', latest.quarterEnd)
    if (up3.error) throw new Error(up3.error.message)

    return NextResponse.json({ status: 'loaded', quarter: latest.label, sa3_rows: rows.length, children_0_5_total: total })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('ccs-sync failed:', { quarter: latest.label, message })
    await supabaseAdmin.from('ccs_releases').upsert({
      quarter_end: latest.quarterEnd, quarter_label: latest.label, report_url: latest.reportUrl,
      xlsx_url: xlsxUrl || 'unknown', file_sha256: sha || 'unknown', sa3_rows: 0,
      status: 'failed', error: message.slice(0, 500), retrieved_at: new Date().toISOString(),
    })
    // Previous live quarter stays in use.
    return NextResponse.json({ status: 'failed', quarter: latest.label, error: message }, { status: 500 })
  }
}
