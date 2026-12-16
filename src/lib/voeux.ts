import type { SupabaseClient } from '@supabase/supabase-js'
import { sendEmail } from '@/lib/resend'

// Vœux de Noël (25 décembre) et de Nouvel An (1er janvier) envoyés par
// email à chaque membre actif, personnalisés par l'IA (Gemini) selon son
// poste et ce qu'il a accompli dans l'année. Si l'IA ne répond pas, un
// message soigné générique (mais nominatif) est envoyé à la place.

export type FeteVoeux = 'noel' | 'nouvel_an'

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://my.abedong.org'
const ROLES: Record<string, string> = {
  superadmin: 'administrateur système', admin: 'administrateur', de: 'Directeur exécutif', dp: 'Directeur des programmes',
  caf: 'Chargé de l\'administration et des finances', aaf: 'Assistant administratif et financier', rh: 'Ressources humaines',
  manager: 'responsable d\'équipe', administrateur: 'membre du conseil d\'administration', missionnaire: 'membre de l\'équipe', prestataire: 'prestataire',
}

export type Personne = { id: string; prenoms: string | null; nom: string | null; civilite: string | null; email: string | null; fonction: string | null; role: string | null }
export type Bilan = {
  missions: number; lieux: string[]; tdrs: number; taches: number; signatures: number
  reunionsOrganisees: number; reunionsSuivies: number; joursBureau: number; dons: number; opportunites: number; demandes: number; timesheets: number
}

// Bilan de l'année pour tout le personnel, en quelques requêtes groupées.
export async function bilansAnnee(admin: SupabaseClient, annee: number): Promise<Map<string, Bilan>> {
  const debut = `${annee}-01-01T00:00:00Z`, fin = `${annee + 1}-01-01T00:00:00Z`
  const dansAnnee = (q: any, col = 'created_at') => q.gte(col, debut).lt(col, fin)
  const [missions, tdrs, taches, sig1, sig2, reuOrg, reuPres, badge, dons, bd, demandes, ts] = await Promise.all([
    dansAnnee(admin.from('missions').select('missionnaire_id, lieu')),
    dansAnnee(admin.from('tdrs').select('initiateur_id')),
    dansAnnee(admin.from('activites').select('assignee_id').eq('statut', 'termine')),
    dansAnnee(admin.from('signataires').select('profile_id').eq('signe', true), 'signe_le'),
    dansAnnee(admin.from('tdr_signataires').select('profile_id').not('signe_le', 'is', null), 'signe_le'),
    dansAnnee(admin.from('reunions').select('organisateur_id').eq('annulee', false)),
    dansAnnee(admin.from('reunion_presences').select('profile_id, reunion_id').not('profile_id', 'is', null), 'rejoint_le'),
    dansAnnee(admin.from('badge_pointages').select('profile_id').eq('type', 'entree').eq('statut', 'reussi'), 'horodatage'),
    dansAnnee(admin.from('dons').select('profile_id').eq('statut', 'confirme')),
    dansAnnee(admin.from('opportunites_bd').select('identifie_par')),
    dansAnnee(admin.from('demandes_paiement').select('demandeur_id')),
    dansAnnee(admin.from('timesheets').select('prestataire_id')),
  ])
  const bilans = new Map<string, Bilan>()
  const b = (id: string | null) => {
    if (!id) return null
    if (!bilans.has(id)) bilans.set(id, { missions: 0, lieux: [], tdrs: 0, taches: 0, signatures: 0, reunionsOrganisees: 0, reunionsSuivies: 0, joursBureau: 0, dons: 0, opportunites: 0, demandes: 0, timesheets: 0 })
    return bilans.get(id)!
  }
  for (const m of missions.data ?? []) { const x = b(m.missionnaire_id); if (x) { x.missions++; if (m.lieu && !x.lieux.includes(m.lieu) && x.lieux.length < 4) x.lieux.push(m.lieu) } }
  for (const t of tdrs.data ?? []) { const x = b(t.initiateur_id); if (x) x.tdrs++ }
  for (const t of taches.data ?? []) { const x = b(t.assignee_id); if (x) x.taches++ }
  for (const s of [...(sig1.data ?? []), ...(sig2.data ?? [])]) { const x = b(s.profile_id); if (x) x.signatures++ }
  for (const r of reuOrg.data ?? []) { const x = b(r.organisateur_id); if (x) x.reunionsOrganisees++ }
  const suivies = new Set<string>()
  for (const p of reuPres.data ?? []) { const k = `${p.profile_id}:${p.reunion_id}`; if (!suivies.has(k)) { suivies.add(k); const x = b(p.profile_id); if (x) x.reunionsSuivies++ } }
  for (const p of badge.data ?? []) { const x = b(p.profile_id); if (x) x.joursBureau++ }
  for (const d of dons.data ?? []) { const x = b(d.profile_id); if (x) x.dons++ }
  for (const o of bd.data ?? []) { const x = b(o.identifie_par); if (x) x.opportunites++ }
  for (const d of demandes.data ?? []) { const x = b(d.demandeur_id); if (x) x.demandes++ }
  for (const t of ts.data ?? []) { const x = b(t.prestataire_id); if (x) x.timesheets++ }
  return bilans
}

