import { NextRequest } from 'next/server'

// Vercel Cron sends "Authorization: Bearer $CRON_SECRET" when CRON_SECRET is set.
// Without a secret, only accept Vercel's cron user agent (jobs here are idempotent).
export function isCronRequest(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET
  if (secret) return req.headers.get('authorization') === `Bearer ${secret}`
  return (req.headers.get('user-agent') ?? '').startsWith('vercel-cron/')
}
