// Types et mise en forme du rapport de réunion — partagés entre le serveur
// (rapport-ia.ts) et la page de la réunion.

export type RapportReunion = {
  resume: string
  points: { titre: string; details: string }[]
  decisions: string[]
  actions: { action: string; responsable: string; echeance: string }[]
  en_suspens: string[]
  prochaines_etapes: string
}

export const LANGUES: Record<string, string> = {
  en: 'anglais', es: 'espagnol', pt: 'portugais', de: 'allemand', it: 'italien', ar: 'arabe', zh: 'chinois',
}

// Version texte (copier / télécharger).
export function rapportEnTexte(titre: string, date: string, r: RapportReunion, libelles = FR): string {
  const l: string[] = [`${libelles.compteRendu} — ${titre}`, date, '', `${libelles.resume.toUpperCase()}`, r.resume, '']
  if (r.points.length) { l.push(libelles.points.toUpperCase()); r.points.forEach((p, i) => l.push(`${i + 1}. ${p.titre}`, `   ${p.details}`)); l.push('') }
  if (r.decisions.length) { l.push(libelles.decisions.toUpperCase()); r.decisions.forEach(d => l.push(`• ${d}`)); l.push('') }
  if (r.actions.length) { l.push(libelles.actions.toUpperCase()); r.actions.forEach(a => l.push(`• ${a.action} — ${libelles.responsable} : ${a.responsable} — ${libelles.echeance} : ${a.echeance}`)); l.push('') }
  if (r.en_suspens.length) { l.push(libelles.enSuspens.toUpperCase()); r.en_suspens.forEach(d => l.push(`• ${d}`)); l.push('') }
  if (r.prochaines_etapes) l.push(libelles.prochainesEtapes.toUpperCase(), r.prochaines_etapes, '')
  l.push(libelles.mention)
  return l.join('\n')
}

export const FR = {
  compteRendu: 'Compte rendu de réunion', resume: 'Résumé', points: 'Points abordés', decisions: 'Décisions',
  actions: 'Actions à mener', responsable: 'Responsable', echeance: 'Échéance', enSuspens: 'Points en suspens',
  prochainesEtapes: 'Prochaines étapes', mention: 'Rédigé automatiquement par l\'IA à partir de l\'enregistrement — à relire avant diffusion.',
}
