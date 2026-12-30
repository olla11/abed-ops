// Utilisable côté client et serveur (aucune dépendance).

// Jours fériés à date fixe au Bénin. Les fêtes mobiles (Tabaski, Ramadan,
// Pâques, Ascension, Pentecôte) ne sont pas comptées : le nombre de jours
// décomptés peut être corrigé à la main au moment de la création.
const FERIES_FIXES = ['01-01', '01-10', '05-01', '08-01', '08-15', '11-01', '12-25']

// Jours ouvrés (lun-ven hors fériés fixes) entre deux dates incluses,
// ventilés par année : un congé du 22/12 au 02/01 se décompte sur deux soldes.
export function joursOuvresParAnnee(debut: string, fin: string): Record<number, number> {
  const res: Record<number, number> = {}
  const d = new Date(`${debut}T12:00:00Z`)
  const f = new Date(`${fin}T12:00:00Z`)
  while (d <= f) {
    const j = d.getUTCDay()
    const iso = d.toISOString().slice(0, 10)
    if (j !== 0 && j !== 6 && !FERIES_FIXES.includes(iso.slice(5))) {
      const a = d.getUTCFullYear()
      res[a] = (res[a] ?? 0) + 1
    }
    d.setUTCDate(d.getUTCDate() + 1)
  }
  return res
}

export const total = (m: Record<number, number>) => Object.values(m).reduce((s, n) => s + n, 0)
