'use client'
import { useEffect, useState } from 'react'
import SalleJitsi, { type AccesSalle } from '@/components/SalleJitsi'

type Info = { titre: string; debut: string; duree_minutes: number; organisateur: string | null; etat: string; configure: boolean }

function fmtLong(iso: string) {
  return new Date(iso).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Porto-Novo' })
}

const champ: React.CSSProperties = { width: '100%', padding: '11px 14px', borderRadius: 8, fontSize: 14, border: '1px solid #e5e7eb', boxSizing: 'border-box', outline: 'none', fontFamily: 'inherit' }

export default function ReunionExterneClient({ token }: { token: string }) {
  const [info, setInfo] = useState<Info | null>(null)
  const [introuvable, setIntrouvable] = useState(false)
  const [nom, setNom] = useState('')
  const [email, setEmail] = useState('')
  const [erreur, setErreur] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const [acces, setAcces] = useState<AccesSalle | null>(null)
  const [termine, setTermine] = useState(false)

  useEffect(() => {
    fetch(`/api/reunions/externe/${token}`).then(async r => {
      if (!r.ok) { setIntrouvable(true); return }
      setInfo(await r.json())
    }).catch(() => setIntrouvable(true))
  }, [token])

  async function rejoindre() {
    setErreur(''); setEnvoi(true)
    const r = await fetch(`/api/reunions/externe/${token}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nom, email }) })
    const j = await r.json().catch(() => ({}))
    setEnvoi(false)
    if (!r.ok) { setErreur(j.error ?? 'Accès impossible.'); return }
    setAcces(j)
  }

  if (acces && info && !termine) {
    return (
      <div style={{ minHeight: '100vh', background: '#111827', padding: 10, boxSizing: 'border-box' }}>
        <SalleJitsi acces={acces} titre={info.titre} onQuitter={() => setTermine(true)} hauteur="calc(100vh - 20px)" />
      </div>
    )
  }

  const messages: Record<string, string> = {
    annulee: 'Cette réunion a été annulée.',
    desactive: 'Ce lien a été désactivé par l\'organisateur.',
    avant: 'La salle ouvrira 30 minutes avant le début de la réunion. Revenez sur ce lien à ce moment-là.',
    terminee: 'Cette réunion est terminée.',
  }

  return (
    <div style={{ minHeight: '100vh', background: '#f0f4f8', display: 'grid', placeItems: 'center', padding: 20, boxSizing: 'border-box' }}>
      <div style={{ background: 'white', borderRadius: 16, boxShadow: '0 4px 32px rgba(0,0,0,.10)', padding: '32px 26px', width: '100%', maxWidth: 440 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}>
          {/* Pas d'image du site ici : les fichiers publics passent par le
              contrôle de session, qu'un invité externe n'a pas. */}
          <span style={{ width: 36, height: 36, borderRadius: 10, background: '#dcfce7', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 19 }}>🎥</span>
          <span style={{ fontWeight: 900, color: '#16a34a', fontSize: 16 }}>ABEDMeet · ABED-ONG</span>
        </div>
        {introuvable ? (
          <p style={{ fontSize: 14, color: '#991b1b' }}>Ce lien de réunion est invalide ou a été remplacé. Demandez un nouveau lien à l&apos;organisateur.</p>
        ) : !info ? (
          <p style={{ fontSize: 14, color: '#6b7280' }}>Chargement…</p>
        ) : termine ? (
          <p style={{ fontSize: 15, color: '#166534', fontWeight: 600 }}>Vous avez quitté la réunion. Merci de votre participation !</p>
        ) : (
          <>
            <h1 style={{ fontSize: 20, margin: '0 0 6px', color: '#111827', overflowWrap: 'anywhere' }}>{info.titre}</h1>
            <p style={{ fontSize: 13.5, color: '#4b5563', margin: '0 0 4px' }}>📅 {fmtLong(info.debut)} · {info.duree_minutes} min</p>
            {info.organisateur && <p style={{ fontSize: 13, color: '#9ca3af', margin: '0 0 20px' }}>Organisée par {info.organisateur} (ABED-ONG)</p>}
            {!info.configure ? (
              <p style={{ fontSize: 14, color: '#92400e', background: '#fffbeb', padding: 12, borderRadius: 8 }}>La visioconférence n&apos;est pas encore disponible. Contactez l&apos;organisateur.</p>
            ) : info.etat !== 'ouverte' ? (
              <p style={{ fontSize: 14, color: '#92400e', background: '#fffbeb', padding: 12, borderRadius: 8 }}>{messages[info.etat] ?? 'Accès impossible.'}</p>
            ) : (
              <>
                <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 5 }}>Nom et prénom *</label>
                <input style={{ ...champ, marginBottom: 12 }} value={nom} onChange={e => setNom(e.target.value)} maxLength={80} autoComplete="name" />
                <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 5 }}>Email *</label>
                <input type="email" style={{ ...champ, marginBottom: 6 }} value={email} onChange={e => setEmail(e.target.value)} maxLength={160} autoComplete="email" />
                <p style={{ fontSize: 11.5, color: '#9ca3af', margin: '0 0 14px' }}>Votre nom sera visible des participants. Votre email sert uniquement à l&apos;organisateur pour savoir qui a participé.</p>
                {erreur && <p style={{ fontSize: 13, color: '#991b1b', margin: '0 0 12px' }}>{erreur}</p>}
                <button onClick={rejoindre} disabled={envoi}
                  style={{ width: '100%', padding: '13px 20px', borderRadius: 10, fontSize: 15, fontWeight: 700, background: '#16a34a', color: 'white', border: 'none', cursor: envoi ? 'wait' : 'pointer' }}>
                  {envoi ? 'Connexion…' : 'Rejoindre la réunion'}
                </button>
                <p style={{ fontSize: 11.5, color: '#9ca3af', margin: '12px 0 0' }}>Autorisez la caméra et le micro quand le navigateur le demande. Chrome, Edge ou Opera recommandés.</p>
              </>
            )}
          </>
        )}
      </div>
    </div>
  )
}
