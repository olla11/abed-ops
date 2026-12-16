import type { SupabaseClient } from '@supabase/supabase-js'
import { LANGUES, type RapportReunion } from '@/lib/rapport-types'

export type { RapportReunion } from '@/lib/rapport-types'
export { LANGUES } from '@/lib/rapport-types'

// Rapport de réunion rédigé par Gemini à partir du son enregistré dans
// ABEDMeet (ou d'un fichier importé par l'organisateur). Le son transite
// par le stockage privé « reunions-audio », puis est effacé une fois le
// rapport rédigé (et en cas d'échec définitif).

export const BUCKET_AUDIO = 'reunions-audio'
export const TAILLE_MAX_AUDIO = 50 * 1024 * 1024
const LIMITE_INLINE = 18 * 1024 * 1024 // au-delà : File API de Gemini

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    resume: { type: 'STRING' },
    points: { type: 'ARRAY', items: { type: 'OBJECT', properties: { titre: { type: 'STRING' }, details: { type: 'STRING' } }, required: ['titre', 'details'] } },
    decisions: { type: 'ARRAY', items: { type: 'STRING' } },
    actions: { type: 'ARRAY', items: { type: 'OBJECT', properties: { action: { type: 'STRING' }, responsable: { type: 'STRING' }, echeance: { type: 'STRING' } }, required: ['action', 'responsable', 'echeance'] } },
    en_suspens: { type: 'ARRAY', items: { type: 'STRING' } },
    prochaines_etapes: { type: 'STRING' },
  },
  required: ['resume', 'points', 'decisions', 'actions', 'en_suspens', 'prochaines_etapes'],
}

const API = 'https://generativelanguage.googleapis.com'

function cle() {
  const k = process.env.GEMINI_API_KEY
  if (!k) throw new Error('Clé Gemini (GEMINI_API_KEY) absente')
  return k
}

let modeleEnCache: string | null = null
async function modele(): Promise<string> {
  if (modeleEnCache) return modeleEnCache
  const r = await fetch(`${API}/v1beta/models?key=${cle()}&pageSize=200`)
  const j = await r.json().catch(() => ({}))
  const dispo: string[] = (j?.models ?? [])
    .filter((m: any) => (m.supportedGenerationMethods ?? []).includes('generateContent'))
    .map((m: any) => m.name as string)
    .filter((n: string) => !/tts|image|live|embedding|audio-dialog|native-audio/i.test(n))
  // Modèle « flash » récent : rapide, peu coûteux, comprend le son.
  const choix = dispo.find(n => /gemini-2\.5-flash$/.test(n))
    ?? dispo.find(n => /gemini-[\d.]+-flash$/.test(n))
    ?? dispo.find(n => /flash/.test(n) && !/lite/.test(n))
    ?? dispo.find(n => /flash/.test(n))
  if (!choix) throw new Error('Aucun modèle Gemini disponible sur cette clé')
  modeleEnCache = choix
  return choix
}

