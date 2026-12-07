// Department of Education "Child Care Subsidy data report" (quarterly) — discovery + parsing.
// Public aggregate market evidence only (see PRODUCT_BOUNDARIES.md): realised CCS usage
// and CBDC fee benchmarks by SA3. Not target-level evidence, not licensed capacity.

export const CCS_BASE = 'https://www.education.gov.au'
export const CCS_INDEX_PATH = '/early-childhood/about/data-and-reports/quarterly-reports'

const QUARTER_MONTH: Record<string, number> = { march: 3, june: 6, september: 9, december: 12 }

export interface CcsReportRef {
  label: string          // e.g. "June quarter 2026"
  quarterEnd: string     // ISO date of quarter end, e.g. "2026-06-30"
  reportUrl: string
}

export interface CcsSa3Row {
  sa3_code: string
  sa3_name: string
  children_0_5: number | null
  children_6_plus: number | null
  children_total: number | null
  families: number | null
  services: number | null
  cbdc_service_count: number | null
  cbdc_mean_fee_hr: number | null
  cbdc_fee_growth_pct: number | null
  cbdc_pct_above_cap: number | null
}

export interface CcsParsed {
  sa3: CcsSa3Row[]
  table81Title: string
  table91Title: string
}

// ── Discovery ──────────────────────────────────────────────────────────────────

export function findLatestReport(indexHtml: string): CcsReportRef | null {
  const re = /href="([^"]*child-care-subsidy-data-report-(march|june|september|december)-quarter-(\d{4}))"/g
  let best: CcsReportRef | null = null
  let bestKey = -1
  for (const m of indexHtml.matchAll(re)) {
    const month = QUARTER_MONTH[m[2]]
    const year = Number(m[3])
    const key = year * 100 + month
    if (key > bestKey) {
      bestKey = key
      const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
      best = {
        label: `${m[2][0].toUpperCase()}${m[2].slice(1)} quarter ${year}`,
        quarterEnd: `${year}-${String(month).padStart(2, '0')}-${lastDay}`,
        reportUrl: new URL(m[1], CCS_BASE).toString(),
      }
    }
  }
  return best
}

export function findDataTablesUrl(reportHtml: string): string | null {
  const m = reportHtml.match(/href="([^"]*\/early-childhood\/resources\/[^"]*data-tables)"/)
  return m ? new URL(m[1], CCS_BASE).toString() : null
}

export function findXlsxUrl(dataTablesHtml: string): string | null {
  const m = dataTablesHtml.match(/href="([^"]*\/download\/[^"]*\/document\/xlsx)"/)
  return m ? new URL(m[1], CCS_BASE).toString() : null
}

// ── Minimal XLSX reader (no dependencies) ─────────────────────────────────────

type InflateRaw = (data: Uint8Array) => Promise<Uint8Array> | Uint8Array

function unzip(buf: Uint8Array): Map<string, { method: number; data: Uint8Array }> {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  const files = new Map<string, { method: number; data: Uint8Array }>()
  // Use the central directory so data-descriptor entries are sized correctly.
  let eocd = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) throw new Error('xlsx: end of central directory not found')
  const count = dv.getUint16(eocd + 10, true)
  let p = dv.getUint32(eocd + 16, true)
  const dec = new TextDecoder()
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('xlsx: bad central directory')
    const method = dv.getUint16(p + 10, true)
    const csize = dv.getUint32(p + 20, true)
    const nameLen = dv.getUint16(p + 28, true)
    const extraLen = dv.getUint16(p + 30, true)
    const commentLen = dv.getUint16(p + 32, true)
    const local = dv.getUint32(p + 42, true)
    const name = dec.decode(buf.subarray(p + 46, p + 46 + nameLen))
    const lNameLen = dv.getUint16(local + 26, true)
    const lExtraLen = dv.getUint16(local + 28, true)
    const start = local + 30 + lNameLen + lExtraLen
    files.set(name, { method, data: buf.subarray(start, start + csize) })
    p += 46 + nameLen + extraLen + commentLen
  }
  return files
}

const XML_ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" }
const unescapeXml = (s: string) => s.replace(/&(amp|lt|gt|quot|apos);/g, e => XML_ENTITIES[e])

