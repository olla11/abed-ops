import type { SupabaseClient } from '@supabase/supabase-js'
import { sendEmail } from '@/lib/resend'
import { genererIcs } from '@/lib/ics'
import { jetonReponse } from '@/lib/reunions-jetons'

export const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://my.abedong.org'

// Rôles qui voient et modèrent toutes les réunions, en plus de l'organisateur.
export const ROLES_ADMIN_REUNIONS = ['admin', 'superadmin']

export type Reunion = {
  id: string; titre: string; description: string | null; debut: string; duree_minutes: number
  organisateur_id: string; salle: string; salle_attente: boolean; annulee: boolean
  lien_externe_token: string | null; lien_externe_actif: boolean; created_at: string
  ics_sequence?: number | null
}

export function fmtDateHeure(iso: string): string {
  return new Date(iso).toLocaleString('fr-FR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
    timeZone: 'Africa/Porto-Novo',
  })
}

export function lienExterne(token: string) {
  return `${APP_URL}/reunion/externe/${token}`
}

export function echapper(s: string) {
  return s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
}

export type ModeInvitation = 'invitation' | 'modification' | 'relance'

// Icônes Lucide (check, circle-question-mark, x) en PNG : les messageries
// n'affichent pas le SVG. Servies sans connexion depuis /email-icones/.
const REPONSES_BOUTONS = [
  { r: 'oui', libelle: 'Oui', couleur: '#166534' },
  { r: 'peut_etre', libelle: 'Peut-être', couleur: '#92400e' },
  { r: 'non', libelle: 'Non', couleur: '#991b1b' },
] as const

export function lienReponse(jeton: string, reponse?: string) {
  return `${APP_URL}/reunion/reponse/${encodeURIComponent(jeton)}${reponse ? `?r=${reponse}` : ''}`
}

export function gabaritEmail(titre: string, intro: string, r: Pick<Reunion, 'titre' | 'debut' | 'duree_minutes' | 'description'>, organisateur: string, lien: string, bouton: string,
  opts: { jeton?: string; bandeau?: string } = {}) {
  const reponses = opts.jeton ? `
    <div style="background:white;border:1px solid #e5e7eb;border-radius:8px;padding:14px 16px;margin-bottom:20px;text-align:center;">
      <p style="margin:0 0 10px;font-size:14px;font-weight:700;color:#111827;">Serez-vous présent(e) ?</p>
      ${REPONSES_BOUTONS.map(b => `<a href="${lienReponse(opts.jeton!, b.r)}" style="display:inline-block;margin:3px 4px;background:#ffffff;border:1px solid #d1d5db;color:${b.couleur};padding:9px 16px;border-radius:8px;font-size:13.5px;font-weight:700;text-decoration:none;line-height:18px;"><img src="${APP_URL}/email-icones/${b.r}.png" width="16" height="16" alt="" style="display:inline-block;vertical-align:-3px;margin-right:6px;border:0;">${b.libelle}</a>`).join('')}
      <p style="margin:10px 0 0;font-size:11.5px;color:#9ca3af;">Un clic suffit : votre réponse est enregistrée et visible par l'organisateur. Vous pourrez la changer à tout moment.</p>
    </div>` : ''
  return `
<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;">
  <div style="background:#064e3b;color:white;padding:20px 28px;border-radius:8px 8px 0 0;">
    <p style="margin:0 0 4px;font-size:12px;font-weight:700;letter-spacing:.08em;opacity:.8;">ABEDMEET</p>
    <h1 style="margin:0;font-size:19px;">${echapper(titre)}</h1>
  </div>
  <div style="background:#f9fafb;padding:24px 28px;border:1px solid #e5e7eb;border-top:none;border-radius:0 0 8px 8px;">
    ${opts.bandeau ? `<p style="font-size:13px;font-weight:700;color:#92400e;background:#fef3c7;border-radius:6px;padding:9px 12px;margin:0 0 14px;">${opts.bandeau}</p>` : ''}
    <p style="font-size:14px;color:#374151;margin:0 0 16px;line-height:1.6">${intro}</p>
    <div style="background:white;border:1px solid #e5e7eb;border-radius:8px;padding:16px 20px;margin-bottom:18px;">
      <p style="margin:0 0 6px;font-size:16px;font-weight:700;color:#111827;">${echapper(r.titre)}</p>
      <p style="margin:0;font-size:13px;color:#374151;">📅 ${echapper(fmtDateHeure(r.debut))} · ${r.duree_minutes} min</p>
      <p style="margin:4px 0 0;font-size:13px;color:#6b7280;">Organisée par ${echapper(organisateur)}</p>
      ${r.description ? `<p style="margin:10px 0 0;font-size:13px;color:#4b5563;line-height:1.5;white-space:pre-wrap">${echapper(r.description)}</p>` : ''}
    </div>
    ${reponses}
    <div style="text-align:center;margin-bottom:18px;">
      <a href="${lien}" style="display:inline-block;background:#064e3b;color:white;padding:12px 30px;border-radius:8px;font-size:14px;font-weight:700;text-decoration:none;">${bouton}</a>
    </div>
    <p style="font-size:12px;color:#9ca3af;margin:0;">${opts.jeton ? 'Le fichier joint « reunion.ics » ajoute la réunion à votre agenda (Google Agenda, Outlook, iPhone). ' : ''}Ouvrez le lien depuis un ordinateur ou un téléphone (Chrome, Edge ou Opera de préférence). ABED-ONG · my.abedong.org</p>
  </div>
</div>`
}

