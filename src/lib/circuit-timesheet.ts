// Circuit de validation d'un timesheet :
//   prestataire → superviseur → CAF → DE (autorisation finale).
// Exception : quand le prestataire à crédit EST le/la DE, personne ne peut
// s'auto-autoriser — le circuit s'arrête à la CAF, dont la validation vaut
// autorisation de paiement.
export function circuitSArreteALaCAF(prestataire: {
  type_emploi?: string | null; role?: string | null; titre?: string | null
} | null | undefined): boolean {
  return prestataire?.type_emploi === 'prestataire_credit'
    && (prestataire.role === 'de' || prestataire.titre === 'directeur_executif')
}
