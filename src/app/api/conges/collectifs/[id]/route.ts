import { NextRequest, NextResponse } from 'next/server'
import { revalidateTag } from 'next/cache'
import { createClient, createAdminClient } from '@/lib/supabase-server'
import { annulerCongeCollectif, peutGererCongesCollectifs } from '@/lib/conges-collectifs'

export const maxDuration = 60

// Annule un congé collectif : supprime les congés créés, rend les jours
// décomptés et prévient les personnes concernées.
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })
  const { data: me } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (!peutGererCongesCollectifs(me?.role)) return NextResponse.json({ error: 'Réservé aux RH et à la direction.' }, { status: 403 })

  const email = req.nextUrl.searchParams.get('email') === '1'
  try {
    const r = await annulerCongeCollectif(createAdminClient(), user.id, id, email)
    revalidateTag('conges', 'max')
    return NextResponse.json(r)
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Annulation impossible.' }, { status: 400 })
  }
}
