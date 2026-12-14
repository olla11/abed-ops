'use client'
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Video, Plus, CalendarDays, Clock, Users, AlertTriangle, Mail } from 'lucide-react'

export type ReunionListe = {
  id: string; titre: string; debut: string; duree_minutes: number; annulee: boolean; organisateur_id: string
  organisateur: { prenoms: string; nom: string } | null
  reunion_participants: { count: number }[]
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

export function BandeauQuota({ quota }: { quota: { utilises: number; total: number } }) {
  const pct = Math.min(100, Math.round((quota.utilises / quota.total) * 100))
  const couleur = pct >= 100 ? '#dc2626' : pct >= 80 ? '#d97706' : '#16a34a'
  return (
    <div className="card" style={{ padding: '12px 16px', marginBottom: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, flexWrap: 'wrap', fontSize: 12.5 }}>
        <span style={{ fontWeight: 700, color: '#374151' }}>Participants différents ce mois-ci</span>
        <span style={{ fontWeight: 800, color: couleur }}>{quota.utilises} / {quota.total}</span>
      </div>
      <div style={{ height: 7, background: '#f3f4f6', borderRadius: 6, marginTop: 7, overflow: 'hidden' }}>
        <div style={{ width: `${pct}%`, height: '100%', background: couleur }} />
      </div>
      <p style={{ fontSize: 11.5, color: '#9ca3af', margin: '6px 0 0' }}>
        Offre gratuite : {quota.total} personnes différentes par mois (internes et externes), sans limite de réunions ni de durée. Une personne déjà venue ce mois-ci ne compte pas deux fois.
      </p>
    </div>
  )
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
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState('')
  const [demandeEmails, setDemandeEmails] = useState<{ internes: number; externes: number } | null>(null)

  const maintenant = Date.now()
  const { aVenir, passees } = useMemo(() => {
    const aVenir = reunions.filter(r => !r.annulee && finDe(r) + 2 * 3600000 > maintenant)
    const passees = reunions.filter(r => r.annulee || finDe(r) + 2 * 3600000 <= maintenant).reverse()
    return { aVenir, passees }
  }, [reunions, maintenant])

  function emailsExternes() {
    return [...new Set(externes.split(/[\s,;]+/).map(e => e.trim().toLowerCase()).filter(Boolean))]
  }

  // Vérifie le formulaire ; s'il y a des invités, demande d'abord s'il faut
  // leur envoyer l'email d'invitation.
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
      body: JSON.stringify({ titre, description, debut, duree_minutes: duree, participants: [...invites], externes: emailsExternes(), salle_attente: salleAttente, envoyer_emails: envoyerEmails }),
    })
    const j = await res.json().catch(() => ({}))
    setEnvoi(false)
    if (!res.ok) { setErreur(j.error ?? 'Création impossible.'); return }
    router.push(`/reunions/${j.id}`)
  }

  return (
    <div>
      <style>{`@media (max-width: 768px) { .reunion-form-grille { grid-template-columns: minmax(0, 1fr) !important; } }`}</style>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap', marginBottom: 18 }}>
        <div>
          <h2 style={{ color: 'var(--abed-green)', margin: '0 0 4px' }}>ABEDMeet</h2>
          <p style={{ fontSize: 13, color: 'var(--abed-muted)', margin: 0 }}>Les réunions en visioconférence de ABED : vidéo, partage d&apos;écran, discussion, enregistrement sur votre ordinateur.</p>
        </div>
        <button className="btn" onClick={() => setFormOuvert(v => !v)} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <Plus size={16} /> Nouvelle réunion
        </button>
      </div>

      {!configure && (
        <div className="card" style={{ background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', fontSize: 13, marginBottom: 16, display: 'flex', gap: 8 }}>
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>La visioconférence n&apos;est pas encore activée (clés 8x8 à ajouter par l&apos;administrateur). Vous pouvez déjà planifier des réunions et envoyer les invitations.</span>
        </div>
      )}

      <BandeauQuota quota={quota} />

      {formOuvert && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h3 style={{ fontSize: 15, margin: '0 0 14px' }}>Nouvelle réunion</h3>
          <div className="reunion-form-grille" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.4fr) minmax(0, 1fr)', gap: 18 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label style={labelStyle}>Titre *</label>
                <input style={inputStyle} value={titre} onChange={e => setTitre(e.target.value)} placeholder="Ex. Point d'équipe hebdomadaire" maxLength={200} />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.3fr) minmax(0, 1fr)', gap: 10 }}>
                <div>
                  <label style={labelStyle}>Date et heure (heure du Bénin) *</label>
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
                <label style={labelStyle}>Ordre du jour / description</label>
                <textarea style={{ ...inputStyle, resize: 'vertical' }} rows={3} value={description} onChange={e => setDescription(e.target.value)} maxLength={2000} />
              </div>
              <div>
                <label style={labelStyle}>Invités externes (emails, facultatif)</label>
                <textarea style={{ ...inputStyle, resize: 'vertical' }} rows={2} value={externes} onChange={e => setExternes(e.target.value)} placeholder="partenaire@exemple.org, consultant@exemple.com" />
                <p style={{ fontSize: 11.5, color: '#9ca3af', margin: '4px 0 0' }}>Ils reçoivent un lien d&apos;accès sans compte. Vous pourrez aussi copier ce lien après la création.</p>
              </div>
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                <input type="checkbox" checked={salleAttente} onChange={e => setSalleAttente(e.target.checked)} style={{ marginTop: 2 }} />
                <span><strong>Salle d&apos;attente</strong> — à leur 1re entrée, les invités externes attendent que vous les fassiez entrer. Les membres de ABED et les personnes déjà admises entrent directement.</span>
              </label>
            </div>
            <div>
              <label style={labelStyle}>Invités de ABED</label>
              <ChoixMembres membres={membres} choisis={invites} onChange={setInvites} />
              <p style={{ fontSize: 11.5, color: '#9ca3af', margin: '6px 0 0' }}>Ils reçoivent une notification et un email.</p>
            </div>
          </div>
          {erreur && <div style={{ color: '#c0392b', fontSize: 13, marginTop: 12 }}>{erreur}</div>}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 14 }}>
            <button className="btn secondary" onClick={() => setFormOuvert(false)}>Annuler</button>
            <button className="btn" onClick={demanderCreation} disabled={envoi}>{envoi ? 'Création…' : 'Créer la réunion'}</button>
          </div>
        </div>
      )}

      {demandeEmails && (
        <ConfirmationEmails internes={demandeEmails.internes} externes={demandeEmails.externes}
          onChoix={envoyer => creer(envoyer)} onAnnuler={() => setDemandeEmails(null)} />
      )}

      <Section titre="À venir" vide="Aucune réunion prévue.">
        {aVenir.map(r => <Ligne key={r.id} r={r} myId={myId} />)}
      </Section>
      {passees.length > 0 && (
        <Section titre="Passées et annulées" vide="">
          {passees.slice(0, 30).map(r => <Ligne key={r.id} r={r} myId={myId} passee />)}
        </Section>
      )}
    </div>
  )
}

