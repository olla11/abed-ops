'use client'
import { useState, useRef, useEffect, Fragment } from 'react'
import { createClient } from '@/lib/supabase-client'
import DemandePaiementForm from './DemandePaiementForm'
import { periodeCourte } from '@/lib/periode-soumission'
import { lireFeuilleTemps, type LectureFeuilleTemps } from '@/lib/feuille-temps-annuelle'

type Soumission = {
  id: string; titre: string; status: string
  periode_mois: number | null; periode_annee: number
  heures_declarees: number; heures_retenues: number | null; montant_caf: number | null
  commentaire_manager: string | null; commentaire_caf: string | null
  fichier_timesheet_url: string | null; fichier_livrable_url: string | null; fichier_facture_url: string | null
  facture_credit?: { numero?: string; total?: number } | null
}

const STATUS_LABEL: Record<string, { label: string; color: string }> = {
  soumis:              { label: 'En attente manager',           color: '#92660b' },
  valide_tech:         { label: '✓ Validé — demande de paiement requise', color: '#1e40af' },
  demande_soumise:     { label: 'Demande de paiement soumise',  color: '#6d28d9' },
  valide_caf:          { label: 'Validé CAF — attente DE',      color: '#0f766e' },
  autorise_de:         { label: '✓ Autorisé — paiement en cours', color: '#166534' },
  corrections_tech:    { label: '⚠ Corrections demandées',      color: '#9a3412' },
  corrections_caf:     { label: '⚠ Corrections CAF',            color: '#9a3412' },
  rejete_tech:         { label: '✗ Rejeté (manager)',            color: '#991b1b' },
  rejete_caf:          { label: '✗ Rejeté (CAF)',                color: '#991b1b' },
  refuse_de:           { label: '✗ Refusé (DE)',                 color: '#991b1b' },
}

const CORRECTABLE = ['corrections_tech', 'corrections_caf', 'rejete_tech', 'rejete_caf']
// Encore modifiable/supprimable en place (sans repasser par la case départ)
// tant que la CAF n'a pas fixé le montant.
const MODIFIABLE = ['soumis', 'valide_tech']

async function uploadFile(file: File, slot: string): Promise<string> {
  const fd = new FormData()
  fd.append('file', file)
  fd.append('slot', slot)
  const res = await fetch('/api/timesheets/upload', { method: 'POST', body: fd })
  const json = await res.json()
  if (!res.ok) throw new Error(json.error ?? 'upload échoué')
  return json.path as string
}

async function openSignedFile(path: string) {
  const res = await fetch(`/api/storage/signed-url?bucket=timesheets&path=${encodeURIComponent(path)}`)
  const json = await res.json()
  if (json.url) window.open(json.url, '_blank')
  else alert('Impossible d\'ouvrir le fichier : ' + (json.error ?? 'erreur inconnue'))
}

