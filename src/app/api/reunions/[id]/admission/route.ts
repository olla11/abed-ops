import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase-server'
import { ROLES_ADMIN_REUNIONS } from '@/lib/reunions'

// Appelée par le navigateur du modérateur (organisateur / admin) pendant la
// réunion :
//  - « frappe » : quelqu'un attend en salle d'attente — faut-il le faire
//    entrer automatiquement ? Oui pour les invités de ABED, et pour un
//    externe déjà admis une fois dans cette réunion.
//  - « entre »  : quelqu'un vient d'entrer — un externe est alors marqué
//    « admis » et reviendra directement la prochaine fois.
// Les noms affichés viennent du jeton et ne sont pas modifiables dans la
// salle (readOnlyName), ce qui permet de s'y fier.
const SUFFIXE_INVITE = /\s*\(invité\)\s*$/

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'non authentifié' }, { status: 401 })
  const admin = createAdminClient()
  const [{ data: moi }, { data: reunion }] = await Promise.all([
    admin.from('profiles').select('role').eq('id', user.id).single(),
    admin.from('reunions').select('organisateur_id').eq('id', id).single(),
  ])
  if (!reunion) return NextResponse.json({ error: 'Réunion introuvable' }, { status: 404 })
  if (reunion.organisateur_id !== user.id && !ROLES_ADMIN_REUNIONS.includes(moi?.role ?? '')) {
    return NextResponse.json({ error: 'Réservé aux modérateurs' }, { status: 403 })
  }

  const body = await req.json().catch(() => null)
  const nomAffiche = typeof body?.nom === 'string' ? body.nom.trim() : ''
  if (!nomAffiche) return NextResponse.json({ admettre: false })
  const externe = SUFFIXE_INVITE.test(nomAffiche)
  const nom = nomAffiche.replace(SUFFIXE_INVITE, '').trim()

  if (body?.evenement === 'entre') {
    if (externe) await admin.from('reunion_presences').update({ admis: true }).eq('reunion_id', id).eq('externe', true).eq('nom', nom)
    return NextResponse.json({ ok: true })
  }

  if (externe) {
    const { count } = await admin.from('reunion_presences')
      .select('id', { count: 'exact', head: true }).eq('reunion_id', id).eq('externe', true).eq('nom', nom).eq('admis', true)
    return NextResponse.json({ admettre: (count ?? 0) > 0 })
  }
  // Membre de ABED invité à cette réunion (ou l'organisateur).
  const { data: invites } = await admin.from('reunion_participants')
    .select('profile:profiles!reunion_participants_profile_id_fkey(prenoms, nom)').eq('reunion_id', id)
  const { data: orga } = await admin.from('profiles').select('prenoms, nom').eq('id', reunion.organisateur_id).single()
  const noms = new Set([...(invites ?? []).map((i: any) => i.profile), orga].filter(Boolean).map((p: any) => `${p.prenoms ?? ''} ${p.nom ?? ''}`.trim()))
  return NextResponse.json({ admettre: noms.has(nom) })
}
