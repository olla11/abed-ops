// Lecture d'une feuille de temps annuelle Excel (modèle ABED ou fichier
// équivalent) : une ligne par activité avec au moins les colonnes « Date »,
// « Domaine » et « Heures ». Utilisable côté navigateur (aperçu) et serveur
// (calcul de la facture). Les valeurs sont lues telles quelles, sans
// dépendre des formules du classeur.
import type { WorkBook } from 'xlsx'

export type LectureFeuilleTemps = {
  total: number
  heuresParMois: number[]                         // 12 valeurs, janvier → décembre
  domaines: { domaine: string; heures: number }[] // ordre d'apparition
  lignes: number
  horsExercice: number                            // lignes datées d'une autre année
  erreur: string | null
}

const norm = (v: unknown) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase()
const arrondi = (n: number) => Math.round(n * 100) / 100

function enDate(v: unknown): Date | null {
  if (v instanceof Date && !isNaN(v.getTime())) return v
  if (typeof v === 'number' && v > 20000 && v < 80000) {           // numéro de série Excel
    return new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000)
  }
  if (typeof v === 'string') {
    const m = v.trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/)
    if (m) return new Date(Date.UTC(+m[3], +m[2] - 1, +m[1]))
    const iso = v.trim().match(/^(\d{4})-(\d{2})-(\d{2})/)
    if (iso) return new Date(Date.UTC(+iso[1], +iso[2] - 1, +iso[3]))
  }
  return null
}

function enNombre(v: unknown): number {
  if (typeof v === 'number') return v
  const n = Number(String(v ?? '').replace(/\s/g, '').replace(',', '.'))
  return isFinite(n) ? n : 0
}

export function lireFeuilleTemps(XLSX: typeof import('xlsx'), wb: WorkBook, exercice: number): LectureFeuilleTemps {
  const vide: LectureFeuilleTemps = { total: 0, heuresParMois: Array(12).fill(0), domaines: [], lignes: 0, horsExercice: 0, erreur: null }
  // Onglet « Feuille de temps… » en priorité, sinon le premier qui a les bonnes colonnes.
  const noms = [...wb.SheetNames].sort((a, b) => Number(!norm(a).startsWith('feuille de temps')) - Number(!norm(b).startsWith('feuille de temps')))
  for (const nom of noms) {
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[nom], { header: 1, raw: true, defval: null })
    const iEntete = rows.findIndex(r => Array.isArray(r) && r.some(c => norm(c) === 'date') && r.some(c => norm(c).includes('heure')))
    if (iEntete < 0) continue
    const entete = (rows[iEntete] as unknown[]).map(norm)
    const cDate = entete.findIndex(c => c === 'date')
    const cDom = entete.findIndex(c => c.startsWith('domaine'))
    const cH = entete.findIndex(c => c.includes('heure') && !c.includes('base'))
    if (cDate < 0 || cH < 0) continue

    const res = { ...vide, heuresParMois: Array(12).fill(0) as number[] }
    const parDomaine = new Map<string, number>()
    for (const r of rows.slice(iEntete + 1) as unknown[][]) {
      if (!Array.isArray(r)) continue
      if (norm(r[cDate]).startsWith('total')) break
      const d = enDate(r[cDate])
      const h = enNombre(r[cH])
      if (!d || h <= 0) continue
      if (d.getUTCFullYear() !== exercice) { res.horsExercice++; continue }
      res.lignes++
      res.total += h
      res.heuresParMois[d.getUTCMonth()] += h
      const dom = String((cDom >= 0 ? r[cDom] : null) ?? '').trim() || 'Activités diverses'
      parDomaine.set(dom, (parDomaine.get(dom) ?? 0) + h)
    }
    res.total = arrondi(res.total)
    res.heuresParMois = res.heuresParMois.map(arrondi)
    res.domaines = [...parDomaine].map(([domaine, heures]) => ({ domaine, heures: arrondi(heures) }))
    if (res.lignes === 0) {
      res.erreur = res.horsExercice > 0
        ? `Aucune activité datée de ${exercice} dans la feuille de temps (${res.horsExercice} ligne(s) d'une autre année).`
        : `Aucune activité avec des heures trouvée dans la feuille de temps.`
    }
    return res
  }
  return { ...vide, erreur: 'Colonnes « Date » et « Heures » introuvables : utilisez le modèle de feuille de temps annuelle.' }
}