function Section({ titre, vide, children }: { titre: string; vide: string; children: React.ReactNode }) {
  const liste = Array.isArray(children) ? children : [children]
  return (
    <div style={{ marginBottom: 22 }}>
      <h3 style={{ fontSize: 13, textTransform: 'uppercase', letterSpacing: '.05em', color: '#6b7280', margin: '0 0 10px' }}>{titre}</h3>
      {liste.length === 0 ? <div className="card"><p style={{ fontSize: 13, color: 'var(--abed-muted)', margin: 0 }}>{vide}</p></div>
        : <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>{children}</div>}
    </div>
  )
}

function Ligne({ r, myId, passee }: { r: ReunionListe; myId: string; passee?: boolean }) {
  const enCours = !r.annulee && Date.now() >= new Date(r.debut).getTime() - 10 * 60000 && Date.now() <= finDe(r)
  return (
    <Link href={`/reunions/${r.id}`} className="card" style={{ display: 'flex', alignItems: 'center', gap: 14, textDecoration: 'none', color: 'inherit', opacity: passee ? 0.75 : 1, flexWrap: 'wrap' }}>
      <div style={{ width: 42, height: 42, borderRadius: 10, background: enCours ? '#dcfce7' : '#f3f4f6', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <Video size={20} color={enCours ? '#16a34a' : '#6b7280'} />
      </div>
      <div style={{ flex: '1 1 220px', minWidth: 0 }}>
        <div style={{ fontWeight: 700, fontSize: 14.5, color: '#111827', overflowWrap: 'anywhere', textDecoration: r.annulee ? 'line-through' : 'none' }}>{r.titre}</div>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: 12, color: '#6b7280', marginTop: 3 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><CalendarDays size={12} /> {fmtDebut(r.debut)}</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><Clock size={12} /> {fmtDuree(r.duree_minutes)}</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><Users size={12} /> {(r.reunion_participants?.[0]?.count ?? 0) + 1}</span>
          <span>{r.organisateur_id === myId ? 'Vous organisez' : `Par ${r.organisateur?.prenoms ?? ''} ${r.organisateur?.nom ?? ''}`}</span>
        </div>
      </div>
      {r.annulee ? <span style={{ fontSize: 11.5, fontWeight: 700, color: '#991b1b', background: '#fee2e2', padding: '3px 10px', borderRadius: 20 }}>Annulée</span>
        : enCours ? <span style={{ fontSize: 11.5, fontWeight: 700, color: '#166534', background: '#dcfce7', padding: '3px 10px', borderRadius: 20 }}>● En cours</span> : null}
    </Link>
  )
}
