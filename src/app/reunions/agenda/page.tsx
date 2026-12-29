export const dynamic = 'force-dynamic'
import { redirect } from 'next/navigation'
import { createClient, createAdminClient } from '@/lib/supabase-server'
import { APP_URL } from '@/lib/reunions'
import { jetonAgenda } from '@/lib/reunions-jetons'
import AgendaClient, { type ReunionAgenda } from './AgendaClient'

export const metadata = { title: 'Agenda — ABEDMeet' }

export default async function AgendaPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const admin = createAdminClient()

  const depuis = new Date(Date.now() - 120 * 86400000).toISOString()
  const champs = 'id, titre, debut, duree_minutes, annulee, organisateur_id'
  const [{ data: invitations }, { data: organisees }] = await Promise.all([
    admin.from('reunion_participants').select(`reponse, reunion:reunions!inner(${champs})`).eq('profile_id', user.id).gte('reunion.debut', depuis),
    admin.from('reunions').select(champs).eq('organisateur_id', user.id).gte('debut', depuis),
  ])
  const parId = new Map<string, ReunionAgenda>()
  for (const r of organisees ?? []) parId.set(r.id, { ...r, role: 'organisateur', reponse: null })
  for (const i of invitations ?? []) {
    const r = i.reunion as any
    if (r && !parId.has(r.id)) parId.set(r.id, { ...r, role: 'invite', reponse: i.reponse ?? null })
  }
  const flux = `${APP_URL.replace(/^http:/, 'https:')}/api/agenda/${jetonAgenda(user.id)}.ics`

  return <AgendaClient reunions={[...parId.values()].sort((a, b) => a.debut.localeCompare(b.debut))} flux={flux} />
}
