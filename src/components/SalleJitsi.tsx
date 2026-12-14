'use client'
import { useEffect, useRef, useState } from 'react'

// Salle de visioconférence 8x8 JaaS affichée dans My ABED (iframe pilotée par
// l'API externe Jitsi). Le jeton (JWT) est obtenu côté serveur : il fixe le
// nom affiché, le rôle de modérateur et la salle autorisée.

declare global {
  interface Window { JitsiMeetExternalAPI?: any }
}

const BOUTONS_COMMUNS = [
  'microphone', 'camera', 'desktop', 'chat', 'raisehand', 'reactions', 'participants-pane',
  'tileview', 'toggle-camera', 'select-background', 'noisesuppression', 'settings', 'fullscreen', 'hangup',
]

function chargerScript(appId: string): Promise<void> {
  if (window.JitsiMeetExternalAPI) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = `https://8x8.vc/${appId}/external_api.js`
    s.async = true
    s.onload = () => resolve()
    s.onerror = () => reject(new Error('Chargement de 8x8 impossible'))
    document.head.appendChild(s)
  })
}

export type AccesSalle = { jwt: string; appId: string; salle: string; moderateur: boolean; salleAttente: boolean; nom: string }

// pleinEcran : la salle occupe tout l'écran visible (page des invités
// externes). Sur téléphone, c'est toujours le cas : sinon l'en-tête My ABED,
// la barre du bas et la barre du navigateur cachaient les boutons de Jitsi.
export default function SalleJitsi({ acces, titre, onQuitter, hauteur = 'calc(100vh - 150px)', pleinEcran = false }: {
  acces: AccesSalle
  titre: string
  onQuitter: () => void
  hauteur?: string
  pleinEcran?: boolean
}) {
  const conteneur = useRef<HTMLDivElement>(null)
  const api = useRef<any>(null)
  const [erreur, setErreur] = useState<string | null>(null)

  useEffect(() => {
    let annule = false
    chargerScript(acces.appId).then(() => {
      if (annule || !conteneur.current || !window.JitsiMeetExternalAPI) return
      api.current = new window.JitsiMeetExternalAPI('8x8.vc', {
        roomName: `${acces.appId}/${acces.salle}`,
        jwt: acces.jwt,
        parentNode: conteneur.current,
        width: '100%',
        height: '100%',
        lang: 'fr',
        userInfo: { displayName: acces.nom },
        configOverwrite: {
          subject: titre,
          prejoinConfig: { enabled: true },
          // Reste dans le navigateur sur téléphone (pas de redirection vers
          // l'application Jitsi).
          disableDeepLinking: true,
          // Grandes réunions : micro coupé à l'entrée à partir du 8e
          // participant, caméra à partir du 15e.
          startAudioMuted: 8,
          startVideoMuted: 15,
          // Enregistrement dans le navigateur, téléchargé sur l'ordinateur
          // de la personne (rien n'est stocké chez 8x8 ni chez ABED).
          localRecording: { disable: false, notifyAllParticipants: true },
          // Les invitations passent par My ABED, pas par Jitsi.
          disableInviteFunctions: true,
          toolbarButtons: acces.moderateur ? [...BOUTONS_COMMUNS, 'recording', 'security'] : BOUTONS_COMMUNS,
        },
        interfaceConfigOverwrite: { MOBILE_APP_PROMO: false, SHOW_PROMOTIONAL_CLOSE_PAGE: false },
      })
      api.current.addListener('videoConferenceJoined', () => {
        // Salle d'attente : les invités qui arrivent attendent qu'un
        // modérateur les fasse entrer.
        if (acces.moderateur && acces.salleAttente) api.current?.executeCommand('toggleLobby', true)
      })
      api.current.addListener('readyToClose', () => onQuitter())
    }).catch(() => setErreur('Impossible de charger la visioconférence. Vérifiez votre connexion internet et réessayez.'))

    return () => {
      annule = true
      api.current?.dispose?.()
      api.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [acces.jwt])

  if (erreur) {
    return <div className="card" style={{ color: '#991b1b', fontSize: 14 }}>⚠️ {erreur}</div>
  }
  return (
    <>
      {/* 100dvh = hauteur réellement visible (hors barres du navigateur
          mobile) ; 100vh reste en secours pour les anciens navigateurs. */}
      <style>{`
        .salle-jitsi-plein { position: fixed !important; inset: 0; width: 100vw !important; height: 100vh !important; height: 100dvh !important; min-height: 0 !important; border-radius: 0 !important; z-index: 1000; }
        @media (max-width: 768px) {
          .salle-jitsi { position: fixed !important; inset: 0; width: 100vw !important; height: 100vh !important; height: 100dvh !important; min-height: 0 !important; border-radius: 0 !important; z-index: 1000; }
        }
      `}</style>
      <div ref={conteneur} className={`salle-jitsi${pleinEcran ? ' salle-jitsi-plein' : ''}`}
        style={{ width: '100%', height: hauteur, minHeight: 420, borderRadius: 12, overflow: 'hidden', background: '#111827' }} />
    </>
  )
}
