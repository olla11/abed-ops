import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase-server'
import { factureDepuisFeuilleDeposee, type FactureCredit } from '@/lib/facture-credit'
import { periodeLongue } from '@/lib/periode-soumission'

// Dossiers d'une même année encore « vivants » (un rejet libère la place).
const STATUTS_CLOS = ['rejete_tech', 'rejete_caf', 'refuse_de']

export const maxDuration = 60

export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'non authentifie' }, { status: 401 })

  const { data: profile } = await supabase
    .from('profiles').select('manager_id, type_emploi').eq('id', user.id).single()

  if (!profile?.manager_id) {
    return NextResponse.json({ error: 'Aucun responsable technique assigné à votre profil.' }, { status: 400 })
  }

  const body = await req.json()
  const { titre, periode_annee, heures_declarees,
          fichier_timesheet_url, fichier_livrable_url, fichier_facture_url } = body
  // Prestataires à crédit : feuille de temps ANNUELLE (pas de mois).
  const estCredit = profile.type_emploi === 'prestataire_credit'
  const periode_mois = estCredit ? null : body.periode_mois

  if (!titre || (!estCredit && !periode_mois) || !periode_annee || (!estCredit && !heures_declarees)) {
    return NextResponse.json({ error: 'Titre, période et heures déclarées sont obligatoires.' }, { status: 400 })
  }
  if (periode_mois != null && (periode_mois < 1 || periode_mois > 12)) {
    return NextResponse.json({ error: 'Mois invalide.' }, { status: 400 })
  }

  // Timesheet toujours obligatoire ; livrable et facture uniquement pour les autres types (pas direct ni crédit)
  const estDirectOuCredit = ['prestataire_direct', 'prestataire_credit'].includes(profile.type_emploi ?? '')
  if (!fichier_timesheet_url) {
    return NextResponse.json({ error: 'Le fichier timesheet Excel est obligatoire.' }, { status: 400 })
  }
  if (!estDirectOuCredit && (!fichier_livrable_url || !fichier_facture_url)) {
    return NextResponse.json({ error: 'Les trois fichiers sont obligatoires (timesheet Excel, livrable PDF, facture PDF).' }, { status: 400 })
  }
  if (estCredit) {
    const { data: existante } = await supabase.from('soumissions')
      .select('id').eq('prestataire_id', user.id).eq('type', 'timesheet')
      .eq('periode_annee', periode_annee).is('periode_mois', null)
      .not('status', 'in', `(${STATUTS_CLOS.join(',')})`).limit(1)
    if (existante?.length) {
      return NextResponse.json({ error: `Votre feuille de temps annuelle ${periode_annee} a déjà été soumise. Pour la modifier, utilisez « Corriger » dans « Mes soumissions ».` }, { status: 409 })
    }
  }

  // Crédit : MyABED lit la feuille de temps et génère la facture — les heures
  // déclarées sont celles de la feuille, pas une saisie libre.
  let facture: FactureCredit | null = null
  if (estCredit) {
    const res = await factureDepuisFeuilleDeposee(createAdminClient(), {
      prestataireId: user.id, exercice: Number(periode_annee), chemin: fichier_timesheet_url,
      avecPrime: body.avec_prime !== false,
    })
    if ('erreur' in res) return NextResponse.json({ error: res.erreur }, { status: 400 })
    facture = res.facture
  }

  const { data, error } = await supabase.from('soumissions').insert({
    prestataire_id: user.id,
    manager_id: profile.manager_id,
    titre,
    type: 'timesheet',
    periode_mois,
    periode_annee,
    heures_declarees: facture ? facture.totalHeures : heures_declarees,
    facture_credit: facture,
    fichier_timesheet_url,
    fichier_livrable_url,
    fichier_facture_url,
    status: 'soumis',
  }).select('id').single()

  if (error) return NextResponse.json({ error: error.message }, { status: 400 })

  // Notification au manager
  await supabase.from('notifications').insert({
    user_id: profile.manager_id,
    titre: 'Nouveau timesheet à valider',
    message: `${titre} — ${facture ? facture.totalHeures : heures_declarees}h déclarées pour ${periodeLongue(periode_mois, periode_annee)}`,
    lien: '/timesheets?onglet=validation',
  })

  return NextResponse.json({ ok: true, id: data.id, facture })
}
