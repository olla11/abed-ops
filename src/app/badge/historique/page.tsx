export const dynamic = 'force-dynamic'
import { createClient } from '@/lib/supabase-server'
import { redirect } from 'next/navigation'
import AppHeader from '@/components/AppHeader'
import RolePreviewBanner from '@/components/RolePreviewBanner'
import ImpersonationBanner from '@/components/ImpersonationBanner'
import RHNav from '@/app/rh/RHNav'
import { getEffectiveRole, getRolePreview } from '@/lib/role-preview'
import { getImpersonationInfo } from '@/lib/impersonation'
import { estRH, estAAF, estBD } from '@/lib/roles'
import BadgeHistoriqueTable from './BadgeHistoriqueTable'
import BadgeSuiviClient from './BadgeSuiviClient'
import { createAdminClient } from '@/lib/supabase-server'
import { dateLocaleISO } from '@/lib/badge-jours'
import { suiviDuJour, pointMensuel, type PersonneBadge, type PointageReussi, type Conge } from '@/lib/badge-rapport'

// Qui a accès à la section RH (voir rh/layout.tsx) garde sa barre latérale
// RH ici aussi — sinon, venant du menu RH, cliquer "Historique badgeage"
// faisait disparaître la barre verticale (cette page n'est pas nichée sous
// /rh/*). Un manager (sans accès RH) n'a jamais cette barre, ici non plus.
const ROLES_AVEC_RHNAV = ['rh', 'caf', 'admin', 'superadmin']

// Accès : RH/CAF/Admin/superadmin voient tout, chaque manager voit son
// équipe — dans les deux cas la portée réelle est imposée par les policies
// RLS de badge_pointages, pas par ce contrôle (qui ne fait que garder les
// simples employés hors de cette vue d'équipe, eux ont déjà leur propre
// historique du jour sur /badge).
const ROLES_AUTORISES = ['manager', 'rh', 'caf', 'admin', 'superadmin']

const ROLES_VUE_GLOBALE = ['rh', 'caf', 'admin', 'superadmin']

