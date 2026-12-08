'use client'
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { CalendarDays, CalendarRange, List, Download, ChevronDown, ChevronRight } from 'lucide-react'
import { fmtDuree, libellePlanning, nomJour, type LigneJour, type PointMensuel, type JourPersonne } from '@/lib/badge-rapport'

type Onglet = 'jour' | 'mois' | 'tous'

const STATUTS: Record<JourPersonne['statut'], { label: string; color: string; bg: string }> = {
  present:    { label: 'Au bureau',       color: '#166534', bg: '#dcfce7' },
  parti:      { label: 'Journée faite',   color: '#1e40af', bg: '#dbeafe' },
  pas_encore: { label: 'Pas encore badgé', color: '#92400e', bg: '#fef3c7' },
  absent:     { label: 'Absent',          color: '#991b1b', bg: '#fee2e2' },
  conge:      { label: 'En congé',        color: '#6d28d9', bg: '#ede9fe' },
  repos:      { label: 'Non prévu',       color: '#6b7280', bg: '#f3f4f6' },
  a_venir:    { label: '—',               color: '#9ca3af', bg: 'transparent' },
}

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']

function Pastille({ statut }: { statut: JourPersonne['statut'] }) {
  const s = STATUTS[statut]
  return <span style={{ fontSize: 11.5, padding: '3px 9px', borderRadius: 20, background: s.bg, color: s.color, fontWeight: 700, whiteSpace: 'nowrap' }}>{s.label}</span>
}

function Heure({ h, alerte }: { h: string | null; alerte?: boolean }) {
  if (!h) return <span style={{ color: '#d1d5db' }}>—</span>
  return <span style={{ fontWeight: 600, color: alerte ? '#b45309' : '#111827' }}>{h}{alerte ? ' ⚠' : ''}</span>
}

function Chiffre({ label, valeur, couleur }: { label: string; valeur: string | number; couleur: string }) {
  return (
    <div style={{ background: 'white', border: `1px solid ${couleur}33`, borderRadius: 12, padding: '12px 14px', minWidth: 0 }}>
      <div style={{ fontSize: 22, fontWeight: 800, color: couleur, lineHeight: 1.1 }}>{valeur}</div>
      <div style={{ fontSize: 11.5, color: '#6b7280', marginTop: 3 }}>{label}</div>
    </div>
  )
}

export default function BadgeSuiviClient({ onglet, aujourdhui, mois, suiviJour, suiviMois }: {
  onglet: Onglet
  aujourdhui: string
  mois: string
  suiviJour: LigneJour[] | null
  suiviMois: PointMensuel[] | null
}) {
  const onglets: { cle: Onglet; label: string; Icon: typeof List; href: string }[] = [
    { cle: 'jour', label: "Aujourd'hui", Icon: CalendarDays, href: '/badge/historique' },
    { cle: 'mois', label: 'Point mensuel', Icon: CalendarRange, href: `/badge/historique?onglet=mois&mois=${mois}` },
    { cle: 'tous', label: 'Tous les pointages', Icon: List, href: '/badge/historique?onglet=tous' },
  ]

  return (
    <div>
      <style>{`
        @media (max-width: 768px) {
          .badge-chiffres { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; }
        }
      `}</style>
      <div style={{ display: 'flex', gap: 4, background: '#f3f4f6', borderRadius: 10, padding: 4, marginBottom: 20, width: 'fit-content', maxWidth: '100%', overflowX: 'auto' }}>
        {onglets.map(o => {
          const actif = o.cle === onglet
          return (
            <Link key={o.cle} href={o.href} style={{
              display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 8, whiteSpace: 'nowrap',
              fontSize: 13, fontWeight: actif ? 700 : 500, textDecoration: 'none',
              background: actif ? 'var(--abed-green)' : 'transparent', color: actif ? 'white' : '#374151',
            }}>
              <o.Icon size={15} /> {o.label}
            </Link>
          )
        })}
      </div>

      {onglet === 'jour' && suiviJour && <VueJour lignes={suiviJour} aujourdhui={aujourdhui} />}
      {onglet === 'mois' && suiviMois && <VueMois points={suiviMois} mois={mois} aujourdhui={aujourdhui} />}
    </div>
  )
}

