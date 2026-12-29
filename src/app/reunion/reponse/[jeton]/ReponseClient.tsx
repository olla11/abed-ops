'use client'
import { useState } from 'react'

type R = 'oui' | 'non' | 'peut_etre'
const OPTIONS: { r: R; libelle: string; couleur: string; fond: string }[] = [
  { r: 'oui', libelle: '✅ Oui, je serai présent(e)', couleur: '#166534', fond: '#dcfce7' },
  { r: 'peut_etre', libelle: '🤔 Peut-être', couleur: '#92400e', fond: '#fef3c7' },
  { r: 'non', libelle: '❌ Non, je ne pourrai pas', couleur: '#991b1b', fond: '#fee2e2' },
]
const LIBELLE: Record<R, string> = { oui: 'Oui', non: 'Non', peut_etre: 'Peut-être' }

export default function ReponseClient({ jeton, erreur, reunion, invite, externe, actuelle, commentaire: commentaireInitial, choix: choixInitial, lienReunion }: {
  jeton: string; erreur: string | null
  reunion?: { titre: string; quand: string; duree: number; organisateur: string; description: string | null }
  invite?: string; externe?: boolean; actuelle?: R | null; commentaire?: string | null; choix?: R | null; lienReunion?: string | null
}) {
  const [choix, setChoix] = useState<R | null>(choixInitial ?? actuelle ?? null)
  const [commentaire, setCommentaire] = useState(commentaireInitial ?? '')
  const [envoi, setEnvoi] = useState(false)
  const [enregistree, setEnregistree] = useState<R | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  async function confirmer() {
    if (!choix) return
    setEnvoi(true); setMessage(null)
    const res = await fetch('/api/reunions/reponse', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jeton, reponse: choix, commentaire }) })
    const j = await res.json().catch(() => ({}))
    setEnvoi(false)
    if (!res.ok) { setMessage(j.error ?? 'Enregistrement impossible.'); return }
    setEnregistree(choix)
  }

  return (
    <main style={{ minHeight: '100vh', background: '#f3f4f6', display: 'flex', justifyContent: 'center', padding: '32px 16px', fontFamily: 'system-ui, -apple-system, Segoe UI, Arial, sans-serif' }}>
      <div style={{ width: '100%', maxWidth: 520 }}>
        <div style={{ background: '#064e3b', color: 'white', padding: '18px 22px', borderRadius: '12px 12px 0 0' }}>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.08em', opacity: .8 }}>ABEDMEET</div>
          <div style={{ fontSize: 18, fontWeight: 700, marginTop: 2 }}>Réponse à l&apos;invitation</div>
        </div>
        <div style={{ background: 'white', padding: 22, borderRadius: '0 0 12px 12px', border: '1px solid #e5e7eb', borderTop: 'none' }}>
          {reunion && (
            <div style={{ border: '1px solid #e5e7eb', borderRadius: 10, padding: '14px 16px', marginBottom: 18 }}>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#111827', overflowWrap: 'anywhere' }}>{reunion.titre}</div>
              <div style={{ fontSize: 13.5, color: '#374151', marginTop: 4 }}>📅 {reunion.quand} · {reunion.duree} min</div>
              <div style={{ fontSize: 13, color: '#6b7280', marginTop: 2 }}>Organisée par {reunion.organisateur}</div>
            </div>
          )}

          {erreur ? (
            <p style={{ fontSize: 14, color: '#991b1b', background: '#fee2e2', padding: '12px 14px', borderRadius: 10, margin: 0 }}>{erreur}</p>
          ) : enregistree ? (
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 40 }}>{enregistree === 'oui' ? '✅' : enregistree === 'non' ? '❌' : '🤔'}</div>
              <p style={{ fontSize: 15, fontWeight: 700, color: '#111827', margin: '6px 0 4px' }}>Merci, votre réponse « {LIBELLE[enregistree]} » est enregistrée.</p>
              <p style={{ fontSize: 13, color: '#6b7280', margin: '0 0 16px' }}>
                L&apos;organisateur la voit dès maintenant.{enregistree === 'oui' ? ' Vous recevrez un rappel par email 30 minutes avant le début.' : ''}
              </p>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
                <button onClick={() => setEnregistree(null)} style={boutonSecondaire}>Changer ma réponse</button>
                {lienReunion && enregistree !== 'non' && <a href={lienReunion} style={{ ...boutonSecondaire, textDecoration: 'none', background: '#064e3b', color: 'white', borderColor: '#064e3b' }}>{externe ? 'Lien de la réunion' : 'Voir la réunion'}</a>}
              </div>
            </div>
          ) : (
            <>
              <p style={{ fontSize: 14, color: '#374151', margin: '0 0 12px' }}>
                {invite ? <><strong>{invite}</strong>, serez-vous présent(e) ?</> : 'Serez-vous présent(e) ?'}
                {actuelle && <span style={{ display: 'block', fontSize: 12.5, color: '#6b7280', marginTop: 4 }}>Réponse actuelle : {LIBELLE[actuelle]}</span>}
              </p>
              <div style={{ display: 'grid', gap: 8, marginBottom: 14 }}>
                {OPTIONS.map(o => (
                  <button key={o.r} onClick={() => setChoix(o.r)} aria-pressed={choix === o.r}
                    style={{ textAlign: 'left', padding: '12px 14px', borderRadius: 10, fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
                      border: `2px solid ${choix === o.r ? o.couleur : '#e5e7eb'}`, background: choix === o.r ? o.fond : 'white', color: choix === o.r ? o.couleur : '#374151' }}>
                    {o.libelle}
                  </button>
                ))}
              </div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: '#374151', marginBottom: 4 }}>Commentaire (facultatif)</label>
              <input value={commentaire} onChange={e => setCommentaire(e.target.value)} maxLength={300} placeholder="Ex : j'arriverai avec 10 min de retard"
                style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 8, border: '1px solid #d1d5db', fontSize: 14, marginBottom: 14, fontFamily: 'inherit' }} />
              {message && <p style={{ fontSize: 13, color: '#991b1b', margin: '0 0 10px' }}>{message}</p>}
              <button onClick={confirmer} disabled={!choix || envoi}
                style={{ width: '100%', padding: '13px', borderRadius: 10, border: 'none', background: choix ? '#16a34a' : '#9ca3af', color: 'white', fontSize: 15, fontWeight: 700, cursor: choix ? 'pointer' : 'default', fontFamily: 'inherit' }}>
                {envoi ? 'Enregistrement…' : 'Confirmer ma réponse'}
              </button>
            </>
          )}
          <p style={{ fontSize: 11.5, color: '#9ca3af', margin: '18px 0 0', textAlign: 'center' }}>ABED-ONG · my.abedong.org</p>
        </div>
      </div>
    </main>
  )
}

const boutonSecondaire: React.CSSProperties = {
  display: 'inline-block', padding: '10px 16px', borderRadius: 8, border: '1px solid #d1d5db', background: 'white',
  color: '#374151', fontSize: 13.5, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
}
