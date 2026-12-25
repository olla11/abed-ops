// Choix des modèles Gemini « texte » disponibles sur la clé API.
// Google liste aussi des variantes spécialisées (synthèse vocale « -tts »,
// images, audio en direct, embeddings) dont le nom contient « flash » : elles
// ne savent pas converser et ont des quotas gratuits minuscules. On les écarte.

const API = 'https://generativelanguage.googleapis.com'
const SPECIALISES = /tts|image|live|embedding|audio|aqa|robotics|computer-use/i

let enCache: { modeles: string[]; le: number } | null = null

function rang(n: string): number {
  if (/gemini-2\.5-flash$/.test(n)) return 0
  if (/gemini-[\d.]+-flash$/.test(n)) return 1
  if (/flash/.test(n) && !/lite/.test(n) && !/preview|exp/.test(n)) return 2
  if (/flash-lite$/.test(n)) return 3
  if (/flash/.test(n)) return 4
  return 5
}

// Liste ordonnée : d'abord gemini-2.5-flash, puis les autres « flash » stables,
// puis les « flash-lite » (quotas séparés : utiles quand le premier est saturé).
export async function modelesTexteGemini(cle: string): Promise<string[]> {
  if (enCache && Date.now() - enCache.le < 6 * 3600_000) return enCache.modeles
  const j = await fetch(`${API}/v1beta/models?key=${cle}&pageSize=200`).then(r => r.json()).catch(() => ({}))
  const modeles: string[] = (j?.models ?? [])
    .filter((m: any) => (m.supportedGenerationMethods ?? []).includes('generateContent'))
    .map((m: any) => m.name as string)
    .filter((n: string) => /gemini/i.test(n) && !SPECIALISES.test(n))
    .sort((a: string, b: string) => rang(a) - rang(b))
  if (modeles.length) enCache = { modeles, le: Date.now() }
  return modeles
}
