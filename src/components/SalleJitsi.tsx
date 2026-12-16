'use client'
import { useEffect, useRef, useState } from 'react'
import { Maximize2, Minimize2, Smartphone, Globe, Circle, Square } from 'lucide-react'
import { envoyerPourRapport } from '@/lib/rapport-client'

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

export type AccesSalle = { jwt: string; appId: string; salle: string; moderateur: boolean; salleAttente: boolean; nom: string; direct?: boolean; idReunion?: string; rapportIa?: boolean }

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
  const enr = useEnregistrement(titre, api, acces)
  const { microCoupe, appliquerMicro } = enr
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
          // Pas d'enregistrement ni de diffusion 8x8 (payant) : l'enregistrement
          // se fait par le bouton « Enregistrer » de My ABED, au-dessus de la salle.
          localRecording: { disable: true },
          recordingService: { enabled: false, sharingEnabled: false },
          fileRecordingsServiceEnabled: false,
          liveStreaming: { enabled: false },
          // Les invitations passent par My ABED, pas par Jitsi.
          disableInviteFunctions: true,
          toolbarButtons: acces.moderateur ? [...BOUTONS_COMMUNS, 'security'] : BOUTONS_COMMUNS,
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
      // Micro coupé dans la réunion = micro coupé dans l'enregistrement.
      api.current.addListener('audioMuteStatusChanged', (e: any) => { microCoupe.current = !!e?.muted; appliquerMicro() })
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
        <div className="salle-barre" style={{ justifyContent: 'flex-end', alignItems: 'center', gap: 8, marginBottom: 8 }}>
          {enr.message && <span style={{ fontSize: 12, color: enr.message.erreur ? '#b91c1c' : '#166534', marginRight: 'auto' }}>{enr.message.texte}</span>}
          {acces.moderateur && enr.disponible && <BoutonEnregistrer enr={enr} />}
          <button type="button" onClick={basculerPleinEcran} className="btn secondary" style={{ fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Maximize2 size={14} /> Plein écran
          </button>
        </div>
      )}
      <div ref={cadre} className={`salle-jitsi${pleinEcran || plein ? ' salle-jitsi-plein' : ''}`}
        style={{ position: 'relative', width: '100%', height: hauteur, minHeight: 420, borderRadius: 12, overflow: 'hidden', background: '#111827' }}>
        <div ref={conteneur} style={{ width: '100%', height: '100%' }} />
        {plein && !pleinEcran && enr.actif && (
          <div className="salle-quitter-plein" style={{ position: 'absolute', top: 10, right: 12, zIndex: 2 }}><BoutonEnregistrer enr={enr} /></div>
        )}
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

// ── Enregistrement dans My ABED (gratuit, sur l'ordinateur) ──
// Capture de l'onglet de la réunion (image + son des participants) via le
// partage d'écran du navigateur, mélangée avec le micro de l'organisateur
// (sa propre voix ne sort pas par les haut-parleurs de l'onglet), puis
// téléchargée en vidéo à l'arrêt. Rien ne passe par 8x8 ni par ABED.
type Enregistrement = ReturnType<typeof useEnregistrement>

