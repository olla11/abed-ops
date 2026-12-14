import { createSign, createHash, randomBytes } from 'crypto'
import type { SupabaseClient } from '@supabase/supabase-js'

// Visioconférence via 8x8 JaaS (Jitsi as a Service). Les réunions s'affichent
// dans My ABED (iframe 8x8.vc) ; l'accès à une salle se fait uniquement avec
// un jeton (JWT RS256) signé ici, côté serveur, avec la clé privée JaaS —
// jamais exposée au navigateur.
//
// Variables d'environnement (Vercel) :
//   JAAS_APP_ID        identifiant de l'application (vpaas-magic-cookie-…)
//   JAAS_KEY_ID        identifiant de la clé API (vpaas-magic-cookie-…/xxxxx)
//   JAAS_PRIVATE_KEY   contenu du fichier .pk (-----BEGIN PRIVATE KEY----- …)
//   JAAS_QUOTA_MENSUEL facultatif — personnes différentes par mois (défaut 25,
//                      l'offre gratuite) ; à relever si l'offre change.

export const DOMAINE_JAAS = '8x8.vc'

export function configJaas() {
  const appId = process.env.JAAS_APP_ID?.trim()
  const keyId = process.env.JAAS_KEY_ID?.trim()
  // Collée dans Vercel, la clé garde parfois des « \n » littéraux.
  const privateKey = process.env.JAAS_PRIVATE_KEY?.replace(/\\n/g, '\n').trim()
  if (!appId || !keyId || !privateKey) return null
  return { appId, keyId, privateKey }
}

export function quotaMensuel(): number {
  const q = Number(process.env.JAAS_QUOTA_MENSUEL)
  return Number.isFinite(q) && q > 0 ? q : 25
}

function base64url(input: Buffer | string) {
  return Buffer.from(input).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
}

export type UtilisateurJaas = {
  id: string
  nom: string
  email?: string | null
  avatar?: string | null
  moderateur: boolean
}

// Jeton d'accès à UNE salle, valable `dureeSecondes` (par défaut 4 h).
export function jetonJaas(salle: string, u: UtilisateurJaas, dureeSecondes = 4 * 3600): string {
  const cfg = configJaas()
  if (!cfg) throw new Error('JaaS non configuré')
  const maintenant = Math.floor(Date.now() / 1000)
  const header = { alg: 'RS256', kid: cfg.keyId, typ: 'JWT' }
  const payload = {
    aud: 'jitsi',
    iss: 'chat',
    sub: cfg.appId,
    room: salle,
    iat: maintenant,
    nbf: maintenant - 10,
    exp: maintenant + dureeSecondes,
    context: {
      user: {
        id: u.id,
        name: u.nom,
        email: u.email ?? undefined,
        avatar: u.avatar ?? undefined,
        moderator: u.moderateur ? 'true' : 'false',
        'hidden-from-recorder': 'false',
      },
      // Enregistrement / diffusion côté 8x8 désactivés (payants) — seul
      // l'enregistrement local, dans le navigateur, est proposé.
      features: { livestreaming: 'false', recording: 'false', transcription: 'false', 'outbound-call': 'false' },
    },
  }
  const corps = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(payload))}`
  const signature = createSign('RSA-SHA256').update(corps).sign(cfg.privateKey)
  return `${corps}.${base64url(signature)}`
}

export function nouvelleSalle(): string {
  return `abed-${randomBytes(6).toString('hex')}`
}
export function nouveauJetonLien(): string {
  return randomBytes(24).toString('base64url')
}

// Identifiant stable d'un invité externe (même email = même personne pour
// le décompte mensuel de 8x8).
export function idExterne(email: string): string {
  return 'ext-' + createHash('sha256').update(email.trim().toLowerCase()).digest('hex').slice(0, 24)
}

// ── Fenêtre d'accès ──
// Internes : de 1 h avant le début jusqu'à 2 h après la fin prévue.
// Externes : de 30 min avant le début jusqu'à 2 h après la fin prévue.
export function fenetreOuverte(debut: string, dureeMinutes: number, externe: boolean, maintenant = Date.now()): 'avant' | 'ouverte' | 'terminee' {
  const d = new Date(debut).getTime()
  const ouverture = d - (externe ? 30 : 60) * 60000
  const fermeture = d + (dureeMinutes + 120) * 60000
  if (maintenant < ouverture) return 'avant'
  if (maintenant > fermeture) return 'terminee'
  return 'ouverte'
}

// ── Quota mensuel (offre gratuite JaaS : 25 personnes différentes / mois) ──
function debutMoisUtc(d = new Date()): string {
  // Mois civil à l'heure du Bénin (UTC+1).
  const local = new Date(d.getTime() + 3600000)
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - 3600000).toISOString()
}

export async function personnesDuMois(admin: SupabaseClient): Promise<Set<string>> {
  const { data } = await admin.from('reunion_presences')
    .select('profile_id, email, externe').gte('rejoint_le', debutMoisUtc())
  const ids = new Set<string>()
  for (const p of data ?? []) {
    if (p.profile_id) ids.add(p.profile_id)
    else if (p.email) ids.add(idExterne(p.email))
  }
  return ids
}

// La personne peut-elle entrer sans dépasser le quota ? (déjà comptée ce
// mois-ci = toujours oui).
export async function verifierQuota(admin: SupabaseClient, idPersonne: string): Promise<{ ok: boolean; utilises: number; quota: number }> {
  const deja = await personnesDuMois(admin)
  const quota = quotaMensuel()
  return { ok: deja.has(idPersonne) || deja.size < quota, utilises: deja.size, quota }
}
