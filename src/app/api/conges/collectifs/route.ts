import { NextRequest, NextResponse } from 'next/server'
import { revalidateTag } from 'next/cache'
import { createClient, createAdminClient } from '@/lib/supabase-server'
import { creerCongeCollectif, peutGererCongesCollectifs } from '@/lib/conges-collectifs'

export const maxDuration = 60

// Crée un congé collectif : un congé approuvé pour tout le personnel actif
// (moins les personnes exclues), avec notification et email facultatif.
export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })
  const { data: me } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (!peutGererCongesCollectifs(me?.role)) return NextResponse.json({ error: 'Réservé aux RH et à la direction.' }, { status: 403 })

  const b = await req.json().catch(() => ({}))
  const titre = String(b.titre ?? '').trim().slice(0, 120)
  const date_debut = String(b.date_debut ?? '')
  const date_fin = String(b.date_fin ?? '')
  const iso = /^\d{4}-\d{2}-\d{2}$/
  if (!titre) return NextResponse.json({ error: 'Donnez un intitulé au congé.' }, { status: 400 })
  if (!iso.test(date_debut) || !iso.test(date_fin) || date_fin < date_debut) return NextResponse.json({ error: 'Dates invalides.' }, { status: 400 })
  const nb = b.nb_jours === null || b.nb_jours === undefined || b.nb_jours === '' ? null : Number(b.nb_jours)
  if (nb !== null && (!Number.isFinite(nb) || nb < 0 || nb > 366)) return NextResponse.json({ error: 'Nombre de jours invalide.' }, { status: 400 })

  try {
    const r = await creerCongeCollectif(createAdminClient(), user.id, {
      titre, date_debut, date_fin, nb_jours: nb,
      decompter: !!b.decompter, prevenir_email: !!b.prevenir_email,
      reference_note: typeof b.reference_note === 'string' ? b.reference_note.slice(0, 120) : null,
      exclus: Array.isArray(b.exclus) ? b.exclus.filter((x: unknown) => typeof x === 'string') : [],
    })
    revalidateTag('conges', 'max')
    return NextResponse.json(r)
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Création impossible.' }, { status: 400 })
  }
}