async function readSheets(buf: Uint8Array, inflateRaw: InflateRaw): Promise<Map<string, string[][]>> {
  const files = unzip(buf)
  const dec = new TextDecoder()
  const text = async (name: string) => {
    const f = files.get(name)
    if (!f) return null
    return dec.decode(f.method === 0 ? f.data : await inflateRaw(f.data))
  }
  const wb = await text('xl/workbook.xml')
  const rels = await text('xl/_rels/workbook.xml.rels')
  if (!wb || !rels) throw new Error('xlsx: workbook not found')
  const shared = (await text('xl/sharedStrings.xml')) ?? ''
  const strings = [...shared.matchAll(/<si>([\s\S]*?)<\/si>/g)]
    .map(si => unescapeXml([...si[1].matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map(t => t[1]).join('')))
  const target = new Map([...rels.matchAll(/Id="([^"]+)"[^>]*Target="([^"]+)"/g)].map(m => [m[1], m[2]]))
  const sheets = new Map<string, string[][]>()
  for (const m of wb.matchAll(/<sheet [^>]*name="([^"]+)"[^>]*r:id="([^"]+)"/g)) {
    const path = target.get(m[2])
    if (!path) continue
    const xml = await text(`xl/${path.replace(/^\/?xl\//, '')}`)
    if (!xml) continue
    const rows: string[][] = []
    for (const r of xml.matchAll(/<row [^>]*>([\s\S]*?)<\/row>/g)) {
      const row: string[] = []
      for (const c of r[1].matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const col = c[1].split('').reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1
        const v = c[3]?.match(/<v>([^<]*)<\/v>/)?.[1] ?? c[3]?.match(/<t[^>]*>([^<]*)<\/t>/)?.[1] ?? ''
        row[col] = /t="s"/.test(c[2]) ? (strings[Number(v)] ?? '') : unescapeXml(v)
      }
      rows.push(Array.from(row, x => x ?? ''))
    }
    sheets.set(unescapeXml(m[1]), rows)
  }
  return sheets
}

// ── Table parsing + validation ─────────────────────────────────────────────────

const num = (s: string | undefined): number | null => {
  if (s == null) return null
  const t = s.trim()
  if (t === '' || t === '.' || t === '-' || t.toLowerCase() === 'np') return null
  const n = Number(t.replace(/,/g, ''))
  return Number.isFinite(n) ? n : null
}
const norm = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase()

function findHeader(rows: string[][], mustInclude: string[]): number {
  return rows.findIndex(r => mustInclude.every(h => r.some(c => norm(c).includes(h))))
}

export async function parseCcsWorkbook(buf: Uint8Array, inflateRaw: InflateRaw): Promise<CcsParsed> {
  const sheets = await readSheets(buf, inflateRaw)
  // Pick sheets by their header row (the Contents sheet also lists table titles).
  const A81 = ['sa3 code', 'sa3 name', '0 to 5', 'families', 'services']
  const A91 = ['sa3 code', 'mean fee']
  const sa3Sheet = [...sheets.values()].find(rows => findHeader(rows, A81) >= 0)
  const feeSheet = [...sheets.values()].find(rows => findHeader(rows, A91) >= 0)
  if (!sa3Sheet) throw new Error('validation: Table 8.1 (children by SA3) header not found')
  if (!feeSheet) throw new Error('validation: Table 9.1 (CBDC fee by SA3) header not found')

  const a = sa3Sheet
  const ah = findHeader(a, A81)
  const H = a[ah].map(norm)
  const ci = (needle: string) => H.findIndex(h => h.includes(needle))
  const iCode = ci('sa3 code'), iName = ci('sa3 name'), i05 = ci('0 to 5'), i6 = ci('6+'),
    iTot = H.findIndex(h => h.includes('children') && h.includes('total')), iFam = ci('families'), iSvc = ci('services')

  const rows = new Map<string, CcsSa3Row>()
  for (const r of a.slice(ah + 1)) {
    const code = (r[iCode] ?? '').trim()
    if (!/^\d{5}$/.test(code)) continue
    rows.set(code, {
      sa3_code: code, sa3_name: (r[iName] ?? '').trim(),
      children_0_5: num(r[i05]), children_6_plus: i6 >= 0 ? num(r[i6]) : null,
      children_total: iTot >= 0 ? num(r[iTot]) : null, families: num(r[iFam]), services: num(r[iSvc]),
      cbdc_service_count: null, cbdc_mean_fee_hr: null, cbdc_fee_growth_pct: null, cbdc_pct_above_cap: null,
    })
  }

  const f = feeSheet
  const fh = findHeader(f, A91)
  const F = f[fh].map(norm)
  const fi = (pred: (h: string) => boolean) => F.findIndex(pred)
  const jCode = fi(h => h.includes('sa3 code')),
    jCount = fi(h => h.includes('service count')),
    jFee = fi(h => h.includes('mean fee') && h.includes('per hour') && !h.includes('growth')),
    jGrowth = fi(h => h.includes('growth')),
    jCap = fi(h => h.includes('%') && h.includes('above'))
  for (const r of f.slice(fh + 1)) {
    const code = (r[jCode] ?? '').trim()
    const row = rows.get(code)
    if (!row) continue
    row.cbdc_service_count = num(r[jCount])
    row.cbdc_mean_fee_hr = num(r[jFee])
    row.cbdc_fee_growth_pct = jGrowth >= 0 ? num(r[jGrowth]) : null
    row.cbdc_pct_above_cap = jCap >= 0 ? num(r[jCap]) : null
  }

  const sa3 = [...rows.values()]
  if (sa3.length < 300) throw new Error(`validation: only ${sa3.length} SA3 rows (expected 300+)`)
  const withKids = sa3.filter(r => r.children_0_5 != null).length
  if (withKids / sa3.length < 0.9) throw new Error('validation: children 0–5 missing for >10% of SA3s')

  return {
    sa3,
    table81Title: a.find(r => /^Table 8\.1/.test(r[0] ?? ''))?.[0] ?? '',
    table91Title: f.find(r => /^Table 9\.1/.test(r[0] ?? ''))?.[0] ?? '',
  }
}

// Quarter-on-quarter sanity check: national children 0–5 should not swing >15%.
export function checkAgainstPrevious(current: CcsSa3Row[], previousTotal0to5: number | null): string | null {
  if (!previousTotal0to5) return null
  const total = current.reduce((s, r) => s + (r.children_0_5 ?? 0), 0)
  const change = Math.abs(total - previousTotal0to5) / previousTotal0to5
  return change > 0.15
    ? `validation: national children 0–5 moved ${(change * 100).toFixed(1)}% vs previous quarter`
    : null
}
