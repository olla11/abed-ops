'use client'
import { useState } from 'react'
import dynamic from 'next/dynamic'
import { FileText, FileBarChart2, CreditCard, ClipboardList, BarChart3, CheckCircle2, ShieldCheck, Wallet, type LucideIcon } from 'lucide-react'
import MonEspaceNav from '@/components/MonEspaceNav'

const SoumissionForm = dynamic(() => import('@/components/SoumissionForm'), { ssr: false })
const ValidationManager = dynamic(() => import('@/components/ValidationManager'), { ssr: false })
const ValidationCAF = dynamic(() => import('@/components/ValidationCAF'), { ssr: false })
const RapportAllocationForm = dynamic(() => import('@/components/RapportAllocationForm'), { ssr: false })
const ValidationRapportsAAF = dynamic(() => import('@/components/ValidationRapportsAAF'), { ssr: false })
const ValidationTimesheetsDE = dynamic(() => import('@/components/ValidationTimesheetsDE'), { ssr: false })
const SoldeCredit = dynamic(() => import('@/components/SoldeCredit'), { ssr: false })

type Tab = {
  key: string
  icon: LucideIcon
  label: string
  desc: string
  count?: number
  color?: string
}

type Props = {
  role: string
  ongletInitial?: string
  userId: string
  typeEmploi: string | null
  managerId: string | null
  hasManager: boolean
  // pending counts
  countTimesheetsAValider: number
  countRapportsAValider: number
  countTimesheetsCAF: number
  countRapportsAAF: number
  countRapportsCAF: number
  countRapportsDE: number
  countTimesheetsDE: number
}

