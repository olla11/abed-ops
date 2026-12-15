'use client'
import { useEffect, useRef, useState } from 'react'
import { Maximize2, Minimize2, Smartphone, Globe } from 'lucide-react'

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

// Un seul chargement du script 8x8 pour toute la page, même si la salle
// s'initialise plusieurs fois (deux balises concurrentes faisaient échouer
// le second chargement).
let chargement: Promise<void> | null = null
function chargerScript(appId: string): Promise<void> {
  if (window.JitsiMeetExternalAPI) return Promise.resolve()
  if (chargement) return chargement
  chargement = new Promise<void>((resolve, reject) => {
    const s = document.createElement('script')
    s.src = `https://8x8.vc/${appId}/external_api.js`
    s.async = true
    s.onload = () => resolve()
    s.onerror = () => { chargement = null; s.remove(); reject(new Error('Chargement de 8x8 impossible')) }
    document.head.appendChild(s)
  })
  return chargement
}

export type AccesSalle = { jwt: string; appId: string; salle: string; moderateur: boolean; salleAttente: boolean; nom: string; direct?: boolean; idReunion?: string }

// pleinEcran : la salle occupe tout l'écran visible (page des invités
// externes). Sur téléphone, c'est toujours le cas : sinon l'en-tête My ABED,
// la barre du bas et la barre du navigateur cachaient les boutons de Jitsi.
function SalleNavigateur({ acces, titre, onQuitter, hauteur = 'calc(100vh - 150px)', pleinEcran = false }: {
  acces: AccesSalle
  titre: string
  onQuitter: () => void
  hauteur?: string
  pleinEcran?: boolean
}) {
  const conteneur = useRef<HTMLDivElement>(null)
  const cadre = useRef<HTMLDivElement>(null)
  const api = useRef<any>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  // Plein écran demandé depuis My ABED (bouton au-dessus de la salle) :
  // vrai plein écran du navigateur quand il est disponible, sinon la salle
  // recouvre toute la page (classe salle-jitsi-plein).
  const [plein, setPlein] = useState(false)
  const [pleinNatif, setPleinNatif] = useState(false)

  // Écran maintenu allumé pendant la réunion (la mise en veille du téléphone
  // coupait la visio) ; redemandé au retour sur l'onglet, car le navigateur
  // le relâche dès que la page est masquée.
  useEffect(() => {
    let verrou: any = null
    const demander = async () => {
      try { if (document.visibilityState === 'visible') verrou = await (navigator as any).wakeLock?.request('screen') } catch { /* non pris en charge */ }
    }
    demander()
    document.addEventListener('visibilitychange', demander)
    return () => {
      document.removeEventListener('visibilitychange', demander)
      try { verrou?.release?.() } catch { /* ignore */ }
    }
  }, [])

  useEffect(() => {
    function surChangement() {
      const actif = document.fullscreenElement === cadre.current
      setPleinNatif(actif)
      if (!actif) setPlein(false)
    }
    document.addEventListener('fullscreenchange', surChangement)
    return () => document.removeEventListener('fullscreenchange', surChangement)
  }, [])

  // Échap quitte aussi le mode « recouvre la page » (le vrai plein écran le
  // gère déjà lui-même).
  useEffect(() => {
    if (!plein || pleinNatif) return
    const surTouche = (e: KeyboardEvent) => { if (e.key === 'Escape') setPlein(false) }
    window.addEventListener('keydown', surTouche)
    return () => window.removeEventListener('keydown', surTouche)
  }, [plein, pleinNatif])

  async function basculerPleinEcran() {
    if (plein) {
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => {})
      setPlein(false)
      return
    }
    setPlein(true)
    try { await cadre.current?.requestFullscreen?.() } catch { /* repli : recouvre la page */ }
  }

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
          // Écran d'avant réunion (aperçu caméra/micro) seulement à la 1re entrée.
          prejoinConfig: { enabled: !acces.direct },
          // Nom fixé par My ABED (jeton) : non modifiable dans la salle — il
          // sert à reconnaître les personnes déjà admises.
          readOnlyName: true,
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
          // Pas d'enregistrement ni de diffusion dans le cloud 8x8 (payant) :
          // le bouton « Enregistrer » ne propose que l'enregistrement local.
          recordingService: { enabled: false, sharingEnabled: false },
          fileRecordingsServiceEnabled: false,
          liveStreaming: { enabled: false },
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
      if (acces.moderateur && acces.idReunion) {
        const admission = (evenement: 'frappe' | 'entre', nom: string) => fetch(`/api/reunions/${acces.idReunion}/admission`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ evenement, nom }),
        }).then(r => r.ok ? r.json() : { admettre: false }).catch(() => ({ admettre: false }))
        // Invités de ABED et personnes déjà admises une fois : entrée
        // automatique, sans attendre en salle d'attente.
        api.current.addListener('knockingParticipant', async (e: any) => {
          const p = e?.participant
          if (!p?.id || !p?.name) return
          const { admettre } = await admission('frappe', p.name)
          if (admettre) api.current?.executeCommand('answerKnockingParticipant', p.id, true)
        })
        api.current.addListener('participantJoined', (e: any) => { if (e?.displayName) admission('entre', e.displayName) })
      }
      api.current.addListener('readyToClose', () => onQuitter())
    }).catch(e => {
      console.error('[ABEDMeet] ouverture de la salle impossible :', e)
      setErreur('Impossible de charger la visioconférence. Vérifiez votre connexion internet et réessayez.')
    })

    // Quitter la page (navigation dans My ABED, fermeture de l'onglet) doit
    // couper la réunion : on raccroche avant de détruire la salle, puis on
    // retire l'iframe — sinon le son de la réunion pouvait continuer en
    // arrière-plan (icône haut-parleur sur l'onglet).
    const element = conteneur.current
    const quitterSalle = () => {
      const a = api.current
      api.current = null
      if (a) {
        try { a.executeCommand?.('hangup') } catch { /* déjà fermée */ }
        try { a.dispose?.() } catch { /* déjà détruite */ }
      }
      element?.replaceChildren()
    }
    window.addEventListener('pagehide', quitterSalle)

    return () => {
      annule = true
      window.removeEventListener('pagehide', quitterSalle)
      quitterSalle()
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
        .salle-jitsi:fullscreen { width: 100vw !important; height: 100vh !important; border-radius: 0 !important; }
        .salle-barre { display: flex; }
        @media (max-width: 768px) {
          .salle-jitsi { position: fixed !important; inset: 0; width: 100vw !important; height: 100vh !important; height: 100dvh !important; min-height: 0 !important; border-radius: 0 !important; z-index: 1000; }
          .salle-barre, .salle-quitter-plein { display: none !important; }
        }
      `}</style>
      {!pleinEcran && (
        <div className="salle-barre" style={{ justifyContent: 'flex-end', marginBottom: 8 }}>
          <button type="button" onClick={basculerPleinEcran} className="btn secondary" style={{ fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Maximize2 size={14} /> Plein écran
          </button>
        </div>
      )}
      <div ref={cadre} className={`salle-jitsi${pleinEcran || plein ? ' salle-jitsi-plein' : ''}`}
        style={{ position: 'relative', width: '100%', height: hauteur, minHeight: 420, borderRadius: 12, overflow: 'hidden', background: '#111827' }}>
        <div ref={conteneur} style={{ width: '100%', height: '100%' }} />
        {plein && !pleinEcran && (
          <button type="button" onClick={basculerPleinEcran} className="salle-quitter-plein" title="Quitter le plein écran (Échap)"
            style={{ position: 'absolute', top: 10, left: '50%', transform: 'translateX(-50%)', zIndex: 2, display: 'inline-flex', alignItems: 'center', gap: 6,
              padding: '6px 12px', borderRadius: 20, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 700,
              background: 'rgba(17,24,39,.75)', color: 'white' }}>
            <Minimize2 size={13} /> Quitter le plein écran
          </button>
        )}
      </div>
    </>
  )
}

// ── Téléphone : choix entre le navigateur et l'application Jitsi Meet ──
// Une page web ne peut pas continuer une visio en arrière-plan ni afficher
// une mini-fenêtre par-dessus les autres applications (Android et iPhone
// coupent souvent caméra et micro dès qu'on quitte le navigateur).
// L'application gratuite Jitsi Meet — même système que 8x8 — le permet :
// on lui passe la salle et le jeton d'accès, la personne arrive directement
// dans la réunion, sous son nom.
function estTelephone() {
  if (typeof navigator === 'undefined') return false
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
}
function estIos() {
  return typeof navigator !== 'undefined' && /iPhone|iPad|iPod/i.test(navigator.userAgent)
}

export default function SalleJitsi(props: {
  acces: AccesSalle
  titre: string
  onQuitter: () => void
  hauteur?: string
  pleinEcran?: boolean
}) {
  const [mode, setMode] = useState<'choix' | 'navigateur'>('choix')
  const [telephone, setTelephone] = useState<boolean | null>(null)
  useEffect(() => { setTelephone(estTelephone()) }, [])

  if (telephone === null) return null
  if (!telephone || mode === 'navigateur') return <SalleNavigateur {...props} />

  const { acces } = props
  const lienApp = `org.jitsi.meet://8x8.vc/${acces.appId}/${acces.salle}?jwt=${encodeURIComponent(acces.jwt)}`
  const store = estIos()
    ? 'https://apps.apple.com/app/jitsi-meet/id1165103905'
    : 'https://play.google.com/store/apps/details?id=org.jitsi.meet'

  return (
    <div className="card" style={{ maxWidth: 460, margin: '0 auto', padding: '24px 20px' }}>
      <h2 style={{ fontSize: 18, margin: '0 0 6px', color: '#111827' }}>Rejoindre « {props.titre} »</h2>
      <p style={{ fontSize: 13.5, color: '#6b7280', margin: '0 0 18px', lineHeight: 1.5 }}>Sur téléphone, choisissez comment participer.</p>

      <a href={lienApp} className="btn" style={{ width: '100%', justifyContent: 'center', padding: '14px 16px', fontSize: 15, textDecoration: 'none', marginBottom: 6 }}>
        <Smartphone size={18} /> Ouvrir dans l&apos;application Jitsi Meet
      </a>
      <p style={{ fontSize: 12, color: '#6b7280', margin: '0 0 6px', lineHeight: 1.5 }}>
        <strong>Recommandé :</strong>{' '}{"la réunion continue quand vous quittez l'écran, avec une mini-fenêtre comme Teams."}
      </p>
      <p style={{ fontSize: 12, color: '#9ca3af', margin: '0 0 18px' }}>
        Pas encore l&apos;application ? <a href={store} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--abed-green)', fontWeight: 600 }}>Installer Jitsi Meet (gratuit)</a>, puis revenez ici.
      </p>

      <button onClick={() => setMode('navigateur')} className="btn secondary" style={{ width: '100%', justifyContent: 'center', padding: '12px 16px', fontSize: 14 }}>
        <Globe size={16} /> Continuer dans le navigateur
      </button>
      <p style={{ fontSize: 12, color: '#9ca3af', margin: '6px 0 0', lineHeight: 1.5 }}>
        Sans installation, mais la réunion peut se couper si vous changez d&apos;application.
      </p>
    </div>
  )
}
