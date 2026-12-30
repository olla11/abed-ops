'use client'
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Users, CalendarRange, Trash2, Loader2, Check, Search, Info } from 'lucide-react'
import { joursOuvresParAnnee, total } from '@/lib/jours-ouvres'

export type Collectif = {
  id: string; titre: string; date_debut: string; date_fin: string; nb_jours: number
  decompter: boolean; nb_personnes: number; created_at: string; reference_note?: string | null
  auteur: { prenoms: string; nom: string } | null
}
type Personne = { id: string; nom: string; prenoms: string; direction?: string | null; fonction?: string | null }

const carte: React.CSSProperties = { background: 'white', border: '1px solid var(--abed-border)', borderRadius: 12, padding: 20 }
const champ: React.CSSProperties = { width: '100%', padding: '9px 12px', borderRadius: 8, fontSize: 13.5, border: '1px solid var(--abed-border)', outline: 'none', boxSizing: 'border-box', fontFamily: 'inherit' }
const etiquette: React.CSSProperties = { fontSize: 12, fontWeight: 700, color: '#374151', display: 'block', marginBottom: 4 }
const dateFr = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

function etat(c: Collectif) {
  const auj = new Date(Date.now() + 3600_000).toISOString().slice(0, 10) // heure du Bénin
  if (c.date_fin < auj) return { libelle: 'Terminé', fg: '#6b7280', bg: '#f3f4f6' }
  if (c.date_debut > auj) return { libelle: 'À venir', fg: '#1e40af', bg: '#dbeafe' }
  return { libelle: 'En cours', fg: '#166534', bg: '#dcfce7' }
}

