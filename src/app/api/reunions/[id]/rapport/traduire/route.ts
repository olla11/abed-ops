import { NextRequest, NextResponse } from 'next/server'
import { accesReunion } from '@/lib/reunions-acces'
import { traduireRapport, LANGUES, type RapportReunion } from '@/lib/rapport-ia'

export const maxDuration = 60

// POST { langue } — traduction du rapport (gardée pour les fois suivantes).
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const a = await accesReunion(id)
  if (!a?.lecture) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
  const body = await req.json().catch(() => null)
  const langue = String(body?.langue ?? '')
  if (!LANGUES[langue]) return NextResponse.json({ error: 'Langue non prise en charge' }, { status: 400 })
  const r = a.reunion
  if (r.rapport_statut !== 'pret' || !r.rapport) return NextResponse.json({ error: 'Pas encore de rapport à traduire' }, { status: 409 })
  const deja = (r.rapport_traductions ?? {})[langue]
  if (deja) return NextResponse.json({ traduction: deja })
  try {
    const traduction = await traduireRapport(r.rapport as RapportReunion, langue)
    await a.admin.from('reunions').update({ rapport_traductions: { ...(r.rapport_traductions ?? {}), [langue]: traduction } }).eq('id', id)
    return NextResponse.json({ traduction })
  } catch (e) {
    return NextResponse.json({ error: `Traduction impossible : ${(e as Error).message}` }, { status: 502 })
  }
}