async function generer(parties: any[]): Promise<RapportReunion> {
  const m = await modele()
  const r = await fetch(`${API}/v1beta/${m}:generateContent?key=${cle()}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: parties }],
      generationConfig: { temperature: 0.2, responseMimeType: 'application/json', responseSchema: SCHEMA },
    }),
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j?.error?.message ?? `Gemini a répondu ${r.status}`)
  const texte = j?.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? '').join('') ?? ''
  try {
    return JSON.parse(texte) as RapportReunion
  } catch {
    throw new Error('Réponse de Gemini illisible')
  }
}

// Envoi d'un gros fichier par la File API (envoi « resumable » en une fois).
async function televerserVersGemini(octets: Buffer, mime: string): Promise<{ name: string; uri: string }> {
  const debut = await fetch(`${API}/upload/v1beta/files?key=${cle()}`, {
    method: 'POST',
    headers: {
      'X-Goog-Upload-Protocol': 'resumable', 'X-Goog-Upload-Command': 'start',
      'X-Goog-Upload-Header-Content-Length': String(octets.length), 'X-Goog-Upload-Header-Content-Type': mime,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ file: { display_name: 'reunion-abedmeet' } }),
  })
  const url = debut.headers.get('x-goog-upload-url')
  if (!url) throw new Error('Envoi vers Gemini impossible (démarrage)')
  const envoi = await fetch(url, {
    method: 'POST',
    headers: { 'X-Goog-Upload-Command': 'upload, finalize', 'X-Goog-Upload-Offset': '0', 'Content-Length': String(octets.length) },
    body: new Uint8Array(octets),
  })
  const j = await envoi.json().catch(() => ({}))
  const fichier = j?.file
  if (!fichier?.name) throw new Error('Envoi vers Gemini impossible')
  // Attendre que Gemini ait fini de traiter le fichier.
  for (let i = 0; i < 60 && fichier.state !== 'ACTIVE'; i++) {
    await new Promise(res => setTimeout(res, 2000))
    const etat = await fetch(`${API}/v1beta/${fichier.name}?key=${cle()}`).then(x => x.json()).catch(() => ({}))
    if (etat?.state === 'FAILED') throw new Error('Gemini n\'a pas pu lire le fichier son')
    fichier.state = etat?.state
  }
  if (fichier.state !== 'ACTIVE') throw new Error('Gemini met trop de temps à lire le fichier son')
  return { name: fichier.name, uri: fichier.uri }
}

function consignes(contexte: { titre: string; date: string; ordreDuJour: string | null; participants: string[] }) {
  return `Tu es secrétaire de séance pour l'ONG ABED (Bénin). Écoute l'enregistrement de cette réunion et rédige son compte rendu, en français, de façon professionnelle et concise.

Réunion : « ${contexte.titre} », le ${contexte.date}.
${contexte.ordreDuJour ? `Ordre du jour prévu : ${contexte.ordreDuJour}\n` : ''}Participants connectés : ${contexte.participants.join(', ') || 'non précisé'}.

Règles :
- N'invente rien : uniquement ce qui a réellement été dit. Si un passage est inaudible ou ambigu, ne le complète pas.
- Attribue une action à une personne seulement si c'est clair dans l'échange (utilise alors son nom tel qu'il est prononcé ou tel qu'il figure dans la liste des participants) ; sinon indique « À préciser ». Même règle pour les échéances.
- Si la réunion s'est tenue dans une autre langue, rédige quand même en français.
- resume : 3 à 6 phrases sur l'objet et les conclusions de la réunion.
- points : les sujets abordés, dans l'ordre, chacun avec un titre court et l'essentiel des échanges.
- decisions : les décisions prises (liste vide s'il n'y en a pas).
- actions : les tâches à mener, avec responsable et échéance.
- en_suspens : questions restées ouvertes ou à trancher plus tard.
- prochaines_etapes : une phrase (prochaine réunion, suite prévue), ou chaîne vide.
Si l'enregistrement ne contient pas de réunion exploitable (silence, bruit), mets-le dans resume et laisse les listes vides.`
}

// Rédige le rapport et l'enregistre sur la réunion. Appelée en arrière-plan
// (after()) : met à jour rapport_statut à la fin, en succès comme en échec.
export async function redigerRapport(admin: SupabaseClient, reunionId: string, chemin: string, mime: string) {
  let fichierGemini: string | null = null
  try {
    const { data: r } = await admin.from('reunions').select('titre, debut, description, organisateur_id').eq('id', reunionId).single()
    if (!r) throw new Error('Réunion introuvable')
    const { data: pres } = await admin.from('reunion_presences').select('nom, profile_id, email').eq('reunion_id', reunionId)
    const participants = [...new Set((pres ?? []).map(p => p.nom))]

    const { data: blob, error } = await admin.storage.from(BUCKET_AUDIO).download(chemin)
    if (error || !blob) throw new Error('Fichier son introuvable dans le stockage')
    const octets = Buffer.from(await blob.arrayBuffer())
    if (octets.length < 2000) throw new Error('Enregistrement vide ou trop court')
    const mimeGemini = mime.startsWith('video/') ? mime : (mime.split(';')[0] || 'audio/webm')

    let partieSon: any
    if (octets.length <= LIMITE_INLINE) {
      partieSon = { inlineData: { mimeType: mimeGemini, data: octets.toString('base64') } }
    } else {
      const f = await televerserVersGemini(octets, mimeGemini)
      fichierGemini = f.name
      partieSon = { fileData: { mimeType: mimeGemini, fileUri: f.uri } }
    }

    const date = new Date(r.debut).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Porto-Novo' })
    const rapport = await generer([{ text: consignes({ titre: r.titre, date, ordreDuJour: r.description, participants }) }, partieSon])

    await admin.from('reunions').update({
      rapport, rapport_statut: 'pret', rapport_erreur: null, rapport_genere_le: new Date().toISOString(), rapport_traductions: {},
    }).eq('id', reunionId)

    // Organisateur et invités de ABED prévenus.
    const { data: invites } = await admin.from('reunion_participants').select('profile_id').eq('reunion_id', reunionId)
    const ids = [...new Set([r.organisateur_id, ...(invites ?? []).map(i => i.profile_id)])]
    await admin.from('notifications').insert(ids.map(user_id => ({
      user_id, titre: 'Rapport de réunion disponible', message: `Le compte rendu de « ${r.titre} » a été rédigé.`, lien: `/reunions/${reunionId}`,
    })))
  } catch (e) {
    console.error('[rapport-ia]', e)
    await admin.from('reunions').update({ rapport_statut: 'erreur', rapport_erreur: (e as Error).message.slice(0, 300) }).eq('id', reunionId)
  } finally {
    await admin.storage.from(BUCKET_AUDIO).remove([chemin]).catch(() => {})
    if (fichierGemini) await fetch(`${API}/v1beta/${fichierGemini}?key=${process.env.GEMINI_API_KEY}`, { method: 'DELETE' }).catch(() => {})
  }
}

export async function traduireRapport(rapport: RapportReunion, langue: string): Promise<RapportReunion> {
  const nom = LANGUES[langue]
  if (!nom) throw new Error('Langue non prise en charge')
  return generer([{
    text: `Traduis fidèlement ce compte rendu de réunion en ${nom}. Garde exactement la même structure et les mêmes noms de personnes ; ne traduis pas les noms propres. Réponds uniquement avec le JSON traduit.\n\n${JSON.stringify(rapport)}`,
  }])
}

