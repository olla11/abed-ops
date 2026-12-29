'use client'
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Video, Plus, Users, AlertTriangle, Mail, X, ChevronDown, ChevronRight, Lock, Sparkles, CalendarDays, Check, CircleQuestionMark } from 'lucide-react'

export type ReunionListe = {
  id: string; titre: string; debut: string; duree_minutes: number; annulee: boolean; organisateur_id: string
  organisateur: { prenoms: string; nom: string } | null
  reunion_participants: { count: number }[]
  ma_reponse?: 'oui' | 'non' | 'peut_etre' | 'attente' | null   // null : je ne suis pas invité(e)
}
export type Membre = { id: string; nom: string; prenoms: string; fonction: string | null }

const DUREES = [15, 30, 45, 60, 90, 120, 180, 240]

export function fmtDebut(iso: string) {
  return new Date(iso).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Porto-Novo' })
}
export function fmtDuree(m: number) {
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60}` : ''}`
}
function finDe(r: { debut: string; duree_minutes: number }) {
  return new Date(r.debut).getTime() + r.duree_minutes * 60000
}

export const inputStyle: React.CSSProperties = {
  width: '100%', padding: '9px 12px', borderRadius: 8, fontSize: 13.5,
  border: '1px solid var(--abed-border)', outline: 'none', boxSizing: 'border-box', fontFamily: 'inherit', background: 'white',
}
export const labelStyle: React.CSSProperties = { fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 5, color: '#374151' }

// Valeur par défaut du champ date+heure : prochaine demi-heure, heure du Bénin.
function prochaineDemiHeure() {
  const d = new Date(Date.now() + 3600000) // UTC+1
  d.setUTCMinutes(d.getUTCMinutes() < 30 ? 30 : 60, 0, 0)
  return d.toISOString().slice(0, 16)
}

export function ChoixMembres({ membres, choisis, onChange }: { membres: Membre[]; choisis: Set<string>; onChange: (s: Set<string>) => void }) {
  const [filtre, setFiltre] = useState('')
  const visibles = membres.filter(m => `${m.prenoms} ${m.nom} ${m.fonction ?? ''}`.toLowerCase().includes(filtre.trim().toLowerCase()))
  function basculer(id: string) {
    const s = new Set(choisis); if (s.has(id)) s.delete(id); else s.add(id); onChange(s)
  }
  return (
    <div>
      <input style={{ ...inputStyle, marginBottom: 6 }} placeholder="Rechercher un membre…" value={filtre} onChange={e => setFiltre(e.target.value)} />
      <div style={{ maxHeight: 210, overflowY: 'auto', border: '1px solid var(--abed-border)', borderRadius: 8, background: 'white' }}>
        {visibles.map(m => (
          <label key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '8px 10px', borderBottom: '1px solid #f3f4f6', cursor: 'pointer', fontSize: 13 }}>
            <input type="checkbox" checked={choisis.has(m.id)} onChange={() => basculer(m.id)} />
            <span style={{ fontWeight: 600 }}>{m.prenoms} {m.nom}</span>
            {m.fonction && <span style={{ color: '#9ca3af', fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>· {m.fonction}</span>}
          </label>
        ))}
        {visibles.length === 0 && <p style={{ fontSize: 12.5, color: '#9ca3af', padding: 10, margin: 0 }}>Aucun membre trouvé.</p>}
      </div>
      <div style={{ fontSize: 12, color: '#6b7280', marginTop: 5, display: 'flex', gap: 10 }}>
        <span>{choisis.size} invité{choisis.size > 1 ? 's' : ''}</span>
        {choisis.size > 0 && <button type="button" onClick={() => onChange(new Set())} style={{ background: 'none', border: 'none', padding: 0, color: '#2563eb', cursor: 'pointer', fontSize: 12 }}>Tout retirer</button>}
      </div>
    </div>
  )
}

