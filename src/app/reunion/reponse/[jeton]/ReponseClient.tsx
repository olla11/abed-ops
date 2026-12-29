'use client'
import { useEffect, useRef, useState } from 'react'
import { Check, X, CircleQuestionMark, Loader2, type LucideIcon } from 'lucide-react'

type R = 'oui' | 'non' | 'peut_etre'
const OPTIONS: Record<R, { libelle: string; phrase: string; Icone: LucideIcon; couleur: string; fond: string }> = {
  oui: { libelle: 'Oui', phrase: 'Vous serez présent(e).', Icone: Check, couleur: '#166534', fond: '#dcfce7' },
  peut_etre: { libelle: 'Peut-être', phrase: 'Votre présence est incertaine.', Icone: CircleQuestionMark, couleur: '#92400e', fond: '#fef3c7' },
  non: { libelle: 'Non', phrase: 'Vous ne serez pas présent(e).', Icone: X, couleur: '#991b1b', fond: '#fee2e2' },
}
const ORDRE: R[] = ['oui', 'peut_etre', 'non']

// Le lien de l'email porte la réponse (?r=oui) : elle est enregistrée dès
// l'ouverture de la page, en un clic. L'envoi se fait depuis le navigateur
// (et non à l'affichage côté serveur) : les messageries qui vérifient les liens
// sans les ouvrir réellement n'enregistrent donc rien à la place de l'invité.
export default function ReponseClient({ jeton, erreur, reunion, invite, externe, actuelle, commentaire: commentaireInitial, choix, lienReunion }: {
  jeton: string; erreur: string | null
  reunion?: { titre: string; quand: string; duree: number; organisateur: string; description: string | null }
  invite?: string; externe?: boolean; actuelle?: R | null; commentaire?: string | null; choix?: R | null; lienReunion?: string | null
}) {
  const [enregistree, setEnregistree] = useState<R | null>(null)
  const [envoi, setEnvoi] = useState<R | 'commentaire' | null>(null)
  const [commentaire, setCommentaire] = useState(commentaireInitial ?? '')
  const [commentaireEnvoye, setCommentaireEnvoye] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const auto = useRef(false)

  // Le commentaire saisi accompagne toujours la réponse (il n'est pas effacé en changeant d'avis).
  async function envoyer(reponse: R, avecCommentaire = false) {
    setEnvoi(avecCommentaire ? 'commentaire' : reponse); setMessage(null)
    const res = await fetch('/api/reunions/reponse', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jeton, reponse, commentaire }),
    })
    const j = await res.json().catch(() => ({}))
    setEnvoi(null)
    if (!res.ok) { setMessage(j.error ?? 'Enregistrement impossible.'); return }
    setEnregistree(reponse)
    if (avecCommentaire) setCommentaireEnvoye(true)
  }

  useEffect(() => {
    if (auto.current || erreur || !choix || !jeton) return
    auto.current = true
    envoyer(choix)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const courante = enregistree ?? actuelle ?? null
  const o = enregistree ? OPTIONS[enregistree] : null

  return (
    <main style={{ minHeight: '100vh', background: '#f3f4f6', display: 'flex', justifyContent: 'center', padding: '32px 16px', fontFamily: 'system-ui, -apple-system, Segoe UI, Arial, sans-serif' }}>
      <style>{`@keyframes rp-tourne { to { transform: rotate(360deg) } } .rp-tourne { animation: rp-tourne 1s linear infinite }`}</style>
      <div style={{ width: '100%', maxWidth: 520 }}>
        <div style={{ background: '#064e3b', color: 'white', padding: '18px 22px', borderRadius: '12px 12px 0 0' }}>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.08em', opacity: .8 }}>ABEDMEET</div>
          <div style={{ fontSize: 18, fontWeight: 700, marginTop: 2 }}>Réponse à l&apos;invitation</div>
        </div>
        <div style={{ background: 'white', padding: 22, borderRadius: '0 0 12px 12px', border: '1px solid #e5e7eb', borderTop: 'none' }}>
          {reunion && (
            <div style={{ border: '1px solid #e5e7eb', borderRadius: 10, padding: '14px 16px', marginBottom: 18 }}>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#111827', overflowWrap: 'anywhere' }}>{reunion.titre}</div>
              <div style={{ fontSize: 13.5, color: '#374151', marginTop: 4 }}>{reunion.quand} · {reunion.duree} min</div>
              <div style={{ fontSize: 13, color: '#6b7280', marginTop: 2 }}>Organisée par {reunion.organisateur}</div>
            </div>
          )}

          {erreur ? (
            <p style={{ fontSize: 14, color: '#991b1b', background: '#fee2e2', padding: '12px 14px', borderRadius: 10, margin: 0 }}>{erreur}</p>
          ) : envoi && !enregistree && envoi !== 'commentaire' ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, padding: '18px 0', fontSize: 14, color: '#374151' }}>
              <Loader2 size={18} className="rp-tourne" /> Enregistrement de votre réponse…
            </div>
          ) : (
            <>
              {o && enregistree && (
                <div style={{ textAlign: 'center', marginBottom: 18 }}>
                  <span style={{ width: 52, height: 52, borderRadius: '50%', background: o.fond, color: o.couleur, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                    <o.Icone size={26} strokeWidth={2.2} />
                  </span>
                  <p style={{ fontSize: 16, fontWeight: 700, color: '#111827', margin: '10px 0 4px' }}>Réponse enregistrée : {o.libelle}</p>
                  <p style={{ fontSize: 13, color: '#6b7280', margin: 0 }}>
                    {o.phrase} L&apos;organisateur le voit dès maintenant.{enregistree === 'oui' ? ' Vous recevrez un rappel par email 30 minutes avant le début.' : ''}
                  </p>
                </div>
              )}

              {!enregistree && (
                <p style={{ fontSize: 14, color: '#374151', margin: '0 0 12px' }}>
                  {invite ? <><strong>{invite}</strong>, serez-vous présent(e) ?</> : 'Serez-vous présent(e) ?'}
                  {actuelle && <span style={{ display: 'block', fontSize: 12.5, color: '#6b7280', marginTop: 4 }}>Réponse actuelle : {OPTIONS[actuelle].libelle}</span>}
                </p>
              )}
              {enregistree && <p style={{ fontSize: 12.5, fontWeight: 600, color: '#6b7280', margin: '0 0 8px' }}>Changer de réponse :</p>}

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, marginBottom: 16 }}>
                {ORDRE.map(v => {
                  const x = OPTIONS[v]
                  const active = courante === v
                  return (
                    <button key={v} onClick={() => envoyer(v)} disabled={!!envoi || enregistree === v} aria-pressed={active}
                      style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, padding: '12px 6px', borderRadius: 10, fontSize: 13.5, fontWeight: 700,
                        cursor: envoi || enregistree === v ? 'default' : 'pointer', fontFamily: 'inherit',
                        border: `1.5px solid ${active ? x.couleur : '#e5e7eb'}`, background: active ? x.fond : 'white', color: active ? x.couleur : '#374151' }}>
                      {envoi === v ? <Loader2 size={20} className="rp-tourne" /> : <x.Icone size={20} strokeWidth={2} color={x.couleur} />}
                      {x.libelle}
                    </button>
                  )
                })}
              </div>

              {enregistree && (
                <>
                  <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: '#374151', marginBottom: 4 }}>Ajouter un commentaire (facultatif)</label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input value={commentaire} onChange={e => { setCommentaire(e.target.value); setCommentaireEnvoye(false) }} maxLength={300} placeholder="Ex : j'arriverai avec 10 min de retard"
                      style={{ flex: 1, minWidth: 0, padding: '10px 12px', borderRadius: 8, border: '1px solid #d1d5db', fontSize: 14, fontFamily: 'inherit' }} />
                    <button onClick={() => envoyer(enregistree, true)} disabled={!!envoi || commentaireEnvoye || !commentaire.trim()}
                      style={{ padding: '0 14px', borderRadius: 8, border: 'none', background: commentaireEnvoye ? '#dcfce7' : '#064e3b', color: commentaireEnvoye ? '#166534' : 'white', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' }}>
                      {envoi === 'commentaire' ? '…' : commentaireEnvoye ? 'Envoyé' : 'Envoyer'}
                    </button>
                  </div>
                </>
              )}

              {message && <p style={{ fontSize: 13, color: '#991b1b', margin: '12px 0 0' }}>{message}</p>}
              {lienReunion && enregistree && enregistree !== 'non' && (
                <a href={lienReunion} style={{ display: 'block', textAlign: 'center', marginTop: 16, padding: '11px', borderRadius: 10, background: '#064e3b', color: 'white', fontSize: 14, fontWeight: 700, textDecoration: 'none' }}>
                  {externe ? 'Lien de la réunion' : 'Voir la réunion'}
                </a>
              )}
            </>
          )}
          <p style={{ fontSize: 11.5, color: '#9ca3af', margin: '18px 0 0', textAlign: 'center' }}>ABED-ONG · my.abedong.org</p>
        </div>
      </div>
    </main>
  )
}