export default async function BadgeHistoriquePage({ searchParams }: { searchParams: Promise<{ onglet?: string; mois?: string }> }) {
  const sp = await searchParams
  const onglet = sp.onglet === 'mois' || sp.onglet === 'tous' ? sp.onglet : 'jour'
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase
    .from('profiles').select('role, nom, prenoms, titre, type_emploi, avatar_url').eq('id', user.id).single()

  const realRole = profile?.role ?? 'missionnaire'
  const role = await getEffectiveRole(realRole)
  if (!ROLES_AUTORISES.includes(role)) redirect('/badge')

  const previewRole = await getRolePreview()
  const impersonation = await getImpersonationInfo()

  // Portée : tout le personnel badgé pour RH/CAF/admin, l'équipe directe
  // pour un manager (même règle que les policies RLS de badge_pointages).
  const vueGlobale = ROLES_VUE_GLOBALE.includes(role)
  const admin = createAdminClient()
  const aujourdhui = dateLocaleISO()

  let pointages: any[] = []
  let suiviJour = null
  let suiviMois = null
  let moisChoisi = aujourdhui.slice(0, 7)

  if (onglet === 'tous') {
    const { data, error } = await supabase
      .from('badge_pointages')
      .select('id, type, statut, horodatage, distance_bureau_m, verification_faciale_effectuee, justification, profile:profiles!badge_pointages_profile_id_fkey(nom, prenoms)')
      .neq('statut', 'doublon')
      .order('horodatage', { ascending: false })
      .limit(500)
    if (error) console.error('[badge/historique] échec lecture badge_pointages:', error)
    pointages = data ?? []
  } else {
    // Personnel dont le badgeage est activé (jours de badge définis par RH).
    let q = admin.from('profiles')
      .select('id, nom, prenoms, fonction, badge_jours_semaine')
      .eq('badge_actif', true).eq('archived', false).is('registration_status', null)
      .order('prenoms')
    if (!vueGlobale) q = q.eq('manager_id', user.id)
    const { data: personnes } = await q
    const liste = (personnes ?? []) as PersonneBadge[]
    const ids = liste.map(p => p.id)

    let debut: string, fin: string
    if (onglet === 'mois') {
      if (/^\d{4}-(0[1-9]|1[0-2])$/.test(sp.mois ?? '') && (sp.mois as string) <= aujourdhui.slice(0, 7)) moisChoisi = sp.mois as string
      const [a, m] = moisChoisi.split('-').map(Number)
      debut = `${moisChoisi}-01`
      fin = new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10)
    } else {
      debut = fin = aujourdhui
    }
    // Bornes en UTC d'une journée locale Bénin (UTC+1) : minuit local = 23h UTC la veille.
    const debutUtc = new Date(Date.parse(debut + 'T00:00:00Z') - 3600000).toISOString()
    const finUtc = new Date(Date.parse(fin + 'T00:00:00Z') + 86400000 - 3600000).toISOString()

    const [{ data: pts }, { data: cg }] = ids.length ? await Promise.all([
      admin.from('badge_pointages').select('profile_id, type, horodatage, justification')
        .in('profile_id', ids).eq('statut', 'reussi')
        .gte('horodatage', debutUtc).lt('horodatage', finUtc).order('horodatage'),
      admin.from('conges').select('profile_id, date_debut, date_fin')
        .in('profile_id', ids).eq('statut', 'approuve').lte('date_debut', fin).gte('date_fin', debut),
    ]) : [{ data: [] }, { data: [] }]

    if (onglet === 'mois') {
      const [a, m] = moisChoisi.split('-').map(Number)
      suiviMois = pointMensuel(liste, (pts ?? []) as PointageReussi[], (cg ?? []) as Conge[], a, m, aujourdhui)
    } else {
      suiviJour = suiviDuJour(liste, (pts ?? []) as PointageReussi[], (cg ?? []) as Conge[], aujourdhui)
    }
  }

  const contenu = (
    <>
      <h2 style={{ color: 'var(--abed-green)', marginBottom: 6 }}>Suivi du badgeage</h2>
      <p style={{ fontSize: 13, color: 'var(--abed-muted)', marginBottom: 18 }}>
        {vueGlobale ? 'Tout le personnel dont le badgeage est activé.' : 'Les membres de votre équipe dont le badgeage est activé.'}
      </p>
      <BadgeSuiviClient onglet={onglet} aujourdhui={aujourdhui} mois={moisChoisi} suiviJour={suiviJour} suiviMois={suiviMois} />
      {onglet === 'tous' && (
        <>
          <p style={{ fontSize: 12.5, color: 'var(--abed-muted)', margin: '0 0 12px' }}>
            {vueGlobale ? 'Pointages entrée/sortie de tous les employés (500 derniers), tentatives échouées comprises.' : 'Pointages entrée/sortie de votre équipe (500 derniers).'}
          </p>
          <BadgeHistoriqueTable pointages={pointages} />
        </>
      )}
    </>
  )

  return (
    <>
      <AppHeader
        userName={`${profile?.prenoms ?? ''} ${profile?.nom ?? ''}`}
        userRole={role}
        userTitre={profile?.titre}
        typeEmploi={profile?.type_emploi}
        showRH={estRH(role)}
        showAAF={estAAF(role)}
        showBD={estBD(profile?.titre)}
        avatarUrl={profile?.avatar_url ?? null}
      />
      {previewRole && <RolePreviewBanner previewRole={previewRole} />}
      {impersonation && <ImpersonationBanner adminNom={impersonation.adminNom} adminPrenoms={impersonation.adminPrenoms} targetNom={impersonation.targetNom} targetPrenoms={impersonation.targetPrenoms} targetRole={impersonation.targetRole} />}
      {ROLES_AVEC_RHNAV.includes(role) ? (
        <div className="page-container">
          <div className="section-with-sidenav">
            <RHNav role={role} />
            <div className="section-content">{contenu}</div>
          </div>
        </div>
      ) : (
        <div className="page-container">{contenu}</div>
      )}
    </>
  )
}