// Fenêtre « Envoyer les emails d'invitation ? » — la notification dans
// l'application part dans tous les cas, seul l'email est au choix.
export function ConfirmationEmails({ internes, externes, onChoix, onAnnuler }: {
  internes: number; externes: number; onChoix: (envoyer: boolean) => void; onAnnuler: () => void
}) {
  const parts = [
    internes ? `${internes} invité${internes > 1 ? 's' : ''} de ABED` : '',
    externes ? `${externes} invité${externes > 1 ? 's' : ''} externe${externes > 1 ? 's' : ''}` : '',
  ].filter(Boolean).join(' et ')
  return (
    <div role="dialog" aria-modal="true" onClick={onAnnuler}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div onClick={e => e.stopPropagation()} style={{ background: 'white', borderRadius: 16, padding: '24px 22px 20px', width: '100%', maxWidth: 420, boxShadow: '0 20px 50px rgba(0,0,0,.25)' }}>
        <div style={{ width: 48, height: 48, borderRadius: '50%', background: '#dcfce7', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px' }}>
          <Mail size={24} color="#16a34a" />
        </div>
        <h3 style={{ margin: '0 0 8px', fontSize: 17, textAlign: 'center', color: '#111827' }}>Envoyer les emails d&apos;invitation ?</h3>
        <p style={{ margin: '0 0 6px', fontSize: 14, color: '#4b5563', textAlign: 'center', lineHeight: 1.5 }}>
          Un email avec la date, l&apos;heure et le lien de la réunion sera envoyé à {parts}.
        </p>
        <p style={{ margin: '0 0 18px', fontSize: 12, color: '#9ca3af', textAlign: 'center' }}>
          {internes ? 'Les invités de ABED reçoivent de toute façon une notification dans My ABED. ' : ''}{externes ? 'Sans email, pensez à transmettre le lien aux externes vous-même.' : ''}
        </p>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn secondary" style={{ flex: 1, justifyContent: 'center' }} onClick={() => onChoix(false)}>Non</button>
          <button className="btn" style={{ flex: 1, justifyContent: 'center' }} onClick={() => onChoix(true)}>Oui, envoyer</button>
        </div>
      </div>
    </div>
  )
}

// Quota de l'offre gratuite, en version compacte (en-tête de page).
export function BandeauQuota({ quota }: { quota: { utilises: number; total: number } }) {
  const pct = Math.min(100, Math.round((quota.utilises / quota.total) * 100))
  const couleur = pct >= 100 ? '#dc2626' : pct >= 80 ? '#d97706' : '#16a34a'
  return (
    <div title={`Offre gratuite : ${quota.total} personnes différentes par mois (internes et externes), sans limite de réunions ni de durée. Une personne déjà venue ce mois-ci ne compte pas deux fois.`}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#6b7280', cursor: 'help' }}>
      <span style={{ width: 70, height: 6, background: '#e5e7eb', borderRadius: 6, overflow: 'hidden' }}>
        <span style={{ display: 'block', width: `${pct}%`, height: '100%', background: couleur }} />
      </span>
      <span><strong style={{ color: couleur }}>{quota.utilises}/{quota.total}</strong> participants ce mois-ci</span>
    </div>
  )
}

const TZ = 'Africa/Porto-Novo'
const jourCle = (ms: number) => new Date(ms + 3600000).toISOString().slice(0, 10)
const heure = (ms: number) => new Date(ms).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: TZ })
function libelleJour(cle: string, maintenant: number) {
  if (cle === jourCle(maintenant)) return "Aujourd'hui"
  if (cle === jourCle(maintenant + 86400000)) return 'Demain'
  const t = new Date(cle + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
  return t.charAt(0).toUpperCase() + t.slice(1)
}

export default function ReunionsClient({ reunions, membres, myId, configure, quota }: {
  reunions: ReunionListe[]; membres: Membre[]; myId: string; configure: boolean; quota: { utilises: number; total: number }
}) {
  const router = useRouter()
  const [formOuvert, setFormOuvert] = useState(false)
  const [titre, setTitre] = useState('')
  const [description, setDescription] = useState('')
  const [debut, setDebut] = useState(prochaineDemiHeure)
  const [duree, setDuree] = useState(60)
  const [invites, setInvites] = useState<Set<string>>(new Set())
  const [externes, setExternes] = useState('')
  const [salleAttente, setSalleAttente] = useState(true)
  const [rapportIa, setRapportIa] = useState(false)
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState('')
  const [demandeEmails, setDemandeEmails] = useState<{ internes: number; externes: number } | null>(null)
  const [voirPassees, setVoirPassees] = useState(false)

  const maintenant = Date.now()
  const { groupes, passees } = useMemo(() => {
    const aVenir = reunions.filter(r => !r.annulee && finDe(r) + 2 * 3600000 > maintenant)
    const passees = reunions.filter(r => r.annulee || finDe(r) + 2 * 3600000 <= maintenant).reverse()
    const groupes = new Map<string, ReunionListe[]>()
    for (const r of aVenir) {
      const cle = jourCle(new Date(r.debut).getTime())
      if (!groupes.has(cle)) groupes.set(cle, [])
      groupes.get(cle)!.push(r)
    }
    return { groupes: [...groupes.entries()], passees }
  }, [reunions, maintenant])

  function emailsExternes() {
    return [...new Set(externes.split(/[\s,;]+/).map(e => e.trim().toLowerCase()).filter(Boolean))]
  }
  function ouvrirFormulaire() {
    setTitre(''); setDescription(''); setDebut(prochaineDemiHeure()); setDuree(60); setInvites(new Set()); setExternes(''); setSalleAttente(true); setRapportIa(false); setErreur('')
    setFormOuvert(true)
  }
  function demanderCreation() {
    setErreur('')
    if (!titre.trim()) { setErreur('Donnez un titre à la réunion.'); return }
    const emails = emailsExternes()
    const invalides = emails.filter(e => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))
    if (invalides.length) { setErreur(`Adresse(s) email invalide(s) : ${invalides.join(', ')}`); return }
    if (invites.size || emails.length) setDemandeEmails({ internes: invites.size, externes: emails.length })
    else creer(false)
  }
  async function creer(envoyerEmails: boolean) {
    setDemandeEmails(null)
    setEnvoi(true)
    const res = await fetch('/api/reunions', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ titre, description, debut, duree_minutes: duree, participants: [...invites], externes: emailsExternes(), salle_attente: salleAttente, rapport_ia: rapportIa, envoyer_emails: envoyerEmails }),
    })
    const j = await res.json().catch(() => ({}))
    setEnvoi(false)
    if (!res.ok) { setErreur(j.error ?? 'Création impossible.'); return }
    router.push(`/reunions/${j.id}`)
  }

  return (
    <div>
      <style>{`
        .rl-ligne { display: flex; align-items: center; gap: 16px; padding: 14px 18px; text-decoration: none; color: inherit; border-bottom: 1px solid #f3f4f6; }
        .rl-ligne:last-child { border-bottom: none; }
        .rl-ligne:hover { background: #f9fafb; }
        .rl-form { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr); gap: 20px; }
        @media (max-width: 768px) {
          .rl-form { grid-template-columns: minmax(0, 1fr); }
          .rl-ligne { flex-wrap: wrap; gap: 10px; }
        }
      `}</style>

      {/* ── En-tête ── */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 16, flexWrap: 'wrap', marginBottom: 22 }}>
        <div>
          <h1 style={{ fontSize: 26, fontWeight: 800, color: '#111827', margin: '0 0 4px', letterSpacing: '-.01em' }}>ABEDMeet</h1>
          <p style={{ fontSize: 13.5, color: '#6b7280', margin: '0 0 8px' }}>Les réunions en visioconférence de ABED.</p>
          <BandeauQuota quota={quota} />
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Link href="/reunions/agenda" className="btn secondary" style={{ padding: '11px 16px', fontSize: 14, textDecoration: 'none' }}>
            <CalendarDays size={17} /> Agenda
          </Link>
          <button className="btn" onClick={ouvrirFormulaire} style={{ padding: '11px 18px', fontSize: 14 }}>
            <Plus size={17} /> Nouvelle réunion
          </button>
        </div>
      </div>

      {!configure && (
        <div style={{ display: 'flex', gap: 8, fontSize: 13, color: '#92400e', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 10, padding: '10px 14px', marginBottom: 18 }}>
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>La visioconférence n&apos;est pas encore activée (clés 8x8 à ajouter). Vous pouvez déjà planifier des réunions et envoyer les invitations.</span>
        </div>
      )}

      {/* ── À venir, par jour ── */}
      {groupes.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '44px 20px' }}>
          <div style={{ width: 52, height: 52, borderRadius: '50%', background: '#f0fdf4', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px' }}>
            <Video size={24} color="#16a34a" />
          </div>
          <p style={{ fontSize: 15, fontWeight: 700, color: '#111827', margin: '0 0 4px' }}>Aucune réunion prévue</p>
          <p style={{ fontSize: 13, color: '#6b7280', margin: '0 0 16px' }}>Planifiez une réunion et invitez vos collègues ou des partenaires.</p>
          <button className="btn" onClick={ouvrirFormulaire}><Plus size={16} /> Nouvelle réunion</button>
        </div>
      ) : groupes.map(([cle, liste]) => (
        <section key={cle} style={{ marginBottom: 20 }}>
          <h2 style={{ fontSize: 12.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.06em', color: '#6b7280', margin: '0 0 8px' }}>{libelleJour(cle, maintenant)}</h2>
          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            {liste.map(r => <Ligne key={r.id} r={r} myId={myId} configure={configure} maintenant={maintenant} />)}
          </div>
        </section>
      ))}

      {/* ── Passées ── */}
      {passees.length > 0 && (
        <section style={{ marginTop: 26 }}>
          <button onClick={() => setVoirPassees(v => !v)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', cursor: 'pointer', padding: 0, fontSize: 12.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.06em', color: '#6b7280' }}>
            {voirPassees ? <ChevronDown size={15} /> : <ChevronRight size={15} />} Passées et annulées ({passees.length})
          </button>
          {voirPassees && (
            <div className="card" style={{ padding: 0, overflow: 'hidden', marginTop: 8 }}>
              {passees.slice(0, 50).map(r => <Ligne key={r.id} r={r} myId={myId} configure={configure} maintenant={maintenant} passee />)}
            </div>
          )}
        </section>
      )}

      {/* ── Nouvelle réunion (fenêtre) ── */}
      {formOuvert && (
        <div role="dialog" aria-modal="true" onClick={() => !envoi && setFormOuvert(false)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', zIndex: 900, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div onClick={e => e.stopPropagation()} style={{ background: 'white', borderRadius: 16, width: '100%', maxWidth: 820, maxHeight: 'calc(100vh - 32px)', overflowY: 'auto', boxShadow: '0 20px 50px rgba(0,0,0,.25)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 22px', borderBottom: '1px solid #f3f4f6' }}>
              <h2 style={{ fontSize: 17, margin: 0 }}>Nouvelle réunion</h2>
              <button onClick={() => setFormOuvert(false)} aria-label="Fermer" style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af' }}><X size={19} /></button>
            </div>
            <div className="rl-form" style={{ padding: 22 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div>
                  <label style={labelStyle}>Titre *</label>
                  <input style={inputStyle} value={titre} onChange={e => setTitre(e.target.value)} placeholder="Ex. Point d'équipe hebdomadaire" maxLength={200} autoFocus />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.4fr) minmax(0, 1fr)', gap: 10 }}>
                  <div>
                    <label style={labelStyle}>Date et heure (Bénin) *</label>
                    <input type="datetime-local" style={inputStyle} value={debut} onChange={e => setDebut(e.target.value)} />
                  </div>
                  <div>
                    <label style={labelStyle}>Durée</label>
                    <select style={inputStyle} value={duree} onChange={e => setDuree(Number(e.target.value))}>
                      {DUREES.map(d => <option key={d} value={d}>{fmtDuree(d)}</option>)}
                    </select>
                  </div>
                </div>
                <div>
                  <label style={labelStyle}>Ordre du jour</label>
                  <textarea style={{ ...inputStyle, resize: 'vertical' }} rows={3} value={description} onChange={e => setDescription(e.target.value)} maxLength={2000} placeholder="Points à aborder (facultatif)" />
                </div>
                <div>
                  <label style={labelStyle}>Invités externes</label>
                  <input style={inputStyle} value={externes} onChange={e => setExternes(e.target.value)} placeholder="partenaire@exemple.org, consultant@exemple.com" />
                  <p style={{ fontSize: 11.5, color: '#9ca3af', margin: '5px 0 0' }}>Accès sans compte, par un lien.</p>
                </div>
                <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 13, cursor: 'pointer', color: '#374151' }}>
                  <input type="checkbox" checked={salleAttente} onChange={e => setSalleAttente(e.target.checked)} style={{ marginTop: 2 }} />
                  <span><Lock size={12} style={{ verticalAlign: -1 }} /> Salle d&apos;attente pour les externes <span style={{ color: '#9ca3af' }}>(1re entrée seulement)</span></span>
                </label>
                <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 13, cursor: 'pointer', color: '#374151' }}>
                  <input type="checkbox" checked={rapportIa} onChange={e => setRapportIa(e.target.checked)} style={{ marginTop: 2 }} />
                  <span><Sparkles size={12} style={{ verticalAlign: -1, color: '#7c3aed' }} /> <strong>Rapport IA</strong> <span style={{ color: '#9ca3af' }}>— en enregistrant la réunion, l&apos;IA rédige le compte rendu (résumé, décisions, actions)</span></span>
                </label>
              </div>
              <div>
                <label style={labelStyle}>Invités de ABED</label>
                <ChoixMembres membres={membres} choisis={invites} onChange={setInvites} />
              </div>
            </div>
            {erreur && <div style={{ color: '#b91c1c', fontSize: 13, padding: '0 22px 12px' }}>{erreur}</div>}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', padding: '14px 22px', borderTop: '1px solid #f3f4f6' }}>
              <button className="btn secondary" onClick={() => setFormOuvert(false)} disabled={envoi}>Annuler</button>
              <button className="btn" onClick={demanderCreation} disabled={envoi}>{envoi ? 'Création…' : 'Créer la réunion'}</button>
            </div>
          </div>
        </div>
      )}

      {demandeEmails && (
        <ConfirmationEmails internes={demandeEmails.internes} externes={demandeEmails.externes}
          onChoix={envoyer => creer(envoyer)} onAnnuler={() => setDemandeEmails(null)} />
      )}
    </div>
  )
}

