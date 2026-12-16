import { NextRequest, NextResponse, after } from 'next/server'
import { accesReunion } from '@/lib/reunions-acces'
import { redigerRapport } from '@/lib/rapport-ia'

// La rédaction (envoi du son à Gemini + réponse) peut prendre 1 à 3 minutes.
export const maxDuration = 300

// GET — état et contenu du rapport (toute personne qui voit la réunion).
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const a = await accesReunion(id)
  if (!a?.lecture) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
  const r = a.reunion
  return NextResponse.json({ statut: r.rapport_statut, rapport: r.rapport, erreur: r.rapport_erreur, genere_le: r.rapport_genere_le, traductions: r.rapport_traductions ?? {} })
}

// POST { chemin, mime } — lance la rédaction à partir d'un son déjà déposé
// dans le stockage (voir ./envoi). Réservé à l'organisateur / admin.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const a = await accesReunion(id)
  if (!a?.gestion) return NextResponse.json({ error: 'Réservé à l\'organisateur' }, { status: 403 })
  if (!process.env.GEMINI_API_KEY) return NextResponse.json({ error: 'L\'IA n\'est pas configurée (clé Gemini absente).' }, { status: 503 })
  const body = await req.json().catch(() => null)
  const chemin = typeof body?.chemin === 'string' ? body.chemin : ''
  const mime = typeof body?.mime === 'string' ? body.mime : 'audio/webm'
  if (!chemin.startsWith(`${id}/`) || chemin.includes('..')) return NextResponse.json({ error: 'Fichier invalide' }, { status: 400 })
  if (a.reunion.rapport_statut === 'en_cours') return NextResponse.json({ error: 'Un rapport est déjà en cours de rédaction.' }, { status: 409 })

  await a.admin.from('reunions').update({ rapport_statut: 'en_cours', rapport_erreur: null }).eq('id', id)
  // Rédaction après la réponse : la page interroge GET jusqu'au résultat.
  after(() => redigerRapport(a.admin, id, chemin, mime))
  return NextResponse.json({ ok: true })
}
