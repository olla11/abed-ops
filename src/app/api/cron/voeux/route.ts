import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-server'
import { dateBenin } from '@/lib/fetes'
import { envoyerVoeux, type FeteVoeux } from '@/lib/voeux'

// Rédaction IA d'un message par personne : prévoir quelques minutes.
export const maxDuration = 300

// Tâche automatique (vercel.json) : le 25 décembre (Noël) et le 1er janvier
// (Nouvel An), vers 8 h au Bénin. Un déclenchement manuel un autre jour
// demande ?fete=…&force=1. Chaque personne ne reçoit les vœux qu'une fois.
export async function GET(req: Request) {
  if (req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const url = new URL(req.url)
  const d = dateBenin()
  const duJour: FeteVoeux | null = d.mois === 12 && d.jour === 25 ? 'noel' : d.mois === 1 && d.jour === 1 ? 'nouvel_an' : null
  const demandee = url.searchParams.get('fete') as FeteVoeux | null
  const fete = demandee && ['noel', 'nouvel_an'].includes(demandee) ? demandee : duJour
  if (!fete) return NextResponse.json({ ok: true, message: 'Pas de vœux à envoyer aujourd\'hui.' })
  if (fete !== duJour && url.searchParams.get('force') !== '1') {
    return NextResponse.json({ ok: true, message: `Ce n'est pas le jour des vœux « ${fete} » (ajoutez force=1 pour forcer).` })
  }
  const resultat = await envoyerVoeux(createAdminClient(), fete, d.annee)
  return NextResponse.json({ ok: true, fete, annee: d.annee, ...resultat })
}
