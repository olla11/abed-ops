export const dynamic = 'force-dynamic'
import { redirect, notFound } from 'next/navigation'
import { createClient, createAdminClient } from '@/lib/supabase-server'
import { configJaas } from '@/lib/jaas'
import { lienExterne, saisieDepuisDebut, ROLES_ADMIN_REUNIONS } from '@/lib/reunions'
import ReunionDetailClient from './ReunionDetailClient'

export default async function ReunionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const admin = createAdminClient()

  const [{ data: moi }, { data: reunion }] = await Promise.all([
    admin.from('profiles').select('role').eq('id', user.id).single(),
    admin.from('reunions').select('*, organisateur:profiles!reunions_organisateur_id_fkey(prenoms, nom)').eq('id', id).maybeSingle(),
  ])
  if (!reunion) notFound()
  const [{ data: participants }, { data: presences }, { data: invitesExt }] = await Promise.all([
    admin.from('reunion_participants').select('reponse, commentaire, repondu_le, profile:profiles!reunion_participants_profile_id_fkey(id, prenoms, nom, fonction)').eq('reunion_id', id),
    admin.from('reunion_presences').select('id, profile_id, nom, email, externe, rejoint_le').eq('reunion_id', id).order('rejoint_le'),
    admin.from('reunion_invites_externes').select('email, created_at, reponse, commentaire, repondu_le').eq('reunion_id', id).order('created_at'),
  ])
  const estOrganisateur = reunion.organisateur_id === user.id
  const estAdmin = ROLES_ADMIN_REUNIONS.includes(moi?.role ?? '')
  const estInvite = (participants ?? []).some((p: any) => p.profile?.id === user.id)
  if (!estOrganisateur && !estAdmin && !estInvite) redirect('/reunions')
  const gestion = estOrganisateur || estAdmin

  const { data: membres } = gestion
    ? await admin.from('profiles').select('id, nom, prenoms, fonction').eq('archived', false).is('registration_status', null).neq('id', reunion.organisateur_id).order('prenoms')
    : { data: [] }

  return (
    <ReunionDetailClient
      reunion={{
        id: reunion.id, titre: reunion.titre, description: reunion.description, debut: reunion.debut,
        debutSaisie: saisieDepuisDebut(reunion.debut), duree_minutes: reunion.duree_minutes,
        salle_attente: reunion.salle_attente, annulee: reunion.annulee,
        organisateur: reunion.organisateur ? `${(reunion.organisateur as any).prenoms} ${(reunion.organisateur as any).nom}` : '—',
        organisateur_id: reunion.organisateur_id,
        rapport_ia: reunion.rapport_ia,
        rapport_statut: reunion.rapport_statut,
        rapport: reunion.rapport,
        rapport_erreur: reunion.rapport_erreur,
        rapport_genere_le: reunion.rapport_genere_le,
        rapport_traductions: reunion.rapport_traductions ?? {},
        lien: gestion && reunion.lien_externe_token ? lienExterne(reunion.lien_externe_token) : null,
        lien_actif: reunion.lien_externe_actif,
      }}
      participants={(participants ?? []).map((p: any) => p.profile).filter(Boolean)}
      presences={presences ?? []}
      invitesExternes={gestion ? (invitesExt ?? []) : []}
      reponses={Object.fromEntries([
        ...(participants ?? []).filter((p: any) => p.profile).map((p: any) => [p.profile.id, { reponse: p.reponse, commentaire: p.commentaire, repondu_le: p.repondu_le }]),
        ...(gestion ? invitesExt ?? [] : []).map(e => [`ext:${e.email.toLowerCase()}`, { reponse: e.reponse, commentaire: e.commentaire, repondu_le: e.repondu_le }]),
      ])}
      estInvite={estInvite}
      monId={user.id}
      membres={membres ?? []}
      gestion={gestion}
      estOrganisateur={estOrganisateur}
      configure={!!configJaas()}
    />
  )
}
