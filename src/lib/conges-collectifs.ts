import type { SupabaseClient } from '@supabase/supabase-js'
import { sendEmail } from '@/lib/resend'
import { debutJourLocal } from '@/lib/badge-jours'
import { estRH } from '@/lib/roles'
import { joursOuvresParAnnee, total } from '@/lib/jours-ouvres'

// Congé collectif (fermeture de fin d'année, pont…) : un congé « approuvé »
// est créé pour chaque membre du personnel, rattaché à la ligne
// conges_collectifs. Il apparaît donc partout comme un congé ordinaire
// (Mes congés, tableau de bord RH, historique et relances de badgeage).

export const peutGererCongesCollectifs = (role?: string | null) =>
  estRH(role) || ['admin', 'superadmin', 'de', 'dp', 'administrateur'].includes(role ?? '')

const pause = (ms: number) => new Promise(r => setTimeout(r, ms))
const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://my.abedong.org'
const echapper = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
const dateFr = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

// Ajoute (signe +1) ou retire (signe -1) des jours pris sur les soldes.
async function ajusterSoldes(admin: SupabaseClient, profileIds: string[], typeId: string, parAnnee: Record<number, number>, signe: 1 | -1) {
  if (!profileIds.length) return
  const { data: type } = await admin.from('types_conge').select('jours_annuels').eq('id', typeId).single()
  for (const [an, jours] of Object.entries(parAnnee)) {
    const annee = Number(an)
    const { data: existants } = await admin.from('soldes_conges').select('profile_id, jours_acquis, jours_pris')
      .eq('type_conge_id', typeId).eq('annee', annee).in('profile_id', profileIds)
    const parProfil = new Map((existants ?? []).map(s => [s.profile_id, s]))
    const lignes = profileIds.map(pid => {
      const e = parProfil.get(pid)
      return {
        profile_id: pid, type_conge_id: typeId, annee,
        jours_acquis: e?.jours_acquis ?? type?.jours_annuels ?? 30,
        jours_pris: Math.max(0, Number(e?.jours_pris ?? 0) + signe * jours),
      }
    })
    const { error } = await admin.from('soldes_conges').upsert(lignes, { onConflict: 'profile_id,type_conge_id,annee' })
    if (error) throw new Error(`Soldes : ${error.message}`)
  }
}

// La décision revient à la Direction Exécutive : l'email cite sa note de
// service, jamais le nom de la personne qui saisit le congé dans My ABED.
function phraseDecision(reference?: string | null) {
  const ref = reference?.trim()
  return `Conformément à la note de service${ref ? ` ${echapper(ref)}` : ''} de la Direction Exécutive.`
}

