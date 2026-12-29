import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase-server'
import { enregistrerReponse, REPONSES, type Reponse } from '@/lib/reunions-reponse'

// POST — réponse d'un membre connecté, depuis la page de la réunion.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'non authentifié' }, { status: 401 })
  const body = await req.json().catch(() => null)
  if (!REPONSES.includes(body?.reponse)) return NextResponse.json({ error: 'Réponse invalide' }, { status: 400 })
  const res = await enregistrerReponse(createAdminClient(), id, { type: 'membre', profileId: user.id }, body.reponse as Reponse,
    typeof body?.commentaire === 'string' ? body.commentaire : null)
  if ('erreur' in res) return NextResponse.json({ error: res.erreur }, { status: res.statut })
  return NextResponse.json({ ok: true })
}
