'use client'
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { ChevronLeft, ChevronRight, Copy, Check, CalendarPlus } from 'lucide-react'
import { STYLE_REPONSE } from '../ReunionsClient'

export type ReunionAgenda = {
  id: string; titre: string; debut: string; duree_minutes: number; annulee: boolean; organisateur_id: string
  role: 'organisateur' | 'invite'; reponse: 'oui' | 'non' | 'peut_etre' | null
}

const TZ = 'Africa/Porto-Novo'
const JOURS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']
// Jour (AAAA-MM-JJ) à l'heure du Bénin.
const jourBenin = (iso: string | number) => new Date(iso).toLocaleDateString('en-CA', { timeZone: TZ })
const heure = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: TZ })

function couleur(r: ReunionAgenda) {
  if (r.annulee) return { fg: '#6b7280', bg: '#f3f4f6' }
  if (r.role === 'organisateur') return { fg: '#064e3b', bg: '#d1fae5' }
  const st = STYLE_REPONSE[r.reponse ?? 'attente']
  return { fg: st.fg, bg: st.bg }
}

export default function AgendaClient({ reunions, flux }: { reunions: ReunionAgenda[]; flux: string }) {
  const aujourdhui = jourBenin(Date.now())
  const [mois, setMois] = useState(() => aujourdhui.slice(0, 7)) // AAAA-MM
  const [copie, setCopie] = useState(false)

  const parJour = useMemo(() => {
    const m = new Map<string, ReunionAgenda[]>()
    for (const r of reunions) {
      const j = jourBenin(r.debut)
      if (!m.has(j)) m.set(j, [])
      m.get(j)!.push(r)
    }
    return m
  }, [reunions])

  const [annee, numMois] = mois.split('-').map(Number)
  const premier = new Date(Date.UTC(annee, numMois - 1, 1))
  const decalage = (premier.getUTCDay() + 6) % 7 // lundi = 0
  const nbJours = new Date(Date.UTC(annee, numMois, 0)).getUTCDate()
  const cases: (string | null)[] = [...Array(decalage).fill(null), ...Array.from({ length: nbJours }, (_, i) => `${mois}-${String(i + 1).padStart(2, '0')}`)]
  while (cases.length % 7) cases.push(null)
  const titreMois = premier.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  const changer = (d: number) => {
    const x = new Date(Date.UTC(annee, numMois - 1 + d, 1))
    setMois(`${x.getUTCFullYear()}-${String(x.getUTCMonth() + 1).padStart(2, '0')}`)
  }
  const aVenir = reunions.filter(r => !r.annulee && new Date(r.debut).getTime() + r.duree_minutes * 60000 > Date.now() && r.reponse !== 'non').slice(0, 6)

  const webcal = flux.replace(/^https:/, 'webcal:')
  async function copier() {
    try { await navigator.clipboard.writeText(flux); setCopie(true); setTimeout(() => setCopie(false), 2000) } catch { window.prompt('Copiez le lien :', flux) }
  }

  return (
    <div>
      <style>{`
        .ag-grille { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); }
        .ag-case { min-height: 92px; border-right: 1px solid #f3f4f6; border-bottom: 1px solid #f3f4f6; padding: 5px; }
        .ag-case:nth-child(7n) { border-right: none; }
        .ag-evt { display: block; font-size: 11px; line-height: 1.25; padding: 3px 5px; border-radius: 5px; margin-top: 3px; text-decoration: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .ag-mise { display: grid; grid-template-columns: minmax(0, 1fr) 320px; gap: 18px; align-items: start; }
        @media (max-width: 900px) { .ag-mise { grid-template-columns: minmax(0, 1fr); } }
        @media (max-width: 640px) { .ag-case { min-height: 58px; padding: 3px; } .ag-evt { font-size: 0; padding: 0; height: 6px; } }
      `}</style>

      <Link href="/reunions" style={{ fontSize: 13, color: 'var(--abed-muted)', textDecoration: 'none' }}>← ABEDMeet</Link>
      <h1 style={{ fontSize: 26, fontWeight: 800, color: '#111827', margin: '12px 0 4px', letterSpacing: '-.01em' }}>Agenda</h1>
      <p style={{ fontSize: 13.5, color: '#6b7280', margin: '0 0 18px' }}>Vos réunions ABEDMeet : celles que vous organisez et celles auxquelles vous êtes invité(e).</p>

      <div className="ag-mise">
        <section className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', borderBottom: '1px solid #f3f4f6' }}>
            <button onClick={() => changer(-1)} aria-label="Mois précédent" style={nav}><ChevronLeft size={18} /></button>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#111827', textTransform: 'capitalize' }}>{titreMois}</div>
              {mois !== aujourdhui.slice(0, 7) && <button onClick={() => setMois(aujourdhui.slice(0, 7))} style={{ background: 'none', border: 'none', color: '#16a34a', fontSize: 12, cursor: 'pointer', padding: 0 }}>Aujourd&apos;hui</button>}
            </div>
            <button onClick={() => changer(1)} aria-label="Mois suivant" style={nav}><ChevronRight size={18} /></button>
          </div>
          <div className="ag-grille" style={{ background: '#fafafa', borderBottom: '1px solid #f3f4f6' }}>
            {JOURS.map(j => <div key={j} style={{ fontSize: 11, fontWeight: 700, color: '#6b7280', textAlign: 'center', padding: '6px 0', textTransform: 'uppercase' }}>{j}</div>)}
          </div>
          <div className="ag-grille">
            {cases.map((j, i) => (
              <div key={i} className="ag-case" style={{ background: j === aujourdhui ? '#f0fdf4' : j ? 'white' : '#fcfcfc' }}>
                {j && <div style={{ fontSize: 12, fontWeight: j === aujourdhui ? 800 : 600, color: j === aujourdhui ? '#166534' : '#374151' }}>{Number(j.slice(8))}</div>}
                {j && (parJour.get(j) ?? []).map(r => {
                  const c = couleur(r)
                  return (
                    <Link key={r.id} href={`/reunions/${r.id}`} className="ag-evt" title={`${heure(r.debut)} · ${r.titre}`}
                      style={{ color: c.fg, background: c.bg, textDecoration: r.annulee ? 'line-through' : 'none', opacity: r.reponse === 'non' ? .6 : 1 }}>
                      <strong>{heure(r.debut)}</strong> {r.titre}
                    </Link>
                  )
                })}
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', padding: '10px 16px', fontSize: 11.5, color: '#6b7280', borderTop: '1px solid #f3f4f6' }}>
            {[['Vous organisez', '#d1fae5'], ['Oui', '#dcfce7'], ['Peut-être', '#fef3c7'], ['Non', '#fee2e2'], ['À répondre', '#dbeafe']].map(([l, bg]) => (
              <span key={l} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><span style={{ width: 10, height: 10, borderRadius: 3, background: bg, border: '1px solid rgba(0,0,0,.08)' }} />{l}</span>
            ))}
          </div>
        </section>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <section className="card">
            <h2 style={{ fontSize: 15, fontWeight: 700, margin: '0 0 4px', color: '#111827', display: 'flex', alignItems: 'center', gap: 6 }}><CalendarPlus size={16} /> Dans mon agenda</h2>
            <p style={{ fontSize: 12.5, color: '#6b7280', margin: '0 0 12px', lineHeight: 1.5 }}>
              Ajoutez une seule fois votre agenda ABEDMeet à votre téléphone ou ordinateur : vos réunions y apparaîtront et se mettront à jour toutes seules.
            </p>
            <div style={{ display: 'grid', gap: 8 }}>
              <a className="btn secondary" style={lienBtn} target="_blank" rel="noreferrer" href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`}>Google Agenda</a>
              <a className="btn secondary" style={lienBtn} target="_blank" rel="noreferrer" href={`https://outlook.office.com/calendar/0/addfromweb?url=${encodeURIComponent(flux)}&name=${encodeURIComponent('ABEDMeet')}`}>Outlook</a>
              <a className="btn secondary" style={lienBtn} href={webcal}>iPhone, iPad, Mac</a>
            </div>
            <div style={{ display: 'flex', border: '1px solid var(--abed-border)', borderRadius: 8, overflow: 'hidden', marginTop: 12 }}>
              <span style={{ flex: 1, minWidth: 0, padding: '8px 10px', fontSize: 11.5, fontFamily: 'monospace', color: '#374151', background: '#f9fafb', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{flux.replace(/^https:\/\//, '')}</span>
              <button onClick={copier} style={{ border: 'none', borderLeft: '1px solid var(--abed-border)', background: 'white', padding: '0 10px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 600, color: copie ? '#166534' : '#374151' }}>
                {copie ? <><Check size={13} /> Copié</> : <><Copy size={13} /> Copier</>}
              </button>
            </div>
            <p style={{ fontSize: 11.5, color: '#9ca3af', margin: '8px 0 0', lineHeight: 1.5 }}>
              Lien personnel : ne le partagez pas. Google Agenda actualise ce type d&apos;agenda toutes les quelques heures ; les invitations et le rappel par email restent la référence pour les changements de dernière minute.
            </p>
          </section>

          <section className="card">
            <h2 style={{ fontSize: 15, fontWeight: 700, margin: '0 0 10px', color: '#111827' }}>Prochaines réunions</h2>
            {aVenir.length === 0 ? <p style={{ fontSize: 13, color: '#9ca3af', margin: 0 }}>Aucune réunion à venir.</p> : aVenir.map(r => {
              const c = couleur(r)
              return (
                <Link key={r.id} href={`/reunions/${r.id}`} style={{ display: 'flex', gap: 10, padding: '8px 0', borderTop: '1px solid #f3f4f6', textDecoration: 'none', color: 'inherit' }}>
                  <span style={{ width: 4, borderRadius: 2, background: c.fg, flexShrink: 0 }} />
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#111827', overflowWrap: 'anywhere' }}>{r.titre}</span>
                    <span style={{ display: 'block', fontSize: 12, color: '#6b7280' }}>
                      {new Date(r.debut).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: TZ })} · {heure(r.debut)}
                      {r.role === 'organisateur' ? ' · vous organisez' : r.reponse ? '' : ' · à répondre'}
                    </span>
                  </span>
                </Link>
              )
            })}
          </section>
        </div>
      </div>
    </div>
  )
}

const nav: React.CSSProperties = { width: 34, height: 34, borderRadius: 8, border: '1px solid var(--abed-border)', background: 'white', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#374151' }
const lienBtn: React.CSSProperties = { textDecoration: 'none', justifyContent: 'center', fontSize: 13 }