function resumeBilan(bl: Bilan | undefined): string {
  if (!bl) return 'Aucune activité particulière enregistrée dans My ABED cette année.'
  const l: string[] = []
  if (bl.missions) l.push(`${bl.missions} mission(s)${bl.lieux.length ? ` (notamment à ${bl.lieux.join(', ')})` : ''}`)
  if (bl.tdrs) l.push(`${bl.tdrs} termes de référence (TdR) initiés`)
  if (bl.taches) l.push(`${bl.taches} tâche(s) menée(s) à terme dans le Hub`)
  if (bl.signatures) l.push(`${bl.signatures} document(s) signé(s)`)
  if (bl.reunionsOrganisees) l.push(`${bl.reunionsOrganisees} réunion(s) organisée(s)`)
  if (bl.reunionsSuivies) l.push(`${bl.reunionsSuivies} réunion(s) suivie(s)`)
  if (bl.joursBureau) l.push(`${bl.joursBureau} jour(s) de présence au bureau`)
  if (bl.opportunites) l.push(`${bl.opportunites} opportunité(s) de financement identifiée(s)`)
  if (bl.timesheets) l.push(`${bl.timesheets} rapport(s) d'activité / timesheet(s)`)
  if (bl.dons) l.push(`${bl.dons} don(s) au club ABED Héritage`)
  return l.length ? l.join(' ; ') : 'Aucune activité particulière enregistrée dans My ABED cette année.'
}

// ── Rédaction personnalisée (Gemini) ──
const API = 'https://generativelanguage.googleapis.com'
let modeleEnCache: string | null = null
async function modele(cle: string) {
  if (modeleEnCache) return modeleEnCache
  const j = await fetch(`${API}/v1beta/models?key=${cle}&pageSize=200`).then(r => r.json()).catch(() => ({}))
  const dispo: string[] = (j?.models ?? []).filter((m: any) => (m.supportedGenerationMethods ?? []).includes('generateContent'))
    .map((m: any) => m.name as string).filter((n: string) => !/tts|image|live|embedding|audio/i.test(n))
  modeleEnCache = dispo.find(n => /gemini-2\.5-flash$/.test(n)) ?? dispo.find(n => /flash/.test(n)) ?? dispo[0] ?? null
  return modeleEnCache
}

