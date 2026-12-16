import { NextRequest, NextResponse } from 'next/server'
import { accesReunion } from '@/lib/reunions-acces'
import { BUCKET_AUDIO, TAILLE_MAX_AUDIO } from '@/lib/rapport-ia'

// POST { mime, taille } — lien d'envoi signé (à usage unique) pour déposer le
// son de la réunion directement dans le stockage privé, sans passer par le
// serveur (limité à 4,5 Mo par requête).
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const a = await accesReunion(id)
  if (!a?.gestion) return NextResponse.json({ error: 'Réservé à l\'organisateur' }, { status: 403 })
  const body = await req.json().catch(() => null)
  const mime = String(body?.mime ?? '').split(';')[0]
  const taille = Number(body?.taille)
  if (!/^(audio\/|video\/(webm|mp4)$)/.test(mime)) return NextResponse.json({ error: 'Format non pris en charge : envoyez un fichier audio, ou une vidéo .webm / .mp4.' }, { status: 400 })
  if (!Number.isFinite(taille) || taille <= 0) return NextResponse.json({ error: 'Fichier vide' }, { status: 400 })
  if (taille > TAILLE_MAX_AUDIO) return NextResponse.json({ error: `Fichier trop lourd (${Math.round(taille / 1048576)} Mo, maximum 50 Mo). Pour une longue vidéo, envoyez plutôt le son seul.` }, { status: 400 })

  const ext = mime.includes('mp4') || mime.includes('m4a') ? 'm4a' : mime.includes('mpeg') ? 'mp3' : mime.includes('wav') ? 'wav' : mime.includes('ogg') ? 'ogg' : 'webm'
  const chemin = `${id}/${Date.now()}.${ext}`
  const { data, error } = await a.admin.storage.from(BUCKET_AUDIO).createSignedUploadUrl(chemin)
  if (error || !data) return NextResponse.json({ error: error?.message ?? 'Envoi impossible' }, { status: 400 })
  return NextResponse.json({ chemin, jeton: data.token })
}
