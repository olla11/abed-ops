import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-server'
import { lireJetonAgenda } from '@/lib/reunions-jetons'
import { genererIcs, type EvenementIcs } from '@/lib/ics'
import { APP_URL, LIEU_REUNION } from '@/lib/reunions'

export const dynamic = 'force-dynamic'

// GET /api/agenda/<jeton>.ics — agenda ABEDMeet personnel, à ajouter une fois
// dans Google Agenda, Outlook ou l'iPhone : les réunions où la personne est
// invitée (sauf réponse « Non ») ou qu'elle organise, des 60 derniers jours à venir.
export async function GET(_req: Request, { params }: { params: Promise<{ jeton: string }> }) {
  const { jeton } = await params
  const profileId = lireJetonAgenda(decodeURIComponent(jeton).replace(/\.ics$/i, ''))
  if (!profileId) return NextResponse.json({ error: 'Lien d\'agenda invalide' }, { status: 404 })

  const admin = createAdminClient()
  const { data: moi } = await admin.from('profiles').select('prenoms, archived').eq('id', profileId).maybeSingle()
  if (!moi || moi.archived) return NextResponse.json({ error: 'Lien d\'agenda invalide' }, { status: 404 })

  const depuis = new Date(Date.now() - 60 * 86400000).toISOString()
  const champs = 'id, titre, description, debut, duree_minutes, annulee, ics_sequence'
  const [{ data: invitations }, { data: organisees }] = await Promise.all([
    admin.from('reunion_participants').select(`reponse, reunion:reunions!inner(${champs})`).eq('profile_id', profileId).gte('reunion.debut', depuis),
    admin.from('reunions').select(champs).eq('organisateur_id', profileId).gte('debut', depuis),
  ])
  const vues = new Map<string, any>()
  for (const r of organisees ?? []) vues.set(r.id, r)
  for (const i of invitations ?? []) {
    const r = i.reunion as any
    if (r && i.reponse !== 'non' && !vues.has(r.id)) vues.set(r.id, { ...r, reponse: i.reponse })
  }
  const evenements: EvenementIcs[] = [...vues.values()].map(r => ({
    uid: `${r.id}@my.abedong.org`, debut: r.debut, dureeMinutes: r.duree_minutes,
    titre: r.reponse === 'peut_etre' ? `(Peut-être) ${r.titre}` : r.titre,
    description: r.description, lieu: LIEU_REUNION, url: `${APP_URL}/reunions/${r.id}`,
    sequence: r.ics_sequence ?? 0, annule: r.annulee,
  }))
  const ics = genererIcs(evenements, { nomAgenda: `ABEDMeet — ${moi.prenoms ?? 'mes réunions'}`, rafraichirMinutes: 60 })
  return new NextResponse(ics, {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'inline; filename="abedmeet.ics"',
      'Cache-Control': 'private, max-age=300',
    },
  })
}
