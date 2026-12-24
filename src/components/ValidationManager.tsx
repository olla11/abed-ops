'use client'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase-client'
import Pagination, { paginate } from '@/components/Pagination'
import { calculerHonoraire, calculerHonoraireAnnuel, type BaremeHonoraireRow, type PaliersCommunication } from '@/lib/bareme'
import { periodeCourte } from '@/lib/periode-soumission'

type Soumission = {
  id: string; titre: string; status: string
  periode_mois: number | null; periode_annee: number
  facture_credit?: { heuresParMois?: number[]; numero?: string; avecPrime?: boolean } | null
  heures_declarees: number; heures_retenues: number | null; montant_caf: number | null
  fichier_timesheet_url: string | null; fichier_livrable_url: string | null
  corrige_le: string | null
  prestataire: { prenoms: string; nom: string; titre: string | null; seniorite: string | null; type_emploi: string | null } | null
}

const STATUS_LABEL_TIMESHEET: Record<string, string> = {
  valide_tech: 'Validé par vous — att. CAF', valide_caf: '✓ Validé CAF',
  rejete_tech: '✗ Rejeté par vous', corrections_tech: 'Correction demandée par vous',
  corrections_caf: 'Correction demandée (CAF)', rejete_caf: '✗ Rejeté (CAF)',
}

type RapportManager = {
  id: string; status: string
  periode_mois: number; periode_annee: number
  rapport_texte: string; fichier_rapport_url: string | null
  corrige_le: string | null
  prestataire: { prenoms: string; nom: string; type_emploi: string | null } | null
}

const STATUS_LABEL_RAPPORT: Record<string, string> = {
  valide_tech: 'Validé — attente AAF', traite_aaf: 'Traité AAF — att. CAF',
  valide_caf: 'Validé CAF — att. DE', autorise: '✓ Autorisé',
  rejete_manager: '✗ Rejeté par vous', rejete_aaf: '✗ Rejeté (AAF)',
  rejete_caf: '✗ Rejeté (CAF)', refuse_de: '✗ Refusé (DE)',
}

async function openFile(path: string) {
  const res = await fetch(`/api/storage/signed-url?bucket=timesheets&path=${encodeURIComponent(path)}`)
  const json = await res.json()
  if (json.url) window.open(json.url, '_blank')
  else alert('Impossible d\'ouvrir le fichier : ' + (json.error ?? 'erreur'))
}

