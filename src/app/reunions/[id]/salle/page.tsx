export const dynamic = 'force-dynamic'
import { notFound } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase-server'
import SalleClient from './SalleClient'

export default async function SallePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()
  const { data: r } = await createAdminClient().from('reunions').select('id, titre').eq('id', id).maybeSingle()
  if (!r) notFound()
  // L'accès réel (invité, horaire, quota) est vérifié par /api/reunions/[id]/jeton.
  return <SalleClient id={r.id} titre={r.titre} />
}