// ─────────────────────────── Aujourd'hui ───────────────────────────
function VueJour({ lignes, aujourdhui }: { lignes: LigneJour[]; aujourdhui: string }) {
  const ordre: JourPersonne['statut'][] = ['present', 'pas_encore', 'absent', 'parti', 'conge', 'repos', 'a_venir']
  const triees = [...lignes].sort((a, b) => ordre.indexOf(a.jour.statut) - ordre.indexOf(b.jour.statut))
  const compte = (s: JourPersonne['statut']) => lignes.filter(l => l.jour.statut === s).length
  const [a, m, j] = aujourdhui.split('-').map(Number)

  if (lignes.length === 0) {
    return <div className="card"><p style={{ fontSize: 13, color: 'var(--abed-muted)', margin: 0 }}>Aucune personne avec le badgeage activé. Activez-le dans « Configuration badgeage ».</p></div>
  }

  return (
    <div>
      <p style={{ fontSize: 14, fontWeight: 700, color: '#111827', margin: '0 0 12px' }}>
        {nomJour(aujourdhui)} {j} {MOIS[m - 1]} {a}
      </p>
      <div className="badge-chiffres" style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 10, marginBottom: 18 }}>
        <Chiffre label="Au bureau" valeur={compte('present')} couleur="#166534" />
        <Chiffre label="Journée faite" valeur={compte('parti')} couleur="#1e40af" />
        <Chiffre label="Pas encore badgé" valeur={compte('pas_encore')} couleur="#92400e" />
        <Chiffre label="En congé" valeur={compte('conge')} couleur="#6d28d9" />
        <Chiffre label="Non prévu aujourd'hui" valeur={compte('repos')} couleur="#6b7280" />
      </div>
      <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--abed-border)' }}>
              <th style={{ padding: '10px 14px' }}>Agent</th>
              <th style={{ padding: '10px 14px' }}>Statut</th>
              <th style={{ padding: '10px 14px' }}>Entrée</th>
              <th style={{ padding: '10px 14px' }}>Sortie</th>
              <th style={{ padding: '10px 14px' }}>Temps au bureau</th>
              <th style={{ padding: '10px 14px' }}>Justification</th>
            </tr>
          </thead>
          <tbody>
            {triees.map(({ personne: p, jour }) => (
              <tr key={p.id} style={{ borderBottom: '1px solid #f3f4f6' }}>
                <td data-label="Agent" style={{ padding: '10px 14px', whiteSpace: 'normal' }}>
                  <div style={{ fontWeight: 600 }}>{p.prenoms} {p.nom}</div>
                  <div style={{ fontSize: 11.5, color: '#9ca3af', fontWeight: 400 }}>Jours de badge : {libellePlanning(p)}</div>
                </td>
                <td data-label="Statut" style={{ padding: '10px 14px' }}><Pastille statut={jour.statut} /></td>
                <td data-label="Entrée" style={{ padding: '10px 14px' }}><Heure h={jour.entree} alerte={jour.retard} /></td>
                <td data-label="Sortie" style={{ padding: '10px 14px' }}><Heure h={jour.sortie} alerte={jour.departAnticipe} /></td>
                <td data-label="Temps au bureau" style={{ padding: '10px 14px' }}>{jour.minutes != null ? fmtDuree(jour.minutes) : '—'}</td>
                <td data-label="Justification" style={{ padding: '10px 14px', whiteSpace: 'normal', color: '#4b5563' }}>{jour.justification ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p style={{ fontSize: 11.5, color: '#9ca3af', marginTop: 8 }}>⚠ entrée après 9 h 00 ou sortie avant 17 h 00.</p>
    </div>
  )
}

// ─────────────────────────── Point mensuel ───────────────────────────
function VueMois({ points, mois, aujourdhui }: { points: PointMensuel[]; mois: string; aujourdhui: string }) {
  const router = useRouter()
  const [ouvert, setOuvert] = useState<string | null>(null)
  const [a, m] = mois.split('-').map(Number)
  const moisCourant = aujourdhui.slice(0, 7)
  const options: string[] = []
  for (let i = 0; i < 12; i++) {
    const d = new Date(Date.UTC(Number(moisCourant.slice(0, 4)), Number(moisCourant.slice(5, 7)) - 1 - i, 1))
    options.push(d.toISOString().slice(0, 7))
  }
  const totalMinutes = points.reduce((s, p) => s + p.minutesTotales, 0)
  const totalAbsences = points.reduce((s, p) => s + p.absences, 0)
  const totalRetards = points.reduce((s, p) => s + p.retards, 0)
  const tauxMoyen = points.length ? Math.round(points.reduce((s, p) => s + p.tauxPresence, 0) / points.length) : 0

  function exporterCsv() {
    const lignes = [
      ['Agent', 'Jours de badge', 'Jours prévus', 'Jours présents', 'Absences', 'Jours de congé', 'Retards', 'Départs anticipés', 'Sorties non badgées', 'Heures au bureau', 'Moyenne par jour', 'Taux de présence (%)'],
      ...points.map(p => [
        `${p.personne.prenoms} ${p.personne.nom}`, libellePlanning(p.personne), p.joursAttendus, p.joursPresents, p.absences, p.joursConge,
        p.retards, p.departsAnticipes, p.sortiesManquantes, fmtDuree(p.minutesTotales),
        p.joursComplets ? fmtDuree(Math.round(p.minutesTotales / p.joursComplets)) : '—', p.tauxPresence,
      ]),
    ]
    const csv = '﻿' + lignes.map(l => l.map(v => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const lien = document.createElement('a')
    lien.href = url; lien.download = `point-badgeage-${mois}.csv`; lien.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
        <select value={mois} onChange={e => router.push(`/badge/historique?onglet=mois&mois=${e.target.value}`)}
          style={{ padding: '8px 14px', borderRadius: 20, fontSize: 13, fontWeight: 700, border: '1px solid #e5e7eb', background: 'white', cursor: 'pointer' }}>
          {options.map(o => <option key={o} value={o}>{MOIS[Number(o.slice(5, 7)) - 1]} {o.slice(0, 4)}</option>)}
        </select>
        <span style={{ fontSize: 12.5, color: '#6b7280' }}>
          {mois === moisCourant ? `Du 1er au ${Number(aujourdhui.slice(8, 10))} ${MOIS[m - 1]} (mois en cours)` : `Mois complet de ${MOIS[m - 1]} ${a}`}
        </span>
        <div style={{ flex: 1 }} />
        {points.length > 0 && (
          <button onClick={exporterCsv} className="btn secondary" style={{ fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Download size={14} /> Exporter (Excel)
          </button>
        )}
      </div>

      {points.length === 0 ? (
        <div className="card"><p style={{ fontSize: 13, color: 'var(--abed-muted)', margin: 0 }}>Aucune personne avec le badgeage activé.</p></div>
      ) : (
        <>
          <div className="badge-chiffres" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 10, marginBottom: 18 }}>
            <Chiffre label="Personnes suivies" valeur={points.length} couleur="#374151" />
            <Chiffre label="Taux de présence moyen" valeur={`${tauxMoyen} %`} couleur="#166534" />
            <Chiffre label="Heures au bureau (total)" valeur={fmtDuree(totalMinutes)} couleur="#1e40af" />
            <Chiffre label="Absences · retards" valeur={`${totalAbsences} · ${totalRetards}`} couleur="#991b1b" />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {points.map(p => {
              const estOuvert = ouvert === p.personne.id
              return (
                <div key={p.personne.id} className="card" style={{ padding: 0, overflow: 'hidden' }}>
                  <button onClick={() => setOuvert(estOuvert ? null : p.personne.id)}
                    style={{ width: '100%', background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left', padding: '14px 16px', fontFamily: 'inherit' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      {estOuvert ? <ChevronDown size={16} color="#6b7280" /> : <ChevronRight size={16} color="#6b7280" />}
                      <div style={{ flex: '1 1 180px', minWidth: 0 }}>
                        <div style={{ fontSize: 14, fontWeight: 700, color: '#111827' }}>{p.personne.prenoms} {p.personne.nom}</div>
                        <div style={{ fontSize: 11.5, color: '#9ca3af' }}>Jours de badge : {libellePlanning(p.personne)}{p.personne.fonction ? ` · ${p.personne.fonction}` : ''}</div>
                      </div>
                      <span style={{ fontSize: 13, fontWeight: 800, color: p.tauxPresence >= 90 ? '#166534' : p.tauxPresence >= 70 ? '#b45309' : '#991b1b' }}>
                        {p.tauxPresence} % de présence
                      </span>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(118px, 1fr))', gap: 8, marginTop: 12 }}>
                      <Mini label="Jours présents" valeur={`${p.presentsSurAttendus} / ${p.joursAttendus}`} />
                      <Mini label="Heures au bureau" valeur={fmtDuree(p.minutesTotales)} />
                      <Mini label="Moyenne / jour" valeur={p.joursComplets ? fmtDuree(Math.round(p.minutesTotales / p.joursComplets)) : '—'} />
                      <Mini label="Absences" valeur={p.absences} alerte={p.absences > 0} />
                      <Mini label="Retards" valeur={p.retards} alerte={p.retards > 0} />
                      <Mini label="Départs anticipés" valeur={p.departsAnticipes} alerte={p.departsAnticipes > 0} />
                      <Mini label="Sorties non badgées" valeur={p.sortiesManquantes} alerte={p.sortiesManquantes > 0} />
                      <Mini label="Jours de congé" valeur={p.joursConge} />
                    </div>
                  </button>
                  {estOuvert && <DetailJours jours={p.jours} />}
                </div>
              )
            })}
          </div>
          <p style={{ fontSize: 11.5, color: '#9ca3af', marginTop: 10 }}>
            Jours prévus = jours de badge de la personne écoulés dans le mois, hors congés approuvés. Les heures ne comptent que les jours où l&apos;entrée et la sortie sont badgées.
          </p>
        </>
      )}
    </div>
  )
}

function Mini({ label, valeur, alerte }: { label: string; valeur: string | number; alerte?: boolean }) {
  return (
    <div style={{ background: alerte ? '#fef2f2' : '#f9fafb', borderRadius: 8, padding: '8px 10px' }}>
      <div style={{ fontSize: 15, fontWeight: 800, color: alerte ? '#991b1b' : '#111827' }}>{valeur}</div>
      <div style={{ fontSize: 11, color: '#6b7280' }}>{label}</div>
    </div>
  )
}

function DetailJours({ jours }: { jours: JourPersonne[] }) {
  const affiches = jours.filter(j => j.statut !== 'repos' || j.entree).slice().reverse()
  return (
    <div style={{ borderTop: '1px solid #f3f4f6', overflowX: 'auto' }}>
      <table className="no-mobile-cards" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5, minWidth: 520 }}>
        <thead>
          <tr style={{ textAlign: 'left', background: '#f9fafb' }}>
            <th style={{ padding: '8px 14px' }}>Jour</th>
            <th style={{ padding: '8px 14px' }}>Statut</th>
            <th style={{ padding: '8px 14px' }}>Entrée</th>
            <th style={{ padding: '8px 14px' }}>Sortie</th>
            <th style={{ padding: '8px 14px' }}>Durée</th>
            <th style={{ padding: '8px 14px' }}>Justification</th>
          </tr>
        </thead>
        <tbody>
          {affiches.map(j => (
            <tr key={j.date} style={{ borderTop: '1px solid #f3f4f6' }}>
              <td style={{ padding: '7px 14px', whiteSpace: 'nowrap' }}>{nomJour(j.date)} {j.date.slice(8, 10)}/{j.date.slice(5, 7)}</td>
              <td style={{ padding: '7px 14px' }}><Pastille statut={j.statut} /></td>
              <td style={{ padding: '7px 14px' }}><Heure h={j.entree} alerte={j.retard} /></td>
              <td style={{ padding: '7px 14px' }}><Heure h={j.sortie} alerte={j.departAnticipe} /></td>
              <td style={{ padding: '7px 14px' }}>{j.minutes != null ? fmtDuree(j.minutes) : '—'}</td>
              <td style={{ padding: '7px 14px', whiteSpace: 'normal', color: '#4b5563' }}>{j.justification ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
