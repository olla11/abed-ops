// Calculs du suivi de badgeage (RH) : journée en cours et point mensuel par
// personne. Toutes les dates/heures sont celles du Bénin (UTC+1 fixe, voir
// badge-jours.ts) — un pointage à 23h30 UTC compte pour le lendemain local.

export const HEURE_LIMITE_ENTREE = 9 * 60  // au-delà : retard
export const HEURE_LIMITE_SORTIE = 17 * 60 // avant : départ anticipé

const DECALAGE_MS = 60 * 60 * 1000

export type PointageReussi = { profile_id: string; type: 'entree' | 'sortie'; horodatage: string; justification: string | null }
export type Conge = { profile_id: string; date_debut: string; date_fin: string }
export type PersonneBadge = { id: string; nom: string; prenoms: string; fonction: string | null; badge_jours_semaine: number[] | null }

export function jourLocal(iso: string): string {
  return new Date(new Date(iso).getTime() + DECALAGE_MS).toISOString().slice(0, 10)
}
export function minutesLocales(iso: string): number {
  const d = new Date(new Date(iso).getTime() + DECALAGE_MS)
  return d.getUTCHours() * 60 + d.getUTCMinutes()
}
export function heureLocale(iso: string): string {
  const m = minutesLocales(iso)
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}
export function fmtDuree(minutes: number): string {
  if (minutes <= 0) return '0 h'
  const h = Math.floor(minutes / 60), m = minutes % 60
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`
}
// Jour de la semaine (0=dimanche) d'une date 'YYYY-MM-DD'.
function jourSemaine(date: string): number {
  return new Date(date + 'T12:00:00Z').getUTCDay()
}
export function planning(p: PersonneBadge): number[] {
  return p.badge_jours_semaine && p.badge_jours_semaine.length ? p.badge_jours_semaine : [1, 2, 3, 4, 5]
}
const NOMS_JOURS = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam']
export function libellePlanning(p: PersonneBadge): string {
  const j = planning(p)
  if (j.length === 5 && [1, 2, 3, 4, 5].every(x => j.includes(x))) return 'Lun → Ven'
  return [...j].sort((a, b) => (a || 7) - (b || 7)).map(x => NOMS_JOURS[x]).join(', ')
}
export function nomJour(date: string): string {
  return NOMS_JOURS[jourSemaine(date)]
}

function enConge(conges: Conge[], profileId: string, date: string): boolean {
  return conges.some(c => c.profile_id === profileId && c.date_debut <= date && c.date_fin >= date)
}

export type JourPersonne = {
  date: string
  attendu: boolean
  conge: boolean
  entree: string | null   // HH:MM
  sortie: string | null
  minutes: number | null  // durée sur place (entrée + sortie)
  retard: boolean
  departAnticipe: boolean
  justification: string | null
  statut: 'present' | 'parti' | 'absent' | 'conge' | 'repos' | 'a_venir' | 'pas_encore'
}

function construireJour(p: PersonneBadge, date: string, aujourdhui: string, pointages: PointageReussi[], conges: Conge[]): JourPersonne {
  const attendu = planning(p).includes(jourSemaine(date))
  const conge = enConge(conges, p.id, date)
  const e = pointages.find(x => x.type === 'entree')
  const s = pointages.find(x => x.type === 'sortie')
  const minutes = e && s ? Math.max(0, minutesLocales(s.horodatage) - minutesLocales(e.horodatage)) : null
  const justifs = [e?.justification, s?.justification].filter(Boolean) as string[]
  let statut: JourPersonne['statut']
  if (date > aujourdhui) statut = 'a_venir'
  else if (e && s) statut = 'parti'
  else if (e) statut = 'present'
  else if (conge) statut = 'conge'
  else if (!attendu) statut = 'repos'
  else statut = date === aujourdhui ? 'pas_encore' : 'absent'
  return {
    date, attendu, conge,
    entree: e ? heureLocale(e.horodatage) : null,
    sortie: s ? heureLocale(s.horodatage) : null,
    minutes,
    retard: !!e && minutesLocales(e.horodatage) > HEURE_LIMITE_ENTREE,
    departAnticipe: !!s && minutesLocales(s.horodatage) < HEURE_LIMITE_SORTIE,
    justification: justifs.length ? justifs.join(' · ') : null,
    statut,
  }
}

// ── Journée ──
export type LigneJour = { personne: PersonneBadge; jour: JourPersonne }
export function suiviDuJour(personnes: PersonneBadge[], pointages: PointageReussi[], conges: Conge[], aujourdhui: string): LigneJour[] {
  return personnes.map(p => ({
    personne: p,
    jour: construireJour(p, aujourdhui, aujourdhui, pointages.filter(x => x.profile_id === p.id && jourLocal(x.horodatage) === aujourdhui), conges),
  }))
}

// ── Mois ──
export type PointMensuel = {
  personne: PersonneBadge
  joursAttendus: number      // jours de planning écoulés, hors congés
  joursPresents: number      // jours avec une entrée (planning ou non)
  presentsSurAttendus: number
  absences: number
  joursConge: number
  retards: number
  departsAnticipes: number
  sortiesManquantes: number  // entrée sans sortie (jours passés)
  minutesTotales: number
  joursComplets: number      // entrée + sortie
  tauxPresence: number       // %
  jours: JourPersonne[]
}

export function joursDuMois(annee: number, mois: number): string[] {
  const n = new Date(Date.UTC(annee, mois, 0)).getUTCDate()
  return Array.from({ length: n }, (_, i) => `${annee}-${String(mois).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`)
}

export function pointMensuel(personnes: PersonneBadge[], pointages: PointageReussi[], conges: Conge[], annee: number, mois: number, aujourdhui: string): PointMensuel[] {
  const jours = joursDuMois(annee, mois).filter(d => d <= aujourdhui)
  return personnes.map(p => {
    const siens = pointages.filter(x => x.profile_id === p.id)
    const parJour = new Map<string, PointageReussi[]>()
    for (const x of siens) {
      const d = jourLocal(x.horodatage)
      if (!parJour.has(d)) parJour.set(d, [])
      parJour.get(d)!.push(x)
    }
    const detail = jours.map(d => construireJour(p, d, aujourdhui, parJour.get(d) ?? [], conges))
    const attendus = detail.filter(j => j.attendu && !j.conge)
    const presentsSurAttendus = attendus.filter(j => j.entree).length
    const joursPresents = detail.filter(j => j.entree).length
    const complets = detail.filter(j => j.minutes != null)
    return {
      personne: p,
      joursAttendus: attendus.length,
      joursPresents,
      presentsSurAttendus,
      absences: detail.filter(j => j.statut === 'absent').length,
      joursConge: detail.filter(j => j.conge && j.attendu).length,
      retards: detail.filter(j => j.retard).length,
      departsAnticipes: detail.filter(j => j.departAnticipe).length,
      sortiesManquantes: detail.filter(j => j.entree && !j.sortie && j.date < aujourdhui).length,
      minutesTotales: complets.reduce((s, j) => s + (j.minutes ?? 0), 0),
      joursComplets: complets.length,
      tauxPresence: attendus.length ? Math.round((presentsSurAttendus / attendus.length) * 100) : 0,
      jours: detail,
    }
  })
}
