export const dynamic = 'force-dynamic'
import { createClient } from '@/lib/supabase-server'
import { redirect } from 'next/navigation'
import { getEffectiveRole, getRolePreview } from '@/lib/role-preview'
import { getImpersonationInfo } from '@/lib/impersonation'
import AppHeader from '@/components/AppHeader'
import RolePreviewBanner from '@/components/RolePreviewBanner'
import ImpersonationBanner from '@/components/ImpersonationBanner'
import ProjetsSidebar from '@/components/ProjetsSidebar'
import { estRH, estAAF } from '@/lib/roles'
import { ListChecks } from 'lucide-react'

export default async function ProjetsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase
    .from('profiles').select('role, titre, nom, prenoms, type_emploi, avatar_url').eq('id', user.id).single()

  const realRole = profile?.role ?? 'missionnaire'
  const role = await getEffectiveRole(realRole)
  const previewRole = await getRolePreview()
  const impersonation = await getImpersonationInfo()

  return (
    <>
      <AppHeader
        userName={`${profile?.prenoms ?? ''} ${profile?.nom ?? ''}`}
        userRole={role}
        userTitre={profile?.titre}
        typeEmploi={profile?.type_emploi}
        showAdmin={['admin', 'superadmin'].includes(realRole) && !previewRole}
        showRH={estRH(role)}
        showAAF={estAAF(role)}
        avatarUrl={profile?.avatar_url ?? null}
      />
      {previewRole && <RolePreviewBanner previewRole={previewRole} />}
      {impersonation && <ImpersonationBanner adminNom={impersonation.adminNom} adminPrenoms={impersonation.adminPrenoms} targetNom={impersonation.targetNom} targetPrenoms={impersonation.targetPrenoms} targetRole={impersonation.targetRole} />}
      <div style={{ display: 'flex' }}>
        {/* Téléphone : la barre latérale est masquée partout ailleurs, mais
            ici c'est la seule façon d'ouvrir un projet — elle s'affiche donc
            en pleine largeur à la place du message « Sélectionnez un projet ». */}
        <div className="projets-sidebar projets-sidebar-liste"><ProjetsSidebar /></div>
        <div className="projets-main projets-accueil-vide" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 'calc(100vh - 60px)', color: '#9ca3af', flexDirection: 'column', gap: 12 }}>
          <ListChecks size={40} color="#d1d5db" strokeWidth={1.5} />
          <p style={{ fontSize: 16, fontWeight: 600, color: '#374151', margin: 0 }}>Sélectionnez un projet</p>
          <p style={{ fontSize: 13, margin: 0 }}>Choisissez un projet dans la barre latérale ou créez-en un nouveau.</p>
        </div>
      </div>
    </>
  )
}