function emailConge(prenoms: string, titre: string, debut: string, fin: string, nbJours: number, decompter: boolean, reference: string | null, annule = false) {
  const sujet = annule ? `Congé collectif annulé : ${titre}` : `Congé collectif : ${titre}`
  const html = `
  <div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;background:#f9fafb;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden">
    <div style="background:#064e3b;color:white;padding:18px 24px">
      <div style="font-size:11px;font-weight:700;letter-spacing:.08em;opacity:.8">MY ABED · RESSOURCES HUMAINES</div>
      <div style="font-size:18px;font-weight:700;margin-top:2px">${annule ? 'Congé collectif annulé' : 'Congé collectif'}</div>
    </div>
    <div style="padding:22px 24px;font-size:14px;color:#374151;line-height:1.55">
      <p style="margin:0 0 12px">Bonjour ${echapper(prenoms)},</p>
      <p style="margin:0 0 16px">${annule
        ? `Le congé collectif ci-dessous a été <strong>annulé</strong>. Ces jours redeviennent des jours de travail normaux.`
        : `Un congé collectif a été accordé à l'ensemble du personnel. Il est déjà enregistré dans My ABED : vous n'avez aucune demande à faire.`}</p>
      <div style="background:white;border:1px solid #e5e7eb;border-radius:10px;padding:14px 16px">
        <div style="font-size:15px;font-weight:700;color:#111827">${echapper(titre)}</div>
        <div style="margin-top:4px">Du <strong>${dateFr(debut)}</strong><br>au <strong>${dateFr(fin)}</strong> inclus</div>
        <div style="margin-top:4px;color:#6b7280;font-size:13px">${nbJours} jour(s) ouvré(s)${annule ? '' : decompter ? ' · décompté(s) de votre solde de congé annuel' : ' · non décompté(s) de votre solde'}</div>
      </div>
      ${annule ? '' : `<p style="margin:16px 0 0;font-size:13px;color:#6b7280">Le badgeage n'est pas attendu pendant cette période.</p>`}
      <p style="margin:18px 0 0;text-align:center"><a href="${APP_URL}/conges" style="display:inline-block;background:#064e3b;color:white;padding:10px 20px;border-radius:8px;font-weight:700;text-decoration:none;font-size:13px">Voir mes congés</a></p>
      <p style="margin:16px 0 0;font-size:12px;color:#6b7280">${phraseDecision(reference)}</p>
    </div>
  </div>`
  return { sujet, html }
}

export type CreationCollectif = {
  titre: string; date_debut: string; date_fin: string
  decompter: boolean; nb_jours?: number | null
  exclus: string[]; prevenir_email: boolean
  reference_note?: string | null
}

export async function creerCongeCollectif(admin: SupabaseClient, auteurId: string, p: CreationCollectif) {

  const { data: type } = await admin.from('types_conge').select('id').eq('nom', 'Congé annuel').eq('actif', true).limit(1).maybeSingle()
  if (!type) throw new Error('Type « Congé annuel » introuvable.')

  // Jours ouvrés calculés, éventuellement corrigés à la main (fêtes mobiles) :
  // la correction est retirée de la dernière année concernée.
  const parAnnee = joursOuvresParAnnee(p.date_debut, p.date_fin)
  const calcule = total(parAnnee)
  const nbJours = p.nb_jours != null && p.nb_jours >= 0 ? p.nb_jours : calcule
  if (nbJours !== calcule) {
    const annees = Object.keys(parAnnee).map(Number).sort()
    const derniere = annees[annees.length - 1] ?? Number(p.date_debut.slice(0, 4))
    parAnnee[derniere] = Math.max(0, (parAnnee[derniere] ?? 0) + nbJours - calcule)
  }

  const { data: personnel } = await admin.from('profiles').select('id, prenoms, nom, email')
    .eq('archived', false).is('registration_status', null).neq('role', 'admin')
  const exclus = new Set(p.exclus)
  let cibles = (personnel ?? []).filter(x => !exclus.has(x.id))

  // Personne déjà en congé approuvé sur une partie de la période : on ne
  // superpose pas un 2e congé (double décompte, double ligne).
  const { data: chevauchements } = await admin.from('conges').select('profile_id')
    .eq('statut', 'approuve').lte('date_debut', p.date_fin).gte('date_fin', p.date_debut)
  const dejaEnConge = new Set((chevauchements ?? []).map(c => c.profile_id))
  const ignores = cibles.filter(x => dejaEnConge.has(x.id)).map(x => `${x.prenoms} ${x.nom}`)
  cibles = cibles.filter(x => !dejaEnConge.has(x.id))
  if (!cibles.length) throw new Error('Personne à mettre en congé (tout le monde est exclu ou déjà en congé sur cette période).')

  const { data: collectif, error: e1 } = await admin.from('conges_collectifs').insert({
    titre: p.titre, date_debut: p.date_debut, date_fin: p.date_fin, nb_jours: nbJours,
    type_conge_id: type.id, decompter: p.decompter, nb_personnes: cibles.length, cree_par: auteurId,
    reference_note: p.reference_note?.trim() || null,
  }).select('*').single()
  if (e1 || !collectif) throw new Error(e1?.message ?? 'Création impossible.')

  const maintenant = new Date().toISOString()
  const { error: e2 } = await admin.from('conges').insert(cibles.map(x => ({
    profile_id: x.id, type_conge_id: type.id, date_debut: p.date_debut, date_fin: p.date_fin,
    nb_jours: nbJours, motif: `Congé collectif — ${p.titre}`, statut: 'approuve',
    valideur_final_id: auteurId, valideur_final_le: maintenant,
    commentaire_valideur: p.decompter ? 'Congé collectif (décompté du solde annuel)' : 'Congé collectif (non décompté du solde)',
    conge_collectif_id: collectif.id,
  })))
  if (e2) { await admin.from('conges_collectifs').delete().eq('id', collectif.id); throw new Error(e2.message) }

  const ids = cibles.map(x => x.id)
  if (p.decompter) await ajusterSoldes(admin, ids, type.id, parAnnee, 1)

  // Les jours déjà passés de la période ont pu être marqués « non badgé »
  // par le contrôle de 18h : ces marqueurs n'ont plus lieu d'être.
  const debut = debutJourLocal(new Date(`${p.date_debut}T12:00:00Z`))
  const lendemainFin = new Date(`${p.date_fin}T12:00:00Z`); lendemainFin.setUTCDate(lendemainFin.getUTCDate() + 1)
  const { count: marqueursRetires } = await admin.from('badge_pointages').delete({ count: 'exact' })
    .eq('statut', 'non_badge').in('profile_id', ids)
    .gte('horodatage', debut.toISOString()).lt('horodatage', debutJourLocal(lendemainFin).toISOString())

  await admin.from('notifications').insert(cibles.map(x => ({
    user_id: x.id, titre: `Congé collectif : ${p.titre}`,
    message: `Du ${p.date_debut} au ${p.date_fin} (${nbJours} jour(s) ouvré(s)). Déjà enregistré, aucune demande à faire.`,
    lien: '/conges',
  })))

  let emails = 0
  if (p.prevenir_email) {
    for (const x of cibles) {
      if (!x.email) continue
      const { sujet, html } = emailConge(x.prenoms, p.titre, p.date_debut, p.date_fin, nbJours, p.decompter, p.reference_note ?? null)
      try { await sendEmail({ to: x.email, subject: sujet, html }); emails++ } catch (e) { console.error('[conge-collectif] email', e) }
      await pause(550) // Resend : 2 envois par seconde au maximum
    }
  }

  return { collectif, personnes: cibles.length, ignores, emails, marqueursRetires: marqueursRetires ?? 0 }
}

export async function annulerCongeCollectif(admin: SupabaseClient, _auteurId: string, id: string, prevenirEmail: boolean) {
  const { data: c } = await admin.from('conges_collectifs').select('*').eq('id', id).single()
  if (!c) throw new Error('Congé collectif introuvable.')
  const { data: lignes } = await admin.from('conges').select('profile_id, profile:profiles!profile_id(prenoms, email)').eq('conge_collectif_id', id)
  const personnes = (lignes ?? []) as unknown as { profile_id: string; profile: { prenoms: string; email: string | null } | null }[]

  if (c.decompter && c.type_conge_id) {
    const parAnnee = joursOuvresParAnnee(c.date_debut, c.date_fin)
    const calcule = total(parAnnee)
    if (Number(c.nb_jours) !== calcule) {
      const annees = Object.keys(parAnnee).map(Number).sort()
      const derniere = annees[annees.length - 1] ?? Number(String(c.date_debut).slice(0, 4))
      parAnnee[derniere] = Math.max(0, (parAnnee[derniere] ?? 0) + Number(c.nb_jours) - calcule)
    }
    await ajusterSoldes(admin, personnes.map(x => x.profile_id), c.type_conge_id, parAnnee, -1)
  }

  const { error } = await admin.from('conges_collectifs').delete().eq('id', id) // supprime aussi les congés (cascade)
  if (error) throw new Error(error.message)

  await admin.from('notifications').insert(personnes.map(x => ({
    user_id: x.profile_id, titre: `Congé collectif annulé : ${c.titre}`,
    message: `Le congé collectif du ${c.date_debut} au ${c.date_fin} a été annulé.`, lien: '/conges',
  })))

  if (prevenirEmail) {
    for (const x of personnes) {
      if (!x.profile?.email) continue
      const { sujet, html } = emailConge(x.profile.prenoms, c.titre, c.date_debut, c.date_fin, Number(c.nb_jours), c.decompter, c.reference_note ?? null, true)
      try { await sendEmail({ to: x.profile.email, subject: sujet, html }) } catch (e) { console.error('[conge-collectif] email', e) }
      await pause(550)
    }
  }
  return { personnes: personnes.length }
}