function useEnregistrement(titre: string, api: React.MutableRefObject<any>, acces: AccesSalle) {
  const [actif, setActif] = useState(false)
  const [secondes, setSecondes] = useState(0)
  const [message, setMessage] = useState<{ texte: string; erreur?: boolean } | null>(null)
  const [disponible, setDisponible] = useState(false)
  const enregistreur = useRef<MediaRecorder | null>(null)
  const flux = useRef<MediaStream[]>([])
  const contexte = useRef<AudioContext | null>(null)
  const gainMicro = useRef<GainNode | null>(null)
  const microCoupe = useRef(false)
  const morceaux = useRef<Blob[]>([])
  // Rapport IA activé : le son seul est aussi enregistré (léger, ~11 Mo/h)
  // puis envoyé automatiquement à l'arrêt pour la rédaction du compte rendu.
  const enregistreurSon = useRef<MediaRecorder | null>(null)
  const morceauxSon = useRef<Blob[]>([])

  useEffect(() => {
    setDisponible(!!navigator.mediaDevices?.getDisplayMedia && typeof MediaRecorder !== 'undefined' && !/Android|iPhone|iPad|iPod/i.test(navigator.userAgent))
  }, [])
  useEffect(() => {
    if (!actif) return
    const t = setInterval(() => setSecondes(s => s + 1), 1000)
    return () => clearInterval(t)
  }, [actif])
  // Quitter la salle en cours d'enregistrement : le fichier est quand même enregistré.
  useEffect(() => () => { if (enregistreur.current?.state === 'recording') enregistreur.current.stop() }, [])

  function appliquerMicro() {
    if (gainMicro.current) gainMicro.current.gain.value = microCoupe.current ? 0 : 1
  }

  function liberer() {
    flux.current.forEach(f => f.getTracks().forEach(t => t.stop()))
    flux.current = []
    contexte.current?.close().catch(() => {})
    contexte.current = null
    gainMicro.current = null
  }

  async function demarrer() {
    setMessage(null)
    let ecran: MediaStream
    try {
      ecran = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 15 }, audio: true,
        // Chrome / Edge / Opera : propose directement cet onglet, avec son son.
        preferCurrentTab: true, selfBrowserSurface: 'include', systemAudio: 'include',
      } as any)
    } catch {
      setMessage({ texte: 'Enregistrement annulé.', erreur: true })
      return
    }
    let micro: MediaStream | null = null
    try { micro = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }) } catch { /* sans micro */ }

    const ctx = new AudioContext()
    const sortie = ctx.createMediaStreamDestination()
    if (ecran.getAudioTracks().length) ctx.createMediaStreamSource(new MediaStream(ecran.getAudioTracks())).connect(sortie)
    if (micro) {
      const g = ctx.createGain()
      ctx.createMediaStreamSource(micro).connect(g).connect(sortie)
      gainMicro.current = g
      appliquerMicro()
    }
    contexte.current = ctx
    flux.current = [ecran, ...(micro ? [micro] : [])]

    const types = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
    const mimeType = types.find(t => MediaRecorder.isTypeSupported(t)) ?? ''
    const rec = new MediaRecorder(new MediaStream([...ecran.getVideoTracks(), ...sortie.stream.getAudioTracks()]), mimeType ? { mimeType } : undefined)
    morceaux.current = []
    rec.ondataavailable = e => { if (e.data.size) morceaux.current.push(e.data) }
    if (acces.rapportIa && acces.idReunion) {
      const typesSon = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus']
      const mimeSon = typesSon.find(t => MediaRecorder.isTypeSupported(t))
      if (mimeSon) {
        const recSon = new MediaRecorder(new MediaStream(sortie.stream.getAudioTracks()), { mimeType: mimeSon, audioBitsPerSecond: 24000 })
        morceauxSon.current = []
        recSon.ondataavailable = e => { if (e.data.size) morceauxSon.current.push(e.data) }
        recSon.onstop = async () => {
          const son = new Blob(morceauxSon.current, { type: mimeSon.split(';')[0] })
          setMessage({ texte: 'Envoi du son à l\'IA pour le compte rendu…' })
          try {
            await envoyerPourRapport(acces.idReunion!, son, mimeSon)
            setMessage({ texte: 'Le compte rendu IA est en cours de rédaction : il apparaîtra sur la page de la réunion d\'ici quelques minutes.' })
          } catch (e) {
            setMessage({ texte: `Compte rendu IA : ${(e as Error).message}`, erreur: true })
          }
        }
        recSon.start(5000)
        enregistreurSon.current = recSon
      }
    }
    rec.onstop = () => {
      if (enregistreurSon.current?.state === 'recording') enregistreurSon.current.stop()
      const blob = new Blob(morceaux.current, { type: 'video/webm' })
      const date = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')
      const nom = `ABEDMeet-${titre.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 50)}-${date}.webm`
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url; a.download = nom; a.click()
      setTimeout(() => URL.revokeObjectURL(url), 60000)
      liberer()
      setActif(false)
      setMessage({ texte: `Enregistrement téléchargé : ${nom}` })
      try { api.current?.executeCommand('sendChatMessage', "⏹ L'enregistrement de la réunion est terminé.") } catch { /* ignore */ }
    }
    // « Arrêter le partage » dans la barre du navigateur arrête aussi l'enregistrement.
    ecran.getVideoTracks()[0]?.addEventListener('ended', () => { if (rec.state === 'recording') rec.stop() })
    rec.start(1000)
    enregistreur.current = rec
    setSecondes(0)
    setActif(true)
    if (!ecran.getAudioTracks().length) setMessage({ texte: 'Attention : le son des participants n\'est pas capturé. Arrêtez, puis choisissez « Cet onglet » et cochez « Partager le son de l\'onglet ».', erreur: true })
    // Transparence : les participants sont prévenus dans la discussion.
    try { api.current?.executeCommand('sendChatMessage', "🔴 L'organisateur a démarré l'enregistrement de la réunion.") } catch { /* ignore */ }
  }

  function arreter() {
    if (enregistreur.current?.state === 'recording') enregistreur.current.stop()
  }

  return { actif, secondes, message, disponible, demarrer, arreter, microCoupe, appliquerMicro }
}

function BoutonEnregistrer({ enr }: { enr: Enregistrement }) {
  const mm = String(Math.floor(enr.secondes / 60)).padStart(2, '0')
  const ss = String(enr.secondes % 60).padStart(2, '0')
  return enr.actif ? (
    <button type="button" onClick={enr.arreter} title="Arrêter et télécharger l'enregistrement"
      style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '7px 14px', borderRadius: 8, border: 'none', cursor: 'pointer', fontSize: 12.5, fontWeight: 700, background: '#dc2626', color: 'white' }}>
      <Square size={12} fill="white" /> Arrêter · {mm}:{ss}
    </button>
  ) : (
    <button type="button" onClick={enr.demarrer} className="btn secondary" title="Enregistrer la réunion sur cet ordinateur"
      style={{ fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <Circle size={12} fill="#dc2626" color="#dc2626" /> Enregistrer
    </button>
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
