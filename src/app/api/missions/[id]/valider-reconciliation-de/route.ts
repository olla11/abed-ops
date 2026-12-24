import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-server'
import { sendEmail } from '@/lib/resend'
import { notifyMissionUser } from '@/lib/mission-notify'
import { ajouterAuPayRoll } from '@/lib/pay-roll'
import { appliquerAbandonCredit } from '@/lib/dons'
import { accordGenre } from '@/lib/genre'

// POST /api/missions/[id]/valider-reconciliation-de
// body: { action: 'valider' | 'rejeter', commentaire?: string }
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient()
  const { id } = await params
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'non authentifié' }, { status: 401 })

  const admin = createAdminClient()
  const { data: deProfile } = await admin.from('profiles').select('civilite').eq('role', 'de').eq('archived', false).maybeSingle()
  const auDirecteur = accordGenre(deProfile?.civilite, 'au Directeur Exécutif', 'à la Directrice Exécutive')
  const parLeDirecteur = accordGenre(deProfile?.civilite, 'par le Directeur Exécutif', 'par la Directrice Exécutive')

  const { data: profile } = await supabase
    .from('profiles').select('role, nom, prenoms').eq('id', user.id).single()
  if (!profile || !['de', 'admin'].includes(profile.role)) {
    return NextResponse.json({ error: `Accès réservé ${auDirecteur}` }, { status: 403 })
  }

  const { action, commentaire } = await req.json()
  if (!['valider', 'rejeter'].includes(action)) {
    return NextResponse.json({ error: 'action invalide' }, { status: 400 })
  }
  if (action === 'rejeter' && !commentaire?.trim()) {
    return NextResponse.json({ error: 'Un commentaire est requis pour le rejet' }, { status: 400 })
  }

  const { data: mission } = await admin
    .from('missions')
    .select(`
      *,
      missionnaire:profiles!missions_missionnaire_id_fkey(id, nom, prenoms, email)
    `)
    .eq('id', id)
    .single()

  if (!mission) return NextResponse.json({ error: 'Mission introuvable' }, { status: 404 })
  if (mission.status !== 'reconciliation_de') {
    return NextResponse.json({ error: 'Cette mission n\'est pas en attente d\'autorisation DE' }, { status: 400 })
  }

  if (action === 'rejeter') {
    await admin.from('missions').update({
      status: 'reconciliation',
      reconciliation_commentaire: commentaire,
    }).eq('id', id)

    await notifyMissionUser(admin, {
      userId: mission.missionnaire_id,
      missionId: id,
      titre: 'Réconciliation rejetée — à corriger',
      message: `Votre réconciliation pour la mission ${mission.reference ?? ''} a été rejetée ${parLeDirecteur}. Commentaire : ${commentaire}`,
      lien: `/missions/${id}/reconciliation`,
    })

    return NextResponse.json({ ok: true, status: 'reconciliation' })
  }

  // Autoriser : clôturer définitivement la mission
  await admin.from('missions').update({
    status: 'cloture',
    reconciliation_commentaire: null,
    reconciliation_de_valide_par: user.id,
    reconciliation_de_valide_le: new Date().toISOString(),
  }).eq('id', id)

  const missionnaire = mission.missionnaire as any

  // solde_missionnaire (trigger DB : montant_recu - total_depenses) est NÉGATIF
  // quand le missionnaire a dépensé plus qu'il n'a reçu de ABED avant le
  // départ — c'est ce cas-là (mission à crédit, ou sur avance insuffisante)
  // qui doit déclencher un paiement, pas l'inverse : un solde POSITIF veut
  // dire que le missionnaire a reçu plus qu'il n'a dépensé, donc un reliquat
  // à RESTITUER à ABED, jamais un montant à lui verser. Même formule que
  // "Montant dû par ABED" / "Reste dû par ABED" affichée au missionnaire au
  // moment de la réconciliation (ReconciliationForm.tsx, abedDoit) : jamais
  // pour une mission financée par un partenaire (a_charge_partenaire, pas un
  // paiement au missionnaire), ni pour le mode "totalité reçue avant départ"
  // (déjà intégralement réglé, même si le missionnaire a dépensé plus que
  // prévu). Un don ABED Héritage "abandon_credit" réduit ce montant.
  const montantDuBrut = (!mission.a_charge_partenaire && mission.mode_financement !== 'totalite_avant')
    ? Math.max(0, -(mission.solde_missionnaire ?? 0))
    : 0
  const montantDu = await appliquerAbandonCredit(admin, id, montantDuBrut, user.id)
  if (montantDu > 0) {
    await ajouterAuPayRoll(admin, {
      sourceType: 'reconciliation_mission',
      sourceId: id,
      reference: mission.reference,
      beneficiaireId: mission.missionnaire_id,
      beneficiaireNom: missionnaire ? `${missionnaire.prenoms} ${missionnaire.nom}` : mission.objet,
      objet: `Réconciliation mission — ${mission.objet}`,
      montant: montantDu,
    })
  }
  const rapport = mission.rapport as any ?? {}
  const pf = (mission.point_financier as any[]) ?? []
  const fmtDate = (d: string | null) => d ? new Date(d).toLocaleDateString('fr-FR') : '—'

  const modeLabel: Record<string, string> = {
    credit: 'À crédit',
    avance: 'Sur avance',
    totalite_avant: 'Totalité reçue avant départ',
  }

  const pointFinancierHtml = pf.map((l: any) =>
    `<tr><td>${l.libelle}</td><td>${l.quantite}</td><td>${Number(l.pu).toLocaleString('fr-FR')} XOF</td><td><strong>${Number(l.montant).toLocaleString('fr-FR')} XOF</strong></td></tr>`
  ).join('')

  const emailHtml = `
    <div style="font-family: Arial, sans-serif; max-width: 700px; margin: 0 auto;">
      <div style="background: #63a521; color: white; padding: 20px 28px; border-radius: 8px 8px 0 0;">
        <h1 style="margin:0; font-size: 22px;">ABED-ONG — Rapport de mission clôturée</h1>
      </div>
      <div style="background: #f9fafb; padding: 24px 28px; border: 1px solid #e5e7eb; border-top: none; border-radius: 0 0 8px 8px;">
        <table style="width:100%; border-collapse:collapse; margin-bottom:20px;">
          <tr><td style="font-weight:600; width:200px; padding:6px 0;">Référence</td><td>${mission.reference ?? mission.id}</td></tr>
          <tr><td style="font-weight:600; padding:6px 0;">Objet</td><td>${mission.objet}</td></tr>
          <tr><td style="font-weight:600; padding:6px 0;">Lieu</td><td>${mission.lieu}</td></tr>
          <tr><td style="font-weight:600; padding:6px 0;">Missionnaire</td><td>${missionnaire?.prenoms} ${missionnaire?.nom}</td></tr>
          <tr><td style="font-weight:600; padding:6px 0;">Période</td><td>${fmtDate(mission.date_depart)} → ${fmtDate(mission.date_retour)}</td></tr>
          <tr><td style="font-weight:600; padding:6px 0;">Mode financement</td><td>${modeLabel[mission.mode_financement ?? ''] ?? '—'}</td></tr>
        </table>

        <h3 style="color:#63a521; border-bottom:1px solid #e5e7eb; padding-bottom:8px;">Rapport de mission</h3>
        <table style="width:100%; border-collapse:collapse; margin-bottom:20px;">
          <tr><td style="font-weight:600; width:200px; padding:6px 0; vertical-align:top;">Objectifs</td><td>${rapport.objectifs ?? '—'}</td></tr>
          <tr><td style="font-weight:600; padding:6px 0; vertical-align:top;">Activités</td><td>${rapport.activites ?? '—'}</td></tr>
          <tr><td style="font-weight:600; padding:6px 0; vertical-align:top;">Résultats</td><td>${rapport.resultats ?? '—'}</td></tr>
          <tr><td style="font-weight:600; padding:6px 0; vertical-align:top;">Difficultés</td><td>${rapport.difficultes ?? '—'}</td></tr>
          <tr><td style="font-weight:600; padding:6px 0; vertical-align:top;">Suite à donner</td><td>${rapport.suite ?? '—'}</td></tr>
        </table>

        <h3 style="color:#63a521; border-bottom:1px solid #e5e7eb; padding-bottom:8px;">Point financier</h3>
        <table style="width:100%; border-collapse:collapse; margin-bottom:16px; font-size:14px;">
          <thead><tr style="background:#f3f4f6;"><th style="padding:8px; text-align:left;">Libellé</th><th style="padding:8px; text-align:left;">Qté</th><th style="padding:8px; text-align:left;">P.U.</th><th style="padding:8px; text-align:left;">Montant</th></tr></thead>
          <tbody>${pointFinancierHtml}</tbody>
        </table>
        <table style="width:100%; max-width:400px; border-collapse:collapse; margin-left:auto;">
          <tr><td style="padding:6px 0;">Total dépenses</td><td style="text-align:right; font-weight:600;">${Number(mission.total_depenses ?? 0).toLocaleString('fr-FR')} XOF</td></tr>
        </table>

        <p style="margin-top:24px; font-size:12px; color:#6b7280;">
          Ce rapport a été autorisé le ${new Date().toLocaleDateString('fr-FR')} ${parLeDirecteur} (après validation AAF et CAF).
        </p>
      </div>
    </div>
  `

  // Notifier le missionnaire
  await notifyMissionUser(admin, {
    userId: mission.missionnaire_id,
    missionId: id,
    titre: 'Réconciliation autorisée — mission clôturée',
    message: `Votre réconciliation pour la mission ${mission.reference ?? ''} a été autorisée ${parLeDirecteur}. La mission est définitivement clôturée.`,
  })

  // Envoyer email au DE/DP/CAF/AAF pour archivage
  const { data: gestionnaires } = await admin
    .from('profiles').select('email, id').in('role', ['de', 'dp', 'caf', 'aaf'])

  const emails = (gestionnaires ?? []).map(g => g.email).filter(Boolean)
  if (emails.length > 0) {
    try {
      await sendEmail({
        to: emails,
        subject: `[ABED] Rapport consolidé — Mission ${mission.reference ?? mission.id}`,
        html: emailHtml,
      })
    } catch (e) {
      console.error('[Email] Échec envoi rapport autorisation DE:', e)
    }
  }

  // Notifications internes
  for (const g of gestionnaires ?? []) {
    if (g.id !== user.id) {
      await admin.from('notifications').insert({
        user_id: g.id,
        titre: `Réconciliation clôturée — Mission ${mission.reference ?? id}`,
        message: `La réconciliation de la mission ${mission.objet} (${mission.reference ?? ''}) a été autorisée ${parLeDirecteur}. Rapport archivé par email.`,
        lien: `/missions/${id}`,
      })
    }
  }

  return NextResponse.json({ ok: true, status: 'cloture' })
}