// `uniquement` : n'affiche que les timesheets ou que les rapports (menu DE, où
// chacun a son propre écran). Sans valeur : les deux, comme dans « Mon espace ».
export default function ValidationManager({ uniquement }: { uniquement?: 'timesheets' | 'rapports' } = {}) {
  const voirTimesheets = uniquement !== 'rapports'
  const voirRapports = uniquement !== 'timesheets'
  const supabase = createClient()
  const [items, setItems] = useState<Soumission[]>([])
  const [itemsHistorique, setItemsHistorique] = useState<Soumission[]>([])
  const [rapports, setRapports] = useState<RapportManager[]>([])
  const [rapportsHistorique, setRapportsHistorique] = useState<RapportManager[]>([])
  const [loading, setLoading] = useState(true)
  const [pageItems, setPageItems] = useState(1)
  const [pageRapports, setPageRapports] = useState(1)
  const [expandedHist, setExpandedHist] = useState<string | null>(null)
  const [expandedHistTs, setExpandedHistTs] = useState<string | null>(null)
  const [tauxDirect, setTauxDirect] = useState(1500)
  const [tauxCredit, setTauxCredit] = useState(1500)
  const [baremes, setBaremes] = useState<BaremeHonoraireRow[]>([])
  const [paliers, setPaliers] = useState<PaliersCommunication>({
    palier1_borne_max: 100, palier1_montant: 15000, palier2_borne_max: 200, palier2_montant: 25000, palier3_montant: 35000,
  })
  const [expanded, setExpanded] = useState<string | null>(null)
  const [expandedRap, setExpandedRap] = useState<string | null>(null)
  const [heuresMap, setHeuresMap] = useState<Record<string, number | ''>>({})
  const [justifMap, setJustifMap] = useState<Record<string, string>>({})
  const [commentMap, setCommentMap] = useState<Record<string, string>>({})
  const [commentRapMap, setCommentRapMap] = useState<Record<string, string>>({})
  const [needsJustif, setNeedsJustif] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState<string | null>(null)
  // Dossier dont le superviseur modifie les heures ; sinon les heures déclarées sont retenues telles quelles.
  const [modifHeures, setModifHeures] = useState<string | null>(null)

  async function load() {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    const [{ data }, { data: itemsHist }, { data: raps }, { data: rapsHist }, tauxRes, baremesRes, paliersRes] = await Promise.all([
      supabase
        .from('soumissions')
        .select('id,titre,status,periode_mois,periode_annee,heures_declarees,heures_retenues,montant_caf,fichier_timesheet_url,fichier_livrable_url,corrige_le,facture_credit,prestataire:profiles!soumissions_prestataire_id_fkey(prenoms,nom,titre,seniorite,type_emploi)')
        .eq('manager_id', user.id)
        .eq('status', 'soumis')
        .order('created_at', { ascending: false }),
      // Déjà traités par vous — le taux/montant définitif et les documents
      // restent consultables ici même après validation technique.
      supabase
        .from('soumissions')
        .select('id,titre,status,periode_mois,periode_annee,heures_declarees,heures_retenues,montant_caf,fichier_timesheet_url,fichier_livrable_url,corrige_le,facture_credit,prestataire:profiles!soumissions_prestataire_id_fkey(prenoms,nom,titre,seniorite,type_emploi)')
        .eq('manager_id', user.id)
        .neq('status', 'soumis')
        .order('created_at', { ascending: false })
        .limit(50),
      supabase
        .from('rapports_allocations')
        .select('id,status,periode_mois,periode_annee,rapport_texte,fichier_rapport_url,corrige_le,prestataire:profiles!rapports_allocations_prestataire_id_fkey(prenoms,nom,type_emploi)')
        .eq('manager_id', user.id)
        .eq('status', 'soumis')
        .order('created_at', { ascending: false }),
      // Déjà traités par vous — le montant et le document restent
      // consultables ici même après validation technique.
      supabase
        .from('rapports_allocations')
        .select('id,status,periode_mois,periode_annee,rapport_texte,fichier_rapport_url,corrige_le,prestataire:profiles!rapports_allocations_prestataire_id_fkey(prenoms,nom,type_emploi)')
        .eq('manager_id', user.id)
        .neq('status', 'soumis')
        .order('created_at', { ascending: false })
        .limit(50),
      fetch('/api/config/taux').then(r => r.json()),
      fetch('/api/admin/baremes/honoraires').then(r => r.json()).catch(() => ({ data: [] })),
      fetch('/api/admin/baremes/paliers').then(r => r.json()).catch(() => null),
    ])
    setItems((data as any) ?? [])
    setItemsHistorique((itemsHist as any) ?? [])
    setRapports((raps as any) ?? [])
    setRapportsHistorique((rapsHist as any) ?? [])
    if (tauxRes.taux_direct) setTauxDirect(tauxRes.taux_direct)
    if (tauxRes.taux_credit) setTauxCredit(tauxRes.taux_credit)
    setBaremes((baremesRes?.data as any) ?? [])
    if (paliersRes) setPaliers(paliersRes)
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  async function valider(id: string) {
    const soum = items.find(s => s.id === id)
    const avecModif = modifHeures === id
    const h = avecModif ? heuresMap[id] : soum?.heures_declarees
    if (!h || h <= 0) { alert('Saisissez les heures retenues.'); return }
    if (avecModif && soum && +h < soum.heures_declarees && !justifMap[id]?.trim()) {
      setNeedsJustif(id); return
    }
    setSubmitting(id)
    const res = await fetch(`/api/timesheets/${id}/valider-tech`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'valider', heures_retenues: h, justification_heures: avecModif ? justifMap[id] : null }),
    })
    const json = await res.json()
    if (!res.ok) {
      if (json.requiresJustification && avecModif) { setNeedsJustif(id); setSubmitting(null); return }
      // Validation directe refusée : la feuille a été corrigée depuis l'affichage.
      alert(json.requiresJustification
        ? 'Les heures déclarées ont changé entre-temps. La liste va être actualisée : relisez avant de valider.'
        : 'Erreur : ' + json.error)
      setSubmitting(null); load(); return
    }
    setSubmitting(null); setNeedsJustif(null); setModifHeures(null); load()
  }

  async function rejeter(id: string, action: string) {
    const c = commentMap[id]?.trim()
    if (!c) { alert('Un commentaire est obligatoire.'); return }
    setSubmitting(id)
    await fetch(`/api/timesheets/${id}/valider-tech`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, commentaire_manager: c }),
    })
    setSubmitting(null); load()
  }

  async function validerRapport(id: string) {
    setSubmitting(id)
    const res = await fetch(`/api/rapports-allocations/${id}/valider`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'valider' }),
    })
    const json = await res.json()
    if (!res.ok) alert('Erreur : ' + json.error)
    setSubmitting(null); load()
  }

  async function rejeterRapport(id: string) {
    const c = commentRapMap[id]?.trim()
    if (!c) { alert('Un commentaire de rejet est obligatoire.'); return }
    setSubmitting(id)
    const res = await fetch(`/api/rapports-allocations/${id}/valider`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'rejeter', commentaire: c }),
    })
    const json = await res.json()
    if (!res.ok) alert('Erreur : ' + json.error)
    setSubmitting(null); load()
  }

  if (loading) return <p>Chargement…</p>

  return (
    <div style={{ display: 'grid', gap: 20 }}>

      {/* ── Timesheets ── */}
      {voirTimesheets && <div className="card">
        <h3 style={{ marginBottom: 4 }}>Timesheets à valider ({items.length})</h3>
        <p style={{ fontSize: 12, color: 'var(--abed-muted)', marginBottom: 16 }}>
          Vérifiez le timesheet Excel et le livrable. Le taux affiché ci-dessous est calculé selon le
          barème de rémunération (niveau de fonction + ancienneté du prestataire).
        </p>

        {items.length === 0 && (
          <p style={{ color: 'var(--abed-muted)', fontSize: 14 }}>Aucun timesheet en attente.</p>
        )}

        {paginate(items, pageItems).map(s => {
          const isOpen = expanded === s.id
          const enModif = modifHeures === s.id
          const h = enModif ? heuresMap[s.id] : s.heures_declarees
          const heuresFr = (n: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: 2 })
          const optsCalc = {
            titre: s.prestataire?.titre, seniorite: s.prestataire?.seniorite, typeEmploi: s.prestataire?.type_emploi,
            heures: h ? +h : 0, baremes, paliers, fallbackDirect: tauxDirect, fallbackCredit: tauxCredit,
          }
          const calc = s.periode_mois == null && s.facture_credit?.heuresParMois
            ? calculerHonoraireAnnuel({ ...optsCalc, heuresParMois: s.facture_credit.heuresParMois, avecPrime: s.facture_credit.avecPrime !== false })
            : calculerHonoraire(optsCalc)
          const montantEstimé = h ? calc.montant.toLocaleString('fr-FR') : '—'

          return (
            <div key={s.id} style={{ borderBottom: '1px solid var(--abed-border)', padding: '14px 0' }}>
              {s.corrige_le && (
                <div style={{
                  background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 6,
                  padding: '6px 10px', marginBottom: 8, fontSize: 12, color: '#92660b', fontWeight: 600,
                }}>
                  ⚠️ Mis à jour par {s.prestataire?.prenoms} {s.prestataire?.nom} le{' '}
                  {new Date(s.corrige_le).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  {' '}— relisez avant de traiter.
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}
                onClick={() => setExpanded(isOpen ? null : s.id)}>
                <div>
                  <strong>{s.titre}</strong>
                  <span style={{ fontSize: 12, color: 'var(--abed-muted)', marginLeft: 10 }}>
                    {s.prestataire?.prenoms} {s.prestataire?.nom}
                    {' '}— {periodeCourte(s.periode_mois, s.periode_annee)}
                    {' '}— {s.heures_declarees} h déclarées
                  </span>
                </div>
                <span style={{ fontSize: 13, color: 'var(--abed-green)' }}>{isOpen ? '▲' : '▼'}</span>
              </div>

              {isOpen && (
                <div style={{ marginTop: 16, display: 'grid', gap: 14 }}>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    {s.facture_credit && <a className="btn secondary" style={{ fontSize: 12 }} href={`/api/timesheets/${s.id}/facture`}>🧾 Facture {s.facture_credit.numero ?? ''} (PDF)</a>}
                    {s.fichier_timesheet_url && (
                      <button className="btn secondary" style={{ fontSize: 12 }}
                        onClick={() => openFile(s.fichier_timesheet_url!)}>
                        📊 Télécharger Timesheet Excel
                      </button>
                    )}
                    {s.fichier_livrable_url && (
                      <button className="btn secondary" style={{ fontSize: 12 }}
                        onClick={() => openFile(s.fichier_livrable_url!)}>
                        📄 Télécharger Livrable PDF
                      </button>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                    {!enModif && (
                      <span style={{ fontSize: 14 }}>Heures déclarées : <strong>{heuresFr(s.heures_declarees)} h</strong></span>
                    )}
                    {enModif && <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <label className="label" style={{ marginBottom: 0, whiteSpace: 'nowrap' }}>
                        Heures retenues *
                      </label>
                      <input className="input" type="number" min={0} step={0.25} autoFocus style={{ width: 110 }}
                        value={heuresMap[s.id] ?? ''}
                        onChange={e => {
                          const v = e.target.value ? +e.target.value : ''
                          setHeuresMap(m => ({ ...m, [s.id]: v }))
                          if (needsJustif === s.id) setNeedsJustif(null)
                        }} />
                      <span style={{ fontSize: 12, color: 'var(--abed-muted)' }}>sur {heuresFr(s.heures_declarees)} h déclarées</span>
                    </div>}
                    <span style={{ fontSize: 13, color: 'var(--abed-muted)' }}>
                      → <strong>{montantEstimé} XOF</strong> (× {calc.taux.toLocaleString('fr-FR')} XOF/h{calc.prime > 0 ? ` + ${calc.prime.toLocaleString('fr-FR')} XOF prime` : ''})
                    </span>
                    {calc.source === 'flat' && (
                      <span style={{ fontSize: 11, color: '#b45309' }}>
                        ⚠ Titre non classé dans le barème — taux de repli utilisé.
                      </span>
                    )}
                  </div>

                  {enModif && (needsJustif === s.id || (!!h && +h < s.heures_declarees)) && (
                    <div style={{ background: '#fef3c7', border: '1px solid #f59e0b', borderRadius: 8, padding: 12 }}>
                      <p style={{ fontSize: 13, color: '#92400e', fontWeight: 600, marginBottom: 6 }}>
                        ⚠️ Les heures retenues ({heuresMap[s.id]}) sont inférieures aux déclarées ({s.heures_declarees}).
                        Justification obligatoire :
                      </p>
                      <textarea className="input" rows={2}
                        placeholder="Expliquez l'écart…"
                        value={justifMap[s.id] ?? ''}
                        onChange={e => setJustifMap(m => ({ ...m, [s.id]: e.target.value }))} />
                    </div>
                  )}

                  <div className="field" style={{ marginBottom: 0 }}>
                    <label className="label">Commentaire (obligatoire pour rejet / correction)</label>
                    <textarea className="input" rows={2}
                      value={commentMap[s.id] ?? ''}
                      placeholder="Motif de rejet ou demande de correction…"
                      onChange={e => setCommentMap(m => ({ ...m, [s.id]: e.target.value }))} />
                  </div>

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button className="btn" style={{ background: '#166534', fontSize: 13 }}
                      disabled={submitting === s.id} onClick={() => valider(s.id)}>
                      {submitting === s.id ? '⏳ Validation…' : `✓ Valider ${enModif ? 'avec' : 'les'} ${h ? heuresFr(+h) : '…'} h`}
                    </button>
                    <button className="btn secondary" style={{ fontSize: 13 }}
                      disabled={submitting === s.id}
                      onClick={() => {
                        setNeedsJustif(null)
                        if (enModif) { setModifHeures(null); return }
                        setHeuresMap(m => ({ ...m, [s.id]: s.heures_declarees }))
                        setModifHeures(s.id)
                      }}>
                      {enModif ? 'Annuler la modification' : 'Modifier les heures'}
                    </button>
                    <button className="btn danger" style={{ fontSize: 13 }}
                      disabled={submitting === s.id} onClick={() => rejeter(s.id, 'corriger_ts')}>
                      Corriger timesheet
                    </button>
                    {s.fichier_livrable_url && (
                      <button className="btn danger" style={{ fontSize: 13 }}
                        disabled={submitting === s.id} onClick={() => rejeter(s.id, 'corriger_livrable')}>
                        Corriger livrable
                      </button>
                    )}
                    <button className="btn danger" style={{ fontSize: 13, background: '#7f1d1d' }}
                      disabled={submitting === s.id} onClick={() => rejeter(s.id, 'rejeter')}>
                      Rejeter
                    </button>
                  </div>
                </div>
              )}
            </div>
          )
        })}
        <Pagination page={pageItems} total={items.length} onChange={setPageItems} />
      </div>}

      {voirTimesheets && itemsHistorique.length > 0 && (
        <div className="card" style={{ borderLeft: '4px solid #9ca3af' }}>
          <h3 style={{ marginBottom: 4 }}>🗂 Historique — timesheets ({itemsHistorique.length})</h3>
          <p style={{ fontSize: 12, color: 'var(--abed-muted)', marginBottom: 16 }}>
            Timesheets déjà traités par vous — documents et montant restent consultables ici.
          </p>
          {itemsHistorique.map(s => {
            const isOpen = expandedHistTs === s.id
            return (
              <div key={s.id} style={{ borderBottom: '1px solid var(--abed-border)', padding: '10px 0' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}
                  onClick={() => setExpandedHistTs(isOpen ? null : s.id)}>
                  <div>
                    <strong>{s.titre}</strong>
                    <span style={{ fontSize: 12, color: 'var(--abed-muted)', marginLeft: 10 }}>
                      {s.prestataire?.prenoms} {s.prestataire?.nom} — {periodeCourte(s.periode_mois, s.periode_annee)}
                      {s.montant_caf != null && (
                        <strong style={{ color: 'var(--abed-green)', marginLeft: 8 }}>
                          {s.montant_caf.toLocaleString('fr-FR')} XOF
                        </strong>
                      )}
                    </span>
                  </div>
                  <span style={{ fontSize: 11, fontWeight: 600, color: '#6b7280' }}>
                    {STATUS_LABEL_TIMESHEET[s.status] ?? s.status}
                  </span>
                </div>
                {isOpen && (
                  <div style={{ marginTop: 10, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    {s.facture_credit && <a className="btn secondary" style={{ fontSize: 12 }} href={`/api/timesheets/${s.id}/facture`}>🧾 Facture {s.facture_credit.numero ?? ''} (PDF)</a>}
                    {s.fichier_timesheet_url && (
                      <button className="btn secondary" style={{ fontSize: 12 }}
                        onClick={() => openFile(s.fichier_timesheet_url!)}>
                        📊 Télécharger Timesheet Excel
                      </button>
                    )}
                    {s.fichier_livrable_url && (
                      <button className="btn secondary" style={{ fontSize: 12 }}
                        onClick={() => openFile(s.fichier_livrable_url!)}>
                        📄 Télécharger Livrable PDF
                      </button>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* ── Rapports mensuels ── */}
      {voirRapports && <div className="card">
        <h3 style={{ marginBottom: 4 }}>Rapports mensuels à valider ({rapports.length})</h3>
        <p style={{ fontSize: 12, color: 'var(--abed-muted)', marginBottom: 16 }}>
          Lisez le rapport et le document Word joint. Validez ou rejetez avec commentaire.
        </p>

        {rapports.length === 0 && (
          <p style={{ color: 'var(--abed-muted)', fontSize: 14 }}>Aucun rapport en attente.</p>
        )}

        {paginate(rapports, pageRapports).map(r => {
          const isOpen = expandedRap === r.id
          const p = r.prestataire
          const estSalarie = ['cdd','cdi'].includes(p?.type_emploi ?? '')
          return (
            <div key={r.id} style={{ borderBottom: '1px solid var(--abed-border)', padding: '14px 0' }}>
              {r.corrige_le && (
                <div style={{
                  background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 6,
                  padding: '6px 10px', marginBottom: 8, fontSize: 12, color: '#92660b', fontWeight: 600,
                }}>
                  ⚠️ Mis à jour par {r.prestataire?.prenoms} {r.prestataire?.nom} le{' '}
                  {new Date(r.corrige_le).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  {' '}— relisez avant de traiter.
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}
                onClick={() => setExpandedRap(isOpen ? null : r.id)}>
                <div>
                  <strong>{p?.prenoms} {p?.nom}</strong>
                  <span style={{ fontSize: 12, color: 'var(--abed-muted)', marginLeft: 10 }}>
                    {r.periode_mois}/{r.periode_annee}
                    {' '}· {estSalarie ? 'Fiche de paie' : 'Allocation'}
                  </span>
                </div>
                <span style={{ fontSize: 13, color: 'var(--abed-green)' }}>{isOpen ? '▲' : '▼'}</span>
              </div>

              {isOpen && (
                <div style={{ marginTop: 14, display: 'grid', gap: 14 }}>
                  {/* Rapport texte */}
                  <div style={{ background: '#f9fafb', borderRadius: 8, padding: '12px 14px',
                    fontSize: 13, color: '#374151', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
                    {r.rapport_texte}
                  </div>

                  {/* Document Word */}
                  {r.fichier_rapport_url && (
                    <button className="btn secondary" style={{ fontSize: 12, alignSelf: 'flex-start' }}
                      onClick={() => openFile(r.fichier_rapport_url!)}>
                      📝 Télécharger document Word
                    </button>
                  )}

                  {/* Commentaire rejet */}
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label className="label">Commentaire (obligatoire si rejet)</label>
                    <textarea className="input" rows={2}
                      value={commentRapMap[r.id] ?? ''}
                      placeholder="Motif si vous rejetez le rapport…"
                      onChange={e => setCommentRapMap(m => ({ ...m, [r.id]: e.target.value }))} />
                  </div>

                  <div style={{ display: 'flex', gap: 8 }}>
                    <button className="btn" style={{ background: '#166534', fontSize: 13 }}
                      disabled={submitting === r.id} onClick={() => validerRapport(r.id)}>
                      ✓ Valider le rapport
                    </button>
                    <button className="btn danger" style={{ fontSize: 13, background: '#7f1d1d' }}
                      disabled={submitting === r.id} onClick={() => rejeterRapport(r.id)}>
                      Rejeter
                    </button>
                  </div>
                </div>
              )}
            </div>
          )
        })}
        <Pagination page={pageRapports} total={rapports.length} onChange={setPageRapports} />
      </div>}

      {voirRapports && rapportsHistorique.length > 0 && (
        <div className="card" style={{ borderLeft: '4px solid #9ca3af' }}>
          <h3 style={{ marginBottom: 4 }}>🗂 Historique — rapports mensuels ({rapportsHistorique.length})</h3>
          <p style={{ fontSize: 12, color: 'var(--abed-muted)', marginBottom: 16 }}>
            Rapports déjà validés ou rejetés par vous — le document reste consultable ici.
          </p>
          {rapportsHistorique.map(r => {
            const isOpen = expandedHist === r.id
            const p = r.prestataire
            return (
              <div key={r.id} style={{ borderBottom: '1px solid var(--abed-border)', padding: '10px 0' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}
                  onClick={() => setExpandedHist(isOpen ? null : r.id)}>
                  <div>
                    <strong>{p?.prenoms} {p?.nom}</strong>
                    <span style={{ fontSize: 12, color: 'var(--abed-muted)', marginLeft: 10 }}>
                      {r.periode_mois}/{r.periode_annee}
                    </span>
                  </div>
                  <span style={{ fontSize: 11, fontWeight: 600, color: '#6b7280' }}>
                    {STATUS_LABEL_RAPPORT[r.status] ?? r.status}
                  </span>
                </div>
                {isOpen && (
                  <div style={{ marginTop: 10, display: 'grid', gap: 10 }}>
                    <div style={{ background: '#f9fafb', borderRadius: 8, padding: '10px 14px',
                      fontSize: 13, color: '#374151', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
                      {r.rapport_texte}
                    </div>
                    {r.fichier_rapport_url && (
                      <button className="btn secondary" style={{ fontSize: 12, alignSelf: 'flex-start' }}
                        onClick={() => openFile(r.fichier_rapport_url!)}>
                        📝 Télécharger document Word
                      </button>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
