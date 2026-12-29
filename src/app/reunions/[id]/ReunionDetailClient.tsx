'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Video, Copy, Check, RefreshCw, Link2Off, Link2, Mail, Pencil, XCircle, MoreHorizontal, Lock, X, BellRing, CircleQuestionMark, Loader2 } from 'lucide-react'
import { ChoixMembres, ConfirmationEmails, BadgeReponse, fmtDuree, inputStyle, labelStyle, type Membre } from '../ReunionsClient'
import RapportReunionBloc from './RapportReunionBloc'
import type { RapportReunion } from '@/lib/rapport-types'

type Detail = {
  id: string; titre: string; description: string | null; debut: string; debutSaisie: string; duree_minutes: number
  salle_attente: boolean; annulee: boolean; organisateur: string; organisateur_id: string; lien: string | null; lien_actif: boolean
  rapport_ia: boolean; rapport_statut: 'en_cours' | 'pret' | 'erreur' | null; rapport: RapportReunion | null; rapport_erreur: string | null
  rapport_genere_le: string | null; rapport_traductions: Record<string, RapportReunion>
}
type Presence = { id: string; profile_id: string | null; nom: string; email: string | null; externe: boolean; rejoint_le: string }

const DUREES = [15, 30, 45, 60, 90, 120, 180, 240]
const TZ = 'Africa/Porto-Novo'

const fmtJour = (iso: string) => {
  const t = new Date(iso).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: TZ })
  return t.charAt(0).toUpperCase() + t.slice(1)
}
const fmtHeure = (iso: string | number) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: TZ })

function initiales(nom: string) {
  const m = nom.replace(/\(.*?\)/g, '').trim().split(/\s+/).filter(Boolean)
  return ((m[0]?.[0] ?? '') + (m.length > 1 ? m[m.length - 1][0] : '')).toUpperCase() || '?'
}

// Une ligne par personne (et non par connexion) : quelqu'un qui sort et
// revient 6 fois n'apparaît qu'une fois, avec son heure d'arrivée.
type Ligne = { cle: string; nom: string; sous: string; externe: boolean; organisateur: boolean; arrivee: string | null; connexions: number; invite: boolean }
type InfoReponse = { reponse: 'oui' | 'non' | 'peut_etre' | null; commentaire: string | null; repondu_le: string | null }

