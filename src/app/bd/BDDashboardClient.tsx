'use client'
import { useState } from 'react'
import Link from 'next/link'
import { Target, Send, Clock, CheckCircle2, XCircle, HelpCircle, Wallet, TrendingUp, Plus, CalendarDays } from 'lucide-react'
import { STATUT_LABELS, STATUT_COLORS, STATUTS_TERMINES, type OpportuniteStatut } from '@/lib/bd'

type Opportunite = {
  id: string
  titre: string
  statut: OpportuniteStatut
  bailleur: string | null
  date_identification: string
  date_soumission: string | null
  date_resultat: string | null
  date_limite: string | null
  montant_demande: number | null
  montant_obtenu: number | null
}

function fmtFcfa(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} M FCFA`
  return `${n.toLocaleString('fr-FR')} FCFA`
}

function KpiCard({ icon: Icon, label, value, color, sub }: { icon: any; label: string; value: number | string; color: string; sub?: string }) {
  return (
    <div style={{
      background: color + '0a', borderRadius: 12, padding: '14px 16px', border: `1px solid ${color}25`,
      display: 'flex', flexDirection: 'column', gap: 10,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ fontSize: 11, fontWeight: 700, color, textTransform: 'uppercase', letterSpacing: '.04em' }}>{label}</div>
        <div style={{
          width: 28, height: 28, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: color + '20', color, flexShrink: 0,
        }}>
          <Icon size={15} strokeWidth={2.3} />
        </div>
      </div>
      <div style={{ fontSize: 32, fontWeight: 800, color: '#111827', lineHeight: 1.1, overflowWrap: 'anywhere' }}>{value}</div>
      {sub && <div style={{ fontSize: 11.5, color: '#6b7280', fontWeight: 500 }}>{sub}</div>}
    </div>
  )
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ fontSize: 11.5, fontWeight: 700, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 12 }}>
      {children}
    </div>
  )
}

const MOIS_COURT = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc']
const MOIS_LONG = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']

export default function BDDashboardClient({ opportunites, peutGerer }: { opportunites: Opportunite[]; peutGerer: boolean }) {
  const anneeActuelle = new Date().getFullYear()
  const [annee, setAnnee] = useState<number | 'toutes'>(anneeActuelle)
  const [mois, setMois] = useState<number | null>(null)

  // Chaque indicateur est compté au mois de SON événement :
  //  - identifiées → date d'identification
  //  - soumises, montant demandé → date de soumission
  //  - acceptées / refusées / sans réponse, montant obtenu → date du résultat
  // (date manquante sur d'anciennes fiches : on retombe sur l'étape précédente).
  const dateSoumission = (o: Opportunite) => o.date_soumission ?? o.date_identification
  const dateResultat = (o: Opportunite) => o.date_resultat ?? dateSoumission(o)
  const AN = (d: string) => Number(d.slice(0, 4))
  const MO = (d: string) => Number(d.slice(5, 7))
  const dansAnnee = (d: string | null) => !!d && (annee === 'toutes' || AN(d) === annee)
  const dansPeriode = (d: string | null) => dansAnnee(d) && (mois === null || MO(d!) === mois)

  const estSoumise = (o: Opportunite) => ['soumis', ...STATUTS_TERMINES].includes(o.statut)
  const estResultat = (o: Opportunite) => o.statut === 'accepte' || o.statut === 'refuse' || o.statut === 'sans_reponse'

  const anneesDisponibles = Array.from(new Set([anneeActuelle, ...opportunites.flatMap(o => [
    o.date_identification, estSoumise(o) ? dateSoumission(o) : null, estResultat(o) ? dateResultat(o) : null,
  ].filter(Boolean).map(d => AN(d as string)))])).sort((a, b) => b - a)

  const identifiees = opportunites.filter(o => dansPeriode(o.date_identification))
  const soumises = opportunites.filter(o => estSoumise(o) && dansPeriode(dateSoumission(o)))
  const resultats = opportunites.filter(o => estResultat(o) && dansPeriode(dateResultat(o)))

  // Activité de chaque mois (pastilles de la barre des mois).
  const activiteMois = Array.from({ length: 12 }, (_, m) => {
    const dansMois = (d: string | null) => dansAnnee(d) && MO(d!) === m + 1
    return {
      identifiees: opportunites.filter(o => dansMois(o.date_identification)).length,
      soumises: opportunites.filter(o => estSoumise(o) && dansMois(dateSoumission(o))).length,
      resultats: opportunites.filter(o => estResultat(o) && dansMois(dateResultat(o))).length,
    }
  })
  const libellePeriode = annee === 'toutes'
    ? (mois === null ? 'toutes années' : `${MOIS_LONG[mois - 1]}, toutes années`)
    : (mois === null ? `année ${annee}` : `${MOIS_LONG[mois - 1]} ${annee}`)
  // « des soumises en avril » / « en 2026 » : les taux portent sur les
  // soumissions de la période, même si la réponse est arrivée plus tard.
  const enPeriode = mois !== null ? ` en ${MOIS_LONG[mois - 1]}` : annee === 'toutes' ? '' : ` en ${annee}`
  const moisCourant = annee === anneeActuelle ? new Date().getMonth() + 1 : null
  const aujourdhui = new Date(); aujourdhui.setHours(0, 0, 0, 0)

  const nbIdentifiees = identifiees.length
  const nbSoumises = soumises.length
  const nbAccepte = resultats.filter(o => o.statut === 'accepte').length
  const nbRefuse = resultats.filter(o => o.statut === 'refuse').length
  const nbSansReponse = resultats.filter(o => o.statut === 'sans_reponse').length
  // Soumises sur la période et toujours sans réponse à ce jour.
  const nbEnAttente = soumises.filter(o => o.statut === 'soumis').length
  const tauxSoumission = nbIdentifiees > 0 ? Math.min(100, Math.round((soumises.filter(o => dansPeriode(o.date_identification)).length / nbIdentifiees) * 100)) : 0
  // Taux sur les soumises de la période (y compris celles encore en attente) :
  // parmi elles, combien ont été acceptées / refusées — quel que soit le mois
  // où la réponse est arrivée. Toujours entre 0 et 100 %.
  const pctSoumises = (statut: OpportuniteStatut) => nbSoumises > 0 ? Math.round((soumises.filter(o => o.statut === statut).length / nbSoumises) * 100) : 0
  const tauxSucces = pctSoumises('accepte')
  const tauxEchec = pctSoumises('refuse')

  const montantDemande = soumises.reduce((s, o) => s + (Number(o.montant_demande) || 0), 0)
  const montantObtenu = resultats.filter(o => o.statut === 'accepte').reduce((s, o) => s + (Number(o.montant_obtenu) || 0), 0)
  const obtenuDesSoumises = soumises.filter(o => o.statut === 'accepte').reduce((s, o) => s + (Number(o.montant_obtenu) || 0), 0)
  const tauxConversionValeur = montantDemande > 0 ? Math.round((obtenuDesSoumises / montantDemande) * 100) : 0

  // Statut actuel des opportunités identifiées sur la période.
  const opportunitesAnnee = identifiees
  const repartition = (Object.keys(STATUT_LABELS) as OpportuniteStatut[])
    .map(statut => ({ statut, name: STATUT_LABELS[statut], value: opportunitesAnnee.filter(o => o.statut === statut).length }))
    .filter(r => r.value > 0)
    .sort((a, b) => b.value - a.value)
  const repartitionMax = Math.max(1, ...repartition.map(r => r.value))

  // "À surveiller" ne retient que les échéances encore à venir (0 à 15
  // jours) — le passé (délai dépassé sans soumission) est déjà signalé
  // comme sa propre catégorie dans le registre des opportunités.
  // Échéances à venir : indépendantes de la période choisie.
  const aSurveiller = opportunites
    .filter(o => o.date_limite && (o.statut === 'identifie' || o.statut === 'en_preparation'))
    .map(o => ({ ...o, jours: Math.round((new Date(o.date_limite as string).setHours(0, 0, 0, 0) - aujourdhui.getTime()) / 86400000) }))
    .filter(o => o.jours >= 0 && o.jours <= 15)
    .sort((a, b) => a.jours - b.jours)
    .slice(0, 10)

  return (
    <div>
      {/* Téléphone : les deux encadrés du bas (répartition / à surveiller)
          passent l'un sous l'autre — côte à côte, leur largeur minimale
          (2 × 280 px) dépassait l'écran. */}
      <style>{`
        .bd-mois-aide { font-size: 12px; color: #9ca3af; margin: -18px 0 24px; line-height: 1.5; }
        .bd-mois-aide b { font-weight: 600; color: #6b7280; }
        .bd-mois { display: flex; align-items: center; gap: 4px; padding: 5px; margin: -6px 0 26px; background: white; border: 1px solid #e5e7eb; border-radius: 12px; overflow-x: auto; scrollbar-width: none; }
        .bd-mois::-webkit-scrollbar { display: none; }
        .bd-mois-btn { position: relative; flex: 1 0 auto; display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 8px 10px; border: none; border-radius: 8px; background: transparent; cursor: pointer; font-size: 12.5px; font-weight: 600; color: #374151; white-space: nowrap; font-family: inherit; transition: background .12s, color .12s; }
        .bd-mois-btn:hover { background: #f3f4f6; }
        .bd-mois-btn.vide { color: #9ca3af; }
        .bd-mois-btn.futur { color: #c4c8ce; }
        .bd-mois-btn.actif { background: var(--abed-green); color: white; box-shadow: 0 1px 3px rgba(0,0,0,.12); }
        .bd-mois-tout { flex: 0 0 auto; padding: 8px 14px; }
        .bd-mois-nb { font-size: 10.5px; font-weight: 700; padding: 1px 6px; border-radius: 10px; background: #eef2f7; color: #475569; }
        .bd-mois-btn.actif .bd-mois-nb { background: rgba(255,255,255,.25); color: white; }
        .bd-mois-point { position: absolute; bottom: 3px; left: 50%; width: 4px; height: 4px; margin-left: -2px; border-radius: 50%; background: var(--abed-green); }
        .bd-mois-sep { flex: 0 0 1px; align-self: stretch; margin: 4px 4px; background: #e5e7eb; }
        @media (max-width: 768px) {
          .bd-deux-col { grid-template-columns: minmax(0, 1fr) !important; }
          .bd-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; }
        }
      `}</style>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 28, flexWrap: 'wrap', gap: 16 }}>
        <div>
          <h2 style={{ color: '#111827', margin: '0 0 4px', fontSize: 22, fontWeight: 800 }}>Tableau de bord BD</h2>
          <p style={{ fontSize: 13.5, color: '#6b7280', margin: 0 }}>
            Pipeline de financement — {libellePeriode}
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <select
            value={annee}
            onChange={e => setAnnee(e.target.value === 'toutes' ? 'toutes' : Number(e.target.value))}
            style={{
              padding: '8px 14px', borderRadius: 20, fontSize: 12.5, fontWeight: 700, color: '#374151',
              border: '1px solid #e5e7eb', background: 'white', cursor: 'pointer',
            }}
          >
            <option value="toutes">Toutes les années</option>
            {anneesDisponibles.map(a => <option key={a} value={a}>{a}</option>)}
          </select>
          {peutGerer && (
            <Link href="/bd/opportunites/nouveau" className="btn" style={{ fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Plus size={15} /> Nouvelle opportunité
            </Link>
          )}
        </div>
      </div>

      {/* ── Filtre par mois ── */}
      <div className="bd-mois" role="tablist" aria-label="Filtrer par mois">
        <button type="button" role="tab" aria-selected={mois === null} className={`bd-mois-btn bd-mois-tout${mois === null ? ' actif' : ''}`} onClick={() => setMois(null)}>
          {annee === 'toutes' ? 'Tous les mois' : `Toute l'année`}
        </button>
        <span className="bd-mois-sep" aria-hidden="true" />
        {MOIS_COURT.map((m, i) => {
          const act = activiteMois[i]
          const n = act.identifiees + act.soumises + act.resultats
          const actif = mois === i + 1
          const futur = moisCourant !== null && i + 1 > moisCourant
          return (
            <button key={m} type="button" role="tab" aria-selected={actif} title={`${MOIS_LONG[i]} : ${act.identifiees} identifiée(s), ${act.soumises} soumise(s), ${act.resultats} résultat(s)`}
              className={`bd-mois-btn${actif ? ' actif' : ''}${n === 0 ? ' vide' : ''}${futur ? ' futur' : ''}`}
              onClick={() => setMois(actif ? null : i + 1)}>
              {m}
              {n > 0 && <span className="bd-mois-nb">{n}</span>}
              {moisCourant === i + 1 && !actif && <span className="bd-mois-point" aria-hidden="true" />}
            </button>
          )
        })}
      </div>
      <p className="bd-mois-aide">
        Chaque chiffre est compté au mois de son événement : <b>identifiées</b> à la date d’identification, <b>soumises</b> et montant demandé à la date de soumission, <b>résultats</b> et montant obtenu à la date du résultat.
      </p>
      {mois !== null && nbIdentifiees + nbSoumises + resultats.length === 0 && (
        <p style={{ fontSize: 13, color: '#6b7280', margin: '-14px 0 22px' }}>Aucune identification, soumission ni réponse en {MOIS_LONG[mois - 1]}{annee === 'toutes' ? '' : ` ${annee}`}.</p>
      )}

      <SectionLabel>Pipeline</SectionLabel>
      <div className="bd-kpis" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 14, marginBottom: 26 }}>
        <KpiCard icon={Target} label="Identifiées" value={nbIdentifiees} color="#475569" />
        <KpiCard icon={Send} label="Soumises" value={nbSoumises} color="#1e40af" sub={mois === null ? `${tauxSoumission}% des identifiées` : undefined} />
        <KpiCard icon={Clock} label="En attente de réponse" value={nbEnAttente} color="#b45309" />
      </div>

      <SectionLabel>Résultats</SectionLabel>
      <div className="bd-kpis" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 14, marginBottom: 26 }}>
        <KpiCard icon={CheckCircle2} label="Acceptées" value={nbAccepte} color="#166534" sub={nbSoumises > 0 ? `Taux de succès : ${tauxSucces}% des soumises${enPeriode}` : undefined} />
        <KpiCard icon={XCircle} label="Refusées" value={nbRefuse} color="#991b1b" sub={nbSoumises > 0 ? `Taux d'échec : ${tauxEchec}% des soumises${enPeriode}` : undefined} />
        <KpiCard icon={HelpCircle} label="Sans réponse" value={nbSansReponse} color="#78716c" sub={nbSoumises > 0 ? `${pctSoumises('sans_reponse')}% des soumises${enPeriode}` : undefined} />
      </div>

      <SectionLabel>Finance</SectionLabel>
      <div className="bd-kpis" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 14, marginBottom: 28 }}>
        <KpiCard icon={Wallet} label="Montant total demandé" value={fmtFcfa(montantDemande)} color="#6d28d9" />
        <KpiCard icon={TrendingUp} label="Montant total obtenu" value={fmtFcfa(montantObtenu)} color="#0f766e" sub={montantDemande > 0 ? `${tauxConversionValeur}% du montant demandé` : undefined} />
      </div>

      <div className="bd-deux-col" style={{ display: 'grid', gridTemplateColumns: 'minmax(280px, 1fr) minmax(280px, 1.3fr)', gap: 16 }}>
        <div style={{ background: 'white', borderRadius: 14, padding: 22, border: '1px solid #eef0f2', boxShadow: '0 1px 2px rgba(16,24,40,.04)', display: 'flex', flexDirection: 'column' }}>
          <h3 style={{ margin: '0 0 18px', fontSize: 14, fontWeight: 700, color: '#111827' }}>Répartition par statut <span style={{ fontWeight: 500, color: '#9ca3af', fontSize: 12 }}>· opportunités identifiées sur la période</span></h3>
          {repartition.length === 0 ? (
            <p style={{ fontSize: 13, color: '#9ca3af' }}>Aucune opportunité identifiée sur la période.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18, flex: 1, justifyContent: 'space-evenly' }}>
              {repartition.map(r => {
                const pct = Math.round((r.value / repartitionMax) * 100)
                const partTotale = Math.round((r.value / opportunitesAnnee.length) * 100)
                return (
                  <div key={r.statut}>
                    <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 6 }}>
                      <span style={{ fontSize: 13, fontWeight: 600, color: '#374151' }}>{r.name}</span>
                      <span style={{ fontSize: 13 }}>
                        <span style={{ fontWeight: 800, color: '#111827' }}>{r.value}</span>
                        <span style={{ color: '#9ca3af', marginLeft: 5 }}>({partTotale}%)</span>
                      </span>
                    </div>
                    <div style={{ height: 10, borderRadius: 6, background: '#f3f4f6', overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${pct}%`, borderRadius: 6, background: STATUT_COLORS[r.statut] }} />
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        <div style={{ background: 'white', borderRadius: 14, padding: 22, border: '1px solid #eef0f2', boxShadow: '0 1px 2px rgba(16,24,40,.04)', minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
            <CalendarDays size={16} color="#b45309" />
            <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: '#111827' }}>À surveiller (15 prochains jours)</h3>
          </div>
          {aSurveiller.length === 0 ? (
            <p style={{ fontSize: 13, color: '#9ca3af' }}>Rien à surveiller pour l&apos;instant.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 380, overflowY: 'auto', paddingRight: 2 }}>
              {aSurveiller.map(o => (
                <Link key={o.id} href={`/bd/opportunites/${o.id}`} style={{
                  display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10,
                  padding: '10px 12px', borderRadius: 8, border: '1px solid #f3f4f6', textDecoration: 'none',
                  background: '#fafafa',
                }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: '#111827', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{o.titre}</div>
                    <div style={{ fontSize: 11.5, color: '#9ca3af', marginTop: 1 }}>{o.bailleur ?? 'Bailleur non précisé'}</div>
                  </div>
                  <span style={{
                    fontSize: 11, fontWeight: 700, flexShrink: 0, padding: '3px 9px', borderRadius: 20,
                    color: o.jours === 0 ? '#b45309' : '#1e40af',
                    background: o.jours === 0 ? '#fef3c7' : '#dbeafe',
                  }}>
                    {o.jours === 0 ? "Aujourd'hui" : `Dans ${o.jours}j`}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 10, marginTop: 24, flexWrap: 'wrap' }}>
        <Link href="/bd/opportunites" className="btn secondary">Voir les opportunités</Link>
        <Link href="/bd/calendrier" className="btn secondary">Voir le calendrier</Link>
      </div>
    </div>
  )
}
