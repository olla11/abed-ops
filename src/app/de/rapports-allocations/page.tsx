import { createClient } from '@/lib/supabase-server'
import { redirect } from 'next/navigation'
import ValidationManager from '@/components/ValidationManager'
import ValidationRapportsAAF from '@/components/ValidationRapportsAAF'

export const dynamic = 'force-dynamic'

export default async function DERapportsAllocationsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()

  return (
    <div>
      <h2 style={{ color: 'var(--abed-green)', margin: '0 0 18px' }}>Rapports d&apos;allocation</h2>
      <h3 style={{ margin: '0 0 4px' }}>1. À valider en tant que superviseur</h3>
      <p style={{ fontSize: 13, color: 'var(--abed-muted)', margin: '0 0 12px' }}>
        Déposés par les personnes dont vous êtes le responsable direct — première étape, avant l&apos;AAF et la CAF.
      </p>
      <ValidationManager uniquement="rapports" />
      <h3 style={{ margin: '28px 0 4px' }}>2. À autoriser en tant que DE</h3>
      <p style={{ fontSize: 13, color: 'var(--abed-muted)', margin: '0 0 20px' }}>
        Rapports validés par la CAF, en attente de votre autorisation finale (étape DE).
      </p>
      <ValidationRapportsAAF role={profile?.role ?? ''} userId={user.id} stage="de" />
    </div>
  )
}
