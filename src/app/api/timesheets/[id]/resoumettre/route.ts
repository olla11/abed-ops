import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase-server'
import { factureDepuisFeuilleDeposee, type FactureCredit } from '@/lib/facture-credit'

export const maxDuration = 60

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'non authentifie' }, { status: 401 })

  const { data: soum } = await supabase
    .from('soumissions')
    .select('id, prestataire_id, manager_id, status, periode_mois, periode_annee, facture_credit')
    .eq('id', id).single()

  if (!soum) return NextResponse.json({ error: 'introuvable' }, { status: 404 })
  if (soum.prestataire_id !== user.id) return NextResponse.json({ error: 'acces refuse' }, { status: 403 })

  const correctableStatuses = ['corrections_tech', 'corrections_caf', 'rejete_tech', 'rejete_caf', 'refuse_de']
  if (!correctableStatuses.includes(soum.status)) {
    return NextResponse.json({ error: 'Ce dossier ne peut pas être resoumis.' }, { status: 400 })
  }

  const body = await req.json()
  const { fichier_timesheet_url, fichier_livrable_url, fichier_facture_url } = body

  const updates: Record<string, any> = {
    status: 'soumis',
    commentaire_manager: null,
    commentaire_caf: null,
    heures_retenues: null,
    justification_heures: null,
    montant_caf: null,
    valide_par: null,
    valide_le: null,
    caf_valide_par: null,
    caf_valide_le: null,
  }

  if (fichier_timesheet_url) updates.fichier_timesheet_url = fichier_timesheet_url
  if (fichier_livrable_url) updates.fichier_livrable_url = fichier_livrable_url
  if (fichier_facture_url) updates.fichier_facture_url = fichier_facture_url

  // Service role pour contourner RLS WITH CHECK sur le statut
  const admin = createAdminClient()

  // Feuille annuelle (crédit) : nouvelle feuille → facture recalculée (même numéro).
  if (soum.periode_mois == null && soum.facture_credit && fichier_timesheet_url) {
    const res = await factureDepuisFeuilleDeposee(admin, {
      prestataireId: soum.prestataire_id, exercice: Number(soum.periode_annee),
      chemin: fichier_timesheet_url, existante: soum.facture_credit as FactureCredit,
    })
    if ('erreur' in res) return NextResponse.json({ error: res.erreur }, { status: 400 })
    updates.facture_credit = res.facture
    updates.heures_declarees = res.facture.totalHeures
  }
  const { error } = await admin.from('soumissions').update(updates).eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })

  await supabase.from('notifications').insert({
    user_id: soum.manager_id,
    titre: 'Dossier corrigé et resoumis',
    message: `Le prestataire a resoumis son dossier pour révision.`,
    lien: '/timesheets?onglet=validation',
  })

  return NextResponse.json({ ok: true })
}
