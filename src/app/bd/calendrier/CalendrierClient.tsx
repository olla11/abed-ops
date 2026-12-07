'use client'
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { STATUT_LABELS, STATUT_COLORS, type OpportuniteStatut } from '@/lib/bd'

type Opportunite = { id: string; titre: string; bailleur: string | null; statut: OpportuniteStatut; date_limite: string }

const JOURS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']
const MOIS = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre',
]

function toKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function getMonthGrid(year: number, month: number): { date: Date; inMonth: boolean }[] {
  const firstDay = new Date(year, month, 1)
  const startWeekday = (firstDay.getDay() + 6) % 7 // lundi = 0
  const daysInMonth = new Date(year, month + 1, 0).getDate()

  const cells: { date: Date; inMonth: boolean }[] = []
  for (let i = startWeekday; i > 0; i--) cells.push({ date: new Date(year, month, 1 - i), inMonth: false })
  for (let d = 1; d <= daysInMonth; d++) cells.push({ date: new Date(year, month, d), inMonth: true })
  while (cells.length % 7 !== 0) cells.push({ date: new Date(year, month, daysInMonth + (cells.length - startWeekday - daysInMonth + 1)), inMonth: false })
  return cells
}

export default function CalendrierClient({ opportunites }: { opportunites: Opportunite[] }) {
  const aujourdhui = useMemo(() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d }, [])
  const [cursor, setCursor] = useState(() => new Date(aujourdhui.getFullYear(), aujourdhui.getMonth(), 1))
  const [jourEtendu, setJourEtendu] = useState<string | null>(null)

  const parJour = useMemo(() => {
    const map = new Map<string, Opportunite[]>()
    for (const o of opportunites) {
      const key = o.date_limite.slice(0, 10)
      if (!map.has(key)) map.set(key, [])
      map.get(key)!.push(o)
    }
    return map
  }, [opportunites])

  const grid = useMemo(() => getMonthGrid(cursor.getFullYear(), cursor.getMonth()), [cursor])

  function changerMois(delta: number) {
    setCursor(prev => new Date(prev.getFullYear(), prev.getMonth() + delta, 1))
    setJourEtendu(null)
  }

  // Échéances du mois affiché, triées par date — liste lisible sous la
  // grille sur téléphone (où les cases sont trop petites pour des titres).
  const echeancesDuMois = opportunites
    .filter(o => { const d = new Date(o.date_limite.slice(0, 10) + 'T00:00:00'); return d.getFullYear() === cursor.getFullYear() && d.getMonth() === cursor.getMonth() })
    .sort((a, b) => a.date_limite.localeCompare(b.date_limite))

  return (
    <div>
      {/* Téléphone : cases compactes avec des pastilles de couleur, et la
          liste des échéances du mois en dessous. */}
      <style>{`
        .cal-liste-mobile { display: none; }
        @media (max-width: 768px) {
          .cal-cellule { min-height: 54px !important; padding: 4px 3px !important; }
          .cal-evts { flex-direction: row !important; flex-wrap: wrap; gap: 3px !important; }
          .cal-evt { font-size: 0 !important; width: 9px; height: 9px; padding: 0 !important; border-radius: 50% !important; background: currentColor !important; }
          .cal-plus { display: none !important; }
          .cal-entete-jour { padding: 8px 2px !important; font-size: 10px !important; }
          .cal-liste-mobile { display: block; }
        }
      `}</style>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ color: 'var(--abed-green)', margin: '0 0 4px' }}>Calendrier</h2>
          <p style={{ fontSize: 13, color: 'var(--abed-muted)', margin: 0 }}>Opportunités classées par date limite.</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <button onClick={() => changerMois(-1)} aria-label="Mois précédent" style={navBtnStyle}>
            <ChevronLeft size={16} />
          </button>
          <span style={{ fontSize: 15, fontWeight: 700, color: '#111827', minWidth: 130, textAlign: 'center' }}>
            {MOIS[cursor.getMonth()]} {cursor.getFullYear()}
          </span>
          <button onClick={() => changerMois(1)} aria-label="Mois suivant" style={navBtnStyle}>
            <ChevronRight size={16} />
          </button>
          <button
            onClick={() => { setCursor(new Date(aujourdhui.getFullYear(), aujourdhui.getMonth(), 1)); setJourEtendu(null) }}
            style={{ ...navBtnStyle, width: 'auto', padding: '0 14px', fontSize: 12.5, fontWeight: 700 }}
          >
            Aujourd&apos;hui
          </button>
        </div>
      </div>

      {/* Légende */}
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 16 }}>
        {(Object.keys(STATUT_LABELS) as OpportuniteStatut[]).map(s => (
          <div key={s} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#6b7280' }}>
            <span style={{ width: 9, height: 9, borderRadius: '50%', background: STATUT_COLORS[s], display: 'inline-block' }} />
            {STATUT_LABELS[s]}
          </div>
        ))}
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', background: '#f9fafb', borderBottom: '1px solid var(--abed-border)' }}>
          {JOURS.map(j => (
            <div key={j} className="cal-entete-jour" style={{ padding: '10px 8px', fontSize: 11.5, fontWeight: 700, color: '#6b7280', textAlign: 'center', textTransform: 'uppercase', letterSpacing: '.03em' }}>
              {j}
            </div>
          ))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))' }}>
          {grid.map(({ date, inMonth }, i) => {
            const key = toKey(date)
            const isToday = key === toKey(aujourdhui)
            const evenements = parJour.get(key) ?? []
            const etendu = jourEtendu === key
            const visibles = etendu ? evenements : evenements.slice(0, 3)
            const reste = evenements.length - visibles.length

            return (
              <div key={i} className="cal-cellule" style={{
                minWidth: 0, minHeight: 108, padding: '6px 6px 8px', borderRight: (i + 1) % 7 !== 0 ? '1px solid #f3f4f6' : 'none',
                borderBottom: '1px solid #f3f4f6', background: inMonth ? 'white' : '#fafafa',
              }}>
                <div style={{
                  width: 22, height: 22, display: 'flex', alignItems: 'center', justifyContent: 'center',
                  borderRadius: '50%', fontSize: 12, fontWeight: isToday ? 800 : 500,
                  color: isToday ? 'white' : inMonth ? '#374151' : '#c1c5cb',
                  background: isToday ? 'var(--abed-green)' : 'transparent', marginBottom: 4,
                }}>
                  {date.getDate()}
                </div>
                <div className="cal-evts" style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  {visibles.map(o => (
                    <Link key={o.id} className="cal-evt" href={`/bd/opportunites/${o.id}`} title={o.titre} style={{
                      display: 'block', fontSize: 11, fontWeight: 600, color: STATUT_COLORS[o.statut],
                      background: STATUT_COLORS[o.statut] + '18', border: `1px solid ${STATUT_COLORS[o.statut]}40`,
                      borderRadius: 5, padding: '2px 6px', textDecoration: 'none',
                      whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                    }}>
                      {o.titre}
                    </Link>
                  ))}
                  {reste > 0 && (
                    <button className="cal-plus" onClick={() => setJourEtendu(etendu ? null : key)} style={{
                      background: 'none', border: 'none', cursor: 'pointer', fontSize: 10.5, fontWeight: 700,
                      color: '#6b7280', textAlign: 'left', padding: '1px 6px',
                    }}>
                      +{reste} de plus
                    </button>
                  )}
                  {etendu && evenements.length > 3 && (
                    <button className="cal-plus" onClick={() => setJourEtendu(null)} style={{
                      background: 'none', border: 'none', cursor: 'pointer', fontSize: 10.5, color: '#9ca3af', textAlign: 'left', padding: '1px 6px',
                    }}>
                      Réduire
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      <div className="cal-liste-mobile" style={{ marginTop: 16 }}>
        <h3 style={{ fontSize: 14, fontWeight: 700, color: '#111827', margin: '0 0 10px' }}>
          Échéances de {MOIS[cursor.getMonth()].toLowerCase()} ({echeancesDuMois.length})
        </h3>
        {echeancesDuMois.length === 0 ? (
          <p style={{ fontSize: 13, color: '#9ca3af', margin: 0 }}>Aucune échéance ce mois-ci.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {echeancesDuMois.map(o => {
              const d = new Date(o.date_limite.slice(0, 10) + 'T00:00:00')
              return (
                <Link key={o.id} href={`/bd/opportunites/${o.id}`} style={{
                  display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 10,
                  background: 'white', border: '1px solid var(--abed-border)', textDecoration: 'none',
                  borderLeft: `4px solid ${STATUT_COLORS[o.statut]}`,
                }}>
                  <div style={{ textAlign: 'center', flexShrink: 0, width: 38 }}>
                    <div style={{ fontSize: 18, fontWeight: 800, color: '#111827', lineHeight: 1 }}>{d.getDate()}</div>
                    <div style={{ fontSize: 10.5, color: '#6b7280', textTransform: 'uppercase' }}>{JOURS[(d.getDay() + 6) % 7]}</div>
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: '#111827', overflowWrap: 'anywhere' }}>{o.titre}</div>
                    <div style={{ fontSize: 11.5, color: '#6b7280', marginTop: 2 }}>
                      {o.bailleur ?? 'Bailleur non précisé'} · <span style={{ color: STATUT_COLORS[o.statut], fontWeight: 700 }}>{STATUT_LABELS[o.statut]}</span>
                    </div>
                  </div>
                </Link>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

const navBtnStyle: React.CSSProperties = {
  width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center',
  borderRadius: 8, border: '1px solid #e5e7eb', background: 'white', cursor: 'pointer', color: '#374151',
}
