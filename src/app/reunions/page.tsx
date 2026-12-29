export const dynamic = 'force-dynamic'
import { redirect } from 'next/navigation'
import { createClient, createAdminClient } from '@/lib/supabase-server'
import { configJaas, personnesDuMois, quotaMensuel } from '@/lib/jaas'
import { ROLES_ADMIN_REUNIONS } from '@/lib/reunions'
import ReunionsClient, { type ReunionListe } from './ReunionsClient'

export default async function ReunionsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const admin = createAdminClient()
  const { data: moi } = await admin.from('profiles').select('role').eq('id', user.id).single()
  const estAdmin = ROLES_ADMIN_REUNIONS.includes(moi?.role ?? '')

  // Mes réunions : organisées par moi ou auxquelles je suis invité(e) —
  // toutes pour l'administration.
  const { data: invitations } = await admin.from('reunion_participants').select('reunion_id, reponse').eq('profile_id', user.id)
  const ids = (invitations ?? []).map(i => i.reunion_id)
  let q = admin.from('reunions')
    .select('id, titre, debut, duree_minutes, annulee, organisateur_id, organisateur:profiles!reunions_organisateur_id_fkey(prenoms, nom), reunion_participants(count)')
    .order('debut', { ascending: true })
  if (!estAdmin) q = ids.length ? q.or(`organisateur_id.eq.${user.id},id.in.(${ids.join(',')})`) : q.eq('organisateur_id', user.id)
  const { data: reunions } = await q

  const { data: membres } = await admin.from('profiles')
    .select('id, nom, prenoms, fonction').eq('archived', false).is('registration_status', null).neq('id', user.id).order('prenoms')

  const utilises = (await personnesDuMois(admin)).size

  return (
    <ReunionsClient
      reunions={((reunions ?? []) as unknown as ReunionListe[]).map(r => {
        const inv = (invitations ?? []).find(i => i.reunion_id === r.id)
        return { ...r, ma_reponse: inv ? (inv.reponse ?? 'attente') : null }
      })}
      membres={membres ?? []}
      myId={user.id}
      configure={!!configJaas()}
      quota={{ utilises, total: quotaMensuel() }}
    />
  )
}
