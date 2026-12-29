import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase-server'
import { inviterExternes, EMAIL_RE, ROLES_ADMIN_REUNIONS, type Reunion } from '@/lib/reunions'

// POST — envoyer le lien d'accès externe par email (organisateur / admin).
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'non authentifié' }, { status: 401 })
  const admin = createAdminClient()
  const [{ data: moi }, { data: reunion }] = await Promise.all([
    admin.from('profiles').select('role, prenoms, nom').eq('id', user.id).single(),
    admin.from('reunions').select('*').eq('id', id).single(),
  ])
  if (!reunion) return NextResponse.json({ error: 'Réunion introuvable' }, { status: 404 })
  if (reunion.organisateur_id !== user.id && !ROLES_ADMIN_REUNIONS.includes(moi?.role ?? '')) {
    return NextResponse.json({ error: 'Seul l\'organisateur peut inviter des externes.' }, { status: 403 })
  }
  if (reunion.annulee) return NextResponse.json({ error: 'Réunion annulée' }, { status: 409 })
  if (!reunion.lien_externe_actif) return NextResponse.json({ error: 'Le lien externe est désactivé — réactivez-le d\'abord.' }, { status: 409 })

  const body = await req.json().catch(() => null)
  const emails: string[] = Array.isArray(body?.emails)
    ? [...new Set<string>(body.emails.map((e: unknown) => String(e).trim().toLowerCase()).filter((e: string) => EMAIL_RE.test(e)))].slice(0, 50)
    : []
  if (!emails.length) return NextResponse.json({ error: 'Aucune adresse email valide' }, { status: 400 })

  // Une adresse déjà invitée n'est pas ajoutée une 2e fois à la liste (mais
  // l'email est bien renvoyé — utile si l'invité l'a perdu).
  const { data: deja } = await admin.from('reunion_invites_externes').select('email').eq('reunion_id', id).in('email', emails)
  const dejaInvites = new Set((deja ?? []).map(d => d.email))
  const nouveaux = emails.filter(e => !dejaInvites.has(e))
  if (nouveaux.length) await admin.from('reunion_invites_externes').insert(nouveaux.map(email => ({ reunion_id: id, email, envoye_par: user.id })))
  const { data: lignes } = await admin.from('reunion_invites_externes').select('id, email').eq('reunion_id', id).in('email', emails)
  const { envoyes } = await inviterExternes(reunion as Reunion, lignes ?? [], `${moi?.prenoms ?? ''} ${moi?.nom ?? ''}`.trim())
  return NextResponse.json({ ok: true, envoyes })
}
