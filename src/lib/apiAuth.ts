import { NextRequest } from 'next/server'
import { createClient } from '@supabase/supabase-js'

// Shared server-side Supabase clients and access checks for API routes.
// Previously copied into each deal route; behaviour is unchanged.

export const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_KEY!
)

const supabaseAuth = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

export async function getUserId(req: NextRequest): Promise<string | null> {
  const authHeader = req.headers.get('authorization')
  if (!authHeader?.startsWith('Bearer ')) return null
  const token = authHeader.replace('Bearer ', '')
  const { data } = await supabaseAuth.auth.getUser(token)
  return data.user?.id ?? null
}

type DealColumns = 'id' | 'id, workflow' | 'id, current_run_id'

export interface AccessibleDeal {
  id: string
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  workflow?: any
  current_run_id?: string | null
}

// Returns the deal only if the user owns it or shares an org with its owner.
export async function getAccessibleDeal(
  id: string,
  userId: string,
  columns: DealColumns = 'id'
): Promise<{ data: AccessibleDeal | null; error: { message: string } | null }> {
  const { data: profile } = await supabaseAdmin
    .from('profiles')
    .select('org_id')
    .eq('id', userId)
    .maybeSingle()

  let query = supabaseAdmin
    .from('deals')
    .select(columns as string)
    .eq('id', id)

  if (profile?.org_id) {
    query = query.or(`user_id.eq.${userId},org_id.eq.${profile.org_id}`)
  } else {
    query = query.eq('user_id', userId)
  }

  const { data, error } = await query.maybeSingle()
  return { data: data as unknown as AccessibleDeal | null, error }
}