export default function SoumissionForm({ managerId, typeEmploi }: { managerId: string; typeEmploi?: string | null }) {
  const supabase = createClient()
  const estCredit = typeEmploi === 'prestataire_credit'
  const estDirect = typeEmploi === 'prestataire_direct'

  const [titre, setTitre] = useState('')
  const [mois, setMois] = useState(new Date().getMonth() + 1)
  // Crédit : feuille de temps annuelle. En janvier, on propose l'année écoulée.
  const [annee, setAnnee] = useState(estCredit && new Date().getMonth() === 0 ? new Date().getFullYear() - 1 : new Date().getFullYear())
  const [heures, setHeures] = useState<number | ''>('')
  const [fileTS, setFileTS] = useState<File | null>(null)
  const [fileLiv, setFileLiv] = useState<File | null>(null)
  const [fileFac, setFileFac] = useState<File | null>(null)
  // Crédit : lecture de la feuille de temps dans le navigateur (aperçu) —
  // le serveur refait la même lecture et génère la facture à l'envoi.
  const [lecture, setLecture] = useState<LectureFeuilleTemps | null>(null)
  const [avecPrime, setAvecPrime] = useState(true)
  const [factureCreee, setFactureCreee] = useState<{ id: string; numero: string; total: number } | null>(null)
  const [msg, setMsg] = useState('')
  const [loading, setLoading] = useState(false)
  const [history, setHistory] = useState<Soumission[]>([])
  const [resubmitting, setResubmitting] = useState<string | null>(null)
  const [reFiles, setReFiles] = useState<Record<string, { ts?: File; liv?: File; fac?: File }>>({})
  const [correcting, setCorrecting] = useState<string | null>(null)
  const [corrFiles, setCorrFiles] = useState<Record<string, { ts?: File; liv?: File; fac?: File }>>({})
  const [corrPeriode, setCorrPeriode] = useState<Record<string, { mois: number | null; annee: number }>>({})
  const [correctingSubmitting, setCorrectingSubmitting] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [demandeForSoum, setDemandeForSoum] = useState<Soumission | null>(null)
  const [solde, setSolde] = useState<{
    entries: any[]; paiements: any[]
    totalHeures: number; totalMontant: number; totalPaye: number; resteADevoir: number
  } | null>(null)
  const tsRef = useRef<HTMLInputElement>(null)
  const livRef = useRef<HTMLInputElement>(null)
  const facRef = useRef<HTMLInputElement>(null)

  async function loadHistory() {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    const { data } = await supabase
      .from('soumissions')
      .select('id,titre,status,periode_mois,periode_annee,heures_declarees,heures_retenues,montant_caf,commentaire_manager,commentaire_caf,fichier_timesheet_url,fichier_livrable_url,fichier_facture_url,facture_credit')
      .eq('prestataire_id', user.id)
      .order('created_at', { ascending: false })
    setHistory((data as any) ?? [])
    if (typeEmploi === 'prestataire_credit') {
      const res = await fetch('/api/timesheets/mon-solde')
      const json = await res.json()
      if (res.ok) setSolde(json)
    }
  }

  useEffect(() => { loadHistory() }, [])

  useEffect(() => {
    if (!estCredit) return
    if (!fileTS) { setLecture(null); setHeures(''); return }
    let annule = false
    ;(async () => {
      try {
        const XLSX = await import('xlsx')
        const wb = XLSX.read(new Uint8Array(await fileTS.arrayBuffer()), { type: 'array' })
        const l = lireFeuilleTemps(XLSX, wb, annee)
        if (annule) return
        setLecture(l); setHeures(l.erreur ? '' : l.total)
      } catch {
        if (!annule) { setLecture({ total: 0, heuresParMois: [], domaines: [], lignes: 0, horsExercice: 0, erreur: 'Ce fichier n’est pas un classeur Excel lisible.' }); setHeures('') }
      }
    })()
    return () => { annule = true }
  }, [fileTS, annee, estCredit])

  async function submit() {
    if (!titre.trim()) { setMsg('Donnez un titre à votre soumission.'); return }
    if (!fileTS) { setMsg(estCredit ? 'Déposez votre feuille de temps annuelle (Excel).' : 'Le fichier Excel timesheet est obligatoire.'); return }
    if (estCredit && lecture?.erreur) { setMsg('Erreur : ' + lecture.erreur); return }
    if (!heures || heures <= 0) { setMsg('Saisissez le nombre d\'heures déclarées.'); return }
    if (!estDirect && !estCredit && !fileLiv) { setMsg('Le fichier PDF livrable est obligatoire.'); return }
    if (!estDirect && !estCredit && !fileFac) { setMsg('Le fichier PDF facture est obligatoire.'); return }

    setLoading(true); setMsg('Envoi des fichiers…')
    try {
      const [urlTS, urlLiv, urlFac] = await Promise.all([
        uploadFile(fileTS, 'timesheet'),
        fileLiv ? uploadFile(fileLiv, 'livrable') : Promise.resolve(''),
        fileFac ? uploadFile(fileFac, 'facture') : Promise.resolve(''),
      ])
      setMsg('Création de la soumission…')
      const res = await fetch('/api/timesheets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          titre, periode_mois: estCredit ? null : mois, periode_annee: annee,
          heures_declarees: heures,
          ...(estCredit ? { avec_prime: avecPrime } : {}),
          fichier_timesheet_url: urlTS,
          fichier_livrable_url: urlLiv || undefined,
          fichier_facture_url: urlFac || undefined,
        }),
      })
      const json = await res.json()
      if (!res.ok) { setMsg('Erreur : ' + json.error); return }
      setMsg(estCredit ? '✓ Feuille de temps annuelle envoyée à votre superviseur pour approbation. Votre facture a été générée.' : '✓ Timesheet envoyé à votre responsable pour validation.')
      if (json.facture) setFactureCreee({ id: json.id, numero: json.facture.numero, total: json.facture.total })
      setTitre(''); setHeures(''); setLecture(null)
      setFileTS(null); setFileLiv(null); setFileFac(null)
      if (tsRef.current) tsRef.current.value = ''
      if (livRef.current) livRef.current.value = ''
      if (facRef.current) facRef.current.value = ''
      loadHistory()
    } catch (e: any) {
      setMsg('Erreur : ' + e.message)
    } finally { setLoading(false) }
  }

  async function resoumettre(soumId: string) {
    const rf = reFiles[soumId] ?? {}
    setResubmitting(soumId)
    try {
      const uploads: Record<string, string> = {}
      if (rf.ts) uploads.fichier_timesheet_url = await uploadFile(rf.ts, 'timesheet')
      if (rf.liv) uploads.fichier_livrable_url = await uploadFile(rf.liv, 'livrable')
      if (rf.fac) uploads.fichier_facture_url = await uploadFile(rf.fac, 'facture')
      const res = await fetch(`/api/timesheets/${soumId}/resoumettre`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(uploads),
      })
      const json = await res.json()
      if (!res.ok) { alert('Erreur : ' + json.error); return }
      setReFiles(r => { const c = { ...r }; delete c[soumId]; return c })
      loadHistory()
    } catch (e: any) {
      alert('Erreur : ' + e.message)
    } finally { setResubmitting(null) }
  }

  async function corriger(soumId: string) {
    const rf = corrFiles[soumId] ?? {}
    const soum = history.find(s => s.id === soumId)
    const periode = corrPeriode[soumId]
    const periodeChangee = periode && soum && (periode.mois !== soum.periode_mois || periode.annee !== soum.periode_annee)
    if (!rf.ts && !rf.liv && !rf.fac && !periodeChangee) { setMsg(soum?.periode_mois == null ? 'Choisissez au moins un fichier à remplacer, ou corrigez l\'année.' : 'Choisissez au moins un fichier à remplacer, ou corrigez le mois.'); return }
    setCorrectingSubmitting(soumId)
    try {
      const uploads: Record<string, string | number> = {}
      if (rf.ts) uploads.fichier_timesheet_url = await uploadFile(rf.ts, 'timesheet')
      if (rf.liv) uploads.fichier_livrable_url = await uploadFile(rf.liv, 'livrable')
      if (rf.fac) uploads.fichier_facture_url = await uploadFile(rf.fac, 'facture')
      if (periode) { if (periode.mois != null) uploads.periode_mois = periode.mois; uploads.periode_annee = periode.annee }
      const res = await fetch(`/api/timesheets/${soumId}/corriger`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(uploads),
      })
      const json = await res.json()
      if (!res.ok) { setMsg('Erreur : ' + json.error); return }
      setMsg('✓ Dossier mis à jour.')
      setCorrFiles(r => { const c = { ...r }; delete c[soumId]; return c })
      setCorrecting(null)
      loadHistory()
    } catch (e: any) {
      setMsg('Erreur : ' + e.message)
    } finally { setCorrectingSubmitting(null) }
  }

  async function supprimer(soumId: string) {
    setDeleting(soumId)
    const res = await fetch(`/api/timesheets/${soumId}/supprimer`, { method: 'POST' })
    const json = await res.json()
    setDeleting(null); setConfirmDelete(null)
    if (!res.ok) { setMsg('Erreur : ' + json.error); return }
    setMsg('✓ Dossier supprimé.')
    loadHistory()
  }

  const msgBg = msg.startsWith('✓') ? '#dcfce7' : msg.startsWith('Erreur') ? '#fee2e2' : '#e0f2fe'
  const msgColor = msg.startsWith('✓') ? '#166534' : msg.startsWith('Erreur') ? '#991b1b' : '#1e40af'

  const toCorrect = history.filter(s => CORRECTABLE.includes(s.status))
  const prets = estDirect ? history.filter(s => s.status === 'valide_tech') : []
  const others = history.filter(s => !CORRECTABLE.includes(s.status) && s.status !== 'valide_tech')

  // Si le formulaire de demande de paiement est ouvert, on l'affiche seul
  if (demandeForSoum) {
    return (
      <div className="card" style={{ borderLeft: '4px solid var(--abed-green)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <div>
            <h3 style={{ color: 'var(--abed-green)', marginBottom: 4 }}>💳 Demande de paiement</h3>
            <p style={{ fontSize: 13, color: 'var(--abed-muted)' }}>
              Timesheet validé : <strong>{demandeForSoum.titre}</strong> — {periodeCourte(demandeForSoum.periode_mois, demandeForSoum.periode_annee)}
              {demandeForSoum.montant_caf != null && (
                <> — <strong style={{ color: 'var(--abed-green)' }}>{demandeForSoum.montant_caf.toLocaleString('fr-FR')} XOF</strong></>
              )}
            </p>
          </div>
          <button className="btn secondary" style={{ fontSize: 12 }}
            onClick={() => setDemandeForSoum(null)}>
            ← Retour
          </button>
        </div>
        <DemandePaiementForm
          onClose={() => { setDemandeForSoum(null); loadHistory() }}
          soumissionId={demandeForSoum.id}
          prefill={{
            objet: `Paiement timesheet : ${demandeForSoum.titre} (${periodeCourte(demandeForSoum.periode_mois, demandeForSoum.periode_annee)})`,
            montant: demandeForSoum.montant_caf != null ? String(demandeForSoum.montant_caf) : '',
            nature_depense: 'Prestation directe',
          }}
        />
      </div>
    )
  }

  return (
    <div style={{ display: 'grid', gap: 24 }}>

      {/* ── Compteur crédit ── */}
      {estCredit && solde && (
        <div style={{ display: 'grid', gap: 16 }}>

          {/* Compteurs cumulatifs */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
            {[
              { label: 'Heures totales validées', value: `${solde.totalHeures} h`, color: '#1e40af' },
              { label: 'Montant total validé', value: `${solde.totalMontant.toLocaleString('fr-FR')} XOF`, color: '#0f766e' },
              { label: 'Total payé', value: `${solde.totalPaye.toLocaleString('fr-FR')} XOF`, color: '#166534' },
              { label: 'Reste à percevoir', value: `${solde.resteADevoir.toLocaleString('fr-FR')} XOF`, color: solde.resteADevoir > 0 ? '#92660b' : '#166534' },
            ].map(c => (
              <div key={c.label} style={{ background: 'white', border: `2px solid ${c.color}22`,
                borderRadius: 10, padding: '14px 16px', textAlign: 'center' }}>
                <div style={{ fontSize: 20, fontWeight: 800, color: c.color }}>{c.value}</div>
                <div style={{ fontSize: 11, color: 'var(--abed-muted)', marginTop: 3 }}>{c.label}</div>
              </div>
            ))}
          </div>

          {/* Détail par mois */}
          {solde.entries.length > 0 && (
            <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
              <div style={{ padding: '12px 16px', background: '#f9fafb', borderBottom: '1px solid var(--abed-border)' }}>
                <h3 style={{ margin: 0, fontSize: 14 }}>📋 Détail par période</h3>
              </div>
              <div>
                {solde.entries.map((e: any) => {
                  const estValide = ['valide_caf', 'autorise_de'].includes(e.status)
                  const isPaye = e.paye
                  return (
                    <div key={e.id} style={{
                      display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                      padding: '11px 16px', borderBottom: '1px solid var(--abed-border)',
                      flexWrap: 'wrap', gap: 8,
                    }}>
                      <div>
                        <span style={{ fontWeight: 600, fontSize: 13 }}>{e.titre}</span>
                        <span style={{ fontSize: 12, color: 'var(--abed-muted)', marginLeft: 8 }}>
                          {periodeCourte(e.mois, e.annee)}
                        </span>
                        {e.heures > 0 && (
                          <span style={{ fontSize: 12, color: '#374151', marginLeft: 8 }}>
                            · {e.heures} h
                          </span>
                        )}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        {e.montant > 0 && (
                          <span style={{ fontSize: 13, fontWeight: 700, color: '#0f766e' }}>
                            {e.montant.toLocaleString('fr-FR')} XOF
                          </span>
                        )}
                        {estValide ? (
                          <span style={{
                            fontSize: 11, fontWeight: 700, padding: '3px 10px', borderRadius: 999,
                            background: isPaye ? '#dcfce7' : '#fef9c3',
                            color: isPaye ? '#166534' : '#92660b',
                          }}>
                            {isPaye ? '✓ Payé' : '⏳ En attente paiement'}
                          </span>
                        ) : (
                          <span style={{ fontSize: 11, fontWeight: 600, padding: '3px 10px', borderRadius: 999,
                            background: '#dbeafe', color: '#1e40af' }}>
                            En validation
                          </span>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* Historique paiements reçus */}
          {solde.paiements.length > 0 && (
            <div className="card">
              <h3 style={{ fontSize: 14, marginBottom: 10 }}>💳 Versements reçus</h3>
              {solde.paiements.map((p: any, i: number) => (
                <div key={i} style={{ display: 'flex', justifyContent: 'space-between',
                  padding: '8px 0', borderBottom: '1px solid var(--abed-border)', fontSize: 13 }}>
                  <span>
                    <strong style={{ color: '#166534' }}>{Number(p.montant).toLocaleString('fr-FR')} XOF</strong>
                    {p.note && <span style={{ color: 'var(--abed-muted)', marginLeft: 8 }}>— {p.note}</span>}
                  </span>
                  <span style={{ fontSize: 11, color: 'var(--abed-muted)' }}>
                    {new Date(p.created_at).toLocaleDateString('fr-FR')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── Timesheets validés — demande de paiement à faire (directs seulement) ── */}
      {prets.length > 0 && (
        <div className="card" style={{ borderLeft: '4px solid #166534', background: '#f0fdf4' }}>
          <h3 style={{ color: '#166534', marginBottom: 6 }}>
            ✅ Timesheet{prets.length > 1 ? 's' : ''} validé{prets.length > 1 ? 's' : ''} — demande de paiement à soumettre
          </h3>
          <p style={{ fontSize: 13, color: 'var(--abed-muted)', marginBottom: 14 }}>
            Votre responsable a validé ce timesheet. Cliquez sur le bouton ci-dessous pour soumettre votre demande de paiement.
          </p>
          {prets.map(s => (
            <div key={s.id} style={{
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              padding: '10px 0', borderBottom: '1px solid #bbf7d0', flexWrap: 'wrap', gap: 8,
            }}>
              <div>
                <span style={{ fontWeight: 600, fontSize: 14 }}>{s.titre}</span>
                <span style={{ fontSize: 12, color: 'var(--abed-muted)', marginLeft: 10 }}>
                  {periodeCourte(s.periode_mois, s.periode_annee)}
                  {s.heures_retenues != null && ` · ${s.heures_retenues} h retenues`}
                </span>
                {s.montant_caf != null && (
                  <span style={{ fontSize: 14, fontWeight: 700, color: '#166534', marginLeft: 10 }}>
                    {s.montant_caf.toLocaleString('fr-FR')} XOF
                  </span>
                )}
              </div>
              <button className="btn" style={{ fontSize: 13, background: '#166534' }}
                onClick={() => setDemandeForSoum(s)}>
                💳 Faire la demande de paiement
              </button>
            </div>
          ))}
        </div>
      )}

      {/* ── Dossiers à corriger ── */}
      {toCorrect.length > 0 && (
        <div className="card" style={{ borderLeft: '4px solid #c0392b' }}>
          <h3 style={{ marginBottom: 12, color: '#991b1b' }}>Dossiers à corriger ({toCorrect.length})</h3>
          {toCorrect.map(s => {
            const st = STATUS_LABEL[s.status]
            const rf = reFiles[s.id] ?? {}
            const comment = s.commentaire_manager || s.commentaire_caf
            return (
              <div key={s.id} style={{ background: '#fff5f5', borderRadius: 8, padding: 14, marginBottom: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                  <strong>{s.titre}</strong>
                  <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 999,
                    background: st.color + '22', color: st.color }}>{st.label}</span>
                </div>
                {comment && (
                  <p style={{ fontSize: 12, color: '#991b1b', marginBottom: 10, fontStyle: 'italic' }}>
                    Commentaire : {comment}
                  </p>
                )}
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                  {s.fichier_timesheet_url && (
                    <button className="btn secondary" style={{ fontSize: 11 }}
                      onClick={() => openSignedFile(s.fichier_timesheet_url!)}>
                      📊 Voir timesheet actuel
                    </button>
                  )}
                  {s.fichier_livrable_url && (
                    <button className="btn secondary" style={{ fontSize: 11 }}
                      onClick={() => openSignedFile(s.fichier_livrable_url!)}>
                      📄 Voir livrable actuel
                    </button>
                  )}
                </div>
                <p style={{ fontSize: 12, color: 'var(--abed-muted)', marginBottom: 8 }}>
                  Téléversez uniquement les fichiers à remplacer :
                </p>
                <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
                  <div>
                    <label style={{ fontSize: 11, fontWeight: 600 }}>📊 Nouveau timesheet Excel</label>
                    <input type="file" accept=".xlsx,.xls,.csv" style={{ display: 'block', fontSize: 11, marginTop: 4 }}
                      onChange={e => setReFiles(r => ({ ...r, [s.id]: { ...r[s.id], ts: e.target.files?.[0] } }))} />
                  </div>
                  {!estDirect && (
                    <div>
                      <label style={{ fontSize: 11, fontWeight: 600 }}>📄 Nouveau livrable</label>
                      <input type="file" accept=".pdf,.doc,.docx" style={{ display: 'block', fontSize: 11, marginTop: 4 }}
                        onChange={e => setReFiles(r => ({ ...r, [s.id]: { ...r[s.id], liv: e.target.files?.[0] } }))} />
                    </div>
                  )}
                </div>
                <button className="btn" style={{ fontSize: 12 }}
                  disabled={resubmitting === s.id}
                  onClick={() => resoumettre(s.id)}>
                  {resubmitting === s.id ? '⏳ Resoumission…' : '↩ Resoumettre'}
                </button>
              </div>
            )
          })}
        </div>
      )}

      {/* ── Nouvelle soumission ── */}
      <div className="card">
        <h3 style={{ marginBottom: 4 }}>
          {estDirect ? 'Soumettre un timesheet' : estCredit ? 'Soumettre la feuille de temps annuelle' : 'Soumettre un dossier mensuel'}
        </h3>
        <p style={{ fontSize: 13, color: 'var(--abed-muted)', marginBottom: estCredit ? 14 : 20 }}>
          {estCredit
            ? 'Déposez votre feuille de temps de l’année (Excel). MyABED en lit les heures et génère votre facture, que vous pourrez télécharger. Un livrable est optionnel.'
            : estDirect
            ? 'Le timesheet Excel est obligatoire. Un livrable est optionnel.'
            : 'Joignez les trois fichiers obligatoires (timesheet, livrable, facture).'}
        </p>
        {estCredit && (
          <div style={{ border: '1px solid var(--abed-border)', borderRadius: 10, marginBottom: 20, overflow: 'hidden' }}>
            <div style={{ padding: '10px 14px', fontSize: 12.5, color: '#374151', lineHeight: 1.5, background: '#f9fafb', borderBottom: '1px solid var(--abed-border)' }}>
              Une seule soumission pour l’exercice <strong>{annee}</strong>, à déposer au plus tard le <strong>25 décembre {annee} à 17 h</strong>.
              Remplissez le modèle ci-dessous (une ligne par activité), faites-le approuver par votre superviseur, puis déposez-le : la facture est générée automatiquement.
            </div>
            <div style={{ padding: '12px 14px' }}>
              <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.04em', textTransform: 'uppercase', color: '#6b7280', marginBottom: 8 }}>
                Modèle à télécharger
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 460px)', gap: 10 }}>
                {[
                  { href: '/modeles/Modele_feuille_de_temps_annuelle_ABED.xlsx', titre: 'Feuille de temps annuelle', detail: 'Excel · activités, récapitulatif par mois, honoraires et prime de communication' },
                ].map(m => (
                  <a key={m.href} href={m.href} download
                    style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 8, border: '1px solid var(--abed-border)',
                      background: 'white', textDecoration: 'none', color: '#111827' }}>
                    <span aria-hidden="true" style={{ flex: '0 0 auto', width: 34, height: 34, borderRadius: 8, border: '1px solid #e5e7eb', background: '#f9fafb',
                      display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 800, color: '#374151' }}>XLSX</span>
                    <span style={{ minWidth: 0, flex: 1 }}>
                      <span style={{ display: 'block', fontSize: 13, fontWeight: 700 }}>{m.titre}</span>
                      <span style={{ display: 'block', fontSize: 11.5, color: '#6b7280' }}>{m.detail}</span>
                    </span>
                    <span aria-hidden="true" style={{ fontSize: 16, color: '#6b7280' }}>↓</span>
                  </a>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="field">
          <label className="label">Titre de la soumission *</label>
          <input className="input" value={titre}
            placeholder={estCredit ? `Ex : Feuille de temps annuelle ${annee} — Programme Lead` : 'Ex : Timesheet juin 2026 — Accompagnement startups'}
            onChange={e => setTitre(e.target.value)} />
        </div>

        <div className="grid-3" style={{ display: 'grid', gridTemplateColumns: estCredit ? '1fr 1fr' : '1fr 1fr 1fr', gap: 12 }}>
          {!estCredit && (
            <div className="field">
              <label className="label">Mois *</label>
              <input className="input" type="number" min={1} max={12} value={mois}
                onChange={e => setMois(+e.target.value)} />
            </div>
          )}
          <div className="field">
            <label className="label">{estCredit ? 'Exercice (année) *' : 'Année *'}</label>
            <input className="input" type="number" value={annee}
              onChange={e => setAnnee(+e.target.value)} />
          </div>
          <div className="field">
            <label className="label">{estCredit ? 'Heures de l’année (lues dans la feuille)' : 'Heures déclarées *'}</label>
            <input className="input" type="number" min={0.5} step={0.5} readOnly={estCredit}
              style={estCredit ? { background: '#f9fafb', color: '#374151' } : undefined}
              value={heures} placeholder={estCredit ? 'calculées à partir du fichier' : 'ex : 20'}
              onChange={e => setHeures(e.target.value ? +e.target.value : '')} />
          </div>
        </div>

        <div className="grid-3" style={{ display: 'grid', gridTemplateColumns: (estDirect || estCredit) ? '1fr 1fr' : '1fr 1fr 1fr', gap: 12 }}>
          <div className="field">
            <label className="label">{estCredit ? '📊 Feuille de temps annuelle (Excel) *' : '📊 Timesheet Excel *'}</label>
            <input ref={tsRef} className="input" type="file" accept=".xlsx,.xls,.csv"
              onChange={e => setFileTS(e.target.files?.[0] ?? null)} />
          </div>
          <div className="field">
            <label className="label">📄 Livrable {(estDirect || estCredit) ? '(optionnel)' : '*'}</label>
            <input ref={livRef} className="input" type="file" accept=".pdf,.doc,.docx"
              onChange={e => setFileLiv(e.target.files?.[0] ?? null)} />
          </div>
          {!estDirect && !estCredit && (
            <div className="field">
              <label className="label">🧾 Facture PDF *</label>
              <input ref={facRef} className="input" type="file" accept=".pdf"
                onChange={e => setFileFac(e.target.files?.[0] ?? null)} />
            </div>
          )}
        </div>

        {estCredit && lecture && (
          lecture.erreur ? (
            <p style={{ fontSize: 13, padding: '10px 14px', borderRadius: 8, marginBottom: 12, background: '#fee2e2', color: '#991b1b' }}>{lecture.erreur}</p>
          ) : (
            <div style={{ border: '1px solid var(--abed-border)', borderRadius: 10, padding: '12px 14px', marginBottom: 14, fontSize: 12.5, color: '#374151' }}>
              <div style={{ fontWeight: 700, marginBottom: 6 }}>
                Lu dans votre feuille : {lecture.total.toLocaleString('fr-FR')} h · {lecture.lignes} activité{lecture.lignes > 1 ? 's' : ''} · {lecture.heuresParMois.filter(h => h > 0).length} mois travaillé{lecture.heuresParMois.filter(h => h > 0).length > 1 ? 's' : ''}
              </div>
              <div style={{ display: 'grid', gap: 3 }}>
                {lecture.domaines.map(d => (
                  <div key={d.domaine} style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                    <span style={{ minWidth: 0 }}>{d.domaine}</span><span style={{ whiteSpace: 'nowrap', fontWeight: 600 }}>{d.heures.toLocaleString('fr-FR')} h</span>
                  </div>
                ))}
              </div>
              {lecture.horsExercice > 0 && (
                <div style={{ marginTop: 6, color: '#6b7280' }}>{lecture.horsExercice} ligne(s) datée(s) d’une autre année ignorée(s).</div>
              )}
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, fontWeight: 600, cursor: 'pointer' }}>
                <input type="checkbox" checked={avecPrime} onChange={e => setAvecPrime(e.target.checked)} />
                Inclure les frais de communication (barème, par mois travaillé)
              </label>
              <div style={{ marginTop: 6, color: '#6b7280' }}>La facture (taux horaire de votre niveau{avecPrime ? ', frais de communication par mois' : ''}) sera générée à l’envoi.</div>
            </div>
          )
        )}

        {msg && (
          <p style={{ fontSize: 13, padding: '10px 14px', borderRadius: 8, marginBottom: 12,
            background: msgBg, color: msgColor }}>{msg}</p>
        )}
        {factureCreee && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap',
            border: '1px solid var(--abed-border)', borderRadius: 10, padding: '10px 14px', marginBottom: 12 }}>
            <span style={{ fontSize: 13 }}>
              Facture <strong>{factureCreee.numero}</strong> · {factureCreee.total.toLocaleString('fr-FR')} XOF
            </span>
            <a className="btn secondary" style={{ fontSize: 12 }} href={`/api/timesheets/${factureCreee.id}/facture`}>↓ Télécharger ma facture (PDF)</a>
          </div>
        )}
        <button className="btn" onClick={submit} disabled={loading}>
          {loading ? '⏳ Envoi en cours…' : 'Soumettre pour validation'}
        </button>
      </div>

      {/* ── Historique ── */}
      {others.length > 0 && (
        <div className="card">
          <h3 style={{ marginBottom: 16 }}>Mes soumissions</h3>
          <div className="table-wrap">
            {/* Largeurs fixées par colonne : table-layout est « fixed », des colonnes
                égales tronquaient les boutons Corriger / Supprimer. */}
            <table style={{ minWidth: 980 }}>
              <colgroup>
                <col /><col style={{ width: 100 }} /><col style={{ width: 82 }} /><col style={{ width: 82 }} />
                <col style={{ width: 112 }} /><col style={{ width: 150 }} /><col style={{ width: 140 }} /><col style={{ width: 186 }} />
              </colgroup>
              <thead>
                <tr><th>Titre</th><th>Période</th><th>H décl.</th><th>H ret.</th><th>Montant</th><th>Statut</th><th>Fichiers</th><th></th></tr>
              </thead>
              <tbody>
                {others.map(s => {
                  const st = STATUS_LABEL[s.status] ?? { label: s.status, color: '#374151' }
                  const peutModifier = MODIFIABLE.includes(s.status)
                  const isCorrecting = correcting === s.id
                  const cf = corrFiles[s.id] ?? {}
                  return (
                    <Fragment key={s.id}>
                      <tr>
                        <td style={{ fontWeight: 500, whiteSpace: 'normal' }}>{s.titre}</td>
                        <td style={{ fontSize: 12 }}>{periodeCourte(s.periode_mois, s.periode_annee)}</td>
                        <td style={{ fontSize: 12 }}>{s.heures_declarees} h</td>
                        <td style={{ fontSize: 12 }}>{s.heures_retenues != null ? `${s.heures_retenues} h` : '—'}</td>
                        <td style={{ fontSize: 12 }}>
                          {s.montant_caf != null ? `${s.montant_caf.toLocaleString('fr-FR')} XOF` : '—'}
                        </td>
                        <td>
                          <span style={{ display: 'inline-block', padding: '2px 8px', borderRadius: 999, whiteSpace: 'normal',
                            fontSize: 11, fontWeight: 600, background: st.color + '22', color: st.color }}>
                            {st.label}
                          </span>
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {([
                              ['Timesheet', s.fichier_timesheet_url],
                              ['Facture', s.fichier_facture_url],
                              ['Livrable', s.fichier_livrable_url],
                            ] as const).filter(([, url]) => !!url).map(([lib, url]) => (
                              <button key={lib} type="button" className="btn secondary" style={{ fontSize: 11, padding: '3px 8px' }}
                                title={`Télécharger : ${lib.toLowerCase()}`} onClick={() => openSignedFile(url!)}>
                                ↓ {lib}
                              </button>
                            ))}
                            {s.facture_credit && (
                              <a className="btn secondary" style={{ fontSize: 11, padding: '3px 8px' }} href={`/api/timesheets/${s.id}/facture`}
                                title={`Télécharger la facture ${s.facture_credit.numero ?? ''} (PDF)`}>
                                ↓ Facture {s.facture_credit.numero ?? ''}
                              </a>
                            )}
                          </div>
                        </td>
                        <td>
                          {peutModifier && confirmDelete !== s.id && (
                            <div style={{ display: 'flex', gap: 6, whiteSpace: 'nowrap' }}>
                              <button className="btn secondary" style={{ fontSize: 11, padding: '3px 8px' }}
                                onClick={() => {
                                  if (!isCorrecting) setCorrPeriode(p => ({ ...p, [s.id]: { mois: s.periode_mois, annee: s.periode_annee } }))
                                  setCorrecting(isCorrecting ? null : s.id)
                                }}>
                                {isCorrecting ? 'Fermer' : 'Corriger'}
                              </button>
                              <button className="btn danger" style={{ fontSize: 11, padding: '3px 8px' }}
                                onClick={() => setConfirmDelete(s.id)}>
                                Supprimer
                              </button>
                            </div>
                          )}
                          {peutModifier && confirmDelete === s.id && (
                            <div style={{ display: 'flex', gap: 6, alignItems: 'center', whiteSpace: 'nowrap' }}>
                              <span style={{ fontSize: 11, color: '#991b1b' }}>Confirmer ?</span>
                              <button className="btn danger" style={{ fontSize: 11, padding: '3px 8px' }}
                                disabled={deleting === s.id} onClick={() => supprimer(s.id)}>
                                {deleting === s.id ? '⏳' : 'Oui'}
                              </button>
                              <button className="btn secondary" style={{ fontSize: 11, padding: '3px 8px' }}
                                onClick={() => setConfirmDelete(null)}>
                                Non
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                      {isCorrecting && (
                        <tr>
                          <td colSpan={8} style={{ background: '#f9fafb', padding: 14 }}>
                            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 12 }}>
                              {s.periode_mois != null && (
                                <div>
                                  <label style={{ fontSize: 11, fontWeight: 600 }}>Mois</label>
                                  <input className="input" type="number" min={1} max={12}
                                    style={{ width: 80, display: 'block', marginTop: 4 }}
                                    value={corrPeriode[s.id]?.mois ?? s.periode_mois}
                                    onChange={e => setCorrPeriode(p => ({ ...p, [s.id]: { mois: +e.target.value, annee: p[s.id]?.annee ?? s.periode_annee } }))} />
                                </div>
                              )}
                              <div>
                                <label style={{ fontSize: 11, fontWeight: 600 }}>Année</label>
                                <input className="input" type="number"
                                  style={{ width: 90, display: 'block', marginTop: 4 }}
                                  value={corrPeriode[s.id]?.annee ?? s.periode_annee}
                                  onChange={e => setCorrPeriode(p => ({ ...p, [s.id]: { mois: p[s.id]?.mois ?? s.periode_mois, annee: +e.target.value } }))} />
                              </div>
                            </div>
                            <p style={{ fontSize: 12, color: 'var(--abed-muted)', marginBottom: 8 }}>
                              Téléversez uniquement les fichiers à remplacer (facultatif si vous corrigez seulement {s.periode_mois == null ? 'l’année' : 'le mois'}) :
                            </p>
                            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 10 }}>
                              <div>
                                <label style={{ fontSize: 11, fontWeight: 600 }}>📊 Timesheet Excel</label>
                                <input type="file" accept=".xlsx,.xls,.csv" style={{ display: 'block', fontSize: 11, marginTop: 4 }}
                                  onChange={e => setCorrFiles(r => ({ ...r, [s.id]: { ...r[s.id], ts: e.target.files?.[0] } }))} />
                              </div>
                              <div>
                                <label style={{ fontSize: 11, fontWeight: 600 }}>📄 Livrable</label>
                                <input type="file" accept=".pdf,.doc,.docx" style={{ display: 'block', fontSize: 11, marginTop: 4 }}
                                  onChange={e => setCorrFiles(r => ({ ...r, [s.id]: { ...r[s.id], liv: e.target.files?.[0] } }))} />
                              </div>
                              {s.periode_mois != null && <div>
                                <label style={{ fontSize: 11, fontWeight: 600 }}>🧾 Facture</label>
                                <input type="file" accept=".pdf" style={{ display: 'block', fontSize: 11, marginTop: 4 }}
                                  onChange={e => setCorrFiles(r => ({ ...r, [s.id]: { ...r[s.id], fac: e.target.files?.[0] } }))} />
                              </div>}
                            </div>
                            <button className="btn" style={{ fontSize: 12 }}
                              disabled={correctingSubmitting === s.id} onClick={() => corriger(s.id)}>
                              {correctingSubmitting === s.id ? '⏳ Mise à jour…' : '✓ Enregistrer la correction'}
                            </button>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
