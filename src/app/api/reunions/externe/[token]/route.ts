import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-server'
import { rateLimit } from '@/lib/rate-limit'
import { configJaas, jetonJaas, fenetreOuverte, verifierQuota, idExterne } from '@/lib/jaas'
import { EMAIL_RE } from '@/lib/reunions'

// Accès d'un invité externe (sans compte) par le lien de la réunion.
async function reunionParLien(token: string) {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null
  const admin = createAdminClient()
  const { data } = await admin.from('reunions')
    .select('id, titre, debut, duree_minutes, salle, salle_attente, annulee, lien_externe_actif, organisateur:profiles!reunions_organisateur_id_fkey(prenoms, nom)')
    .eq('lien_externe_token', token).maybeSingle()
  return data ? { admin, reunion: data as any } : null
}

function etat(r: any) {
  if (r.annulee) return 'annulee'
  if (!r.lien_externe_actif) return 'desactive'
  return fenetreOuverte(r.debut, r.duree_minutes, true)
}

// GET — informations publiques de la réunion (titre, date, organisateur).
export async function GET(_req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const t = await reunionParLien(token)
  if (!t) return NextResponse.json({ error: 'Lien invalide' }, { status: 404 })
  const r = t.reunion
  return NextResponse.json({
    titre: r.titre, debut: r.debut, duree_minutes: r.duree_minutes,
    organisateur: r.organisateur ? `${r.organisateur.prenoms} ${r.organisateur.nom}` : null,
    etat: etat(r), configure: !!configJaas(),
  })
}

// POST { nom, email } — jeton d'accès invité (jamais modérateur).
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const limited = rateLimit(req, { limit: 10, window: 60 })
  if (limited) return limited
  const { token } = await params
  const cfg = configJaas()
  if (!cfg) return NextResponse.json({ error: 'La visioconférence n\'est pas encore disponible.' }, { status: 503 })
  const t = await reunionParLien(token)
  if (!t) return NextResponse.json({ error: 'Lien invalide' }, { status: 404 })
  const { admin, reunion: r } = t

  const e = etat(r)
  if (e === 'annulee') return NextResponse.json({ error: 'Cette réunion a été annulée.' }, { status: 409 })
  if (e === 'desactive') return NextResponse.json({ error: 'Ce lien a été désactivé par l\'organisateur.' }, { status: 403 })
  if (e === 'avant') return NextResponse.json({ error: 'La salle ouvre 30 minutes avant le début de la réunion.' }, { status: 409 })
  if (e === 'terminee') return NextResponse.json({ error: 'Cette réunion est terminée.' }, { status: 409 })

  const body = await req.json().catch(() => null)
  const nom = typeof body?.nom === 'string' ? body.nom.trim().slice(0, 80) : ''
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase().slice(0, 160) : ''
  if (nom.length < 3) return NextResponse.json({ error: 'Indiquez votre nom et prénom.' }, { status: 400 })
  if (!EMAIL_RE.test(email)) return NextResponse.json({ error: 'Indiquez une adresse email valide.' }, { status: 400 })

  const id = idExterne(email)
  const quota = await verifierQuota(admin, id)
  if (!quota.ok) return NextResponse.json({ error: 'La réunion ne peut plus accueillir de nouveaux participants ce mois-ci. Contactez l\'organisateur.' }, { status: 429 })

  let jwt: string
  try {
    jwt = jetonJaas(r.salle, { id, nom: `${nom} (invité)`, email, moderateur: false })
  } catch (e) {
    console.error('[reunions/externe]', e)
    return NextResponse.json({ error: 'La salle n\'est pas disponible pour le moment. Prévenez l\'organisateur.' }, { status: 500 })
  }
  // Déjà admis(e) une fois dans cette réunion (même email) : retour direct,
  // et l'organisateur le fait entrer automatiquement (voir /admission).
  const { count: dejaAdmis } = await admin.from('reunion_presences')
    .select('id', { count: 'exact', head: true }).eq('reunion_id', r.id).eq('externe', true).eq('email', email).eq('admis', true)
  await admin.from('reunion_presences').insert({ reunion_id: r.id, profile_id: null, nom, email, externe: true, admis: (dejaAdmis ?? 0) > 0 })
  return NextResponse.json({ jwt, appId: cfg.appId, salle: r.salle, moderateur: false, salleAttente: r.salle_attente, nom, direct: (dejaAdmis ?? 0) > 0 })
}