export async function messageVoeux(fete: FeteVoeux, p: Personne, bilan: Bilan | undefined, anneeBilan: number): Promise<string[]> {
  const prenom = (p.prenoms ?? '').trim().split(/\s+/)[0] || 'cher collègue'
  const poste = p.fonction?.trim() || ROLES[p.role ?? ''] || 'membre de l\'équipe'
  const cher = /^(Mme|Mlle|Madame|Mademoiselle)/i.test(p.civilite ?? '') ? 'Chère' : /^(M\.|Monsieur|Dr|Pr)/i.test(p.civilite ?? '') ? 'Cher' : 'Cher(e)'
  const repli = fete === 'noel'
    ? [`${cher} ${prenom},`, `En cette période de Noël, toute l'équipe ABED tient à vous remercier pour votre engagement en tant que ${poste} tout au long de ${anneeBilan}.`, 'Nous vous souhaitons un joyeux Noël, plein de chaleur et de partage auprès de vos proches.']
    : [`${cher} ${prenom},`, `Merci pour tout ce que vous avez apporté à ABED en ${anneeBilan} en tant que ${poste}.`, `Nous vous souhaitons une excellente année ${anneeBilan + 1} : santé, joie et pleine réussite dans vos projets, personnels comme professionnels.`]
  const cle = process.env.GEMINI_API_KEY
  if (!cle) return repli
  try {
    const m = await modele(cle)
    if (!m) return repli
    const consigne = `Tu écris au nom de la Direction de l'ONG ABED (Bénin) un message de ${fete === 'noel' ? 'vœux de Joyeux Noël' : `vœux de Bonne année ${anneeBilan + 1}`} à un membre de l'équipe.
Destinataire : ${prenom} (${p.civilite ?? ''} ${p.prenoms ?? ''} ${p.nom ?? ''}), poste : ${poste}.
Ce qu'il/elle a fait en ${anneeBilan} selon My ABED : ${resumeBilan(bilan)}.

Rédige un message chaleureux, sincère et professionnel, en français, vouvoiement, 90 à 150 mots, en 3 ou 4 courts paragraphes :
1) une salutation avec le prénom ("Cher ${prenom}," ou "Chère ${prenom}," selon la civilité, sinon "Cher(e)"),
2) une reconnaissance personnalisée de sa contribution liée à son poste, en citant 1 ou 2 éléments concrets du bilan s'il y en a (sans énumérer tous les chiffres, sans paraître comptable),
3) des vœux ${fete === 'noel' ? 'de joyeux Noël et de bonnes fêtes' : `pour ${anneeBilan + 1}, avec un mot d'encouragement pour l'année à venir`}.
Ne mets ni signature, ni objet. N'invente aucune réalisation qui ne figure pas dans le bilan. Si le bilan est vide, reste général et bienveillant.
Réponds en JSON : {"paragraphes": ["...", "..."]}`
    const r = await fetch(`${API}/v1beta/${m}:generateContent?key=${cle}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: consigne }] }],
        generationConfig: { temperature: 0.8, responseMimeType: 'application/json', responseSchema: { type: 'OBJECT', properties: { paragraphes: { type: 'ARRAY', items: { type: 'STRING' } } }, required: ['paragraphes'] } },
      }),
    })
    const j = await r.json()
    const texte = j?.candidates?.[0]?.content?.parts?.map((x: any) => x.text ?? '').join('') ?? ''
    const paragraphes = (JSON.parse(texte).paragraphes as string[]).map(s => s.trim()).filter(Boolean)
    return paragraphes.length >= 2 ? paragraphes : repli
  } catch (e) {
    console.error('[voeux] message IA impossible, message générique utilisé :', e)
    return repli
  }
}

function echapper(s: string) {
  return s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
}

export function emailVoeux(fete: FeteVoeux, paragraphes: string[], anneeVoeux: number) {
  const noel = fete === 'noel'
  const sujet = noel ? '🎄 Joyeux Noël de la part de toute l\'équipe ABED' : `🎆 Bonne et heureuse année ${anneeVoeux} !`
  const bandeau = noel
    ? `<div style="background:linear-gradient(135deg,#7f1d1d,#b91c1c 55%,#065f46);padding:34px 28px;text-align:center;border-radius:14px 14px 0 0">
         <div style="font-size:46px;line-height:1">🎅🎄🎁</div>
         <h1 style="color:#fff;font-size:26px;margin:14px 0 0;font-family:Georgia,serif">Joyeux Noël</h1>
       </div>`
    : `<div style="background:linear-gradient(135deg,#0f172a,#312e81 55%,#6d28d9);padding:34px 28px;text-align:center;border-radius:14px 14px 0 0">
         <div style="font-size:42px;line-height:1">🎆🥂🎉</div>
         <h1 style="color:#fcd34d;font-size:30px;margin:14px 0 0;font-family:Georgia,serif">Bonne année ${anneeVoeux}</h1>
       </div>`
  const html = `
<div style="background:#f3f4f6;padding:24px 12px;font-family:Arial,sans-serif">
  <div style="max-width:560px;margin:0 auto;background:#fff;border-radius:14px;box-shadow:0 4px 20px rgba(0,0,0,.06)">
    ${bandeau}
    <div style="padding:28px 30px 10px;color:#1f2937;font-size:15px;line-height:1.7">
      ${paragraphes.map(p => `<p style="margin:0 0 14px">${echapper(p)}</p>`).join('')}
      <p style="margin:22px 0 4px">Avec toute notre reconnaissance,</p>
      <p style="margin:0;font-weight:700;color:#065f46">La Direction et toute l'équipe de ABED-ONG</p>
    </div>
    <div style="padding:18px 30px 28px;text-align:center">
      <a href="${APP_URL}/accueil" style="display:inline-block;background:#16a34a;color:#fff;text-decoration:none;padding:11px 26px;border-radius:8px;font-size:14px;font-weight:700">Ouvrir My ABED</a>
    </div>
  </div>
  <p style="text-align:center;font-size:11px;color:#9ca3af;margin:14px 0 0">ABED-ONG · my.abedong.org</p>
</div>`
  return { sujet, html }
}

// Envoie les vœux à tout le personnel actif (une seule fois par personne,
// fête et année). Rédaction IA en parallèle par petits groupes.
export async function envoyerVoeux(admin: SupabaseClient, fete: FeteVoeux, anneeVoeux: number) {
  const anneeBilan = fete === 'noel' ? anneeVoeux : anneeVoeux - 1
  const { data: personnes } = await admin.from('profiles')
    .select('id, prenoms, nom, civilite, email, fonction, role')
    .eq('archived', false).is('registration_status', null).not('email', 'is', null)
  const { data: deja } = await admin.from('voeux_envoyes').select('profile_id').eq('fete', fete).eq('annee', anneeVoeux)
  const dejaEnvoyes = new Set((deja ?? []).map(d => d.profile_id))
  const aTraiter = (personnes ?? []).filter(p => !dejaEnvoyes.has(p.id)) as Personne[]
  const bilans = await bilansAnnee(admin, anneeBilan)

  let envoyes = 0, erreurs = 0
  for (let i = 0; i < aTraiter.length; i += 4) {
    await Promise.all(aTraiter.slice(i, i + 4).map(async p => {
      // Réservation d'abord : une relance de la tâche ne renverra jamais deux fois.
      const { error: dejaPris } = await admin.from('voeux_envoyes').insert({ profile_id: p.id, fete, annee: anneeVoeux })
      if (dejaPris) return
      try {
        const paragraphes = await messageVoeux(fete, p, bilans.get(p.id), anneeBilan)
        const { sujet, html } = emailVoeux(fete, paragraphes, anneeVoeux)
        await sendEmail({ to: p.email!, subject: sujet, html })
        await admin.from('notifications').insert({
          user_id: p.id,
          titre: fete === 'noel' ? '🎄 Joyeux Noël !' : `🎆 Bonne année ${anneeVoeux} !`,
          message: 'Toute l\'équipe ABED vous a envoyé ses vœux par email.',
          lien: '/accueil',
        })
        envoyes++
      } catch (e) {
        erreurs++
        console.error('[voeux] envoi impossible pour', p.id, e)
        await admin.from('voeux_envoyes').delete().eq('profile_id', p.id).eq('fete', fete).eq('annee', anneeVoeux)
      }
    }))
  }
  return { envoyes, erreurs, dejaEnvoyes: dejaEnvoyes.size, total: (personnes ?? []).length }
}
