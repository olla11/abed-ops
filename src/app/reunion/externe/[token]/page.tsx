import ReunionExterneClient from './ReunionExterneClient'

export const dynamic = 'force-dynamic'

// Page publique (sans compte) : invité externe d'une réunion My ABED.
export default async function ReunionExternePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  return <ReunionExterneClient token={token} />
}
