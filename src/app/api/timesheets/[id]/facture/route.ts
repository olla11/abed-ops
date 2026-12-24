import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase-server'
import { genererFactureCreditPdf, type FactureCredit, type SignatureFacture } from '@/lib/facture-credit'
import { circuitSArreteALaCAF } from '@/lib/circuit-timesheet'
import { estFeminin } from '@/lib/genre'
import { getTitulaireOfficiel } from '@/lib/titre-principal'

export const maxDuration = 60

// Une signature n'apparaît que si l'étape est réellement franchie : après une
// correction ou un rejet, le dossier repart et les signatures s'effacent.
const SUPERVISEUR_A_SIGNE = ['valide_tech', 'demande_soumise', 'corrections_caf', 'rejete_caf', 'valide_caf', 'autorise_de', 'refuse_de']
const CAF_A_SIGNE = ['valide_caf', 'autorise_de', 'refuse_de']

const ROLES_LECTURE = ['admin', 'superadmin', 'caf', 'de', 'dp', 'aaf', 'rh']

// GET /api/timesheets/[id]/facture — facture PDF générée par MyABED pour une
// feuille de temps annuelle (prestataire à crédit). Lisible par le
// prestataire, son superviseur et les fonctions de validation/paiement.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'non authentifié' }, { status: 401 })

  const admin = createAdminClient()
  const [{ data: soum }, { data: moi }] = await Promise.all([
    admin.from('soumissions')
      .select('id, prestataire_id, manager_id, facture_credit, status, heures_retenues, montant_caf, valide_par, valide_le, caf_valide_par, caf_valide_le, de_valide_par, de_valide_le')
      .eq('id', id).single(),
    admin.from('profiles').select('role').eq('id', user.id).single(),
  ])
  if (!soum?.facture_credit) return NextResponse.json({ error: 'Facture introuvable' }, { status: 404 })
  const autorise = soum.prestataire_id === user.id || soum.manager_id === user.id || ROLES_LECTURE.includes(moi?.role ?? '')
  if (!autorise) return NextResponse.json({ error: 'accès refusé' }, { status: 403 })

  const f = soum.facture_credit as FactureCredit
  const supSigne = SUPERVISEUR_A_SIGNE.includes(soum.status) && !!soum.valide_le
  const cafSigne = CAF_A_SIGNE.includes(soum.status) && !!soum.caf_valide_le
  const deSigne = soum.status === 'autorise_de' && !!soum.de_valide_le

  const supId = (supSigne && soum.valide_par) || soum.manager_id
  // Étape pas encore franchie : l'intitulé s'accorde avec le/la titulaire du poste.
  const [titCaf, titDe] = await Promise.all([getTitulaireOfficiel(admin, 'caf'), getTitulaireOfficiel(admin, 'de')])
  const cafId = (cafSigne && soum.caf_valide_par) || titCaf?.id
  const deId = (deSigne && soum.de_valide_par) || titDe?.id
  const ids = [soum.prestataire_id, supId, cafId, deId, titDe?.id].filter(Boolean) as string[]
  const { data: profils } = await admin.from('profiles').select('id, nom, prenoms, role, titre, type_emploi, civilite, genre').in('id', ids)
  const profil = (id: string | null | undefined) => (profils ?? []).find(p => p.id === id)

  const feminin = (id: string | null | undefined) => {
    const p = profil(id)
    return p?.genre ? p.genre === 'F' : estFeminin(p?.civilite)
  }
  const accord = (id: string | null | undefined, m: string, fem: string) => feminin(id) ? fem : m
  // Autorisation donnée par quelqu'un d'autre que le/la DE (ex. administrateur) :
  // le titre reste celui du poste, précédé de « Pour ».
  const deEnTitre = !deSigne || profil(deId)?.role === 'de'
  const titreDe = deEnTitre
    ? accord(deId, 'Le Directeur Exécutif', 'La Directrice Exécutive')
    : accord(titDe?.id, 'Pour le Directeur Exécutif', 'Pour la Directrice Exécutive')

  const signer = (role: string, id: string | null | undefined, le: string | null): SignatureFacture =>
    ({ role, prenoms: profil(id)?.prenoms, nom: profil(id)?.nom, le })
  const signatures: SignatureFacture[] = [
    signer(accord(soum.prestataire_id, 'Le prestataire', 'La prestataire'), soum.prestataire_id, f.signeLe ?? f.date),
    signer(accord(supId, 'Le superviseur', 'La superviseure'), supId, supSigne ? soum.valide_le : null),
    signer(accord(cafId, 'Le CAF', 'La CAF'), cafSigne ? soum.caf_valide_par : null, cafSigne ? soum.caf_valide_le : null),
  ]
  if (!circuitSArreteALaCAF(profil(soum.prestataire_id))) {
    signatures.push(signer(titreDe, deSigne ? soum.de_valide_par : null, deSigne ? soum.de_valide_le : null))
  }
  const pdf = await genererFactureCreditPdf(f, {
    signatures,
    superviseurF: feminin(supId),
    cafF: feminin(cafId),
    approuveeLe: supSigne ? soum.valide_le : null,
    heuresRetenues: supSigne ? soum.heures_retenues : null,
    montantValide: cafSigne ? soum.montant_caf : null,
  })
  const nomFichier = `Facture_${f.numero}_${f.prestataire.nom.replace(/[^\p{L}\p{N}]+/gu, '_')}.pdf`
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(nomFichier)}`,
      'Cache-Control': 'private, no-store',
    },
  })
}