export default function TimesheetsClient({
  role, ongletInitial, userId, typeEmploi, managerId, hasManager,
  countTimesheetsAValider, countRapportsAValider, countTimesheetsCAF,
  countRapportsAAF, countRapportsCAF, countRapportsDE, countTimesheetsDE,
}: Props) {

  const estRapportMensuel = ['benevole', 'stagiaire_n1', 'stagiaire_n2', 'cdd', 'cdi'].includes(typeEmploi ?? '')
  const estPrestataire = ['prestataire_direct', 'prestataire_credit'].includes(typeEmploi ?? '')
  const estSalarie = ['cdd', 'cdi'].includes(typeEmploi ?? '')
  const estManager = ['manager', 'caf', 'admin', 'de', 'dp', 'aaf'].includes(role)
  // Les étapes AAF et CAF des rapports d'allocation sont désormais traitées
  // depuis le menu AAF dédié (/aaf/rapports-allocations) et le menu CAF Pro
  // (/caf/rapports-allocations) — "Mon espace" ne les affiche plus pour
  // AAF/CAF, seulement pour l'admin en secours technique.
  const showRapportsAllocationDansMonEspace = role === 'admin'
  // Idem pour la validation financière des timesheets (étape CAF exclusive,
  // sans équivalent AAF) : désormais dans le menu CAF Pro (/caf/timesheets).
  const showTimesheetsCAFDansMonEspace = role === 'admin'
  // Idem pour l'autorisation finale DE (timesheets et rapports d'allocation)
  // : désormais dans le menu DE (/de/timesheets, /de/rapports-allocations).
  const showTimesheetsDEDansMonEspace = role === 'admin'
  const showRapportsDEDansMonEspace = role === 'admin'

  // Construire les onglets selon les droits
  const tabs: Tab[] = []

  const estCredit = typeEmploi === 'prestataire_credit'

  // Soumission personnelle
  if (estPrestataire) {
    tabs.push({ key: 'mes_soumissions', icon: FileText, label: 'Mes soumissions', desc: 'Timesheets & livrables' })
  }

  // Solde crédit (prestataire à crédit uniquement)
  if (estCredit) {
    tabs.push({ key: 'mon_solde', icon: Wallet, label: 'Mon solde crédit', desc: 'Heures validées & versements' })
  }
  if (estRapportMensuel) {
    tabs.push({ key: 'mon_rapport', icon: FileBarChart2, label: 'Mon rapport mensuel', desc: estSalarie ? 'Fiche de paie' : 'Rapport d\'allocation' })
  }

  // Validation CAF financière (priorité haute) — admin en secours technique
  // uniquement ; la CAF elle-même la traite depuis /caf/timesheets.
  if (showTimesheetsCAFDansMonEspace) {
    tabs.push({
      key: 'caf_timesheets', icon: CreditCard, label: 'Timesheets & paiements',
      desc: 'Validation financière + paiements',
      count: countTimesheetsCAF, color: countTimesheetsCAF > 0 ? '#1e40af' : undefined,
    })
  }

  // Rapports allocation AAF (traité depuis /aaf/rapports-allocations)
  if (showRapportsAllocationDansMonEspace) {
    tabs.push({
      key: 'aaf_rapports', icon: ClipboardList, label: 'Rapports à traiter',
      desc: 'Fixer les montants d\'allocation',
      count: countRapportsAAF, color: countRapportsAAF > 0 ? '#6d28d9' : undefined,
    })
  }

  // Rapports allocation CAF (traité depuis /aaf/rapports-allocations)
  if (showRapportsAllocationDansMonEspace) {
    tabs.push({
      key: 'caf_rapports', icon: BarChart3, label: 'Rapports d\'allocation',
      desc: 'Validation des allocations',
      count: countRapportsCAF, color: countRapportsCAF > 0 ? '#6d28d9' : undefined,
    })
  }

  // Timesheets à autoriser DE — étape finale avant que la CAF puisse payer.
  if (showTimesheetsDEDansMonEspace) {
    tabs.push({
      key: 'de_timesheets', icon: ShieldCheck, label: 'Timesheets à autoriser',
      desc: 'Autorisation finale DE',
      count: countTimesheetsDE, color: countTimesheetsDE > 0 ? '#065f46' : undefined,
    })
  }

  // Rapports à autoriser DE
  if (showRapportsDEDansMonEspace) {
    tabs.push({
      key: 'de_rapports', icon: ShieldCheck, label: 'Rapports à autoriser',
      desc: 'Autorisation finale DE',
      count: countRapportsDE, color: countRapportsDE > 0 ? '#065f46' : undefined,
    })
  }

  // Validation technique (manager, AAF, CAF, DE, admin)
  if (estManager) {
    const totalTech = countTimesheetsAValider + countRapportsAValider
    tabs.push({
      key: 'validation_tech', icon: CheckCircle2, label: 'Validation technique',
      desc: 'Timesheets & rapports soumis',
      count: totalTech, color: totalTech > 0 ? '#b45309' : undefined,
    })
  }

  // Fallback: aucun onglet → accès limité
  if (tabs.length === 0) {
    return (
      <div className="card" style={{ borderLeft: '4px solid var(--abed-amber)' }}>
        <p style={{ fontSize: 14 }}>
          Votre profil ne donne pas accès à cette section. Contactez l'administration.
        </p>
      </div>
    )
  }

  // Onglet actif par défaut = premier onglet prioritaire
  // (ou celui demandé par le lien d'une notification)
  const defaultTab = tabs.find(t => t.key === ongletInitial)?.key ?? tabs[0].key
  const [activeTab, setActiveTab] = useState(defaultTab)

  const current = tabs.find(t => t.key === activeTab) ?? tabs[0]

  return (
    <div className="page-container">
    <div className="section-with-sidenav">
      <MonEspaceNav typeEmploi={typeEmploi} />
      <div className="section-content">
      {/* En-tête */}
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 22, fontWeight: 900, color: '#111827', margin: '0 0 4px' }}>
          Timesheets & Allocations
        </h1>
        <p style={{ fontSize: 13, color: 'var(--abed-muted)', margin: 0 }}>
          {tabs.length > 1
            ? 'Gérez vos soumissions et traitez les demandes selon vos responsabilités.'
            : 'Soumettez et suivez vos rapports.'}
        </p>
      </div>

      {/* Onglets sous forme de cartes */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
        gap: 10, marginBottom: 28,
      }}>
        {tabs.map(tab => {
          const active = activeTab === tab.key
          return (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              style={{
                background: active ? 'var(--abed-green)' : 'white',
                border: active ? '2px solid var(--abed-green)' : '2px solid #e5e7eb',
                borderRadius: 14, padding: '14px 16px',
                cursor: 'pointer', textAlign: 'left',
                transition: 'all 0.15s',
                boxShadow: active ? '0 4px 14px rgba(6,95,70,0.18)' : '0 1px 3px rgba(0,0,0,0.05)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 }}>
                <tab.icon size={22} color={active ? 'white' : (tab.color ?? '#6b7280')} strokeWidth={1.75} />
                {tab.count !== undefined && (
                  <span style={{
                    background: active ? 'rgba(255,255,255,0.25)' : (tab.count > 0 ? '#fef3c7' : '#f3f4f6'),
                    color: active ? 'white' : (tab.count > 0 ? '#92400e' : '#9ca3af'),
                    borderRadius: 999, padding: '2px 9px', fontSize: 12, fontWeight: 700,
                    border: active ? '1px solid rgba(255,255,255,0.3)' : (tab.count > 0 ? '1px solid #fcd34d' : '1px solid #e5e7eb'),
                  }}>
                    {tab.count}
                  </span>
                )}
              </div>
              <div style={{ fontSize: 13, fontWeight: 700, color: active ? 'white' : '#111827', marginBottom: 2 }}>
                {tab.label}
              </div>
              <div style={{ fontSize: 11, color: active ? 'rgba(255,255,255,0.75)' : '#9ca3af' }}>
                {tab.desc}
              </div>
            </button>
          )
        })}
      </div>

      {/* Contenu */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '16px 24px', borderBottom: '1px solid var(--abed-border)', background: '#f9fafb', display: 'flex', alignItems: 'center', gap: 8 }}>
          <current.icon size={16} color="var(--abed-green)" strokeWidth={2} />
          <span style={{ fontWeight: 700, fontSize: 15, color: '#111827' }}>{current.label}</span>
          {current.count !== undefined && current.count > 0 && (
            <span style={{ background: '#fef3c7', color: '#92400e', borderRadius: 999, padding: '1px 8px', fontSize: 12, fontWeight: 700, border: '1px solid #fcd34d' }}>
              {current.count} en attente
            </span>
          )}
        </div>
        <div style={{ padding: 24 }}>
          {activeTab === 'mes_soumissions' && (
            hasManager
              ? <SoumissionForm managerId={managerId!} typeEmploi={typeEmploi} />
              : <div style={{ background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: 10, padding: '16px 20px' }}>
                  <p style={{ fontSize: 14, color: '#92400e', margin: 0 }}>
                    Aucun responsable direct n'est défini sur votre profil.
                    Contactez l'administration pour qu'un manager vous soit attribué avant de soumettre.
                  </p>
                </div>
          )}
          {activeTab === 'mon_rapport' && <RapportAllocationForm typeEmploi={typeEmploi} />}
          {activeTab === 'mon_solde' && <SoldeCredit />}
          {activeTab === 'caf_timesheets' && <ValidationCAF />}
          {activeTab === 'aaf_rapports' && <ValidationRapportsAAF role="aaf" userId={userId} />}
          {activeTab === 'caf_rapports' && <ValidationRapportsAAF role="caf" userId={userId} />}
          {activeTab === 'de_timesheets' && <ValidationTimesheetsDE userId={userId} />}
          {activeTab === 'de_rapports' && <ValidationRapportsAAF role={role} userId={userId} />}
          {activeTab === 'validation_tech' && <ValidationManager />}
        </div>
      </div>
      </div>
    </div>
    </div>
  )
}
