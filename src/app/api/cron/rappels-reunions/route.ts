import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-server'
import { envoyerRappelsDus, renvoyerInvitationsEnAttente } from '@/lib/reunions-rappels'

export const maxDuration = 120

// Appelée toutes les 5 minutes par Supabase (pg_cron) : le plan Vercel actuel
// ne lance ses tâches qu'une fois par jour. Envoie les rappels 30 min avant
// chaque réunion et renvoie, une fois, les invitations des réunions
// programmées avant l'arrivée des réponses Oui / Non / Peut-être.
export async function GET(req: Request) {
  if (req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const admin = createAdminClient()
  const rappels = await envoyerRappelsDus(admin)
  const invitations = await renvoyerInvitationsEnAttente(admin)
  return NextResponse.json({ ok: true, rappels, invitations })
}
