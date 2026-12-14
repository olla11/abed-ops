'use client'
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Video, CalendarDays, Clock, Copy, Check, RefreshCw, Link2, Link2Off, Mail, Pencil, XCircle, Users, LogIn } from 'lucide-react'
import { ChoixMembres, ConfirmationEmails, fmtDuree, inputStyle, labelStyle, type Membre } from '../ReunionsClient'

type Detail = {
  id: string; titre: string; description: string | null; debut: string; debutSaisie: string; duree_minutes: number
  salle_attente: boolean; annulee: boolean; organisateur: string; lien: string | null; lien_actif: boolean
}
type Presence = { id: string; nom: string; email: string | null; externe: boolean; rejoint_le: string }

const DUREES = [15, 30, 45, 60, 90, 120, 180, 240]

function fmtLong(iso: string) {
  return new Date(iso).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Porto-Novo' })
}
function fmtHeure(iso: string) {
  return new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Porto-Novo' })
}

export default function ReunionDetailClient({ reunion: r, participants, presences, invitesExternes, membres, gestion, estOrganisateur, configure }: {
  reunion: Detail; participants: Membre[]; presences: Presence[]; invitesExternes: { email: string; created_at: string }[]
  membres: Membre[]; gestion: boolean; estOrganisateur: boolean; configure: boolean
}) {
  const router = useRouter()
  const [copie, setCopie] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null)
  const [emails, setEmails] = useState('')
  const [edition, setEdition] = useState(false)
  const [titre, setTitre] = useState(r.titre)
  const [description, setDescription] = useState(r.description ?? '')
  const [debut, setDebut] = useState(r.debutSaisie)
  const [duree, setDuree] = useState(r.duree_minutes)
  const [salleAttente, setSalleAttente] = useState(r.salle_attente)
  const [invites, setInvites] = useState<Set<string>>(new Set(participants.map(p => p.id)))
  const [occupe, setOccupe] = useState(false)
  const [demandeEmails, setDemandeEmails] = useState<number | null>(null)

  const maintenant = Date.now()
  const debutMs = new Date(r.debut).getTime()
  const finMs = debutMs + r.duree_minutes * 60000
  const ouverte = !r.annulee && maintenant >= debutMs - 60 * 60000 && maintenant <= finMs + 120 * 60000
  const terminee = maintenant > finMs + 120 * 60000

  async function action(body: Record<string, unknown>, succes: string) {
    setOccupe(true); setMessage(null)
    const res = await fetch(`/api/reunions/${r.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const j = await res.json().catch(() => ({}))
    setOccupe(false)
    if (!res.ok) { setMessage({ ok: false, texte: j.error ?? 'Action impossible.' }); return false }
    setMessage({ ok: true, texte: succes }); router.refresh(); return true
  }

  async function copier() {
    if (!r.lien) return
    try { await navigator.clipboard.writeText(r.lien); setCopie(true); setTimeout(() => setCopie(false), 2000) } catch { window.prompt('Copiez le lien :', r.lien) }
  }

  async function envoyerExternes() {
    const liste = emails.split(/[\s,;]+/).map(e => e.trim()).filter(Boolean)
    if (!liste.length) return
    setOccupe(true); setMessage(null)
    const res = await fetch(`/api/reunions/${r.id}/externes`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ emails: liste }) })
    const j = await res.json().catch(() => ({}))
    setOccupe(false)
    if (!res.ok) { setMessage({ ok: false, texte: j.error ?? 'Envoi impossible.' }); return }
    setEmails(''); setMessage({ ok: true, texte: `Invitation envoyée à ${j.envoyes} adresse(s).` }); router.refresh()
  }

  // Nouveaux invités, ou horaire changé pour les invités existants : on
  // demande d'abord s'il faut envoyer l'email (la notification part toujours).
  function demanderEnregistrement() {
    const anciens = new Set(participants.map(p => p.id))
    const nouveaux = [...invites].filter(x => !anciens.has(x)).length
    const horaireChange = debut !== r.debutSaisie || duree !== r.duree_minutes
    const concernes = nouveaux + (horaireChange ? [...invites].filter(x => anciens.has(x)).length : 0)
    if (concernes > 0) setDemandeEmails(concernes)
    else enregistrer(false)
  }

  async function enregistrer(envoyerEmails: boolean) {
    setDemandeEmails(null)
    const ok = await action({ action: 'modifier', titre, description, debut, duree_minutes: duree, salle_attente: salleAttente, participants: [...invites], envoyer_emails: envoyerEmails },
      envoyerEmails ? 'Réunion mise à jour. Les invités concernés ont reçu un email.' : 'Réunion mise à jour.')
    if (ok) setEdition(false)
  }

  return (
    <div>
      <Link href="/reunions" style={{ fontSize: 13, color: 'var(--abed-muted)', textDecoration: 'none' }}>← ABEDMeet</Link>
      {demandeEmails !== null && (
        <ConfirmationEmails internes={demandeEmails} externes={0} onChoix={envoyer => enregistrer(envoyer)} onAnnuler={() => setDemandeEmails(null)} />
      )}

      <div className="card" style={{ marginTop: 12, marginBottom: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ minWidth: 0, flex: '1 1 260px' }}>
            <h2 style={{ margin: '0 0 6px', fontSize: 21, color: '#111827', overflowWrap: 'anywhere', textDecoration: r.annulee ? 'line-through' : 'none' }}>{r.titre}</h2>
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 13, color: '#4b5563' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><CalendarDays size={14} /> {fmtLong(r.debut)}</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><Clock size={14} /> {fmtDuree(r.duree_minutes)}</span>
            </div>
            <div style={{ fontSize: 12.5, color: '#9ca3af', marginTop: 4 }}>Organisée par {r.organisateur}{r.salle_attente ? ' · salle d\'attente activée' : ''}</div>
            {r.description && <p style={{ fontSize: 13.5, color: '#374151', margin: '12px 0 0', whiteSpace: 'pre-wrap', lineHeight: 1.55 }}>{r.description}</p>}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: 6, minWidth: 200 }}>
            {r.annulee ? (
              <span style={{ fontSize: 13, fontWeight: 700, color: '#991b1b', background: '#fee2e2', padding: '10px 16px', borderRadius: 10, textAlign: 'center' }}>Réunion annulée</span>
            ) : ouverte && configure ? (
              <Link href={`/reunions/${r.id}/salle`} className="btn" style={{ justifyContent: 'center', padding: '12px 20px', fontSize: 15, textDecoration: 'none' }}>
                <Video size={18} /> Rejoindre la réunion
              </Link>
            ) : (
              <span style={{ fontSize: 12.5, color: '#6b7280', background: '#f3f4f6', padding: '10px 14px', borderRadius: 10, textAlign: 'center' }}>
                {!configure ? 'Visioconférence pas encore activée' : terminee ? 'Réunion terminée' : `La salle ouvre à ${fmtHeure(new Date(debutMs - 3600000).toISOString())}`}
              </span>
            )}
          </div>
        </div>
      </div>

      {message && (
        <div style={{ fontSize: 13, fontWeight: 600, padding: '10px 14px', borderRadius: 10, marginBottom: 14, background: message.ok ? '#dcfce7' : '#fee2e2', color: message.ok ? '#166534' : '#991b1b' }}>{message.texte}</div>
      )}

      <div className="reunion-detail-grille" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 16 }}>
        <style>{`@media (max-width: 900px) { .reunion-detail-grille { grid-template-columns: minmax(0, 1fr) !important; } }`}</style>
        <div className="card">
          <h3 style={{ fontSize: 14, margin: '0 0 10px', display: 'flex', alignItems: 'center', gap: 6 }}><Users size={15} /> Invités de ABED ({participants.length + 1})</h3>
          <div style={{ fontSize: 13, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div><strong>{r.organisateur}</strong> <span style={{ color: '#9ca3af', fontSize: 12 }}>· organisateur, modérateur</span></div>
            {participants.map(p => (
              <div key={p.id}>{p.prenoms} {p.nom}{p.fonction && <span style={{ color: '#9ca3af', fontSize: 12 }}> · {p.fonction}</span>}</div>
            ))}
          </div>
          {invitesExternes.length > 0 && (
            <>
              <h4 style={{ fontSize: 12.5, margin: '14px 0 6px', color: '#374151' }}>Externes invités par email</h4>
              <div style={{ fontSize: 12.5, color: '#4b5563', display: 'flex', flexDirection: 'column', gap: 3 }}>
                {invitesExternes.map((i, k) => <span key={k} style={{ overflowWrap: 'anywhere' }}>{i.email}</span>)}
              </div>
            </>
          )}
        </div>

        <div className="card">
          <h3 style={{ fontSize: 14, margin: '0 0 10px', display: 'flex', alignItems: 'center', gap: 6 }}><LogIn size={15} /> Présences ({presences.length})</h3>
          {presences.length === 0 ? <p style={{ fontSize: 13, color: 'var(--abed-muted)', margin: 0 }}>Personne n&apos;a encore rejoint la salle.</p> : (
            <div style={{ fontSize: 13, display: 'flex', flexDirection: 'column', gap: 5, maxHeight: 260, overflowY: 'auto' }}>
              {presences.map(p => (
                <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                  <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{p.nom}{p.externe && <span style={{ fontSize: 11, fontWeight: 700, color: '#6d28d9', background: '#ede9fe', padding: '1px 7px', borderRadius: 20, marginLeft: 6 }}>externe</span>}</span>
                  <span style={{ color: '#9ca3af', fontSize: 12, flexShrink: 0 }}>{new Date(p.rejoint_le).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Porto-Novo' })}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {gestion && !r.annulee && (
        <div className="card" style={{ marginTop: 16 }}>
          <h3 style={{ fontSize: 14, margin: '0 0 4px', display: 'flex', alignItems: 'center', gap: 6 }}><Link2 size={15} /> Invités externes (sans compte)</h3>
          <p style={{ fontSize: 12.5, color: '#6b7280', margin: '0 0 12px' }}>
            Le lien fonctionne de 30 minutes avant le début jusqu&apos;à 2 heures après la fin. L&apos;invité indique son nom et son email, puis {r.salle_attente ? 'attend que vous le fassiez entrer.' : 'entre directement.'}
          </p>
          {r.lien && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
              <code style={{ flex: '1 1 260px', minWidth: 0, fontSize: 12, background: r.lien_actif ? '#f9fafb' : '#fef2f2', border: '1px solid var(--abed-border)', borderRadius: 8, padding: '9px 10px', overflowWrap: 'anywhere', color: r.lien_actif ? '#111827' : '#991b1b', textDecoration: r.lien_actif ? 'none' : 'line-through' }}>{r.lien}</code>
              <button className="btn secondary" onClick={copier} disabled={!r.lien_actif} style={{ fontSize: 12.5 }}>{copie ? <><Check size={14} /> Copié</> : <><Copy size={14} /> Copier</>}</button>
              {r.lien_actif
                ? <button className="btn secondary" disabled={occupe} onClick={() => action({ action: 'lien', actif: false }, 'Lien désactivé : les externes ne peuvent plus entrer.')} style={{ fontSize: 12.5 }}><Link2Off size={14} /> Désactiver</button>
                : <button className="btn secondary" disabled={occupe} onClick={() => action({ action: 'lien', actif: true }, 'Lien réactivé.')} style={{ fontSize: 12.5 }}><Link2 size={14} /> Réactiver</button>}
              <button className="btn secondary" disabled={occupe} onClick={() => { if (window.confirm('Créer un nouveau lien ? L\'ancien ne fonctionnera plus.')) action({ action: 'regenerer_lien' }, 'Nouveau lien créé. L\'ancien ne fonctionne plus.') }} style={{ fontSize: 12.5 }}><RefreshCw size={14} /> Nouveau lien</button>
            </div>
          )}
          {r.lien_actif && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input style={{ ...inputStyle, flex: '1 1 260px' }} placeholder="Emails des invités externes (séparés par des virgules)" value={emails} onChange={e => setEmails(e.target.value)} />
              <button className="btn" onClick={envoyerExternes} disabled={occupe || !emails.trim()} style={{ fontSize: 12.5 }}><Mail size={14} /> Envoyer l&apos;invitation</button>
            </div>
          )}
        </div>
      )}

      {gestion && !r.annulee && !terminee && (
        <div className="card" style={{ marginTop: 16 }}>
          {!edition ? (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 13, color: '#6b7280' }}>{estOrganisateur ? 'Vous êtes l\'organisateur de cette réunion.' : 'Vous gérez cette réunion en tant qu\'administrateur.'}</span>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button className="btn secondary" onClick={() => setEdition(true)} style={{ fontSize: 12.5 }}><Pencil size={14} /> Modifier</button>
                <button className="btn secondary" disabled={occupe} onClick={() => { if (window.confirm('Annuler cette réunion ? Les invités seront prévenus.')) action({ action: 'annuler' }, 'Réunion annulée. Les invités ont été prévenus.') }} style={{ fontSize: 12.5, color: '#b91c1c', borderColor: '#fecaca' }}><XCircle size={14} /> Annuler la réunion</button>
              </div>
            </div>
          ) : (
            <div>
              <h3 style={{ fontSize: 14, margin: '0 0 12px' }}>Modifier la réunion</h3>
              <div className="reunion-detail-grille" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.3fr) minmax(0, 1fr)', gap: 16 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div><label style={labelStyle}>Titre *</label><input style={inputStyle} value={titre} onChange={e => setTitre(e.target.value)} maxLength={200} /></div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.3fr) minmax(0, 1fr)', gap: 10 }}>
                    <div><label style={labelStyle}>Date et heure (heure du Bénin)</label><input type="datetime-local" style={inputStyle} value={debut} onChange={e => setDebut(e.target.value)} /></div>
                    <div><label style={labelStyle}>Durée</label>
                      <select style={inputStyle} value={duree} onChange={e => setDuree(Number(e.target.value))}>
                        {[...new Set([...DUREES, r.duree_minutes])].sort((a, b) => a - b).map(d => <option key={d} value={d}>{fmtDuree(d)}</option>)}
                      </select>
                    </div>
                  </div>
                  <div><label style={labelStyle}>Ordre du jour / description</label><textarea style={{ ...inputStyle, resize: 'vertical' }} rows={3} value={description} onChange={e => setDescription(e.target.value)} /></div>
                  <label style={{ display: 'flex', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                    <input type="checkbox" checked={salleAttente} onChange={e => setSalleAttente(e.target.checked)} /> Salle d&apos;attente pour les invités
                  </label>
                </div>
                <div><label style={labelStyle}>Invités de ABED</label><ChoixMembres membres={membres} choisis={invites} onChange={setInvites} /></div>
              </div>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
                <button className="btn secondary" onClick={() => setEdition(false)}>Annuler</button>
                <button className="btn" disabled={occupe} onClick={demanderEnregistrement}>{occupe ? 'Enregistrement…' : 'Enregistrer'}</button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
