// Calendrier des fêtes : l'accueil de My ABED change d'habillage et de
// phrases pendant ces périodes (dates à l'heure du Bénin). Pour ajouter une
// fête à date fixe, il suffit d'ajouter une entrée à FETES.

export type Decor = 'noel' | 'nouvel_an' | 'femmes' | 'travail' | 'benin'

export type FeteActive = {
  cle: string
  decor: Decor
  salutation: string      // remplace « Bonjour »
  message: string         // phrase sous le prénom
  fond: string            // dégradé CSS de la bannière
  annee?: number          // pour « Bonne année 2027 »
}

type Jour = { mois: number; jour: number }
type Fete = {
  cle: string
  decor: Decor
  debut: Jour
  fin: Jour               // peut passer sur l'année suivante (décembre → janvier)
  textes: (d: { mois: number; jour: number; annee: number }) => { salutation: string; message: string; annee?: number }
  fond: string
}

const NOEL_FOND = 'linear-gradient(135deg, #7f1d1d 0%, #b91c1c 45%, #065f46 100%)'
const NOUVEL_AN_FOND = 'linear-gradient(135deg, #0f172a 0%, #312e81 55%, #6d28d9 100%)'

function joursAvant(d: { mois: number; jour: number; annee: number }, cible: Jour, anneeCible: number) {
  const a = Date.UTC(d.annee, d.mois - 1, d.jour)
  const b = Date.UTC(anneeCible, cible.mois - 1, cible.jour)
  return Math.round((b - a) / 86400000)
}

export const FETES: Fete[] = [
  {
    cle: 'noel', decor: 'noel', debut: { mois: 12, jour: 15 }, fin: { mois: 12, jour: 25 }, fond: NOEL_FOND,
    textes: d => {
      if (d.jour === 25) return { salutation: 'Joyeux Noël', message: 'Toute l\'équipe ABED vous souhaite un merveilleux Noël, entouré(e) de ceux qui vous sont chers. 🎄' }
      if (d.jour === 24) return { salutation: 'Joyeux réveillon', message: 'Ce soir c\'est le réveillon de Noël : profitez pleinement de ce moment de partage. ✨' }
      const j = joursAvant(d, { mois: 12, jour: 25 }, d.annee)
      return { salutation: 'Joyeuses fêtes', message: `Noël approche : plus que ${j} jour${j > 1 ? 's' : ''} ! Merci pour tout ce que vous avez accompli cette année. 🎁` }
    },
  },
  {
    cle: 'nouvel_an', decor: 'nouvel_an', debut: { mois: 12, jour: 26 }, fin: { mois: 1, jour: 15 }, fond: NOUVEL_AN_FOND,
    textes: d => {
      if (d.mois === 12) {
        const annee = d.annee + 1
        if (d.jour === 31) return { salutation: 'Bon réveillon', message: `Dernières heures de ${d.annee} : rendez-vous en ${annee} pour de nouveaux défis ensemble ! 🥂`, annee }
        const j = joursAvant(d, { mois: 1, jour: 1 }, annee)
        return { salutation: 'Bonne fin d\'année', message: `Plus que ${j} jour${j > 1 ? 's' : ''} avant ${annee}. Merci pour cette belle année à vos côtés ! 🎆`, annee }
      }
      if (d.jour === 1) return { salutation: 'Bonne et heureuse année', message: `Toute l'équipe ABED vous présente ses meilleurs vœux pour ${d.annee} : santé, joie et réussite ! 🎉`, annee: d.annee }
      return { salutation: 'Bonne année', message: `Meilleurs vœux pour ${d.annee} ! Que cette nouvelle année soit riche en projets et en réussites. 🌟`, annee: d.annee }
    },
  },
  {
    cle: 'femmes', decor: 'femmes', debut: { mois: 3, jour: 8 }, fin: { mois: 3, jour: 8 },
    fond: 'linear-gradient(135deg, #831843 0%, #be185d 55%, #db2777 100%)',
    textes: () => ({ salutation: 'Bonne journée internationale des droits des femmes', message: 'Aujourd\'hui, ABED célèbre l\'engagement et le talent de toutes les femmes. 💜' }),
  },
  {
    cle: 'travail', decor: 'travail', debut: { mois: 5, jour: 1 }, fin: { mois: 5, jour: 1 },
    fond: 'linear-gradient(135deg, #1e3a8a 0%, #1d4ed8 55%, #0369a1 100%)',
    textes: () => ({ salutation: 'Bonne fête du Travail', message: 'Merci à chacune et chacun pour son travail au service de nos missions. 💪' }),
  },
  {
    cle: 'benin', decor: 'benin', debut: { mois: 7, jour: 31 }, fin: { mois: 8, jour: 1 },
    fond: 'linear-gradient(135deg, #14532d 0%, #15803d 50%, #a16207 100%)',
    textes: d => d.jour === 1
      ? { salutation: 'Bonne fête de l\'Indépendance', message: 'Joyeuse fête nationale à tous ! Fiers de servir le Bénin ensemble. 🇧🇯' }
      : { salutation: 'Bonne veille de fête nationale', message: 'Demain, le Bénin célèbre son indépendance. Bonne fête à tous ! 🇧🇯' },
  },
]

// Date du jour au Bénin (UTC+1).
export function dateBenin(maintenant = new Date()) {
  const l = new Date(maintenant.getTime() + 3600000)
  return { annee: l.getUTCFullYear(), mois: l.getUTCMonth() + 1, jour: l.getUTCDate() }
}

function dansPeriode(d: { mois: number; jour: number }, debut: Jour, fin: Jour) {
  const v = d.mois * 100 + d.jour, a = debut.mois * 100 + debut.jour, b = fin.mois * 100 + fin.jour
  return a <= b ? v >= a && v <= b : v >= a || v <= b
}

export function feteActive(maintenant = new Date()): FeteActive | null {
  const d = dateBenin(maintenant)
  const f = FETES.find(x => dansPeriode(d, x.debut, x.fin))
  if (!f) return null
  return { cle: f.cle, decor: f.decor, fond: f.fond, ...f.textes(d) }
}
