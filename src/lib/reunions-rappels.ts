import type { SupabaseClient } from '@supabase/supabase-js'
import { sendEmail } from '@/lib/resend'
import { jetonReponse } from '@/lib/reunions-jetons'
import {
  APP_URL, echapper, fmtDateHeure, gabaritEmail, inviterExternes, inviterInternes, lienExterne, pieceJointeIcs,
  type Reunion,
} from '@/lib/reunions'

export const LIBELLES_REPONSE: Record<string, string> = { oui: 'Oui', non: 'Non', peut_etre: 'Peut-être' }

const nomComplet = (p: { prenoms?: string | null; nom?: string | null } | null | undefined) => `${p?.prenoms ?? ''} ${p?.nom ?? ''}`.trim()

async function nomOrganisateur(admin: SupabaseClient, r: Reunion) {
  const { data } = await admin.from('profiles').select('prenoms, nom, email').eq('id', r.organisateur_id).single()
  return { nom: nomComplet(data) || 'ABED', email: data?.email as string | null }
}

// Relance des invités qui n'ont pas encore répondu (bouton de l'organisateur).
export async function relancerSansReponse(admin: SupabaseClient, r: Reunion, organisateur: string) {
  const [{ data: parts }, { data: ext }] = await Promise.all([
    admin.from('reunion_participants').select('profile_id').eq('reunion_id', r.id).is('reponse', null),
    admin.from('reunion_invites_externes').select('id, email').eq('reunion_id', r.id).is('reponse', null),
  ])
  const ids = (parts ?? []).map(p => p.profile_id)
  await inviterInternes(admin, r, ids, organisateur, 'relance', true)
  const { envoyes } = r.lien_externe_actif ? await inviterExternes(r, ext ?? [], organisateur, 'relance') : { envoyes: 0 }
  return { internes: ids.length, externes: envoyes }
}

// Annulation : tous ceux qui n'ont pas répondu « Non » sont prévenus par email,
// avec un fichier agenda qui retire l'événement.
export async function prevenirAnnulation(admin: SupabaseClient, r: Reunion, organisateur: string) {
  const [{ data: parts }, { data: ext }] = await Promise.all([
    admin.from('reunion_participants').select('reponse, profile:profiles!reunion_participants_profile_id_fkey(email, prenoms)').eq('reunion_id', r.id),
    admin.from('reunion_invites_externes').select('email, reponse').eq('reunion_id', r.id),
  ])
  const annulee = { ...r, annulee: true }
  const destinataires = [
    ...(parts ?? []).filter(p => p.reponse !== 'non').map(p => ({ email: (p.profile as any)?.email as string | null, prenoms: (p.profile as any)?.prenoms as string | null, url: `${APP_URL}/reunions/${r.id}` })),
    ...(ext ?? []).filter(e => e.reponse !== 'non').map(e => ({ email: e.email, prenoms: null, url: APP_URL })),
  ]
  for (const d of destinataires) {
    if (!d.email) continue
    try {
      await sendEmail({
        to: d.email,
        subject: `[ABEDMeet] Réunion annulée — ${r.titre}`,
        html: gabaritEmail('Réunion annulée', `Bonjour${d.prenoms ? ` ${echapper(d.prenoms)}` : ''},<br>La réunion ci-dessous a été <strong>annulée</strong> par ${echapper(organisateur)}. Si vous l'aviez ajoutée à votre agenda, le fichier joint la retire.`,
          r, organisateur, d.url, 'Voir les détails'),
        attachments: [pieceJointeIcs(annulee, d.url)],
      })
    } catch (e) { console.error('[reunions] email d\'annulation non envoyé :', e) }
  }
}

// Réunions programmées avant l'arrivée des réponses : invitation renvoyée une
// fois avec les boutons Oui / Non / Peut-être.
export async function renvoyerInvitationsEnAttente(admin: SupabaseClient) {
  const { data: reunions } = await admin.from('reunions').select('*')
    .eq('invitation_reponse_envoyee', false).eq('annulee', false).gt('debut', new Date().toISOString()).limit(5)
  let n = 0
  for (const r of (reunions ?? []) as Reunion[]) {
    // Marquée d'abord : un second passage simultané ne renvoie rien.
    const { data: prise } = await admin.from('reunions').update({ invitation_reponse_envoyee: true })
      .eq('id', r.id).eq('invitation_reponse_envoyee', false).select('id')
    if (!prise?.length) continue
    const org = await nomOrganisateur(admin, r)
    const [{ data: parts }, { data: ext }] = await Promise.all([
      admin.from('reunion_participants').select('profile_id').eq('reunion_id', r.id).is('reponse', null),
      admin.from('reunion_invites_externes').select('id, email').eq('reunion_id', r.id).is('reponse', null),
    ])
    await inviterInternes(admin, r, (parts ?? []).map(p => p.profile_id), org.nom, 'invitation', true)
    if (r.lien_externe_actif) await inviterExternes(r, ext ?? [], org.nom, 'invitation')
    n++
  }
  return n
}

