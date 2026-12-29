import { createAdminClient } from '@/lib/supabase-server'
import { lireJetonReponse } from '@/lib/reunions-jetons'
import { chargerInvitation, REPONSES, type Reponse } from '@/lib/reunions-reponse'
import { APP_URL, fmtDateHeure, lienExterne } from '@/lib/reunions'
import ReponseClient from './ReponseClient'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Réponse à une invitation — ABEDMeet', robots: { index: false } }

// Page publique (lien de l'email) : l'invité confirme Oui / Non / Peut-être.
export default async function ReponsePage({ params, searchParams }: { params: Promise<{ jeton: string }>; searchParams: Promise<{ r?: string }> }) {
  const { jeton } = await params
  const { r } = await searchParams
  const lu = lireJetonReponse(decodeURIComponent(jeton))
  const inv = lu ? await chargerInvitation(createAdminClient(), lu.reunionId, lu.cible) : null
  if (!lu || !inv) {
    return <ReponseClient jeton="" erreur="Ce lien d'invitation n'est pas valide ou la réunion n'existe plus." />
  }
  const reunion = inv.reunion as any
  const org = reunion.organisateur as any
  const fin = new Date(reunion.debut).getTime() + reunion.duree_minutes * 60000
  return (
    <ReponseClient
      jeton={decodeURIComponent(jeton)}
      erreur={reunion.annulee ? 'Cette réunion a été annulée.' : fin < Date.now() ? 'Cette réunion est terminée.' : null}
      reunion={{
        titre: reunion.titre, quand: fmtDateHeure(reunion.debut), duree: reunion.duree_minutes,
        organisateur: `${org?.prenoms ?? ''} ${org?.nom ?? ''}`.trim(), description: reunion.description,
      }}
      invite={inv.nom}
      externe={inv.externe}
      actuelle={inv.reponse}
      commentaire={inv.commentaire}
      choix={REPONSES.includes(r as Reponse) ? (r as Reponse) : null}
      lienReunion={inv.externe ? (reunion.lien_externe_token && reunion.lien_externe_actif ? lienExterne(reunion.lien_externe_token) : null) : `${APP_URL}/reunions/${lu.reunionId}`}
    />
  )
}
