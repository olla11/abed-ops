import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase-server'
import { nouvelleSalle, nouveauJetonLien } from '@/lib/jaas'
import { inviterInternes, inviterExternes, debutDepuisSaisie, EMAIL_RE, type Reunion } from '@/lib/reunions'

// POST — créer une réunion (tout membre actif de My ABED).
export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'non authentifié' }, { status: 401 })

  const admin = createAdminClient()
  const { data: moi } = await admin.from('profiles').select('prenoms, nom, archived, registration_status').eq('id', user.id).single()
  if (!moi || moi.archived || moi.registration_status) return NextResponse.json({ error: 'Compte non autorisé' }, { status: 403 })

  const body = await req.json().catch(() => null)
  const titre = typeof body?.titre === 'string' ? body.titre.trim().slice(0, 200) : ''
  const description = typeof body?.description === 'string' ? body.description.trim().slice(0, 2000) : ''
  const debut = debutDepuisSaisie(body?.debut)
  const duree = Number(body?.duree_minutes)
  const participants: string[] = Array.isArray(body?.participants) ? body.participants.filter((x: unknown) => typeof x === 'string' && x !== user.id) : []
  const externes: string[] = Array.isArray(body?.externes)
    ? [...new Set<string>(body.externes.map((e: unknown) => String(e).trim().toLowerCase()).filter((e: string) => EMAIL_RE.test(e)))].slice(0, 50)
    : []

  if (!titre) return NextResponse.json({ error: 'Titre requis' }, { status: 400 })
  if (!debut) return NextResponse.json({ error: 'Date et heure invalides' }, { status: 400 })
  if (!Number.isFinite(duree) || duree < 15 || duree > 600) return NextResponse.json({ error: 'Durée invalide (15 min à 10 h)' }, { status: 400 })
  if (new Date(debut).getTime() < Date.now() - 60 * 60000) return NextResponse.json({ error: 'La date de début est déjà passée' }, { status: 400 })

  // Invités : membres actifs uniquement.
  const { data: valides } = participants.length
    ? await admin.from('profiles').select('id').in('id', participants).eq('archived', false).is('registration_status', null)
    : { data: [] as { id: string }[] }
  const idsInvites = (valides ?? []).map(p => p.id)

  const { data: reunion, error } = await admin.from('reunions').insert({
    titre, description: description || null, debut, duree_minutes: duree,
    organisateur_id: user.id, salle: nouvelleSalle(),
    salle_attente: body?.salle_attente !== false,
    rapport_ia: body?.rapport_ia === true,
    lien_externe_token: nouveauJetonLien(),
  }).select('*').single()
  if (error || !reunion) return NextResponse.json({ error: error?.message ?? 'Création impossible' }, { status: 400 })

  if (idsInvites.length) {
    await admin.from('reunion_participants').insert(idsInvites.map(profile_id => ({ reunion_id: reunion.id, profile_id })))
  }
  const organisateur = `${moi.prenoms ?? ''} ${moi.nom ?? ''}`.trim()
  // L'organisateur choisit à la création d'envoyer ou non les emails
  // d'invitation (la notification dans l'application part toujours).
  const envoyerEmails = body?.envoyer_emails !== false
  await inviterInternes(admin, reunion as Reunion, idsInvites, organisateur, 'invitation', envoyerEmails)
  if (externes.length) {
    const { data: lignes } = await admin.from('reunion_invites_externes')
      .insert(externes.map(email => ({ reunion_id: reunion.id, email, envoye_par: user.id }))).select('id, email')
    if (envoyerEmails) await inviterExternes(reunion as Reunion, lignes ?? [], organisateur)
  }

  return NextResponse.json({ ok: true, id: reunion.id })
}