function gabaritRappel(r: Reunion, organisateur: string, prenoms: string | null, url: string, bouton: string, jeton?: string, recap?: string) {
  return gabaritEmail('La réunion commence dans 30 minutes',
    `Bonjour${prenoms ? ` ${echapper(prenoms)}` : ''},<br>Petit rappel : la réunion commence à <strong>${echapper(fmtDateHeure(r.debut).split(' à ').pop() ?? '')}</strong> (heure du Bénin).${recap ? `<br><br>${recap}` : ''}`,
    r, organisateur, url, bouton, { jeton })
}

// Rappel 30 min avant : invités qui ont répondu « Oui » + l'organisateur
// (avec le point des réponses). Chaque rappel n'est envoyé qu'une fois.
export async function envoyerRappelsDus(admin: SupabaseClient) {
  const maintenant = Date.now()
  const { data: reunions } = await admin.from('reunions').select('*').eq('annulee', false)
    .gt('debut', new Date(maintenant).toISOString())
    .lte('debut', new Date(maintenant + 31 * 60000).toISOString())
  let envoyes = 0
  for (const r of (reunions ?? []) as Reunion[]) {
    const org = await nomOrganisateur(admin, r)
    const urlInterne = `${APP_URL}/reunions/${r.id}`
    const quand = new Date().toISOString()

    const { data: membres } = await admin.from('reunion_participants').update({ rappel_envoye_le: quand })
      .eq('reunion_id', r.id).eq('reponse', 'oui').is('rappel_envoye_le', null)
      .select('profile_id, profile:profiles!reunion_participants_profile_id_fkey(email, prenoms)')
    for (const m of membres ?? []) {
      const p = m.profile as any
      if (!p?.email) continue
      try {
        await sendEmail({ to: p.email, subject: `[ABEDMeet] Rappel — ${r.titre} commence dans 30 min`,
          html: gabaritRappel(r, org.nom, p.prenoms, urlInterne, 'Rejoindre la réunion', jetonReponse(r.id, { type: 'membre', profileId: m.profile_id })) })
        envoyes++
      } catch (e) { console.error('[reunions] rappel non envoyé :', e) }
    }

    if (r.lien_externe_token && r.lien_externe_actif) {
      const { data: externes } = await admin.from('reunion_invites_externes').update({ rappel_envoye_le: quand })
        .eq('reunion_id', r.id).eq('reponse', 'oui').is('rappel_envoye_le', null).select('id, email')
      for (const e of externes ?? []) {
        try {
          await sendEmail({ to: e.email, subject: `[ABEDMeet] Rappel — ${r.titre} commence dans 30 min`,
            html: gabaritRappel(r, org.nom, null, lienExterne(r.lien_externe_token), 'Rejoindre la réunion', jetonReponse(r.id, { type: 'externe', inviteId: e.id })) })
          envoyes++
        } catch (err) { console.error('[reunions] rappel externe non envoyé :', err) }
      }
    }

    const { data: pourOrg } = await admin.from('reunions').update({ rappel_envoye_le: quand })
      .eq('id', r.id).is('rappel_envoye_le', null).select('id')
    if (pourOrg?.length && org.email) {
      const [{ data: rp }, { data: re }] = await Promise.all([
        admin.from('reunion_participants').select('reponse').eq('reunion_id', r.id),
        admin.from('reunion_invites_externes').select('reponse').eq('reunion_id', r.id),
      ])
      const toutes = [...(rp ?? []), ...(re ?? [])]
      const compte = (v: string | null) => toutes.filter(x => (x.reponse ?? null) === v).length
      const recap = `Réponses : <strong>${compte('oui')} Oui</strong> · ${compte('peut_etre')} Peut-être · ${compte('non')} Non · ${compte(null)} sans réponse.`
      try {
        await sendEmail({ to: org.email, subject: `[ABEDMeet] Rappel — votre réunion « ${r.titre} » commence dans 30 min`,
          html: gabaritRappel(r, org.nom, null, urlInterne, 'Ouvrir la réunion', undefined, recap) })
        envoyes++
      } catch (e) { console.error('[reunions] rappel organisateur non envoyé :', e) }
    }
  }
  return envoyes
}
