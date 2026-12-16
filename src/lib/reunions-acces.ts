import { createClient, createAdminClient } from '@/lib/supabase-server'
import { ROLES_ADMIN_REUNIONS } from '@/lib/reunions'

// Qui peut voir une réunion (organisateur, invités de ABED, administration)
// et qui peut la gérer (organisateur, administration).
export async function accesReunion(id: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const admin = createAdminClient()
  const [{ data: moi }, { data: reunion }, { data: invite }] = await Promise.all([
    admin.from('profiles').select('role').eq('id', user.id).single(),
    admin.from('reunions').select('*').eq('id', id).maybeSingle(),
    admin.from('reunion_participants').select('profile_id').eq('reunion_id', id).eq('profile_id', user.id).maybeSingle(),
  ])
  if (!reunion) return null
  const gestion = reunion.organisateur_id === user.id || ROLES_ADMIN_REUNIONS.includes(moi?.role ?? '')
  return { user, admin, reunion, gestion, lecture: gestion || !!invite }
}
