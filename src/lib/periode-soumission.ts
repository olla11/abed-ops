// Période d'un timesheet : mensuelle (mois renseigné) ou annuelle (mois vide).
// Les prestataires à crédit soumettent une feuille de temps annuelle.

export const estAnnuelle = (mois: number | null | undefined) => !mois

/** « 6/2026 » ou « Année 2026 ». */
export function periodeCourte(mois: number | null | undefined, annee: number | null | undefined): string {
  return mois ? `${mois}/${annee}` : `Année ${annee}`
}

/** « juin 2026 » ou « l'année 2026 » (à placer après « pour », « de »…). */
export function periodeLongue(mois: number | null | undefined, annee: number | null | undefined): string {
  if (!mois) return `l'année ${annee}`
  return new Date(Number(annee), mois - 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'Africa/Porto-Novo' })
}

/** « juin 2026 » ou « année 2026 » (seul, sans article). */
export function periodeNom(mois: number | null | undefined, annee: number | null | undefined): string {
  return mois ? periodeLongue(mois, annee) : `année ${annee}`
}