export const LIEU_REUNION = 'ABEDMeet — visioconférence My ABED'

// Pièce jointe agenda d'une réunion (même identifiant à chaque envoi : l'agenda
// met à jour l'événement au lieu d'en créer un second).
export function pieceJointeIcs(r: Pick<Reunion, 'id' | 'titre' | 'debut' | 'duree_minutes' | 'description' | 'annulee'> & { ics_sequence?: number | null }, url: string) {
  const ics = genererIcs([{
    uid: `${r.id}@my.abedong.org`, debut: r.debut, dureeMinutes: r.duree_minutes, titre: r.titre,
    description: r.description, lieu: LIEU_REUNION, url, sequence: r.ics_sequence ?? 0, annule: r.annulee,
  }], { methode: r.annulee ? 'CANCEL' : 'PUBLISH' })
  return { filename: 'reunion.ics', content: Buffer.from(ics, 'utf8').toString('base64'), content_type: 'text/calendar; charset=utf-8' }
}

const TITRES_MODE: Record<ModeInvitation, string> = {
  invitation: 'Invitation à une réunion',
  modification: 'Réunion modifiée',
  relance: 'Rappel : merci de répondre à l\'invitation',
}

// Notification (cloche) + email aux invités internes.
// La notification dans l'application est toujours envoyée ; l'email
// seulement si l'organisateur l'a accepté (envoyerEmail).
export async function inviterInternes(admin: SupabaseClient, r: Reunion, profileIds: string[], organisateur: string, mode: ModeInvitation = 'invitation', envoyerEmail = true) {
  if (!profileIds.length) return
  const { data: personnes } = await admin.from('profiles').select('id, email, prenoms').in('id', profileIds)
  const titreNotif = TITRES_MODE[mode]
  await admin.from('notifications').insert((personnes ?? []).map(p => ({
    user_id: p.id,
    titre: titreNotif,
    message: `${organisateur} — « ${r.titre} », ${fmtDateHeure(r.debut)}.${mode === 'modification' ? '' : ' Indiquez si vous serez présent(e).'}`,
    lien: `/reunions/${r.id}`,
  })))
  const url = `${APP_URL}/reunions/${r.id}`
  const intro: Record<ModeInvitation, string> = {
    invitation: 'Vous êtes invité(e) à une réunion sur My ABED.',
    modification: 'Une réunion à laquelle vous êtes invité(e) a été modifiée. Vérifiez la nouvelle date et confirmez votre présence.',
    relance: 'Vous n\'avez pas encore indiqué si vous serez présent(e) à cette réunion.',
  }
  for (const p of envoyerEmail ? personnes ?? [] : []) {
    if (!p.email) continue
    try {
      await sendEmail({
        to: p.email,
        subject: `[ABEDMeet] ${titreNotif} — ${r.titre}`,
        html: gabaritEmail(titreNotif, `Bonjour ${echapper(p.prenoms ?? '')},<br>${intro[mode]}`,
          r, organisateur, url, 'Voir la réunion', { jeton: jetonReponse(r.id, { type: 'membre', profileId: p.id }) }),
        attachments: [pieceJointeIcs(r, url)],
      })
    } catch (e) { console.error('[reunions] email invité interne non envoyé :', e) }
  }
}

export async function inviterExternes(r: Reunion, invites: { id: string; email: string }[], organisateur: string, mode: ModeInvitation = 'invitation') {
  if (!r.lien_externe_token) return { envoyes: 0 }
  const url = lienExterne(r.lien_externe_token)
  let envoyes = 0
  for (const i of invites) {
    try {
      await sendEmail({
        to: i.email,
        subject: `[ABEDMeet] ${mode === 'invitation' ? 'Invitation à une réunion ABED' : TITRES_MODE[mode]} — ${r.titre}`,
        html: gabaritEmail(TITRES_MODE[mode], `Bonjour,<br>${mode === 'relance' ? 'Vous n\'avez pas encore indiqué si vous serez présent(e) à cette réunion.' : `${echapper(organisateur)} (ABED-ONG) vous invite à une réunion en visioconférence.`} Aucun compte n'est nécessaire : au moment de la réunion, cliquez sur « Rejoindre la réunion » puis indiquez votre nom.`,
          r, organisateur, url, 'Rejoindre la réunion', { jeton: jetonReponse(r.id, { type: 'externe', inviteId: i.id }) }),
        attachments: [pieceJointeIcs(r, url)],
      })
      envoyes++
    } catch (e) { console.error('[reunions] email invité externe non envoyé :', e) }
  }
  return { envoyes }
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// Heure saisie dans le formulaire (champ date+heure, sans fuseau) = heure du
// Bénin (UTC+1).
export function debutDepuisSaisie(saisie: unknown): string | null {
  if (typeof saisie !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(saisie)) return null
  const d = new Date(`${saisie}:00+01:00`)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

// Inverse : ISO → valeur d'un champ date+heure à l'heure du Bénin.
export function saisieDepuisDebut(iso: string): string {
  return new Date(new Date(iso).getTime() + 3600000).toISOString().slice(0, 16)
}
