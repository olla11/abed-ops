import type { SupabaseClient } from '@supabase/supabase-js'
import { sendEmail } from '@/lib/resend'

export const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://my.abedong.org'

// Rôles qui voient et modèrent toutes les réunions, en plus de l'organisateur.
export const ROLES_ADMIN_REUNIONS = ['admin', 'superadmin']

export type Reunion = {
  id: string; titre: string; description: string | null; debut: string; duree_minutes: number
  organisateur_id: string; salle: string; salle_attente: boolean; annulee: boolean
  lien_externe_token: string | null; lien_externe_actif: boolean; created_at: string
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

function echapper(s: string) {
  return s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
}

function gabaritEmail(titre: string, intro: string, r: Pick<Reunion, 'titre' | 'debut' | 'duree_minutes' | 'description'>, organisateur: string, lien: string, bouton: string) {
  return `
<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;">
  <div style="background:#064e3b;color:white;padding:20px 28px;border-radius:8px 8px 0 0;">
    <p style="margin:0 0 4px;font-size:12px;font-weight:700;letter-spacing:.08em;opacity:.8;">ABEDMEET</p>
    <h1 style="margin:0;font-size:19px;">${echapper(titre)}</h1>
  </div>
  <div style="background:#f9fafb;padding:24px 28px;border:1px solid #e5e7eb;border-top:none;border-radius:0 0 8px 8px;">
    <p style="font-size:14px;color:#374151;margin:0 0 16px;line-height:1.6">${intro}</p>
    <div style="background:white;border:1px solid #e5e7eb;border-radius:8px;padding:16px 20px;margin-bottom:22px;">
      <p style="margin:0 0 6px;font-size:16px;font-weight:700;color:#111827;">${echapper(r.titre)}</p>
      <p style="margin:0;font-size:13px;color:#374151;">📅 ${echapper(fmtDateHeure(r.debut))} · ${r.duree_minutes} min</p>
      <p style="margin:4px 0 0;font-size:13px;color:#6b7280;">Organisée par ${echapper(organisateur)}</p>
      ${r.description ? `<p style="margin:10px 0 0;font-size:13px;color:#4b5563;line-height:1.5">${echapper(r.description)}</p>` : ''}
    </div>
    <div style="text-align:center;margin-bottom:18px;">
      <a href="${lien}" style="display:inline-block;background:#16a34a;color:white;padding:13px 32px;border-radius:8px;font-size:14px;font-weight:700;text-decoration:none;">${bouton}</a>
    </div>
    <p style="font-size:12px;color:#9ca3af;margin:0;">Ouvrez le lien depuis un ordinateur ou un téléphone (Chrome, Edge ou Opera de préférence). ABED-ONG · my.abedong.org</p>
  </div>
</div>`
}

// Notification (cloche) + email aux invités internes.
// La notification dans l'application est toujours envoyée ; l'email
// seulement si l'organisateur l'a accepté (envoyerEmail).
export async function inviterInternes(admin: SupabaseClient, r: Reunion, profileIds: string[], organisateur: string, modification = false, envoyerEmail = true) {
  if (!profileIds.length) return
  const { data: personnes } = await admin.from('profiles').select('id, email, prenoms').in('id', profileIds)
  const titreNotif = modification ? 'Réunion modifiée' : 'Invitation à une réunion'
  await admin.from('notifications').insert((personnes ?? []).map(p => ({
    user_id: p.id,
    titre: titreNotif,
    message: `${organisateur} — « ${r.titre} », ${fmtDateHeure(r.debut)}.`,
    lien: `/reunions/${r.id}`,
  })))
  for (const p of envoyerEmail ? personnes ?? [] : []) {
    if (!p.email) continue
    try {
      await sendEmail({
        to: p.email,
        subject: `[ABEDMeet] ${titreNotif} — ${r.titre}`,
        html: gabaritEmail(titreNotif, `Bonjour ${echapper(p.prenoms ?? '')},<br>${modification ? 'Une réunion à laquelle vous êtes invité(e) a été modifiée.' : 'Vous êtes invité(e) à une réunion en visioconférence sur My ABED.'}`,
          r, organisateur, `${APP_URL}/reunions/${r.id}`, 'Voir la réunion'),
      })
    } catch (e) { console.error('[reunions] email invité interne non envoyé :', e) }
  }
}

export async function inviterExternes(r: Reunion, emails: string[], organisateur: string) {
  if (!r.lien_externe_token) return { envoyes: 0 }
  let envoyes = 0
  for (const email of emails) {
    try {
      await sendEmail({
        to: email,
        subject: `[ABEDMeet] Invitation à une réunion ABED — ${r.titre}`,
        html: gabaritEmail('Invitation à une réunion', `Bonjour,<br>${echapper(organisateur)} (ABED-ONG) vous invite à une réunion en visioconférence. Aucun compte n'est nécessaire : cliquez sur le bouton ci-dessous au moment de la réunion, puis indiquez votre nom.`,
          r, organisateur, lienExterne(r.lien_externe_token), 'Rejoindre la réunion'),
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