export default function CongesCollectifs({ collectifs, personnel }: { collectifs: Collectif[]; personnel: Personne[] }) {
  const router = useRouter()
  const [titre, setTitre] = useState("Congé collectif de fin d'année")
  const [debut, setDebut] = useState('')
  const [fin, setFin] = useState('')
  const [joursCorriges, setJoursCorriges] = useState('')
  const [decompter, setDecompter] = useState(false)
  const [reference, setReference] = useState('')
  const [email, setEmail] = useState(true)
  const [exclus, setExclus] = useState<Set<string>>(new Set())
  const [recherche, setRecherche] = useState('')
  const [confirmer, setConfirmer] = useState(false)
  const [envoi, setEnvoi] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null)
  const [aAnnuler, setAAnnuler] = useState<Collectif | null>(null)
  const [emailAnnulation, setEmailAnnulation] = useState(true)

  const datesOk = !!debut && !!fin && fin >= debut
  const parAnnee = useMemo(() => (datesOk ? joursOuvresParAnnee(debut, fin) : {}), [debut, fin, datesOk])
  const calcule = total(parAnnee)
  const nbJours = joursCorriges !== '' ? Number(joursCorriges) : calcule
  const concernes = personnel.filter(p => !exclus.has(p.id))
  const visibles = personnel
    .filter(p => !recherche || `${p.prenoms} ${p.nom} ${p.direction ?? ''}`.toLowerCase().includes(recherche.toLowerCase()))
    .sort((a, b) => `${a.prenoms}${a.nom}`.localeCompare(`${b.prenoms}${b.nom}`))

  function basculer(id: string) {
    setExclus(e => { const n = new Set(e); if (n.has(id)) n.delete(id); else n.add(id); return n })
  }

  async function creer() {
    setEnvoi(true); setMessage(null)
    const res = await fetch('/api/conges/collectifs', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ titre, date_debut: debut, date_fin: fin, nb_jours: joursCorriges === '' ? null : Number(joursCorriges), decompter, reference_note: reference, prevenir_email: email, exclus: [...exclus] }),
    })
    const j = await res.json().catch(() => ({}))
    setEnvoi(false); setConfirmer(false)
    if (!res.ok) { setMessage({ ok: false, texte: j.error ?? 'Création impossible.' }); return }
    const morceaux = [`Congé collectif enregistré pour ${j.personnes} personne(s).`]
    if (j.emails) morceaux.push(`${j.emails} email(s) envoyé(s).`)
    if (j.marqueursRetires) morceaux.push(`${j.marqueursRetires} absence(s) de badgeage effacée(s) sur la période.`)
    if (j.ignores?.length) morceaux.push(`Déjà en congé, non concerné(s) : ${j.ignores.join(', ')}.`)
    setMessage({ ok: true, texte: morceaux.join(' ') })
    setDebut(''); setFin(''); setJoursCorriges(''); setReference(''); setExclus(new Set())
    router.refresh()
  }

  async function annuler() {
    if (!aAnnuler) return
    setEnvoi(true); setMessage(null)
    const res = await fetch(`/api/conges/collectifs/${aAnnuler.id}?email=${emailAnnulation ? 1 : 0}`, { method: 'DELETE' })
    const j = await res.json().catch(() => ({}))
    setEnvoi(false); setAAnnuler(null)
    setMessage(res.ok ? { ok: true, texte: `Congé collectif annulé pour ${j.personnes} personne(s).` } : { ok: false, texte: j.error ?? 'Annulation impossible.' })
    if (res.ok) router.refresh()
  }

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      {message && (
        <div style={{ padding: '12px 16px', borderRadius: 10, fontSize: 13.5, background: message.ok ? '#dcfce7' : '#fee2e2', color: message.ok ? '#166534' : '#991b1b' }}>{message.texte}</div>
      )}

      <div style={carte}>
        <h3 style={{ margin: '0 0 4px', fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}><CalendarRange size={18} color="var(--abed-green)" /> Nouveau congé collectif</h3>
        <p style={{ margin: '0 0 16px', fontSize: 13, color: '#6b7280' }}>
          Un congé approuvé est créé directement pour chaque personne cochée, sans circuit de validation. Il apparaît dans « Mes congés », et le badgeage n&apos;est pas attendu pendant la période.
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={etiquette}>Intitulé</label>
            <input style={champ} value={titre} maxLength={120} onChange={e => setTitre(e.target.value)} />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={etiquette}>Référence de la note de service de la Direction Exécutive <span style={{ fontWeight: 400, color: '#9ca3af' }}>(facultatif)</span></label>
            <input style={champ} value={reference} maxLength={120} placeholder="Ex : n° 012/2026/DE du 18 décembre 2026" onChange={e => setReference(e.target.value)} />
            <p style={{ margin: '4px 0 0', fontSize: 12, color: '#6b7280' }}>
              L&apos;email indiquera : « Conformément à la note de service{reference.trim() ? ` ${reference.trim()}` : ''} de la Direction Exécutive. »
            </p>
          </div>
          <div>
            <label style={etiquette}>Premier jour de congé</label>
            <input type="date" style={champ} value={debut} onChange={e => setDebut(e.target.value)} />
          </div>
          <div>
            <label style={etiquette}>Dernier jour de congé</label>
            <input type="date" style={champ} value={fin} min={debut || undefined} onChange={e => setFin(e.target.value)} />
          </div>
          <div>
            <label style={etiquette}>Jours ouvrés</label>
            <input type="number" min={0} max={366} style={champ} value={joursCorriges !== '' ? joursCorriges : datesOk ? String(calcule) : ''} placeholder="—"
              onChange={e => setJoursCorriges(e.target.value)} disabled={!datesOk} />
          </div>
        </div>
        {datesOk && (
          <p style={{ margin: '8px 0 0', fontSize: 12, color: '#6b7280', display: 'flex', gap: 6, alignItems: 'flex-start' }}>
            <Info size={14} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>
              {calcule} jour(s) ouvré(s) calculé(s) : week-ends et fériés fixes (1er janvier, 10 janvier, 1er mai, 1er et 15 août, 1er novembre, 25 décembre) exclus
              {Object.keys(parAnnee).length > 1 && <> — {Object.entries(parAnnee).map(([a, n]) => `${n} en ${a}`).join(', ')}</>}.
              {' '}Corrigez si la période contient une fête mobile (Tabaski, Pâques…).
              {joursCorriges !== '' && <button onClick={() => setJoursCorriges('')} style={{ marginLeft: 6, border: 'none', background: 'none', color: 'var(--abed-green)', fontWeight: 700, cursor: 'pointer', padding: 0, fontSize: 12 }}>Revenir au calcul</button>}
            </span>
          </p>
        )}

        <div style={{ display: 'grid', gap: 8, margin: '16px 0' }}>
          <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 13.5, cursor: 'pointer' }}>
            <input type="checkbox" checked={decompter} onChange={e => setDecompter(e.target.checked)} style={{ marginTop: 3 }} />
            <span><strong>Décompter du solde de congé annuel</strong><br /><span style={{ fontSize: 12, color: '#6b7280' }}>Non coché : congé offert par l&apos;organisation, les soldes ne bougent pas.</span></span>
          </label>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13.5, cursor: 'pointer' }}>
            <input type="checkbox" checked={email} onChange={e => setEmail(e.target.checked)} />
            <span><strong>Prévenir chacun par email</strong> <span style={{ fontSize: 12, color: '#6b7280' }}>(une notification dans My ABED est toujours envoyée)</span></span>
          </label>
        </div>

        <div style={{ border: '1px solid var(--abed-border)', borderRadius: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', borderBottom: '1px solid var(--abed-border)', flexWrap: 'wrap' }}>
            <Users size={16} color="#6b7280" />
            <strong style={{ fontSize: 13.5 }}>{concernes.length} / {personnel.length} personnes concernées</strong>
            <div style={{ marginLeft: 'auto', display: 'flex', gap: 6, alignItems: 'center' }}>
              <button onClick={() => setExclus(new Set())} style={{ fontSize: 12, border: 'none', background: 'none', color: 'var(--abed-green)', fontWeight: 700, cursor: 'pointer' }}>Tout cocher</button>
              <button onClick={() => setExclus(new Set(personnel.map(p => p.id)))} style={{ fontSize: 12, border: 'none', background: 'none', color: '#6b7280', fontWeight: 700, cursor: 'pointer' }}>Tout décocher</button>
            </div>
          </div>
          <div style={{ padding: '8px 12px', borderBottom: '1px solid var(--abed-border)', position: 'relative' }}>
            <Search size={14} color="#9ca3af" style={{ position: 'absolute', left: 22, top: 18 }} />
            <input style={{ ...champ, paddingLeft: 30 }} placeholder="Rechercher une personne…" value={recherche} onChange={e => setRecherche(e.target.value)} />
          </div>
          <div style={{ maxHeight: 260, overflowY: 'auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))' }}>
            {visibles.map(p => (
              <label key={p.id} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '8px 12px', fontSize: 13, cursor: 'pointer', color: exclus.has(p.id) ? '#9ca3af' : '#111827' }}>
                <input type="checkbox" checked={!exclus.has(p.id)} onChange={() => basculer(p.id)} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.prenoms} {p.nom}{p.direction ? <span style={{ color: '#9ca3af' }}> · {p.direction}</span> : null}</span>
              </label>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
          <button className="btn" disabled={!titre.trim() || !datesOk || !concernes.length || envoi || !Number.isFinite(nbJours) || nbJours < 0} onClick={() => setConfirmer(true)}>
            Accorder le congé à {concernes.length} personne(s)
          </button>
        </div>
      </div>

      <div style={{ ...carte, padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--abed-border)', fontWeight: 700, fontSize: 15 }}>Congés collectifs accordés</div>
        {collectifs.length === 0 && <p style={{ padding: 20, margin: 0, fontSize: 13, color: '#9ca3af', textAlign: 'center' }}>Aucun congé collectif pour l&apos;instant.</p>}
        {collectifs.map(c => {
          const e = etat(c)
          return (
            <div key={c.id} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '12px 20px', borderBottom: '1px solid #f3f4f6', flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 260px', minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 14, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  {c.titre}
                  <span style={{ fontSize: 11, fontWeight: 700, color: e.fg, background: e.bg, padding: '2px 8px', borderRadius: 20 }}>{e.libelle}</span>
                </div>
                <div style={{ fontSize: 12.5, color: '#6b7280', marginTop: 2 }}>
                  {dateFr(c.date_debut)} → {dateFr(c.date_fin)} · {c.nb_jours} j ouvré(s) · {c.nb_personnes} personne(s) · {c.decompter ? 'décompté du solde' : 'non décompté'}
                  {c.reference_note && <> · note DE {c.reference_note}</>}
                  {c.auteur && <> · enregistré par {c.auteur.prenoms} {c.auteur.nom}</>}
                </div>
              </div>
              <button onClick={() => { setAAnnuler(c); setEmailAnnulation(true) }} disabled={envoi}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 8, fontSize: 12.5, fontWeight: 700, cursor: 'pointer', border: '1px solid #fecaca', background: 'white', color: '#b91c1c' }}>
                <Trash2 size={14} /> Annuler
              </button>
            </div>
          )
        })}
      </div>

      {(confirmer || aAnnuler) && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.4)', zIndex: 500, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: 'white', borderRadius: 12, padding: 24, width: '100%', maxWidth: 440 }}>
            {confirmer ? (
              <>
                <h3 style={{ margin: '0 0 10px', fontSize: 16 }}>Confirmer le congé collectif</h3>
                <p style={{ fontSize: 13.5, color: '#374151', margin: '0 0 6px' }}><strong>{titre}</strong></p>
                <p style={{ fontSize: 13.5, color: '#374151', margin: '0 0 6px' }}>Du {dateFr(debut)} au {dateFr(fin)} · {nbJours} jour(s) ouvré(s)</p>
                <p style={{ fontSize: 13, color: '#6b7280', margin: '0 0 6px' }}>Conformément à la note de service{reference.trim() ? ` ${reference.trim()}` : ''} de la Direction Exécutive.</p>
                <p style={{ fontSize: 13.5, color: '#374151', margin: '0 0 16px' }}>
                  {concernes.length} personne(s) · {decompter ? 'décompté du solde annuel' : 'non décompté du solde'} · {email ? 'email + notification' : 'notification seulement'}
                </p>
              </>
            ) : aAnnuler && (
              <>
                <h3 style={{ margin: '0 0 10px', fontSize: 16 }}>Annuler ce congé collectif ?</h3>
                <p style={{ fontSize: 13.5, color: '#374151', margin: '0 0 10px' }}>
                  « {aAnnuler.titre} » sera retiré pour {aAnnuler.nb_personnes} personne(s){aAnnuler.decompter ? ', et les jours décomptés leur seront rendus' : ''}.
                </p>
                <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, margin: '0 0 16px', cursor: 'pointer' }}>
                  <input type="checkbox" checked={emailAnnulation} onChange={e => setEmailAnnulation(e.target.checked)} /> Prévenir chacun par email
                </label>
              </>
            )}
            {envoi && <p style={{ fontSize: 12.5, color: '#6b7280', margin: '0 0 12px', display: 'flex', gap: 6, alignItems: 'center' }}><Loader2 size={14} className="cc-tourne" /> En cours… (les emails partent un par un, cela peut prendre une vingtaine de secondes)</p>}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button className="btn secondary" disabled={envoi} onClick={() => { setConfirmer(false); setAAnnuler(null) }}>Retour</button>
              {confirmer
                ? <button className="btn" disabled={envoi} onClick={creer} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Check size={15} /> Accorder</button>
                : <button className="btn" disabled={envoi} onClick={annuler} style={{ background: '#dc2626', display: 'inline-flex', alignItems: 'center', gap: 6 }}><Trash2 size={15} /> Annuler le congé</button>}
            </div>
          </div>
        </div>
      )}
      <style>{`@keyframes cc-tourne { to { transform: rotate(360deg) } } .cc-tourne { animation: cc-tourne 1s linear infinite }`}</style>
    </div>
  )
}
