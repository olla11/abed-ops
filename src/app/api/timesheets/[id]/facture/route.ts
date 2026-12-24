import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase-server'
import { genererFactureCreditPdf, type FactureCredit } from '@/lib/facture-credit'

export const maxDuration = 60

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
      .select('id, prestataire_id, manager_id, facture_credit, valide_le, status, manager:profiles!soumissions_manager_id_fkey(nom, prenoms)')
      .eq('id', id).single(),
    admin.from('profiles').select('role').eq('id', user.id).single(),
  ])
  if (!soum?.facture_credit) return NextResponse.json({ error: 'Facture introuvable' }, { status: 404 })
  const autorise = soum.prestataire_id === user.id || soum.manager_id === user.id || ROLES_LECTURE.includes(moi?.role ?? '')
  if (!autorise) return NextResponse.json({ error: 'accès refusé' }, { status: 403 })

  const f = soum.facture_credit as FactureCredit
  const sup = soum.manager as any
  const approuvee = !['soumis', 'corrections_tech', 'rejete_tech'].includes(soum.status) && soum.valide_le
  const pdf = await genererFactureCreditPdf(f, {
    approuveeLe: approuvee ? new Date(soum.valide_le).toLocaleDateString('en-CA', { timeZone: 'Africa/Porto-Novo' }) : null,
    superviseur: sup ? `${sup.prenoms ?? ''} ${sup.nom ?? ''}`.trim() : null,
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
