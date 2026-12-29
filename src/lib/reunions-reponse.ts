import type { SupabaseClient } from '@supabase/supabase-js'
import type { CibleReponse } from '@/lib/reunions-jetons'

export const REPONSES = ['oui', 'non', 'peut_etre'] as const
export type Reponse = typeof REPONSES[number]
const LIBELLE: Record<Reponse, string> = { oui: 'Oui ✅', non: 'Non ❌', peut_etre: 'Peut-être 🤔' }

// Charge la réunion et la ligne de l'invité désigné par un jeton (ou par la session).
export async function chargerInvitation(admin: SupabaseClient, reunionId: string, cible: CibleReponse) {
  const { data: reunion } = await admin.from('reunions')
    .select('id, titre, description, debut, duree_minutes, annulee, organisateur_id, lien_externe_token, lien_externe_actif, ics_sequence, organisateur:profiles!reunions_organisateur_id_fkey(prenoms, nom)')
    .eq('id', reunionId).maybeSingle()
  if (!reunion) return null
  if (cible.type === 'membre') {
    const { data: ligne } = await admin.from('reunion_participants')
      .select('reponse, commentaire, repondu_le, profile:profiles!reunion_participants_profile_id_fkey(prenoms, nom, email)')
      .eq('reunion_id', reunionId).eq('profile_id', cible.profileId).maybeSingle()
    if (!ligne) return null
    const p = ligne.profile as any
    return { reunion, reponse: ligne.reponse as Reponse | null, commentaire: ligne.commentaire as string | null, nom: `${p?.prenoms ?? ''} ${p?.nom ?? ''}`.trim(), externe: false }
  }
  const { data: ligne } = await admin.from('reunion_invites_externes')
    .select('email, reponse, commentaire, repondu_le').eq('reunion_id', reunionId).eq('id', cible.inviteId).maybeSingle()
  if (!ligne) return null
  return { reunion, reponse: ligne.reponse as Reponse | null, commentaire: ligne.commentaire as string | null, nom: ligne.email as string, externe: true }
}

// Enregistre la réponse et prévient l'organisateur (cloche, pas d'email).
export async function enregistrerReponse(admin: SupabaseClient, reunionId: string, cible: CibleReponse, reponse: Reponse, commentaire: string | null) {
  const inv = await chargerInvitation(admin, reunionId, cible)
  if (!inv) return { erreur: 'Invitation introuvable', statut: 404 }
  const r = inv.reunion as any
  if (r.annulee) return { erreur: 'Cette réunion a été annulée.', statut: 409 }
  if (new Date(r.debut).getTime() + r.duree_minutes * 60000 < Date.now()) return { erreur: 'Cette réunion est terminée.', statut: 409 }

  const maj: Record<string, unknown> = { reponse, commentaire: commentaire?.trim().slice(0, 300) || null, repondu_le: new Date().toISOString() }
  // Passer de Oui à autre chose puis revenir : le rappel reste dû s'il n'est pas parti.
  const { error } = cible.type === 'membre'
    ? await admin.from('reunion_participants').update(maj).eq('reunion_id', reunionId).eq('profile_id', cible.profileId)
    : await admin.from('reunion_invites_externes').update(maj).eq('reunion_id', reunionId).eq('id', cible.inviteId)
  if (error) return { erreur: error.message, statut: 400 }

  if (inv.reponse !== reponse || (inv.commentaire ?? '') !== ((maj.commentaire as string | null) ?? '')) {
    await admin.from('notifications').insert({
      user_id: r.organisateur_id,
      titre: `Réponse : ${LIBELLE[reponse]}`,
      message: `${inv.nom}${inv.externe ? ' (externe)' : ''} — « ${r.titre} »${maj.commentaire ? ` : « ${maj.commentaire} »` : ''}`,
      lien: `/reunions/${reunionId}`,
    })
  }
  return { ok: true }
}
