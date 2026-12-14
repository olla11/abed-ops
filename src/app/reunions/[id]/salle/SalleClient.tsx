'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import SalleJitsi, { type AccesSalle } from '@/components/SalleJitsi'

export default function SalleClient({ id, titre }: { id: string; titre: string }) {
  const router = useRouter()
  const [acces, setAcces] = useState<AccesSalle | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)

  useEffect(() => {
    fetch(`/api/reunions/${id}/jeton`, { method: 'POST' })
      .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error ?? 'Accès impossible.'); setAcces(j) })
      .catch(e => setErreur(e.message))
  }, [id])

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
        <Link href={`/reunions/${id}`} style={{ fontSize: 13, color: 'var(--abed-muted)', textDecoration: 'none' }}>← Retour à la réunion</Link>
        <span style={{ fontSize: 14, fontWeight: 700, color: '#111827', overflowWrap: 'anywhere' }}>{titre}</span>
      </div>
      {erreur ? (
        <div className="card" style={{ color: '#991b1b', fontSize: 14 }}>⚠️ {erreur}</div>
      ) : !acces ? (
        <div className="card" style={{ fontSize: 14, color: 'var(--abed-muted)' }}>Préparation de la salle…</div>
      ) : (
        <SalleJitsi acces={acces} titre={titre} onQuitter={() => router.push(`/reunions/${id}`)} />
      )}
      <p style={{ fontSize: 11.5, color: '#9ca3af', marginTop: 8 }}>
        Pour enregistrer : menu « … » → « Démarrer l&apos;enregistrement » → enregistrer sur cet appareil (ordinateur, Chrome / Edge / Opera). Le fichier vidéo se télécharge à la fin.
      </p>
    </div>
  )
}
