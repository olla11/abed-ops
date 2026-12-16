'use client'
import { useEffect, useRef, useState } from 'react'
import { Sparkles, Copy, Check, Download, Upload, Loader2, AlertTriangle, CheckCircle2, Languages } from 'lucide-react'
import { LANGUES, rapportEnTexte, FR, type RapportReunion } from '@/lib/rapport-types'
import { envoyerPourRapport } from '@/lib/rapport-client'

type Etat = {
  statut: 'en_cours' | 'pret' | 'erreur' | null
  rapport: RapportReunion | null
  erreur: string | null
  genere_le: string | null
  traductions: Record<string, RapportReunion>
}

const TZ = 'Africa/Porto-Novo'
const titreSection: React.CSSProperties = { fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.06em', color: '#6b7280', margin: '18px 0 8px' }

export default function RapportReunionBloc({ idReunion, titre, debut, gestion, rapportIa, initial }: {
  idReunion: string; titre: string; debut: string; gestion: boolean; rapportIa: boolean; initial: Etat
}) {
  const [etat, setEtat] = useState<Etat>(initial)
  const [langue, setLangue] = useState('fr')
  const [traduction, setTraduction] = useState<{ chargement: boolean; erreur: string | null }>({ chargement: false, erreur: null })
  const [copie, setCopie] = useState(false)
  const [envoi, setEnvoi] = useState<string | null>(null)
  const fichierRef = useRef<HTMLInputElement>(null)

  // Rédaction en cours : on interroge le serveur toutes les 6 s.
  useEffect(() => {
    if (etat.statut !== 'en_cours') return
    const t = setInterval(async () => {
      const r = await fetch(`/api/reunions/${idReunion}/rapport`).then(x => x.ok ? x.json() : null).catch(() => null)
      if (r && r.statut !== 'en_cours') setEtat(r)
    }, 6000)
    return () => clearInterval(t)
  }, [etat.statut, idReunion])

  const dateReunion = new Date(debut).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: TZ })
  const rapport = langue === 'fr' ? etat.rapport : etat.traductions[langue] ?? null

  async function changerLangue(l: string) {
    setLangue(l)
    setTraduction({ chargement: false, erreur: null })
    if (l === 'fr' || etat.traductions[l]) return
    setTraduction({ chargement: true, erreur: null })
    const r = await fetch(`/api/reunions/${idReunion}/rapport/traduire`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ langue: l }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) { setTraduction({ chargement: false, erreur: j.error ?? 'Traduction impossible' }); return }
    setEtat(e => ({ ...e, traductions: { ...e.traductions, [l]: j.traduction } }))
    setTraduction({ chargement: false, erreur: null })
  }

  async function importer(f: File) {
    setEnvoi('Envoi du fichier…')
    try {
      await envoyerPourRapport(idReunion, f, f.type)
      setEtat(e => ({ ...e, statut: 'en_cours', erreur: null }))
      setEnvoi(null)
    } catch (e) {
      setEnvoi(null)
      setEtat(x => ({ ...x, statut: x.rapport ? 'pret' : 'erreur', erreur: (e as Error).message }))
    }
  }

  function texte() {
    return rapport ? rapportEnTexte(titre, dateReunion, rapport, FR) : ''
  }
  async function copier() {
    try { await navigator.clipboard.writeText(texte()); setCopie(true); setTimeout(() => setCopie(false), 2000) } catch { /* ignore */ }
  }
  function telecharger() {
    const url = URL.createObjectURL(new Blob([texte()], { type: 'text/plain;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url; a.download = `Compte-rendu-${titre.replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 50)}${langue !== 'fr' ? `-${langue}` : ''}.txt`; a.click()
    URL.revokeObjectURL(url)
  }

  const boutonImporter = gestion && (
    <>
      <input ref={fichierRef} type="file" accept="audio/*,video/webm,video/mp4" style={{ display: 'none' }}
        onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) importer(f) }} />
      <button className="btn secondary" disabled={!!envoi || etat.statut === 'en_cours'} onClick={() => fichierRef.current?.click()} style={{ fontSize: 12.5 }}>
        <Upload size={14} /> {etat.rapport ? 'Refaire depuis un fichier' : 'Importer un enregistrement'}
      </button>
    </>
  )

  // Rien à montrer à un invité tant qu'il n'y a pas de rapport.
  if (!gestion && etat.statut !== 'pret' && etat.statut !== 'en_cours') return null

  return (
    <section className="card" style={{ marginBottom: 18, borderTop: '3px solid #7c3aed' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <h2 style={{ fontSize: 15, fontWeight: 700, margin: 0, color: '#111827', display: 'flex', alignItems: 'center', gap: 7 }}>
          <Sparkles size={16} color="#7c3aed" /> Compte rendu IA
        </h2>
        {etat.statut === 'pret' && rapport !== undefined && (
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12.5, color: '#6b7280' }}>
              <Languages size={14} />
              <select value={langue} onChange={e => changerLangue(e.target.value)} style={{ fontSize: 12.5, padding: '5px 8px', borderRadius: 8, border: '1px solid var(--abed-border)', background: 'white' }}>
                <option value="fr">Français</option>
                {Object.entries(LANGUES).map(([c, n]) => <option key={c} value={c}>{n.charAt(0).toUpperCase() + n.slice(1)}</option>)}
              </select>
            </span>
            <button className="btn secondary" onClick={copier} disabled={!rapport} style={{ fontSize: 12.5 }}>{copie ? <><Check size={14} /> Copié</> : <><Copy size={14} /> Copier</>}</button>
            <button className="btn secondary" onClick={telecharger} disabled={!rapport} style={{ fontSize: 12.5 }}><Download size={14} /> Télécharger</button>
            {boutonImporter}
          </div>
        )}
      </div>

      {envoi && <p style={{ fontSize: 13, color: '#6b7280', margin: '12px 0 0', display: 'flex', alignItems: 'center', gap: 6 }}><Loader2 size={14} className="tourne" /> {envoi}</p>}

      {etat.statut === 'en_cours' && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 12, fontSize: 13.5, color: '#5b21b6', background: '#f5f3ff', padding: '12px 14px', borderRadius: 10 }}>
          <Loader2 size={17} className="tourne" /> L&apos;IA écoute la réunion et rédige le compte rendu… (1 à 3 minutes, la page se met à jour toute seule)
        </div>
      )}

      {etat.statut === 'erreur' && (
        <div style={{ marginTop: 12 }}>
          <p style={{ display: 'flex', gap: 7, fontSize: 13, color: '#991b1b', background: '#fef2f2', padding: '10px 12px', borderRadius: 10, margin: '0 0 10px' }}>
            <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} /> La rédaction a échoué : {etat.erreur ?? 'erreur inconnue'}
          </p>
          {boutonImporter}
        </div>
      )}

      {!etat.statut && !envoi && (
        <div style={{ marginTop: 10 }}>
          <p style={{ fontSize: 13, color: '#6b7280', margin: '0 0 12px', lineHeight: 1.55 }}>
            {rapportIa
              ? 'Activé pour cette réunion : dans la salle, cliquez « Enregistrer » (sur ordinateur). À l\'arrêt de l\'enregistrement, l\'IA rédige le compte rendu ici : résumé, décisions, actions à mener.'
              : 'Pas de compte rendu. Vous pouvez activer le rapport IA (menu « ⋯ » → Modifier), ou importer un enregistrement audio ou vidéo de la réunion (50 Mo maximum).'}
          </p>
          {boutonImporter}
        </div>
      )}

      {etat.statut === 'pret' && (
        traduction.chargement ? (
          <p style={{ fontSize: 13, color: '#6b7280', margin: '14px 0 0', display: 'flex', alignItems: 'center', gap: 6 }}><Loader2 size={14} className="tourne" /> Traduction en cours…</p>
        ) : traduction.erreur ? (
          <p style={{ fontSize: 13, color: '#991b1b', margin: '14px 0 0' }}>{traduction.erreur}</p>
        ) : rapport && (
          <div style={{ fontSize: 14, color: '#1f2937', lineHeight: 1.6 }}>
            <p style={{ margin: '14px 0 0', fontSize: 14.5 }}>{rapport.resume}</p>

            {rapport.points.length > 0 && (<>
              <h3 style={titreSection}>{FR.points}</h3>
              <ol style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 8 }}>
                {rapport.points.map((p, i) => <li key={i}><strong>{p.titre}</strong><div style={{ color: '#4b5563' }}>{p.details}</div></li>)}
              </ol>
            </>)}

            {rapport.decisions.length > 0 && (<>
              <h3 style={titreSection}>{FR.decisions}</h3>
              <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 6 }}>
                {rapport.decisions.map((d, i) => <li key={i} style={{ display: 'flex', gap: 8 }}><CheckCircle2 size={16} color="#16a34a" style={{ flexShrink: 0, marginTop: 3 }} /> {d}</li>)}
              </ul>
            </>)}

            {rapport.actions.length > 0 && (<>
              <h3 style={titreSection}>{FR.actions}</h3>
              <div style={{ overflowX: 'auto', border: '1px solid #f3f4f6', borderRadius: 10 }}>
                <table className="no-mobile-cards" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, minWidth: 480 }}>
                  <thead><tr style={{ background: '#f9fafb', textAlign: 'left' }}>
                    <th style={{ padding: '8px 12px' }}>Action</th><th style={{ padding: '8px 12px' }}>{FR.responsable}</th><th style={{ padding: '8px 12px' }}>{FR.echeance}</th>
                  </tr></thead>
                  <tbody>{rapport.actions.map((a, i) => (
                    <tr key={i} style={{ borderTop: '1px solid #f3f4f6' }}>
                      <td style={{ padding: '8px 12px', whiteSpace: 'normal' }}>{a.action}</td>
                      <td style={{ padding: '8px 12px', whiteSpace: 'normal', fontWeight: 600 }}>{a.responsable}</td>
                      <td style={{ padding: '8px 12px', whiteSpace: 'normal', color: '#4b5563' }}>{a.echeance}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </>)}

            {rapport.en_suspens.length > 0 && (<>
              <h3 style={titreSection}>{FR.enSuspens}</h3>
              <ul style={{ margin: 0, paddingLeft: 20 }}>{rapport.en_suspens.map((d, i) => <li key={i}>{d}</li>)}</ul>
            </>)}

            {rapport.prochaines_etapes && (<>
              <h3 style={titreSection}>{FR.prochainesEtapes}</h3>
              <p style={{ margin: 0 }}>{rapport.prochaines_etapes}</p>
            </>)}

            <p style={{ fontSize: 11.5, color: '#9ca3af', margin: '18px 0 0' }}>
              {FR.mention}{etat.genere_le ? ` Rédigé le ${new Date(etat.genere_le).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: TZ })}.` : ''}
            </p>
          </div>
        )
      )}
      <style>{`.tourne { animation: tourner 1s linear infinite; } @keyframes tourner { to { transform: rotate(360deg); } }`}</style>
    </section>
  )
}
