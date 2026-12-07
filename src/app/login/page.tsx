'use client'
export const dynamic = 'force-dynamic'
import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Eye, EyeOff, Loader2 } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { createClient } from '@/lib/supabase-client'
import { useLocale } from 'next-intl'
import AuthToast from '@/components/AuthToast'

export default function LoginPage() {
  const router = useRouter()
  const supabase = createClient()
  const t = useTranslations('login')
  const locale = useLocale()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)

  // Renvoyé ici par le middleware parce que le compte n'est pas encore
  // activé : on ferme la session restée ouverte et on explique pourquoi.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('attente') !== '1') return
    supabase.auth.signOut().catch(() => {})
    setErr('Votre compte est en attente d\'activation par l\'administrateur système. Vous serez notifié(e) par email dès que votre accès sera configuré.')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function signIn(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true); setErr('')
    // setLoading(false) n'est appelé que sur les sorties d'erreur ci-dessous —
    // jamais juste après signInWithPassword : le bouton restait sinon
    // réactivé pendant tout l'aller-retour suivant (vérification du compte),
    // laissant une fenêtre où un second clic relançait une connexion en
    // double sans que rien ne le signale à l'écran.
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) { setLoading(false); setErr(error.message); return }

    // must_change_password n'est plus vérifié ici : /accueil fait déjà ce
    // contrôle et redirige si besoin — un aller-retour réseau en moins avant
    // de naviguer.
    const { data: profile } = await supabase
      .from('profiles').select('registration_status').eq('id', data.user.id).single()

    // Email déjà confirmé par un autre chemin (ex. lien « mot de passe
    // oublié », qui confirme aussi l'adresse) : l'inscription restait
    // bloquée à « email non confirmé » sans jamais arriver chez
    // l'administration. On la fait passer en attente d'activation.
    if (profile?.registration_status === 'pending_email' && data.user.email_confirmed_at) {
      await fetch('/api/auth/confirm-registration', { method: 'POST' }).catch(() => {})
      await supabase.auth.signOut()
      setLoading(false)
      setErr('Votre compte est en attente d\'activation par l\'administrateur système. Vous serez notifié(e) par email dès que votre accès sera configuré.')
      return
    }
    if (profile?.registration_status === 'pending_email') {
      await supabase.auth.signOut()
      setLoading(false)
      setErr('Veuillez confirmer votre adresse email avant de vous connecter.')
      return
    }
    if (profile?.registration_status === 'pending_activation') {
      await supabase.auth.signOut()
      setLoading(false)
      setErr('Votre compte est en attente d\'activation par l\'administrateur système. Vous serez notifié(e) par email dès que votre accès sera configuré.')
      return
    }
    // Filet de sécurité : si la session précédente s'est terminée autrement
    // qu'en cliquant sur "Déconnexion" (jeton expiré, fermeture de
    // l'onglet...), les cookies de simulation de rôle / usurpation posés par
    // un admin ne seraient jamais nettoyés — ce qui ferait réapparaître à
    // tort la bannière "Connecté en tant que..." à cette reconnexion.
    await fetch('/api/auth/clear-session-overrides', { method: 'POST' }).catch(() => {})
    try { sessionStorage.setItem('abed_auth_toast', JSON.stringify({ message: 'Connexion réussie !', variant: 'success' })) } catch { /* ignore */ }
    router.push('/accueil')
  }

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '16px',
      background: 'var(--abed-bg, #f4f6f9)',
    }}>
      <AuthToast />
      {/* Card */}
      <div style={{
        background: 'white',
        borderRadius: 18,
        boxShadow: '0 4px 32px rgba(0,0,0,0.10)',
        padding: 'clamp(20px, 6vw, 40px) clamp(16px, 5vw, 36px)',
        width: '100%',
        maxWidth: 400,
      }}>
        {/* Logo */}
        <div style={{ textAlign: 'center', marginBottom: 28 }}>
          <img
            src="data:image/png;base64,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"
            alt="Logo ABED"
            style={{ height: 56, maxWidth: 200, objectFit: 'contain' }}
          />
          <p style={{ fontSize: 14, color: '#6b7280', marginTop: 12, fontWeight: 500 }}>
            {t('title')}
          </p>
        </div>

        <form onSubmit={signIn} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Email */}
          <div>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6, color: '#374151' }}>
              {t('email')} <span style={{ color: 'var(--abed-danger)' }}>*</span>
            </label>
            <input
              className="input"
              type="email"
              placeholder={t('emailPlaceholder')}
              value={email}
              onChange={e => setEmail(e.target.value)}
              required
              style={{ width: '100%' }}
            />
          </div>

          {/* Password */}
          <div>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6, color: '#374151' }}>
              {t('password')} <span style={{ color: 'var(--abed-danger)' }}>*</span>
            </label>
            <div style={{ position: 'relative' }}>
              <input
                className="input"
                type={showPassword ? 'text' : 'password'}
                placeholder="••••••••"
                value={password}
                onChange={e => setPassword(e.target.value)}
                required
                style={{ width: '100%', paddingRight: 44 }}
              />
              <button
                type="button"
                onClick={() => setShowPassword(v => !v)}
                style={{
                  position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)',
                  background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af',
                  display: 'flex', alignItems: 'center',
                }}
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>

          {/* Forgot */}
          <div style={{ textAlign: 'right', marginTop: -8 }}>
            <a
              href="/auth/mot-de-passe-oublie"
              style={{ fontSize: 13, color: 'var(--abed-green)', textDecoration: 'none', fontWeight: 500 }}
            >
              {t('forgot')}
            </a>
          </div>

          {err && (
            <p style={{ color: 'var(--abed-danger)', fontSize: 13, margin: 0 }}>{err}</p>
          )}

          {/* Submit */}
          <button
            className="btn"
            type="submit"
            disabled={loading}
            style={{
              width: '100%', justifyContent: 'center',
              padding: '13px 0', fontSize: 15, fontWeight: 700, borderRadius: 12,
              marginTop: 4,
            }}
          >
            {loading ? <><Loader2 size={16} className="abed-spin" /> {t('loading')}</> : t('submit')}
          </button>
        </form>

        {/* Register link */}
        <p style={{ textAlign: 'center', fontSize: 13, color: '#6b7280', marginTop: 24, marginBottom: 0 }}>
          {t('noAccount')}{' '}
          <Link
            href="/auth/inscription"
            style={{ color: 'var(--abed-green)', fontWeight: 700, textDecoration: 'none' }}
          >
            {t('register')}
          </Link>
        </p>

        {/* Legal links */}
        <p style={{ textAlign: 'center', fontSize: 12, color: '#9ca3af', marginTop: 18, marginBottom: 0 }}>
          <Link href="/conditions-utilisation" style={{ color: '#9ca3af', textDecoration: 'underline' }}>
            Conditions d&apos;utilisation
          </Link>
          {' · '}
          <Link href="/politique-confidentialite" style={{ color: '#9ca3af', textDecoration: 'underline' }}>
            Politique de confidentialité
          </Link>
        </p>
      </div>
    </div>
  )
}
