import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase-server'
import { nouveauJetonLien } from '@/lib/jaas'
import { inviterInternes, inviterExternes, debutDepuisSaisie, ROLES_ADMIN_REUNIONS, type Reunion } from '@/lib/reunions'
import { prevenirAnnulation, relancerSansReponse } from '@/lib/reunions-rappels'

// Seuls l'organisateur et l'administration gèrent une réunion.
async function gestionnaire(id: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { erreur: NextResponse.json({ error: 'non authentifié' }, { status: 401 }) }
  const admin = createAdminClient()
  const [{ data: moi }, { data: reunion }] = await Promise.all([
    admin.from('profiles').select('role, prenoms, nom').eq('id', user.id).single(),
    admin.from('reunions').select('*').eq('id', id).single(),
  ])
  if (!reunion) return { erreur: NextResponse.json({ error: 'Réunion introuvable' }, { status: 404 }) }
  if (reunion.organisateur_id !== user.id && !ROLES_ADMIN_REUNIONS.includes(moi?.role ?? '')) {
    return { erreur: NextResponse.json({ error: 'Seul l\'organisateur peut gérer cette réunion.' }, { status: 403 }) }
  }
  return { admin, reunion: reunion as Reunion, organisateur: `${moi?.prenoms ?? ''} ${moi?.nom ?? ''}`.trim() }
}

// PATCH — action : modifier | annuler | lien (activer/désactiver) | regenerer_lien
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const g = await gestionnaire(id)
  if (g.erreur) return g.erreur
  const { admin, reunion, organisateur } = g as Required<Exclude<typeof g, { erreur: NextResponse }>>
  const body = await req.json().catch(() => null)

  switch (body?.action) {
    case 'annuler': {
      if (reunion.annulee) return NextResponse.json({ ok: true })
      const seq = (reunion.ics_sequence ?? 0) + 1
      await admin.from('reunions').update({ annulee: true, ics_sequence: seq }).eq('id', id)
      await prevenirAnnulation(admin, { ...reunion, ics_sequence: seq }, organisateur)
      const { data: parts } = await admin.from('reunion_participants').select('profile_id').eq('reunion_id', id)
      if (parts?.length) {
        await admin.from('notifications').insert(parts.map(p => ({
          user_id: p.profile_id, titre: 'Réunion annulée', message: `« ${reunion.titre} » a été annulée.`, lien: `/reunions/${id}`,
        })))
      }
      return NextResponse.json({ ok: true })
    }
    case 'relancer': {
      if (reunion.annulee || new Date(reunion.debut).getTime() < Date.now()) {
        return NextResponse.json({ error: 'Réunion passée ou annulée' }, { status: 409 })
      }
      const n = await relancerSansReponse(admin, reunion, organisateur)
      return NextResponse.json({ ok: true, ...n })
    }
    case 'lien': {
      await admin.from('reunions').update({ lien_externe_actif: !!body.actif }).eq('id', id)
      return NextResponse.json({ ok: true })
    }
    case 'regenerer_lien': {
      // L'ancien lien cesse immédiatement de fonctionner.
      const token = nouveauJetonLien()
      await admin.from('reunions').update({ lien_externe_token: token, lien_externe_actif: true }).eq('id', id)
      return NextResponse.json({ ok: true, token })
    }
    case 'modifier': {
      const maj: Record<string, unknown> = {}
      if (typeof body.titre === 'string') {
        if (!body.titre.trim()) return NextResponse.json({ error: 'Titre requis' }, { status: 400 })
        maj.titre = body.titre.trim().slice(0, 200)
      }
      if (typeof body.description === 'string') maj.description = body.description.trim().slice(0, 2000) || null
      if (body.debut !== undefined) {
        const debut = debutDepuisSaisie(body.debut)
        if (!debut) return NextResponse.json({ error: 'Date et heure invalides' }, { status: 400 })
        maj.debut = debut
      }
      if (body.duree_minutes !== undefined) {
        const duree = Number(body.duree_minutes)
        if (!Number.isFinite(duree) || duree < 15 || duree > 600) return NextResponse.json({ error: 'Durée invalide (15 min à 10 h)' }, { status: 400 })
        maj.duree_minutes = duree
      }
      if (typeof body.salle_attente === 'boolean') maj.salle_attente = body.salle_attente
      if (typeof body.rapport_ia === 'boolean') maj.rapport_ia = body.rapport_ia
      const horaireChange = maj.debut !== undefined && maj.debut !== reunion.debut || maj.duree_minutes !== undefined && maj.duree_minutes !== reunion.duree_minutes
      // Nouvelle version de l'événement agenda ; nouvel horaire = nouveau rappel.
      maj.ics_sequence = (reunion.ics_sequence ?? 0) + 1
      if (horaireChange) maj.rappel_envoye_le = null
      const { data: apres, error } = await admin.from('reunions').update(maj).eq('id', id).select('*').single()
      if (error || !apres) return NextResponse.json({ error: error?.message ?? 'Modification impossible' }, { status: 400 })

      const { data: avant } = await admin.from('reunion_participants').select('profile_id').eq('reunion_id', id)
      const anciens = new Set((avant ?? []).map(p => p.profile_id))
      let nouveaux: string[] = []
      if (Array.isArray(body.participants)) {
        const voulus: string[] = body.participants.filter((x: unknown) => typeof x === 'string' && x !== reunion.organisateur_id)
        const { data: valides } = voulus.length
          ? await admin.from('profiles').select('id').in('id', voulus).eq('archived', false).is('registration_status', null)
          : { data: [] as { id: string }[] }
        const garder = new Set((valides ?? []).map(p => p.id))
        const retires = [...anciens].filter(x => !garder.has(x))
        nouveaux = [...garder].filter(x => !anciens.has(x))
        if (retires.length) await admin.from('reunion_participants').delete().eq('reunion_id', id).in('profile_id', retires)
        if (nouveaux.length) await admin.from('reunion_participants').insert(nouveaux.map(profile_id => ({ reunion_id: id, profile_id })))
        retires.forEach(x => anciens.delete(x))
      }
      const envoyerEmails = body.envoyer_emails !== false
      await inviterInternes(admin, apres as Reunion, nouveaux, organisateur, 'invitation', envoyerEmails)
      // Horaire changé : les invités déjà présents sont prévenus (sauf ceux qui
      // ont répondu Non) et leur rappel sera renvoyé à la nouvelle heure.
      if (horaireChange) {
        await Promise.all([
          admin.from('reunion_participants').update({ rappel_envoye_le: null }).eq('reunion_id', id),
          admin.from('reunion_invites_externes').update({ rappel_envoye_le: null }).eq('reunion_id', id),
        ])
        const { data: aPrevenir } = await admin.from('reunion_participants').select('profile_id, reponse').eq('reunion_id', id)
        const ids = (aPrevenir ?? []).filter(p => anciens.has(p.profile_id) && p.reponse !== 'non').map(p => p.profile_id)
        await inviterInternes(admin, apres as Reunion, ids, organisateur, 'modification', envoyerEmails)
        if (envoyerEmails && (apres as Reunion).lien_externe_actif) {
          const { data: ext } = await admin.from('reunion_invites_externes').select('id, email, reponse').eq('reunion_id', id)
          await inviterExternes(apres as Reunion, (ext ?? []).filter(e => e.reponse !== 'non'), organisateur, 'modification')
        }
      }
      return NextResponse.json({ ok: true })
    }
    default:
      return NextResponse.json({ error: 'Action inconnue' }, { status: 400 })
  }
}
