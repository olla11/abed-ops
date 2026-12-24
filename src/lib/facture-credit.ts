// Facture générée par MyABED pour la feuille de temps annuelle d'un
// prestataire à crédit : calculée à partir des lignes de la feuille de temps
// (heures par domaine et par mois) et du barème en vigueur — même règle que
// le contrôle CAF (calculerHonoraireAnnuel), pour que facture et montant
// validé concordent. Rendu PDF sobre : seul le logo est en couleur.
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  calculerHonoraireAnnuel, type BaremeHonoraireRow, type PaliersCommunication,
} from '@/lib/bareme'
import { TITRE_LABELS } from '@/lib/roles'
import { LOGO_COLOR_PNG_B64 } from '@/lib/logo-color-b64'
import { nombreEnLettresFr } from '@/lib/nombre-en-lettres'
import type { LectureFeuilleTemps } from '@/lib/feuille-temps-annuelle'
import { BRITTANY_SIGNATURE_FONT_DATA_URI } from '@/lib/signature-font-data'
import { formatSignatureDisplayName } from '@/lib/signature-name'

export type FactureCredit = {
  numero: string
  date: string                 // AAAA-MM-JJ
  exercice: number
  prestataire: { nom: string; fonction: string; ifu: string | null; adresse: string | null; telephone: string | null; email: string | null }
  lignes: { domaine: string; heures: number; montant: number }[]
  heuresParMois: number[]
  totalHeures: number
  taux: number
  honoraires: number
  prime: number
  moisTravailles: number
  total: number
  source: 'bareme' | 'flat'
  avecPrime: boolean
  signeLe?: string             // ISO — dépôt (ou dernière correction) de la feuille : vaut signature du prestataire
}

// Une case de signature au bas de la facture. `le` vide = étape pas encore franchie.
export type SignatureFacture = {
  role: string
  prenoms?: string | null
  nom?: string | null
  le?: string | null           // ISO ou AAAA-MM-JJ
}

export const ABED_FACTURATION = {
  nom: 'ABED-ONG',
  service: 'Administration et Finances',
  ifu: '6202228014151',
  adresse: 'Parakou, République du Bénin',
  telephone: '+229 01 94 79 32 34',
  email: 'finances@abedong.org',
}

/** Barème, paliers et taux de repli — mêmes paramètres que valider-caf. */
export async function chargerParametresHonoraires(supabase: SupabaseClient) {
  const [{ data: baremes }, { data: paliersRows }, { data: tauxRows }] = await Promise.all([
    supabase.from('bareme_honoraires').select('*'),
    supabase.from('parametres').select('cle, valeur')
      .in('cle', ['prime_comm_palier1_borne_max', 'prime_comm_palier1_montant', 'prime_comm_palier2_borne_max', 'prime_comm_palier2_montant', 'prime_comm_palier3_montant']),
    supabase.from('parametres').select('cle, valeur')
      .in('cle', ['taux_horaire_direct_fcfa', 'taux_horaire_credit_fcfa', 'taux_horaire_fcfa']),
  ])
  const pm = Object.fromEntries((paliersRows ?? []).map((r: any) => [r.cle, Number(r.valeur)]))
  const paliers: PaliersCommunication = {
    palier1_borne_max: pm['prime_comm_palier1_borne_max'] ?? 100,
    palier1_montant: pm['prime_comm_palier1_montant'] ?? 15000,
    palier2_borne_max: pm['prime_comm_palier2_borne_max'] ?? 200,
    palier2_montant: pm['prime_comm_palier2_montant'] ?? 25000,
    palier3_montant: pm['prime_comm_palier3_montant'] ?? 35000,
  }
  const tm = Object.fromEntries((tauxRows ?? []).map((r: any) => [r.cle, Number(r.valeur)]))
  return {
    baremes: (baremes ?? []) as BaremeHonoraireRow[],
    paliers,
    fallbackDirect: tm['taux_horaire_direct_fcfa'] ?? tm['taux_horaire_fcfa'] ?? 1500,
    fallbackCredit: tm['taux_horaire_credit_fcfa'] ?? tm['taux_horaire_fcfa'] ?? 1500,
  }
}

const aujourdhuiBenin = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Porto-Novo' })

