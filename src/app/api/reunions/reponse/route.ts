import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-server'
import { lireJetonReponse } from '@/lib/reunions-jetons'
import { enregistrerReponse, REPONSES, type Reponse } from '@/lib/reunions-reponse'

// POST — réponse à une invitation depuis le lien de l'email (sans connexion).
// Le lien ouvre une page de confirmation : un simple GET n'enregistre rien,
// les messageries qui vérifient les liens automatiquement ne répondent donc pas à la place de l'invité.
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null)
  const lu = typeof body?.jeton === 'string' ? lireJetonReponse(body.jeton) : null
  if (!lu) return NextResponse.json({ error: 'Lien invalide' }, { status: 400 })
  if (!REPONSES.includes(body?.reponse)) return NextResponse.json({ error: 'Réponse invalide' }, { status: 400 })
  const res = await enregistrerReponse(createAdminClient(), lu.reunionId, lu.cible, body.reponse as Reponse,
    typeof body?.commentaire === 'string' ? body.commentaire : null)
  if ('erreur' in res) return NextResponse.json({ error: res.erreur }, { status: res.statut })
  return NextResponse.json({ ok: true })
}
