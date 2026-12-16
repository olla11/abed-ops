import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase-server'
import { configJaas, jetonJaas, fenetreOuverte, verifierQuota, CleJaasInvalide } from '@/lib/jaas'
import { ROLES_ADMIN_REUNIONS } from '@/lib/reunions'

// POST — accès d'un membre de My ABED à la salle : organisateur, invités
// internes et administration. Renvoie le jeton JaaS et enregistre la présence.
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const cfg = configJaas()
  if (!cfg) return NextResponse.json({ error: 'La visioconférence n\'est pas encore configurée (clés 8x8 manquantes).', nonConfigure: true }, { status: 503 })

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'non authentifié' }, { status: 401 })
  const admin = createAdminClient()
  const [{ data: moi }, { data: reunion }, { data: invite }] = await Promise.all([
    admin.from('profiles').select('role, prenoms, nom, email, avatar_url').eq('id', user.id).single(),
    admin.from('reunions').select('*').eq('id', id).single(),
    admin.from('reunion_participants').select('profile_id').eq('reunion_id', id).eq('profile_id', user.id).maybeSingle(),
  ])
  if (!reunion || !moi) return NextResponse.json({ error: 'Réunion introuvable' }, { status: 404 })
  const estOrganisateur = reunion.organisateur_id === user.id
  const estAdmin = ROLES_ADMIN_REUNIONS.includes(moi.role ?? '')
  if (!estOrganisateur && !invite && !estAdmin) return NextResponse.json({ error: 'Vous n\'êtes pas invité(e) à cette réunion.' }, { status: 403 })
  if (reunion.annulee) return NextResponse.json({ error: 'Cette réunion a été annulée.' }, { status: 409 })

  const fenetre = fenetreOuverte(reunion.debut, reunion.duree_minutes, false)
  if (fenetre === 'avant') return NextResponse.json({ error: 'La salle ouvre 1 heure avant le début de la réunion.' }, { status: 409 })
  if (fenetre === 'terminee') return NextResponse.json({ error: 'Cette réunion est terminée.' }, { status: 409 })

  const quota = await verifierQuota(admin, user.id)
  if (!quota.ok) {
    return NextResponse.json({ error: `Le quota mensuel de l'offre gratuite est atteint (${quota.utilises}/${quota.quota} personnes différentes ce mois-ci). Contactez l'administrateur.` }, { status: 429 })
  }

  const nom = `${moi.prenoms ?? ''} ${moi.nom ?? ''}`.trim()
  const moderateur = estOrganisateur || estAdmin
  let jwt: string
  try {
    jwt = jetonJaas(reunion.salle, { id: user.id, nom, email: moi.email, avatar: moi.avatar_url, moderateur })
  } catch (e) {
    console.error('[reunions/jeton]', e)
    const msg = e instanceof CleJaasInvalide
      ? 'La clé 8x8 enregistrée dans Vercel (JAAS_PRIVATE_KEY) est illisible. Recollez tout le contenu du fichier .pk, lignes BEGIN et END comprises, puis redéployez.'
      : 'Impossible de préparer l\'accès à la salle.'
    return NextResponse.json({ error: msg }, { status: 500 })
  }
  // Déjà entré(e) dans cette réunion : retour direct, sans l'écran d'avant
  // réunion (nom, caméra) — la salle d'attente ne concerne pas les membres.
  const { count: entreesPrecedentes } = await admin.from('reunion_presences')
    .select('id', { count: 'exact', head: true }).eq('reunion_id', id).eq('profile_id', user.id)
  await admin.from('reunion_presences').insert({ reunion_id: id, profile_id: user.id, nom, email: moi.email, externe: false, admis: true })

  return NextResponse.json({ jwt, appId: cfg.appId, salle: reunion.salle, moderateur, salleAttente: reunion.salle_attente, nom, idReunion: id, direct: (entreesPrecedentes ?? 0) > 0, rapportIa: moderateur && !!reunion.rapport_ia })
}