/** Calcule (ou recalcule, en gardant numéro et date) la facture d'une feuille annuelle. */
export async function construireFactureCredit(admin: SupabaseClient, opts: {
  prestataireId: string
  exercice: number
  lecture: LectureFeuilleTemps
  existante?: Pick<FactureCredit, 'numero' | 'date'> & { avecPrime?: boolean } | null
  avecPrime?: boolean
}): Promise<FactureCredit> {
  const avecPrime = opts.avecPrime ?? opts.existante?.avecPrime ?? true
  const { data: p } = await admin.from('profiles')
    .select('nom, prenoms, titre, fonction, seniorite, type_emploi, ifu, adresse, ville, telephone, email')
    .eq('id', opts.prestataireId).single()
  const params = await chargerParametresHonoraires(admin)
  const calc = calculerHonoraireAnnuel({
    titre: p?.titre, seniorite: p?.seniorite, typeEmploi: p?.type_emploi,
    heuresParMois: opts.lecture.heuresParMois, avecPrime, ...params,
  })

  let numero = opts.existante?.numero
  if (!numero) {
    const { count } = await admin.from('soumissions').select('id', { count: 'exact', head: true })
      .eq('periode_annee', opts.exercice).not('facture_credit', 'is', null)
    numero = `F${String((count ?? 0) + 1).padStart(4, '0')}-${String(opts.exercice).slice(-2)}`
  }

  const nom = [p?.nom?.toUpperCase(), p?.prenoms].filter(Boolean).join(' ')
  const fonction = p?.fonction || (p?.titre ? (TITRE_LABELS as Record<string, string>)[p.titre] ?? '' : '')
  const adresse = [p?.adresse, p?.ville].filter(Boolean).join(', ') || null

  return {
    numero,
    date: opts.existante?.date ?? aujourdhuiBenin(),
    exercice: opts.exercice,
    prestataire: { nom, fonction, ifu: p?.ifu ?? null, adresse, telephone: p?.telephone ?? null, email: p?.email ?? null },
    lignes: opts.lecture.domaines.map(d => ({ domaine: d.domaine, heures: d.heures, montant: Math.round(d.heures * calc.taux) })),
    heuresParMois: opts.lecture.heuresParMois,
    totalHeures: opts.lecture.total,
    taux: calc.taux,
    honoraires: calc.montant - Math.round(calc.prime),
    prime: Math.round(calc.prime),
    moisTravailles: calc.moisTravailles,
    total: calc.montant,
    source: calc.source,
    avecPrime,
    signeLe: new Date().toISOString(),
  }
}

// ─── Rendu PDF ────────────────────────────────────────────────────────────
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
const fcfa = (n: number) => `${Math.round(n).toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ')}`
const h = (n: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: 2 }).replace(/\u202f|\u00a0/g, ' ')
const dateFr = (iso: string) => { const [a, m, j] = iso.slice(0, 10).split('-'); return `${j}/${m}/${a}` }

