'use client'
import { createClient } from '@/lib/supabase-client'

// Dépose le son de la réunion dans le stockage privé (lien signé, sans
// passer par le serveur), puis lance la rédaction du rapport par l'IA.
export async function envoyerPourRapport(idReunion: string, fichier: Blob, mime: string): Promise<void> {
  const type = (mime || fichier.type || 'audio/webm').split(';')[0]
  const r1 = await fetch(`/api/reunions/${idReunion}/rapport/envoi`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mime: type, taille: fichier.size }),
  })
  const j1 = await r1.json().catch(() => ({}))
  if (!r1.ok) throw new Error(j1.error ?? 'Envoi impossible')

  const { error } = await createClient().storage.from('reunions-audio').uploadToSignedUrl(j1.chemin, j1.jeton, fichier, { contentType: type })
  if (error) throw new Error(`Envoi du son impossible : ${error.message}`)

  const r2 = await fetch(`/api/reunions/${idReunion}/rapport`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chemin: j1.chemin, mime: type }),
  })
  const j2 = await r2.json().catch(() => ({}))
  if (!r2.ok) throw new Error(j2.error ?? 'Rédaction du rapport impossible')
}
