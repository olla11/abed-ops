import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest, type NextFetchEvent } from 'next/server'
import { logRequest } from '@/lib/audit-log'

export async function proxy(req: NextRequest, event: NextFetchEvent) {
  try {
    return await proxyInterne(req, event)
  } catch (err) {
    // Filet de sécurité global : ce middleware tourne sur CHAQUE navigation
    // de l'application. Une exception non rattrapée ici (où que ce soit
    // dans la fonction — pas seulement l'appel Supabase déjà protégé plus
    // bas) faisait planter la requête entière sans aucune page d'erreur
    // propre : le navigateur affichait "Cette page n'a pas pu s'afficher",
    // y compris pour une action déjà réussie côté serveur (ex. une tâche
    // créée dans le Hub), ne se réparant qu'au rechargement manuel suivant.
    // En dernier recours on laisse passer la requête telle quelle : chaque
    // page protégée vérifie de toute façon elle-même la session côté
    // serveur (voir les `redirect('/login')` dans les pages), donc ça ne
    // contourne pas la sécurité, ça évite seulement un plantage dur ici.
    console.error('[proxy] erreur non rattrapée, requête laissée passer :', err)
    return NextResponse.next({ request: req })
  }
}

async function proxyInterne(req: NextRequest, event: NextFetchEvent) {
  let res = NextResponse.next({ request: req })
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'https://placeholder.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? 'placeholder',
    {
      cookies: {
        getAll() {
          const header = req.headers.get('cookie') ?? ''
          if (!header) return []
          return header.split(';').map(c => {
            const idx = c.indexOf('=')
            return idx === -1
              ? { name: c.trim(), value: '' }
              : { name: c.slice(0, idx).trim(), value: c.slice(idx + 1).trim() }
          })
        },
        setAll(cookiesToSet) {
          res = NextResponse.next({ request: req })
          cookiesToSet.forEach(({ name, value, options }) => res.cookies.set(name, value, options))
        },
      },
    }
  )

  // getUser() valide le jeton auprès du serveur Supabase Auth et, si le
  // jeton d'accès est expiré mais le refresh token encore valide, le
  // rafraîchit et persiste les nouveaux cookies via setAll() ci-dessus.
  // getSession() (utilisé auparavant) lit le jeton localement sans jamais
  // le rafraîchir depuis le middleware : dès qu'un jeton d'accès expirait,
  // toute requête tombant dans cette fenêtre (PATCH compris — ex. Section
  // VIII des évaluations qui échouait silencieusement en "Erreur réseau")
  // était redirigée vers /login en 307, même avec une session par ailleurs
  // valide côté client.
  //
  // Si le jeton de rafraîchissement stocké est invalide/périmé (session
  // révoquée, cookie corrompu...), getUser() lève une AuthApiError —
  // sans ce filet, ça plantait cette fonction pour TOUTE requête de
  // l'utilisateur concerné (y compris /login), le bloquant derrière une
  // page d'erreur générique sans jamais pouvoir se reconnecter.
  let user = null
  try {
    const result = await supabase.auth.getUser()
    user = result.data.user
  } catch {
    user = null
  }
  const path = req.nextUrl.pathname
  const isPublic =
    path.startsWith('/login') ||
    path.startsWith('/auth/') ||
    path.startsWith('/api/auth/') ||
    path.startsWith('/signatures/externe') ||
    path.startsWith('/api/signatures/externe') ||
    path.startsWith('/verify/om') ||
    path.startsWith('/api/verify/om') ||
    // Consultation de l'OM d'un missionnaire hors système, sans compte —
    // accès par jeton (voir om-externe-token.ts), jamais de session ici.
    // /api/om-pdf reste aussi accessible aux sessions normales : la route
    // fait elle-même la vérification (session OU jeton), le middleware ne
    // fait que ne pas la bloquer en amont pour le cas sans session.
    path.startsWith('/om/externe') ||
    path.startsWith('/api/om-pdf') ||
    // Enregistrement de présence des visiteurs — lien/QR public, jamais de
    // session (le visiteur n'a pas de compte My ABED).
    path.startsWith('/presence/') ||
    // Invités externes d'une réunion en visioconférence — lien avec jeton,
    // sans compte (la route vérifie elle-même le jeton et la fenêtre horaire).
    path.startsWith('/reunion/externe/') ||
    // Réponse Oui / Non / Peut-être depuis l'email et abonnement agenda : lien signé.
    path.startsWith('/reunion/reponse/') ||
    path.startsWith('/email-icones/') ||
    path === '/api/reunions/reponse' ||
    path.startsWith('/api/agenda/') ||
    path.startsWith('/api/reunions/externe/') ||
    path.startsWith('/api/presence/') ||
    // Tâches planifiées (Vercel Cron, ou tout appel serveur-à-serveur type
    // pg_cron/pg_net) : jamais de session utilisateur sur ces appels, donc
    // sans cette exception le middleware les redirigeait vers /login avant
    // même d'atteindre la route — leur propre vérification CRON_SECRET
    // (dans chaque route) reste le vrai garde-fou, pas la session.
    path.startsWith('/api/cron/') ||
    // CGU et politique de confidentialité — doivent rester lisibles par les
    // visiteurs et signataires externes sans compte, pas seulement le personnel connecté.
    path.startsWith('/conditions-utilisation') ||
    path.startsWith('/politique-confidentialite')

  if (!user && !isPublic) {
    return NextResponse.redirect(new URL('/login', req.url))
  }

  // Compte inscrit mais pas encore activé par l'administration : bloqué ici,
  // côté serveur, et plus seulement sur l'écran de connexion (une session
  // ouverte autrement, ex. après un « mot de passe oublié », pouvait sinon
  // naviguer dans l'application). Le marqueur est tenu à jour par la base
  // (trigger sync_compte_en_attente) dans les métadonnées d'authentification.
  if (user?.app_metadata?.compte_en_attente && !isPublic) {
    if (path.startsWith('/api/')) {
      return NextResponse.json({ error: 'Compte en attente d\'activation' }, { status: 403 })
    }
    return NextResponse.redirect(new URL('/login?attente=1', req.url))
  }

  // Journal d'audit : trace toute requête d'un utilisateur connecté (navigation
  // comprise). Écrit après coup via waitUntil — ne retarde jamais la réponse.
  // Les requêtes de simple préchargement de lien (survol) sont ignorées pour
  // ne pas polluer le journal d'entrées qui ne correspondent à aucune action réelle.
  if (user && req.headers.get('next-router-prefetch') !== '1') {
    event.waitUntil(logRequest({
      userId: user.id,
      method: req.method,
      path: path + req.nextUrl.search,
      ip: req.headers.get('x-forwarded-for') ?? req.headers.get('x-real-ip'),
      userAgent: req.headers.get('user-agent'),
    }))
  }

  return res
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}