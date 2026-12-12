import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase-server'
import { estAAF } from '@/lib/roles'

// Les justificatifs sont téléversés dans le bucket privé « timesheets »
// (voir /api/timesheets/upload, slot « tdr_facture »).
const BUCKET_JUSTIFICATIFS = 'timesheets'

// Mêmes règles pour modifier et supprimer qu'à l'ajout : AAF (CAF compris)
// pendant l'exécution active ; une fois clôturé, plus rien n'est modifiable —
// sauf réouverture exceptionnelle autorisée par la trésorière générale, et
// dans ce cas réservée au CAF seul.
async function verifierDroits(id: string, action: 'modifier' | 'supprimer') {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { erreur: NextResponse.json({ error: 'non authentifié' }, { status: 401 }) }

  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  const role = profile?.role ?? ''

  const admin = createAdminClient()
  const { data: tdr } = await admin.from('tdrs').select('id, statut, reouverte').eq('id', id).single()
  if (!tdr) return { erreur: NextResponse.json({ error: 'TdR introuvable' }, { status: 404 }) }

  const enReouverture = tdr.statut === 'cloture' && tdr.reouverte
  if (enReouverture) {
    if (role !== 'caf' && !['admin', 'superadmin'].includes(role)) {
      return { erreur: NextResponse.json({ error: 'Pendant une réouverture, seul le CAF peut corriger les factures.' }, { status: 403 }) }
    }
  } else {
    if (!estAAF(role) && !['admin', 'superadmin'].includes(role)) {
      return { erreur: NextResponse.json({ error: 'accès réservé à l\'AAF' }, { status: 403 }) }
    }
    if (tdr.statut !== 'actif') {
      const verbe = action === 'modifier' ? 'se modifient' : 'se suppriment'
      return { erreur: NextResponse.json({ error: `Les factures ne ${verbe} que pendant l'exécution active du TdR.` }, { status: 409 }) }
    }
  }
  return { admin }
}

async function supprimerFichier(admin: ReturnType<typeof createAdminClient>, chemin: string | null | undefined) {
  if (!chemin) return
  const { error } = await admin.storage.from(BUCKET_JUSTIFICATIFS).remove([chemin])
  if (error) console.error('[tdr factures] justificatif non supprimé du stockage :', chemin, error.message)
}

// PATCH — corriger une facture (description, montant, date, justificatif).
// fichier_url : absent = inchangé ; null = justificatif retiré ; chemin =
// nouveau justificatif (l'ancien est alors effacé du stockage).
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string; factureId: string }> }) {
  const { id, factureId } = await params
  const droits = await verifierDroits(id, 'modifier')
  if (droits.erreur) return droits.erreur
  const admin = droits.admin!

  const body = await req.json().catch(() => null)
  const { description, montant, date_facture } = body ?? {}
  if (!description?.trim()) return NextResponse.json({ error: 'Description requise' }, { status: 400 })
  if (!montant || +montant <= 0) return NextResponse.json({ error: 'Montant invalide' }, { status: 400 })

  const { data: existante } = await admin.from('tdr_factures')
    .select('id, fichier_url').eq('id', factureId).eq('tdr_id', id).single()
  if (!existante) return NextResponse.json({ error: 'Facture introuvable' }, { status: 404 })

  const changeFichier = body && 'fichier_url' in body && (body.fichier_url ?? null) !== existante.fichier_url
  const maj: Record<string, unknown> = {
    description: description.trim(),
    montant: +montant,
    date_facture: date_facture || null,
  }
  if (changeFichier) maj.fichier_url = body.fichier_url || null

  const { error } = await admin.from('tdr_factures').update(maj).eq('id', factureId).eq('tdr_id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })

  if (changeFichier) await supprimerFichier(admin, existante.fichier_url)
  return NextResponse.json({ ok: true })
}

// DELETE — supprime la facture et son justificatif du stockage.
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string; factureId: string }> }) {
  const { id, factureId } = await params
  const droits = await verifierDroits(id, 'supprimer')
  if (droits.erreur) return droits.erreur
  const admin = droits.admin!

  const { data: supprimee, error } = await admin.from('tdr_factures')
    .delete().eq('id', factureId).eq('tdr_id', id)
    .select('fichier_url').maybeSingle()
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })

  await supprimerFichier(admin, supprimee?.fichier_url)
  return NextResponse.json({ ok: true })
}