function Ligne({ r, myId, configure, maintenant, passee }: { r: ReunionListe; myId: string; configure: boolean; maintenant: number; passee?: boolean }) {
  const debutMs = new Date(r.debut).getTime()
  const finMs = debutMs + r.duree_minutes * 60000
  const enCours = !r.annulee && maintenant >= debutMs && maintenant <= finMs
  const ouverte = !r.annulee && maintenant >= debutMs - 3600000 && maintenant <= finMs + 2 * 3600000
  const nb = (r.reunion_participants?.[0]?.count ?? 0) + 1
  return (
    <Link href={`/reunions/${r.id}`} className="rl-ligne" style={{ opacity: passee ? 0.7 : 1 }}>
      <div style={{ width: 92, flexShrink: 0 }}>
        <div style={{ fontSize: 15, fontWeight: 700, color: enCours ? '#166534' : '#111827' }}>{heure(debutMs)}</div>
        <div style={{ fontSize: 12, color: '#9ca3af' }}>{passee ? new Date(r.debut).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: TZ }) : `→ ${heure(finMs)}`}</div>
      </div>
      <div style={{ flex: '1 1 220px', minWidth: 0 }}>
        <div style={{ fontSize: 14.5, fontWeight: 600, color: '#111827', overflowWrap: 'anywhere', textDecoration: r.annulee ? 'line-through' : 'none' }}>{r.titre}</div>
        <div style={{ fontSize: 12.5, color: '#6b7280', marginTop: 2, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span>{r.organisateur_id === myId ? 'Vous organisez' : `${r.organisateur?.prenoms ?? ''} ${r.organisateur?.nom ?? ''}`}</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}><Users size={12} /> {nb}</span>
          <span>{fmtDuree(r.duree_minutes)}</span>
          {!passee && !r.annulee && r.ma_reponse && <BadgeReponse reponse={r.ma_reponse} />}
        </div>
      </div>
      {r.annulee ? (
        <span style={{ fontSize: 11.5, fontWeight: 700, color: '#991b1b', background: '#fee2e2', padding: '3px 10px', borderRadius: 20 }}>Annulée</span>
      ) : !passee && ouverte && configure ? (
        <span className="btn" onClick={e => { e.preventDefault(); window.location.href = `/reunions/${r.id}/salle` }}
          style={{ fontSize: 12.5, padding: '7px 14px', background: enCours ? undefined : 'white', color: enCours ? undefined : 'var(--abed-green)', border: enCours ? undefined : '1px solid var(--abed-green)' }}>
          <Video size={14} /> {enCours ? 'Rejoindre' : 'Ouvrir la salle'}
        </span>
      ) : enCours ? (
        <span style={{ fontSize: 11.5, fontWeight: 700, color: '#166534', background: '#dcfce7', padding: '3px 10px', borderRadius: 20 }}>● En cours</span>
      ) : null}
    </Link>
  )
}

export const STYLE_REPONSE: Record<string, { libelle: string; fg: string; bg: string }> = {
  oui: { libelle: 'Oui', fg: '#166534', bg: '#dcfce7' },
  peut_etre: { libelle: 'Peut-être', fg: '#92400e', bg: '#fef3c7' },
  non: { libelle: 'Non', fg: '#991b1b', bg: '#fee2e2' },
  attente: { libelle: 'À répondre', fg: '#1e40af', bg: '#dbeafe' },
}

export function BadgeReponse({ reponse, sansReponse = 'À répondre' }: { reponse: string | null; sansReponse?: string }) {
  const st = STYLE_REPONSE[reponse ?? 'attente'] ?? STYLE_REPONSE.attente
  const Icone = reponse === 'oui' ? Check : reponse === 'non' ? X : reponse === 'peut_etre' ? CircleQuestionMark : null
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 11, fontWeight: 700, color: st.fg, background: st.bg, padding: '2px 8px', borderRadius: 20, whiteSpace: 'nowrap' }}>
      {Icone && <Icone size={11} strokeWidth={2.6} />}{reponse && reponse !== 'attente' ? st.libelle : sansReponse}
    </span>
  )
}
