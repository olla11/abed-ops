import { createClient } from '@/lib/supabase-server'
import { redirect } from 'next/navigation'
import ValidationManager from '@/components/ValidationManager'
import ValidationTimesheetsDE from '@/components/ValidationTimesheetsDE'

export const dynamic = 'force-dynamic'

export default async function DETimesheetsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  return (
    <div>
      <h2 style={{ color: 'var(--abed-green)', margin: '0 0 18px' }}>Timesheets</h2>
      <h3 style={{ margin: '0 0 4px' }}>1. À valider en tant que superviseur</h3>
      <p style={{ fontSize: 13, color: 'var(--abed-muted)', margin: '0 0 12px' }}>
        Déposés par les personnes dont vous êtes le responsable direct — première étape, avant la CAF.
      </p>
      <ValidationManager uniquement="timesheets" />
      <h3 style={{ margin: '28px 0 4px' }}>2. À autoriser en tant que DE</h3>
      <p style={{ fontSize: 13, color: 'var(--abed-muted)', margin: '0 0 20px' }}>
        Validées par la CAF, en attente de votre autorisation finale (étape DE) avant paiement.
      </p>
      <ValidationTimesheetsDE userId={user.id} />
    </div>
  )
}
