'use client'
import { useEffect, useRef, useState } from 'react'
import { LogIn, LogOut, MapPin, Camera, AlertTriangle, CheckCircle2, X } from 'lucide-react'
import { calculerGabaritVisage, chargerModelesVisage } from '@/lib/face-client'
import BadgeReferencePhotoSetup from './BadgeReferencePhotoSetup'

type Pointage = { id: string; type: 'entree' | 'sortie'; statut: string; horodatage: string }

const CLE_DEVICE_ID = 'abed_badge_device_id'

function idAppareil(): string {
  try {
    let id = localStorage.getItem(CLE_DEVICE_ID)
    if (!id) { id = crypto.randomUUID(); localStorage.setItem(CLE_DEVICE_ID, id) }
    return id
  } catch {
    // Stockage indisponible (navigation privée stricte...) — identifiant
    // jetable pour cette session : déclenchera systématiquement la
    // vérification faciale, ce qui reste sûr (juste moins pratique).
    return crypto.randomUUID()
  }
}

function fmtHeure(iso: string) {
  return new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
}

type Etape = 'idle' | 'localisation' | 'justification' | 'camera' | 'envoi'

export default function BadgePointageClient({ aReferencePhoto, pointagesDuJour }: {
  aReferencePhoto: boolean
  pointagesDuJour: Pointage[]
}) {
  const [referenceConfiguree, setReferenceConfiguree] = useState(aReferencePhoto)
  const [historique, setHistorique] = useState(pointagesDuJour)
  const [etape, setEtape] = useState<Etape>('idle')
  const [erreur, setErreur] = useState<string | null>(null)
  const [succes, setSucces] = useState<string | null>(null)
  const [justificationTexte, setJustificationTexte] = useState('')
  const [typeAJustifier, setTypeAJustifier] = useState<'entree' | 'sortie' | null>(null)
  // Fenêtre « déjà badgé » (entrée ou sortie déjà enregistrée aujourd'hui).
  const [popup, setPopup] = useState<{ titre: string; message: string } | null>(null)
  // Un seul envoi à la fois : toucher plusieurs fois le bouton créait
  // plusieurs pointages identiques.
  const envoiEnCoursRef = useRef(false)
  const [analyseVisage, setAnalyseVisage] = useState(false)
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const positionRef = useRef<{ latitude: number; longitude: number; accuracy: number } | null>(null)
  const justificationRef = useRef<string>('')

  useEffect(() => {
    chargerModelesVisage().catch(() => {}) // préchargement, pas bloquant
  }, [])

  const reussis = historique.filter(p => p.statut === 'reussi')
  const aDejaEntree = reussis.some(p => p.type === 'entree')
  const aDejaSortie = reussis.some(p => p.type === 'sortie')
  // Strictement 2 pointages par jour (1 entrée + 1 sortie) — voir
  // /api/badge/pointer, qui applique la même règle côté serveur.
  const journeeComplete = aDejaEntree && aDejaSortie
  // Une seule des deux reste possible : pas d'ambiguïté, elle s'impose. Si
  // rien n'est encore badgé (y compris un oubli du matin, remarqué le
  // soir), les deux sont possibles — proposer un choix plutôt que de
  // deviner à tort "Entrée" quand c'est en réalité une sortie oubliée.
  const typeSuggere: 'entree' | 'sortie' | null = aDejaEntree ? 'sortie' : aDejaSortie ? 'entree' : null
  const [typeChoisi, setTypeChoisi] = useState<'entree' | 'sortie'>(() => typeSuggere ?? (new Date().getHours() < 13 ? 'entree' : 'sortie'))
  const typeActuel = typeChoisi
  const pointageReussi = (t: 'entree' | 'sortie') => reussis.find(p => p.type === t)

  function afficherDejaBadge(t: 'entree' | 'sortie', horodatage: string) {
    setPopup({
      titre: t === 'entree' ? 'Entrée déjà enregistrée' : 'Sortie déjà enregistrée',
      message: t === 'entree'
        ? `Vous êtes déjà entré(e) aujourd'hui à ${fmtHeure(horodatage)}. Une seule entrée est possible par jour.`
        : `Vous êtes déjà sorti(e) aujourd'hui à ${fmtHeure(horodatage)}. Une seule sortie est possible par jour.`,
    })
  }

  function arreterCamera() {
    streamRef.current?.getTracks().forEach(t => t.stop())
    streamRef.current = null
  }

  async function envoyerPointage(descriptor?: number[]) {
    if (!positionRef.current || envoiEnCoursRef.current) return
    envoiEnCoursRef.current = true
    setEtape('envoi')
    let res: Response, json: any
    try {
      res = await fetch('/api/badge/pointer', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...positionRef.current, deviceId: idAppareil(), descriptor, justification: justificationRef.current || undefined, type: typeActuel }),
      })
      json = await res.json().catch(() => ({}))
    } catch {
      envoiEnCoursRef.current = false
      setErreur('Connexion impossible — vérifiez votre réseau et réessayez.'); setEtape('idle')
      return
    }
    envoiEnCoursRef.current = false

    // Déjà badgé (autre onglet, autre appareil, ou double envoi) : fenêtre
    // d'information, et la journée affichée est mise à jour.
    if (res.status === 409 && (json.deja === 'entree' || json.deja === 'sortie')) {
      arreterCamera()
      const deja = json.deja as 'entree' | 'sortie'
      if (!pointageReussi(deja)) setHistorique(h => [...h, { id: `deja-${deja}`, type: deja, statut: 'reussi', horodatage: json.heure }])
      afficherDejaBadge(deja, json.heure)
      justificationRef.current = ''; setJustificationTexte(''); setTypeAJustifier(null)
      setEtape('idle')
      return
    }

    if (res.ok && json.needsJustification) {
      setTypeAJustifier(json.type)
      setEtape('justification')
      return
    }

    if (res.ok && json.needsFaceVerification) {
      setEtape('camera')
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } })
        streamRef.current = stream
        if (videoRef.current) videoRef.current.srcObject = stream
      } catch {
        setErreur('Nouvel appareil détecté : la caméra est nécessaire pour vérifier votre identité, mais son accès a été refusé.')
        setEtape('idle')
      }
      return
    }

    arreterCamera()
    if (!res.ok) { setErreur(json.error ?? 'Échec du badgeage.'); setEtape('idle'); return }

    setSucces(`${json.pointage.type === 'entree' ? 'Entrée' : 'Sortie'} enregistrée à ${fmtHeure(json.pointage.horodatage)}.`)
    setHistorique(h => [...h, { ...json.pointage, statut: 'reussi' }])
    if (json.pointage.type === 'entree') setTypeChoisi('sortie')
    justificationRef.current = ''
    setJustificationTexte('')
    setTypeAJustifier(null)
    setEtape('idle')
  }

  function confirmerJustification() {
    const texte = justificationTexte.trim()
    if (!texte) { setErreur('Merci de préciser un motif.'); return }
    justificationRef.current = texte
    setErreur(null)
    envoyerPointage()
  }

  function demarrer() {
    setErreur(null); setSucces(null)
    const deja = pointageReussi(typeActuel)
    if (deja) { afficherDejaBadge(typeActuel, deja.horodatage); return }
    setEtape('localisation')
    if (!navigator.geolocation) { setErreur('La géolocalisation n\'est pas disponible sur cet appareil.'); setEtape('idle'); return }
    navigator.geolocation.getCurrentPosition(
      pos => {
        positionRef.current = { latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy }
        envoyerPointage()
      },
      () => { setErreur('Position GPS refusée ou indisponible — autorisez la localisation pour badger.'); setEtape('idle') },
      { enableHighAccuracy: true, timeout: 15000 }
    )
  }

  async function capturerEtVerifier() {
    const video = videoRef.current, canvas = canvasRef.current
    if (!video || !canvas || analyseVisage) return
    setAnalyseVisage(true)
    try {
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight
      canvas.getContext('2d')!.drawImage(video, 0, 0)
      const descriptor = await calculerGabaritVisage(canvas)
      if (!descriptor) { setErreur('Aucun visage net détecté — réessayez avec un meilleur éclairage.'); return }
      await envoyerPointage(descriptor)
    } finally {
      setAnalyseVisage(false)
    }
  }

  if (!referenceConfiguree) {
    return <BadgeReferencePhotoSetup onConfigure={() => setReferenceConfiguree(true)} />
  }

  return (
    <div>
      {succes && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#dcfce7', color: '#166534', padding: '10px 14px', borderRadius: 10, fontSize: 13, marginBottom: 14, fontWeight: 600 }}>
          <CheckCircle2 size={16} /> {succes}
        </div>
      )}
      {erreur && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#fee2e2', color: '#991b1b', padding: '10px 14px', borderRadius: 10, fontSize: 13, marginBottom: 14, fontWeight: 600 }}>
          <AlertTriangle size={16} /> {erreur}
        </div>
      )}

      {etape === 'justification' ? (
        <div className="card">
          <p style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
            {typeAJustifier === 'entree' ? 'Entrée après 9h — merci de préciser le motif' : 'Sortie avant 17h — merci de préciser le motif'}
          </p>
          <p style={{ fontSize: 12, color: 'var(--abed-muted)', marginBottom: 12 }}>
            Ce motif sera visible par les RH et votre manager.
          </p>
          <textarea
            value={justificationTexte}
            onChange={e => setJustificationTexte(e.target.value)}
            placeholder="Ex. rendez-vous médical, embouteillage, mission externe…"
            rows={3}
            maxLength={500}
            style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid var(--abed-border)', fontSize: 13, boxSizing: 'border-box', marginBottom: 12, fontFamily: 'inherit', resize: 'vertical' }}
          />
          <button className="btn" style={{ width: '100%', justifyContent: 'center' }} onClick={confirmerJustification} disabled={envoiEnCoursRef.current}>
            Confirmer le badgeage
          </button>
        </div>
      ) : etape === 'camera' ? (
        <div className="card">
          <p style={{ fontSize: 13, fontWeight: 600, marginBottom: 12 }}>Nouvel appareil détecté — vérification d&apos;identité</p>
          <div style={{ position: 'relative', width: '100%', aspectRatio: '1', background: '#111', borderRadius: 12, overflow: 'hidden', marginBottom: 14 }}>
            <video ref={videoRef} autoPlay playsInline muted style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)' }} />
            <canvas ref={canvasRef} style={{ display: 'none' }} />
          </div>
          <button className="btn" style={{ width: '100%', justifyContent: 'center' }} onClick={capturerEtVerifier} disabled={analyseVisage}>
            <Camera size={16} /> {analyseVisage ? 'Vérification en cours…' : 'Vérifier mon identité'}
          </button>
        </div>
      ) : journeeComplete ? (
        <div className="card" style={{ textAlign: 'center' }}>
          <CheckCircle2 size={22} color="#16a34a" style={{ marginBottom: 8 }} />
          <p style={{ fontSize: 13.5, fontWeight: 600, margin: 0 }}>Journée terminée</p>
          <p style={{ fontSize: 12.5, color: 'var(--abed-muted)', margin: '4px 0 0' }}>
            Entrée et sortie déjà enregistrées aujourd&apos;hui.
          </p>
        </div>
      ) : (
        <div className="card" style={{ textAlign: 'center' }}>
          <p style={{ fontSize: 13, color: 'var(--abed-muted)', marginBottom: 12 }}>
            <MapPin size={13} style={{ verticalAlign: -2 }} /> Votre position doit être à proximité immédiate du bureau.
          </p>
          <div style={{ display: 'flex', gap: 8, marginBottom: 16, justifyContent: 'center' }}>
            {(['entree', 'sortie'] as const).map(t => {
              const fait = pointageReussi(t)
              return (
                <button
                  key={t}
                  onClick={() => fait ? afficherDejaBadge(t, fait.horodatage) : setTypeChoisi(t)}
                  disabled={etape !== 'idle'}
                  style={{
                    flex: 1, maxWidth: 160, padding: '9px 0', borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer',
                    border: `1.5px solid ${typeChoisi === t && !fait ? 'var(--abed-green)' : 'var(--abed-border)'}`,
                    background: fait ? '#f3f4f6' : typeChoisi === t ? 'var(--abed-green)' : 'white',
                    color: fait ? '#9ca3af' : typeChoisi === t ? 'white' : '#6b7280',
                  }}
                >
                  {t === 'entree' ? 'Entrée' : 'Sortie'}{fait ? ` ✓ ${fmtHeure(fait.horodatage)}` : ''}
                </button>
              )
            })}
          </div>
          <button
            className="btn"
            style={{ width: '100%', justifyContent: 'center', padding: '16px 0', fontSize: 16, background: typeActuel === 'entree' ? 'var(--abed-green)' : '#b45309' }}
            onClick={demarrer}
            disabled={etape !== 'idle'}
          >
            {typeActuel === 'entree' ? <LogIn size={19} /> : <LogOut size={19} />}
            {etape === 'idle' ? `Badger — ${typeActuel === 'entree' ? 'Entrée' : 'Sortie'}`
              : etape === 'localisation' ? 'Localisation en cours…' : 'Enregistrement…'}
          </button>
        </div>
      )}

      {popup && (
        <div role="dialog" aria-modal="true" onClick={() => setPopup(null)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div onClick={e => e.stopPropagation()}
            style={{ background: 'white', borderRadius: 16, padding: '26px 22px 20px', width: '100%', maxWidth: 380, textAlign: 'center', position: 'relative', boxShadow: '0 20px 50px rgba(0,0,0,.25)' }}>
            <button onClick={() => setPopup(null)} aria-label="Fermer"
              style={{ position: 'absolute', top: 10, right: 10, background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af' }}>
              <X size={18} />
            </button>
            <div style={{ width: 52, height: 52, borderRadius: '50%', background: '#fef3c7', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px' }}>
              <AlertTriangle size={26} color="#b45309" />
            </div>
            <h3 style={{ margin: '0 0 8px', fontSize: 17, color: '#111827' }}>{popup.titre}</h3>
            <p style={{ margin: '0 0 18px', fontSize: 14, color: '#4b5563', lineHeight: 1.5 }}>{popup.message}</p>
            <button className="btn" style={{ width: '100%', justifyContent: 'center' }} onClick={() => setPopup(null)}>J&apos;ai compris</button>
          </div>
        </div>
      )}

      <div className="card" style={{ marginTop: 16 }}>
        <h3 style={{ fontSize: 13, marginBottom: 10 }}>Aujourd&apos;hui</h3>
        {historique.filter(p => p.statut === 'reussi').length === 0 ? (
          <p style={{ fontSize: 12.5, color: 'var(--abed-muted)' }}>Aucun badgeage aujourd&apos;hui.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {historique.filter(p => p.statut === 'reussi').map(p => (
              <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                {p.type === 'entree' ? <LogIn size={14} color="#16a34a" /> : <LogOut size={14} color="#b45309" />}
                <span style={{ fontWeight: 600 }}>{p.type === 'entree' ? 'Entrée' : 'Sortie'}</span>
                <span style={{ color: 'var(--abed-muted)' }}>{fmtHeure(p.horodatage)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
