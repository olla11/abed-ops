import { createHmac, timingSafeEqual } from 'crypto'

// Liens sans connexion, signés côté serveur (rien n'est stocké en base : la
// liste des invités est lisible par les co-invités, un jeton y serait exposé).
//  - réponse à une invitation : réunion + invité (membre « p:<id> » ou externe « e:<id> »)
//  - abonnement agenda : un membre
// La clé de signature dérive de la clé serveur Supabase, jamais envoyée au navigateur.

function cle(usage: string) {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.CRON_SECRET
  if (!secret) throw new Error('Clé serveur absente')
  return createHmac('sha256', secret).update(`abed:${usage}:v1`).digest()
}

const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64url')
const deb64 = (s: string) => Buffer.from(s, 'base64url').toString('utf8')
const signer = (usage: string, contenu: string) => createHmac('sha256', cle(usage)).update(contenu).digest('base64url').slice(0, 32)

function verifier(usage: string, jeton: string): string | null {
  const [corps, sig] = jeton.split('.')
  if (!corps || !sig) return null
  let contenu: string
  try { contenu = deb64(corps) } catch { return null }
  const attendu = Buffer.from(signer(usage, contenu))
  const recu = Buffer.from(sig)
  return attendu.length === recu.length && timingSafeEqual(attendu, recu) ? contenu : null
}

export type CibleReponse = { type: 'membre'; profileId: string } | { type: 'externe'; inviteId: string }

export function jetonReponse(reunionId: string, cible: CibleReponse): string {
  const contenu = `${reunionId}|${cible.type === 'membre' ? `p:${cible.profileId}` : `e:${cible.inviteId}`}`
  return `${b64(contenu)}.${signer('reponse', contenu)}`
}

export function lireJetonReponse(jeton: string): { reunionId: string; cible: CibleReponse } | null {
  const c = verifier('reponse', jeton)
  const m = c?.match(/^([0-9a-f-]{36})\|(p|e):([0-9a-f-]{36})$/i)
  if (!m) return null
  return { reunionId: m[1], cible: m[2] === 'p' ? { type: 'membre', profileId: m[3] } : { type: 'externe', inviteId: m[3] } }
}

export function jetonAgenda(profileId: string): string {
  return `${b64(profileId)}.${signer('agenda', profileId)}`
}

export function lireJetonAgenda(jeton: string): string | null {
  const c = verifier('agenda', jeton)
  return c && /^[0-9a-f-]{36}$/i.test(c) ? c : null
}
