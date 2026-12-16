import { NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase-server'
import { dateBenin } from '@/lib/fetes'
import { bilansAnnee, messageVoeux, emailVoeux, type FeteVoeux, type Personne } from '@/lib/voeux'

export const maxDuration = 60

// Aperçu (sans envoi) de l'email de vœux d'une personne — administration
// uniquement : /api/voeux/apercu?fete=noel|nouvel_an[&profil=<id>]
export async function GET(req: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'non authentifié' }, { status: 401 })
  const admin = createAdminClient()
  const { data: moi } = await admin.from('profiles').select('role').eq('id', user.id).single()
  if (!['admin', 'superadmin'].includes(moi?.role ?? '')) return NextResponse.json({ error: 'Réservé à l\'administration' }, { status: 403 })

  const url = new URL(req.url)
  const fete: FeteVoeux = url.searchParams.get('fete') === 'nouvel_an' ? 'nouvel_an' : 'noel'
  const profilId = url.searchParams.get('profil') ?? user.id
  const d = dateBenin()
  // Noël : bilan de l'année en cours. Nouvel An : vœux pour l'année qui vient
  // (ou celle qui commence en janvier), bilan de l'année écoulée.
  const anneeVoeux = fete === 'noel' ? d.annee : (d.mois === 1 ? d.annee : d.annee + 1)
  const anneeBilan = fete === 'noel' ? anneeVoeux : anneeVoeux - 1

  const { data: p } = await admin.from('profiles').select('id, prenoms, nom, civilite, email, fonction, role').eq('id', profilId).single()
  if (!p) return NextResponse.json({ error: 'Personne introuvable' }, { status: 404 })
  const bilans = await bilansAnnee(admin, anneeBilan)
  const paragraphes = await messageVoeux(fete, p as Personne, bilans.get(p.id), anneeBilan)
  const { sujet, html } = emailVoeux(fete, paragraphes, anneeVoeux)
  return new NextResponse(`<!doctype html><meta charset="utf-8"><title>${sujet}</title><p style="font-family:Arial;font-size:13px;color:#6b7280;text-align:center">Aperçu — destinataire : ${p.prenoms ?? ''} ${p.nom ?? ''} &lt;${p.email ?? ''}&gt; · objet : ${sujet}</p>${html}`, {
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  })
}