export default function ReunionDetailClient({ reunion: r, participants, presences, invitesExternes, membres, gestion, estOrganisateur, configure, reponses, estInvite, monId }: {
  reunion: Detail; participants: Membre[]; presences: Presence[]; invitesExternes: { email: string; created_at: string }[]
  membres: Membre[]; gestion: boolean; estOrganisateur: boolean; configure: boolean
  reponses: Record<string, InfoReponse>; estInvite: boolean; monId: string
}) {
  const router = useRouter()
  const [copie, setCopie] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null)
  const [emails, setEmails] = useState('')
  const [menu, setMenu] = useState(false)
  const [edition, setEdition] = useState(false)
  const [titre, setTitre] = useState(r.titre)
  const [description, setDescription] = useState(r.description ?? '')
  const [debut, setDebut] = useState(r.debutSaisie)
  const [duree, setDuree] = useState(r.duree_minutes)
  const [salleAttente, setSalleAttente] = useState(r.salle_attente)
  const [rapportIa, setRapportIa] = useState(r.rapport_ia)
  const [invites, setInvites] = useState<Set<string>>(new Set(participants.map(p => p.id)))
  const [occupe, setOccupe] = useState(false)
  const [demandeEmails, setDemandeEmails] = useState<number | null>(null)
  const maReponse = reponses[monId] ?? null
  const [choixReponse, setChoixReponse] = useState<InfoReponse['reponse']>(maReponse?.reponse ?? null)
  const [commentaireReponse, setCommentaireReponse] = useState(maReponse?.commentaire ?? '')
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!menu) return
    const fermer = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenu(false) }
    document.addEventListener('mousedown', fermer)
    return () => document.removeEventListener('mousedown', fermer)
  }, [menu])

  const maintenant = Date.now()
  const debutMs = new Date(r.debut).getTime()
  const finMs = debutMs + r.duree_minutes * 60000
  const ouverte = !r.annulee && maintenant >= debutMs - 60 * 60000 && maintenant <= finMs + 120 * 60000
  const terminee = maintenant > finMs + 120 * 60000
  const enCours = !r.annulee && maintenant >= debutMs && maintenant <= finMs
  const statut = r.annulee ? { label: 'Annulée', fg: '#991b1b', bg: '#fee2e2' }
    : enCours ? { label: '● En cours', fg: '#166534', bg: '#dcfce7' }
    : terminee || maintenant > finMs ? { label: 'Terminée', fg: '#4b5563', bg: '#f3f4f6' }
    : { label: 'À venir', fg: '#1e40af', bg: '#dbeafe' }

  const lignes = useMemo<Ligne[]>(() => {
    const parPersonne = new Map<string, Presence[]>()
    for (const p of presences) {
      const cle = p.profile_id ?? `ext:${(p.email ?? p.nom).toLowerCase()}`
      if (!parPersonne.has(cle)) parPersonne.set(cle, [])
      parPersonne.get(cle)!.push(p)
    }
    const info = (cle: string) => {
      const l = parPersonne.get(cle) ?? []
      return { arrivee: l[0]?.rejoint_le ?? null, connexions: l.length }
    }
    const res: Ligne[] = [
      { cle: r.organisateur_id, nom: r.organisateur, sous: 'Organisateur · modérateur', externe: false, organisateur: true, invite: false, ...info(r.organisateur_id) },
      ...participants.map(p => ({ cle: p.id, nom: `${p.prenoms} ${p.nom}`, sous: p.fonction ?? 'Membre de ABED', externe: false, organisateur: false, invite: true, ...info(p.id) })),
    ]
    const vus = new Set(res.map(l => l.cle))
    // Externes : invités par email et/ou venus par le lien.
    const externes = new Map<string, { nom: string; email: string | null }>()
    const invitesExt = new Set(invitesExternes.map(i => `ext:${i.email.toLowerCase()}`))
    for (const i of invitesExternes) externes.set(`ext:${i.email.toLowerCase()}`, { nom: i.email, email: i.email })
    for (const p of presences) if (p.externe) externes.set(`ext:${(p.email ?? p.nom).toLowerCase()}`, { nom: p.nom, email: p.email })
    for (const [cle, e] of externes) {
      if (vus.has(cle)) continue
      res.push({ cle, nom: e.nom, sous: e.email && e.email !== e.nom ? `Externe · ${e.email}` : 'Externe', externe: true, organisateur: false, invite: invitesExt.has(cle), ...info(cle) })
    }
    // Membres venus sans être sur la liste (administration).
    for (const [cle, l] of parPersonne) {
      if (vus.has(cle) || externes.has(cle)) continue
      res.push({ cle, nom: l[0].nom, sous: 'Administration', externe: false, organisateur: false, invite: false, arrivee: l[0].rejoint_le, connexions: l.length })
    }
    return res
  }, [presences, participants, invitesExternes, r.organisateur, r.organisateur_id])
  const presents = lignes.filter(l => l.arrivee).length
  const invitesListe = lignes.filter(l => l.invite)
  const compte = (v: InfoReponse['reponse']) => invitesListe.filter(l => (reponses[l.cle]?.reponse ?? null) === v).length
  const sansReponse = compte(null)

  // Un clic sur Oui / Peut-être / Non enregistre directement la réponse.
  const [reponseEnvoi, setReponseEnvoi] = useState<string | null>(null)
  async function repondre(reponse: NonNullable<InfoReponse['reponse']>, avecCommentaire = false) {
    setReponseEnvoi(avecCommentaire ? 'commentaire' : reponse); setMessage(null)
    const res = await fetch(`/api/reunions/${r.id}/reponse`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reponse, commentaire: commentaireReponse }) })
    const j = await res.json().catch(() => ({}))
    setReponseEnvoi(null)
    if (!res.ok) { setMessage({ ok: false, texte: j.error ?? 'Réponse impossible.' }); return }
    setChoixReponse(reponse)
    setMessage({ ok: true, texte: avecCommentaire ? 'Commentaire envoyé.' : reponse === 'oui' ? 'Réponse « Oui » enregistrée. Vous recevrez un rappel 30 minutes avant.' : `Réponse « ${reponse === 'non' ? 'Non' : 'Peut-être'} » enregistrée.` })
    router.refresh()
  }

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
    const ok = await action({ action: 'modifier', titre, description, debut, duree_minutes: duree, salle_attente: salleAttente, rapport_ia: rapportIa, participants: [...invites], envoyer_emails: envoyerEmails },
      envoyerEmails ? 'Réunion mise à jour. Les invités concernés ont reçu un email.' : 'Réunion mise à jour.')
    if (ok) setEdition(false)
  }

  const peutGerer = gestion && !r.annulee && !terminee

  return (
    <div>
      <style>{`
        .rd-grille { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr); gap: 18px; align-items: start; }
        .rd-entete { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; flex-wrap: wrap; }
        .rd-ligne:hover { background: #f9fafb; }
        @keyframes rd-tourne { to { transform: rotate(360deg) } } .rd-tourne { animation: rd-tourne 1s linear infinite; }
        .rd-lien-action { background: none; border: none; padding: 0; cursor: pointer; font-size: 12px; color: #6b7280; display: inline-flex; align-items: center; gap: 4px; }
        .rd-lien-action:hover { color: #111827; }
        @media (max-width: 900px) { .rd-grille { grid-template-columns: minmax(0, 1fr); } }
      `}</style>

      <Link href="/reunions" style={{ fontSize: 13, color: 'var(--abed-muted)', textDecoration: 'none' }}>← ABEDMeet</Link>

      {/* ── En-tête ── */}
      <div className="rd-entete" style={{ margin: '14px 0 20px' }}>
        <div style={{ minWidth: 0, flex: '1 1 320px' }}>
          <span style={{ fontSize: 11.5, fontWeight: 700, padding: '3px 10px', borderRadius: 20, color: statut.fg, background: statut.bg }}>{statut.label}</span>
          <h1 style={{ fontSize: 26, fontWeight: 800, color: '#111827', margin: '10px 0 6px', letterSpacing: '-.01em', overflowWrap: 'anywhere', textDecoration: r.annulee ? 'line-through' : 'none' }}>{r.titre}</h1>
          <div style={{ fontSize: 14, color: '#4b5563' }}>
            {fmtJour(r.debut)} · {fmtHeure(debutMs)} – {fmtHeure(finMs)} <span style={{ color: '#9ca3af' }}>({fmtDuree(r.duree_minutes)})</span>
          </div>
          <div style={{ fontSize: 13, color: '#9ca3af', marginTop: 4 }}>
            Organisée par {r.organisateur}
            {r.salle_attente && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, marginLeft: 8 }}><Lock size={11} /> Salle d&apos;attente pour les externes</span>}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {r.annulee ? null : ouverte && configure ? (
            <Link href={`/reunions/${r.id}/salle`} className="btn" style={{ padding: '11px 22px', fontSize: 15, textDecoration: 'none' }}>
              <Video size={18} /> Rejoindre
            </Link>
          ) : (
            <span style={{ fontSize: 13, color: '#6b7280', background: '#f3f4f6', padding: '10px 14px', borderRadius: 10 }}>
              {!configure ? 'Visioconférence non activée' : terminee ? 'Réunion terminée' : `Salle ouverte dès ${fmtHeure(debutMs - 3600000)}`}
            </span>
          )}
          {peutGerer && (
            <div ref={menuRef} style={{ position: 'relative' }}>
              <button onClick={() => setMenu(m => !m)} aria-label="Plus d'actions" title="Plus d'actions"
                style={{ width: 42, height: 42, borderRadius: 10, border: '1px solid var(--abed-border)', background: 'white', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#374151' }}>
                <MoreHorizontal size={18} />
              </button>
              {menu && (
                <div style={{ position: 'absolute', right: 0, top: 48, zIndex: 20, background: 'white', border: '1px solid var(--abed-border)', borderRadius: 10, boxShadow: '0 10px 30px rgba(0,0,0,.12)', minWidth: 200, overflow: 'hidden' }}>
                  <button onClick={() => { setMenu(false); setEdition(true) }} style={elementMenu}><Pencil size={14} /> Modifier la réunion</button>
                  <button onClick={() => { setMenu(false); if (window.confirm('Annuler cette réunion ? Les invités seront prévenus.')) action({ action: 'annuler' }, 'Réunion annulée. Les invités ont été prévenus.') }}
                    style={{ ...elementMenu, color: '#b91c1c' }}><XCircle size={14} /> Annuler la réunion</button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {r.description && (
        <p style={{ fontSize: 14, color: '#374151', lineHeight: 1.6, whiteSpace: 'pre-wrap', margin: '0 0 20px', paddingLeft: 12, borderLeft: '3px solid #e5e7eb' }}>{r.description}</p>
      )}

      {message && (
        <div style={{ fontSize: 13, fontWeight: 600, padding: '10px 14px', borderRadius: 10, marginBottom: 16, background: message.ok ? '#dcfce7' : '#fee2e2', color: message.ok ? '#166534' : '#991b1b' }}>{message.texte}</div>
      )}

      {estInvite && !r.annulee && maintenant < finMs && (
        <section className="card" style={{ marginBottom: 18, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 200px', minWidth: 0 }}>
            <div style={{ fontSize: 14.5, fontWeight: 700, color: '#111827' }}>Serez-vous présent(e) ?</div>
            <div style={{ fontSize: 12.5, color: '#6b7280', marginTop: 2 }}>
              {choixReponse ? <>Votre réponse : <BadgeReponse reponse={choixReponse} /> · un clic pour la changer</> : 'Un clic suffit. L\'organisateur voit votre réponse ; avec « Oui », vous recevez un rappel 30 min avant.'}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {([['oui', 'Oui', Check, '#166534', '#dcfce7'], ['peut_etre', 'Peut-être', CircleQuestionMark, '#92400e', '#fef3c7'], ['non', 'Non', X, '#991b1b', '#fee2e2']] as const).map(([v, lib, Icone, fg, bg]) => (
              <button key={v} onClick={() => repondre(v)} disabled={!!reponseEnvoi || choixReponse === v} aria-pressed={choixReponse === v}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: reponseEnvoi || choixReponse === v ? 'default' : 'pointer', fontFamily: 'inherit',
                  border: `1.5px solid ${choixReponse === v ? fg : '#e5e7eb'}`, background: choixReponse === v ? bg : 'white', color: choixReponse === v ? fg : '#374151' }}>
                {reponseEnvoi === v ? <Loader2 size={15} className="rd-tourne" /> : <Icone size={15} strokeWidth={2.2} color={fg} />}{lib}
              </button>
            ))}
          </div>
          {choixReponse && (
            <div style={{ display: 'flex', gap: 6, flex: '1 1 100%' }}>
              <input style={{ ...inputStyle, flex: 1 }} placeholder="Ajouter un commentaire (facultatif)" maxLength={300} value={commentaireReponse} onChange={e => setCommentaireReponse(e.target.value)} />
              <button className="btn secondary" disabled={!!reponseEnvoi || commentaireReponse === (maReponse?.commentaire ?? '')} onClick={() => repondre(choixReponse, true)}>Envoyer</button>
            </div>
          )}
        </section>
      )}

      <RapportReunionBloc
        idReunion={r.id} titre={r.titre} debut={r.debut} gestion={gestion} rapportIa={r.rapport_ia}
        initial={{ statut: r.rapport_statut, rapport: r.rapport, erreur: r.rapport_erreur, genere_le: r.rapport_genere_le, traductions: r.rapport_traductions }}
      />

      <div className="rd-grille">
        {/* ── Participants ── */}
        <section className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', padding: '14px 18px', borderBottom: '1px solid #f3f4f6' }}>
            <h2 style={{ fontSize: 15, fontWeight: 700, margin: 0, color: '#111827' }}>Participants</h2>
            <span style={{ fontSize: 12.5, color: '#6b7280' }}><strong style={{ color: '#166534' }}>{presents}</strong> présent{presents > 1 ? 's' : ''} sur {lignes.length}</span>
          </div>
          {invitesListe.length > 0 && !r.annulee && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '10px 18px', borderBottom: '1px solid #f3f4f6', background: '#fafafa', fontSize: 12.5, color: '#374151' }}>
              <span><strong style={{ color: '#166534' }}>{compte('oui')}</strong> Oui</span>
              <span><strong style={{ color: '#92400e' }}>{compte('peut_etre')}</strong> Peut-être</span>
              <span><strong style={{ color: '#991b1b' }}>{compte('non')}</strong> Non</span>
              <span><strong>{sansReponse}</strong> sans réponse</span>
              {peutGerer && sansReponse > 0 && maintenant < debutMs && (
                <button className="rd-lien-action" style={{ marginLeft: 'auto', fontWeight: 600, color: '#1e40af' }} disabled={occupe}
                  onClick={() => { if (window.confirm(`Renvoyer l'invitation aux ${sansReponse} personne(s) qui n'ont pas répondu ?`)) action({ action: 'relancer' }, 'Relance envoyée à ceux qui n\'ont pas répondu.') }}>
                  <BellRing size={13} /> Relancer
                </button>
              )}
            </div>
          )}
          <div>
            {lignes.map(l => (
              <div key={l.cle} className="rd-ligne" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 18px', borderBottom: '1px solid #f9fafb' }}>
                <span style={{ width: 34, height: 34, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700,
                  background: l.externe ? '#ede9fe' : '#ecfdf5', color: l.externe ? '#6d28d9' : '#047857' }}>{initiales(l.nom)}</span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 600, color: '#111827', overflowWrap: 'anywhere' }}>{l.nom}</div>
                  <div style={{ fontSize: 12, color: '#9ca3af', overflowWrap: 'anywhere' }}>{l.sous}</div>
                  {reponses[l.cle]?.commentaire && <div style={{ fontSize: 12, color: '#4b5563', fontStyle: 'italic', marginTop: 2, overflowWrap: 'anywhere' }}>« {reponses[l.cle]!.commentaire} »</div>}
                </div>
                {l.arrivee ? (
                  <span title={l.connexions > 1 ? `${l.connexions} connexions` : undefined}
                    style={{ fontSize: 11.5, fontWeight: 600, color: '#166534', background: '#f0fdf4', padding: '3px 9px', borderRadius: 20, whiteSpace: 'nowrap' }}>
                    Présent · {fmtHeure(l.arrivee)}
                  </span>
                ) : l.invite && !r.annulee ? (
                  <span title={reponses[l.cle]?.repondu_le ? `Répondu le ${new Date(reponses[l.cle]!.repondu_le!).toLocaleString('fr-FR', { timeZone: TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : undefined}>
                    <BadgeReponse reponse={reponses[l.cle]?.reponse ?? null} sansReponse="Sans réponse" />
                  </span>
                ) : (
                  <span style={{ fontSize: 11.5, color: '#9ca3af', whiteSpace: 'nowrap' }}>{l.organisateur ? '' : 'Invité'}</span>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* ── Inviter ── */}
        {gestion && !r.annulee && !terminee && r.lien && (
          <section className="card">
            <h2 style={{ fontSize: 15, fontWeight: 700, margin: '0 0 4px', color: '#111827' }}>Inviter des externes</h2>
            <p style={{ fontSize: 12.5, color: '#6b7280', margin: '0 0 12px', lineHeight: 1.5 }}>Sans compte, valable 30 min avant jusqu&apos;à 2 h après la réunion.</p>

            <div style={{ display: 'flex', alignItems: 'stretch', border: '1px solid var(--abed-border)', borderRadius: 10, overflow: 'hidden', marginBottom: 8, opacity: r.lien_actif ? 1 : .55 }}>
              <span style={{ flex: 1, minWidth: 0, padding: '9px 11px', fontSize: 12, fontFamily: 'monospace', color: '#374151', background: '#f9fafb', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', textDecoration: r.lien_actif ? 'none' : 'line-through' }}>
                {r.lien.replace(/^https?:\/\//, '')}
              </span>
              <button onClick={copier} disabled={!r.lien_actif} title="Copier le lien"
                style={{ border: 'none', borderLeft: '1px solid var(--abed-border)', background: 'white', padding: '0 12px', cursor: r.lien_actif ? 'pointer' : 'default', display: 'flex', alignItems: 'center', gap: 5, fontSize: 12.5, fontWeight: 600, color: copie ? '#166534' : '#374151' }}>
                {copie ? <><Check size={14} /> Copié</> : <><Copy size={14} /> Copier</>}
              </button>
            </div>
            <div style={{ display: 'flex', gap: 14, marginBottom: 16 }}>
              {r.lien_actif
                ? <button className="rd-lien-action" disabled={occupe} onClick={() => action({ action: 'lien', actif: false }, 'Lien désactivé : les externes ne peuvent plus entrer.')}><Link2Off size={12} /> Désactiver</button>
                : <button className="rd-lien-action" disabled={occupe} onClick={() => action({ action: 'lien', actif: true }, 'Lien réactivé.')}><Link2 size={12} /> Réactiver</button>}
              <button className="rd-lien-action" disabled={occupe} onClick={() => { if (window.confirm('Créer un nouveau lien ? L\'ancien ne fonctionnera plus.')) action({ action: 'regenerer_lien' }, 'Nouveau lien créé. L\'ancien ne fonctionne plus.') }}><RefreshCw size={12} /> Nouveau lien</button>
            </div>

            {r.lien_actif && (
              <>
                <label style={labelStyle}>Envoyer par email</label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input style={{ ...inputStyle, flex: 1 }} placeholder="email@exemple.org" value={emails} onChange={e => setEmails(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') envoyerExternes() }} />
                  <button className="btn" onClick={envoyerExternes} disabled={occupe || !emails.trim()} title="Envoyer l'invitation" style={{ padding: '0 14px' }}><Mail size={15} /></button>
                </div>
                <p style={{ fontSize: 11.5, color: '#9ca3af', margin: '6px 0 0' }}>Plusieurs adresses : séparez-les par des virgules.</p>
              </>
            )}
          </section>
        )}
      </div>

      {/* ── Modification (fenêtre) ── */}
      {edition && (
        <div role="dialog" aria-modal="true" onClick={() => setEdition(false)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', zIndex: 900, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div onClick={e => e.stopPropagation()} style={{ background: 'white', borderRadius: 16, width: '100%', maxWidth: 760, maxHeight: 'calc(100vh - 32px)', overflowY: 'auto', boxShadow: '0 20px 50px rgba(0,0,0,.25)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 20px', borderBottom: '1px solid #f3f4f6' }}>
              <h2 style={{ fontSize: 16, margin: 0 }}>Modifier la réunion</h2>
              <button onClick={() => setEdition(false)} aria-label="Fermer" style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af' }}><X size={18} /></button>
            </div>
            <div className="rd-grille" style={{ padding: 20 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div><label style={labelStyle}>Titre *</label><input style={inputStyle} value={titre} onChange={e => setTitre(e.target.value)} maxLength={200} /></div>
                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.4fr) minmax(0, 1fr)', gap: 10 }}>
                  <div><label style={labelStyle}>Date et heure (Bénin)</label><input type="datetime-local" style={inputStyle} value={debut} onChange={e => setDebut(e.target.value)} /></div>
                  <div><label style={labelStyle}>Durée</label>
                    <select style={inputStyle} value={duree} onChange={e => setDuree(Number(e.target.value))}>
                      {[...new Set([...DUREES, r.duree_minutes])].sort((a, b) => a - b).map(d => <option key={d} value={d}>{fmtDuree(d)}</option>)}
                    </select>
                  </div>
                </div>
                <div><label style={labelStyle}>Ordre du jour</label><textarea style={{ ...inputStyle, resize: 'vertical' }} rows={4} value={description} onChange={e => setDescription(e.target.value)} /></div>
                <label style={{ display: 'flex', gap: 8, fontSize: 13, cursor: 'pointer', alignItems: 'flex-start' }}>
                  <input type="checkbox" checked={salleAttente} onChange={e => setSalleAttente(e.target.checked)} style={{ marginTop: 2 }} />
                  <span>Salle d&apos;attente pour les externes <span style={{ color: '#9ca3af' }}>(1re entrée seulement)</span></span>
                </label>
                <label style={{ display: 'flex', gap: 8, fontSize: 13, cursor: 'pointer', alignItems: 'flex-start' }}>
                  <input type="checkbox" checked={rapportIa} onChange={e => setRapportIa(e.target.checked)} style={{ marginTop: 2 }} />
                  <span><strong>Rapport IA</strong> <span style={{ color: '#9ca3af' }}>— l&apos;IA rédige le compte rendu à partir de l&apos;enregistrement</span></span>
                </label>
              </div>
              <div><label style={labelStyle}>Invités de ABED</label><ChoixMembres membres={membres} choisis={invites} onChange={setInvites} /></div>
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', padding: '14px 20px', borderTop: '1px solid #f3f4f6' }}>
              <button className="btn secondary" onClick={() => setEdition(false)}>Annuler</button>
              <button className="btn" disabled={occupe} onClick={demanderEnregistrement}>{occupe ? 'Enregistrement…' : 'Enregistrer'}</button>
            </div>
          </div>
        </div>
      )}
      {demandeEmails !== null && (
        <ConfirmationEmails internes={demandeEmails} externes={0} onChoix={envoyer => enregistrer(envoyer)} onAnnuler={() => setDemandeEmails(null)} />
      )}
    </div>
  )
}

const elementMenu: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '11px 14px', background: 'white',
  border: 'none', borderBottom: '1px solid #f3f4f6', cursor: 'pointer', fontSize: 13, color: '#374151', textAlign: 'left', fontFamily: 'inherit',
}