// Date (heure du Bénin) d'un horodatage ISO, ou date simple telle quelle.
const jourBenin = (iso: string) => dateFr(iso.length > 10
  ? new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Africa/Porto-Novo' }) : iso)

// Même rendu que les TdR, bons de commande et contrats : nom en cursive + date.
function caseSignature(s: SignatureFacture): string {
  const nom = `${s.prenoms ?? ''} ${s.nom ?? ''}`.trim()
  const cursif = formatSignatureDisplayName(s.prenoms, s.nom)
  const taille = Math.max(12, Math.min(19, Math.floor(300 / Math.max(cursif.length, 1))))
  return `<div class="sig-case">
      <div class="sig-role">${esc(s.role)}</div>
      <div class="sig-zone">${s.le ? `<span class="sig-cursive" style="font-size:${taille}pt">${esc(cursif)}</span>` : ''}</div>
      <div class="sig-nom">${esc(nom) || '&nbsp;'}</div>
      ${s.le ? `<div class="sig-ok">✓ Signé le ${jourBenin(s.le)}</div>` : '<div class="sig-att">En attente de signature</div>'}
    </div>`
}

export function factureCreditHtml(f: FactureCredit, opts: {
  signatures?: SignatureFacture[]
  approuveeLe?: string | null
  heuresRetenues?: number | null   // fixées par le superviseur
  montantValide?: number | null    // fixé par le/la CAF
  superviseurF?: boolean           // accords : superviseure / la CAF
  cafF?: boolean
} = {}): string {
  // Le superviseur peut retenir moins d'heures que la feuille : la facture
  // signée doit alors le dire, sinon les signatures porteraient sur un autre montant.
  const parSup = opts.superviseurF ? 'la superviseure' : 'le superviseur'
  const parCaf = opts.cafF ? 'la CAF' : 'le CAF'
  const ecartHeures = opts.heuresRetenues != null && Math.abs(opts.heuresRetenues - f.totalHeures) > 0.001
  const ecartMontant = opts.montantValide != null && Math.round(opts.montantValide) !== Math.round(f.total)
  const reserve = [
    ecartHeures ? `${h(opts.heuresRetenues!)} h retenues par ${parSup} sur ${h(f.totalHeures)} h déclarées` : '',
    ecartMontant ? `montant validé par ${parCaf} : ${fcfa(opts.montantValide!)} F CFA (${nombreEnLettresFr(Math.round(opts.montantValide!))} francs CFA)` : '',
  ].filter(Boolean).join(' ; ')
  const p = f.prestataire
  const lignes = f.lignes.map(l => `
      <tr><td>${esc(l.domaine)}</td><td class="n">${h(l.heures)}</td><td class="n">${fcfa(f.taux)}</td><td class="n">${fcfa(l.montant)}</td></tr>`).join('')
  const ecart = f.honoraires - f.lignes.reduce((s, l) => s + l.montant, 0)  // arrondis éventuels
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>Facture ${esc(f.numero)}</title>
<style>
  @page { size: A4; margin: 16mm 16mm 18mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 10pt; color: #1f1f1f; }
  .tete { display: flex; justify-content: space-between; align-items: flex-start; }
  .tete img { width: 70px; height: 70px; }
  .tete .org { font-size: 8.5pt; color: #595959; margin-top: 4px; }
  .titre { text-align: right; }
  .titre h1 { font-size: 22pt; letter-spacing: 3px; font-weight: 700; }
  .titre table { margin-left: auto; margin-top: 6px; border-collapse: collapse; }
  .titre td { padding: 2px 0 2px 12px; font-size: 9.5pt; }
  .titre td:first-child { color: #595959; text-align: right; }
  .objet { margin: 18px 0 14px; font-weight: 700; font-size: 10.5pt; }
  .parties { display: flex; gap: 28px; margin-bottom: 18px; }
  .parties > div { flex: 1; }
  .parties .lib { font-size: 8.5pt; text-transform: uppercase; letter-spacing: .08em; color: #595959; border-bottom: 1.5px solid #595959; padding-bottom: 3px; margin-bottom: 6px; }
  .parties p { line-height: 1.55; }
  .parties strong { font-size: 10.5pt; }
  table.l { width: 100%; border-collapse: collapse; }
  table.l th { background: #ececec; font-size: 9pt; text-align: left; padding: 7px 8px; border: 1px solid #c8c8c8; }
  table.l td { padding: 6px 8px; border: 1px solid #d6d6d6; vertical-align: top; }
  .n { text-align: right; white-space: nowrap; }
  tr.st td { background: #f4f4f4; font-weight: 700; }
  tr.tot td { background: #e2e2e2; font-weight: 700; font-size: 11.5pt; border-top: 2px solid #595959; border-bottom: 2px solid #595959; }
  .lettres { margin: 12px 0 4px; }
  .note { font-size: 8.5pt; color: #7f7f7f; margin-top: 4px; }
  @font-face { font-family: 'BrittanySignature'; src: url('${BRITTANY_SIGNATURE_FONT_DATA_URI}') format('truetype'); font-weight: normal; font-style: normal; }
  .reserve { margin-top: 10px; padding: 7px 10px; border: 1px solid #bfbfbf; background: #f4f4f4; font-weight: 700; }
  .sig { display: flex; gap: 14px; margin-top: 24px; break-inside: avoid; page-break-inside: avoid; }
  .sig-case { flex: 1 1 0; min-width: 0; border-top: 1px solid #bfbfbf; padding-top: 6px; }
  .sig-role { font-weight: 700; font-size: 9pt; }
  .sig-zone { height: 52px; display: flex; align-items: center; }
  .sig-cursive { font-family: 'BrittanySignature', cursive; line-height: 1; color: #1e3a8a; white-space: nowrap; }
  .sig-nom { font-size: 8.5pt; font-weight: 700; }
  .sig-ok { font-size: 8pt; color: #404040; margin-top: 2px; }
  .sig-att { font-size: 8pt; color: #9a9a9a; margin-top: 2px; }
  .pied { position: fixed; bottom: 0; left: 0; right: 0; text-align: center; font-size: 7.5pt; color: #9a9a9a; }
</style></head><body>
  <div class="tete">
    <div>
      <img src="data:image/png;base64,${LOGO_COLOR_PNG_B64}" alt="ABED-ONG">
      <div class="org">Prestation à crédit · exercice ${f.exercice}</div>
    </div>
    <div class="titre">
      <h1>FACTURE</h1>
      <table>
        <tr><td>N°</td><td><strong>${esc(f.numero)}</strong></td></tr>
        <tr><td>Date</td><td>${dateFr(f.date)}</td></tr>
        <tr><td>Exercice</td><td>${f.exercice}</td></tr>
      </table>
    </div>
  </div>

  <p class="objet">Objet : honoraires de prestation à crédit, exercice ${f.exercice} (1er janvier au 31 décembre)</p>

  <div class="parties">
    <div>
      <div class="lib">De</div>
      <p><strong>${esc(p.nom)}</strong><br>${esc(p.fonction)}${p.ifu ? `<br>IFU : ${esc(p.ifu)}` : ''}${p.adresse ? `<br>${esc(p.adresse)}` : ''}${p.telephone ? `<br>Tél. : ${esc(p.telephone)}` : ''}${p.email ? `<br>E-mail : ${esc(p.email)}` : ''}</p>
    </div>
    <div>
      <div class="lib">À</div>
      <p><strong>${ABED_FACTURATION.nom}</strong><br>${ABED_FACTURATION.service}<br>IFU : ${ABED_FACTURATION.ifu}<br>${ABED_FACTURATION.adresse}<br>Tél. : ${ABED_FACTURATION.telephone}<br>E-mail : ${ABED_FACTURATION.email}</p>
    </div>
  </div>

  <table class="l">
    <thead><tr><th>Référence (domaine d’activité)</th><th class="n">Heures</th><th class="n">Taux horaire (F CFA)</th><th class="n">Montant (F CFA)</th></tr></thead>
    <tbody>${lignes}
      ${ecart ? `<tr><td colspan="3">Arrondis</td><td class="n">${fcfa(ecart)}</td></tr>` : ''}
      <tr class="st"><td>Sous-total honoraires</td><td class="n">${h(f.totalHeures)}</td><td></td><td class="n">${fcfa(f.honoraires)}</td></tr>
      ${f.avecPrime !== false ? `<tr><td colspan="3">Frais de communication (barème, ${f.moisTravailles} mois travaillé${f.moisTravailles > 1 ? 's' : ''})</td><td class="n">${fcfa(f.prime)}</td></tr>` : ''}
      <tr class="tot"><td colspan="3" class="n">TOTAL À PAYER</td><td class="n">${fcfa(f.total)} F CFA</td></tr>
    </tbody>
  </table>

  <p class="lettres">Arrêtée la présente facture à la somme de <strong>${esc(nombreEnLettresFr(f.total))} francs CFA</strong>.</p>
  <p>Règlement par chèque bancaire au nom de : ${esc(p.nom)}</p>
  <p>Pièce jointe : feuille de temps annuelle ${f.exercice}${opts.approuveeLe ? `, approuvée par ${parSup} le ${jourBenin(opts.approuveeLe)}` : ''}</p>
  ${reserve ? `<p class="reserve">${esc(reserve.charAt(0).toUpperCase() + reserve.slice(1))}.</p>` : ''}
  ${f.source === 'flat' ? '<p class="note">Fonction non classée dans le barème : taux de repli appliqué, à confirmer par ' + parCaf + '.</p>' : ''}

  <div class="sig">
    ${(opts.signatures ?? []).map(caseSignature).join('')}
  </div>

  <div class="pied">Facture générée par MyABED à partir de la feuille de temps annuelle déposée · ${esc(f.numero)}</div>
</body></html>`
}

export async function genererFactureCreditPdf(f: FactureCredit, opts: Parameters<typeof factureCreditHtml>[1] = {}): Promise<Buffer> {
  const puppeteer = (await import('puppeteer-core')).default
  const chromium = (await import('@sparticuz/chromium')).default
  const browser = await puppeteer.launch({ args: chromium.args, executablePath: await chromium.executablePath(), headless: true })
  try {
    const page = await browser.newPage()
    await page.setContent(factureCreditHtml(f, opts), { waitUntil: 'load' })
    // Police de signature embarquée : attendre qu'elle soit prête avant d'imprimer.
    await page.evaluate(async () => { await document.fonts.ready })
    return Buffer.from(await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true }))
  } finally {
    await browser.close()
  }
}

/** Télécharge la feuille de temps déposée, la lit et calcule la facture. */
export async function factureDepuisFeuilleDeposee(admin: SupabaseClient, opts: {
  prestataireId: string
  exercice: number
  chemin: string
  existante?: Pick<FactureCredit, 'numero' | 'date'> & { avecPrime?: boolean } | null
  avecPrime?: boolean
}): Promise<{ facture: FactureCredit } | { erreur: string }> {
  if (!opts.chemin.startsWith(`${opts.prestataireId}/`)) return { erreur: 'Fichier de feuille de temps invalide.' }
  const { data: blob, error } = await admin.storage.from('timesheets').download(opts.chemin)
  if (error || !blob) return { erreur: 'Feuille de temps introuvable après envoi, réessayez.' }
  const XLSX = await import('xlsx')
  const { lireFeuilleTemps } = await import('@/lib/feuille-temps-annuelle')
  let lecture
  try {
    const wb = XLSX.read(new Uint8Array(await blob.arrayBuffer()), { type: 'array' })
    lecture = lireFeuilleTemps(XLSX, wb, opts.exercice)
  } catch {
    return { erreur: 'Le fichier n’est pas un classeur Excel lisible.' }
  }
  if (lecture.erreur) return { erreur: lecture.erreur }
  return { facture: await construireFactureCredit(admin, { ...opts, lecture }) }
}
