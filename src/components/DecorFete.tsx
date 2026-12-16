'use client'
import type { Decor } from '@/lib/fetes'

// Décors de la bannière d'accueil pendant les fêtes (illustrations maison
// en SVG : aucune image externe ni droit d'auteur). Animations coupées si
// l'utilisateur a demandé moins de mouvement dans son système.

const STYLE = `
  .fete-decor { position: absolute; inset: 0; pointer-events: none; overflow: hidden; border-radius: inherit; }
  .fete-illus { position: absolute; right: 36px; top: 50%; transform: translateY(-50%); width: 190px; height: 190px; }
  .flocon { position: absolute; top: -12px; color: rgba(255,255,255,.85); animation: flocon-chute linear infinite; }
  @keyframes flocon-chute { to { transform: translateY(420px) rotate(220deg); } }
  .feu { transform-origin: center; animation: feu-eclat 2.6s ease-out infinite; }
  @keyframes feu-eclat { 0% { transform: scale(.1); opacity: 0 } 15% { opacity: 1 } 70% { opacity: .9 } 100% { transform: scale(1); opacity: 0 } }
  .pere-noel { animation: balance 4s ease-in-out infinite; transform-origin: 50% 90%; }
  @keyframes balance { 0%,100% { transform: rotate(-3deg) } 50% { transform: rotate(3deg) } }
  @media (max-width: 768px) {
    .fete-illus { width: 96px; height: 96px; right: 10px; top: auto; bottom: 8px; transform: none; opacity: .95; }
    .hero-accueil:has(.fete-decor) { padding-bottom: 104px !important; }
    .fete-message { max-width: none !important; }
  }
  @media (prefers-reduced-motion: reduce) { .flocon, .feu, .pere-noel { animation: none !important; } .flocon { display: none; } }
`

function Neige() {
  const flocons = Array.from({ length: 22 }, (_, i) => ({
    gauche: (i * 47) % 100, taille: 8 + (i * 7) % 10, duree: 7 + (i * 3) % 7, delai: -((i * 13) % 12),
  }))
  return <>{flocons.map((f, i) => (
    <span key={i} className="flocon" style={{ left: `${f.gauche}%`, fontSize: f.taille, animationDuration: `${f.duree}s`, animationDelay: `${f.delai}s` }}>❄</span>
  ))}</>
}

function PereNoel() {
  return (
    <svg className="fete-illus" viewBox="0 0 200 200" aria-hidden="true">
      <g className="pere-noel">
        {/* Bonnet */}
        <path d="M46 94 C56 42 104 16 148 36 C162 43 168 58 165 74 C152 63 136 60 121 66 C138 76 148 86 150 94 Z" fill="#dc2626" />
        <path d="M46 94 C56 42 104 16 148 36 C140 40 120 44 104 60 C90 72 76 84 70 94 Z" fill="#b91c1c" opacity=".55" />
        <circle cx="165" cy="76" r="12" fill="#fff" />
        <rect x="38" y="84" width="124" height="24" rx="12" fill="#fff" />
        {/* Visage */}
        <circle cx="100" cy="128" r="36" fill="#fcd5b5" />
        <circle cx="87" cy="120" r="4.2" fill="#1f2937" />
        <circle cx="113" cy="120" r="4.2" fill="#1f2937" />
        <circle cx="78" cy="133" r="7" fill="#fca5a5" opacity=".7" />
        <circle cx="122" cy="133" r="7" fill="#fca5a5" opacity=".7" />
        {/* Barbe et moustache */}
        <path d="M60 128 C58 176 82 194 100 194 C118 194 142 176 140 128 C132 146 118 152 100 152 C82 152 68 146 60 128 Z" fill="#fff" />
        <ellipse cx="89" cy="143" rx="13" ry="7" fill="#f3f4f6" />
        <ellipse cx="111" cy="143" rx="13" ry="7" fill="#f3f4f6" />
        <circle cx="100" cy="134" r="7" fill="#ef4444" />
        <path d="M92 158 Q100 164 108 158" stroke="#9ca3af" strokeWidth="2" fill="none" strokeLinecap="round" />
      </g>
    </svg>
  )
}

function FeuArtifice({ annee }: { annee?: number }) {
  const eclats = [
    { x: 40, y: 50, c: '#fbbf24', d: '0s' }, { x: 150, y: 40, c: '#f472b6', d: '.9s' },
    { x: 100, y: 95, c: '#60a5fa', d: '1.7s' }, { x: 160, y: 120, c: '#a3e635', d: '.4s' },
  ]
  return (
    <svg className="fete-illus" viewBox="0 0 200 200" aria-hidden="true">
      {eclats.map((e, i) => (
        <g key={i} className="feu" style={{ animationDelay: e.d, transformBox: 'fill-box' }}>
          {Array.from({ length: 12 }, (_, k) => {
            const a = (k / 12) * Math.PI * 2
            return <line key={k} x1={e.x} y1={e.y} x2={e.x + Math.cos(a) * 30} y2={e.y + Math.sin(a) * 30} stroke={e.c} strokeWidth="3" strokeLinecap="round" />
          })}
          <circle cx={e.x} cy={e.y} r="4" fill="#fff" />
        </g>
      ))}
      {annee && (
        <text x="100" y="185" textAnchor="middle" fontSize="44" fontWeight="900" fill="#fcd34d" style={{ fontFamily: 'inherit', letterSpacing: 2 }}>{annee}</text>
      )}
    </svg>
  )
}

function DrapeauBenin() {
  return (
    <svg className="fete-illus" viewBox="0 0 200 200" aria-hidden="true">
      <g transform="translate(20 50) rotate(-6 80 50)">
        <rect x="0" y="0" width="64" height="100" fill="#008751" />
        <rect x="64" y="0" width="96" height="50" fill="#fcd116" />
        <rect x="64" y="50" width="96" height="50" fill="#e8112d" />
        <rect x="0" y="0" width="160" height="100" fill="none" stroke="rgba(255,255,255,.6)" strokeWidth="2" />
      </g>
    </svg>
  )
}

function Embleme({ texte }: { texte: string }) {
  return <div className="fete-illus" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 110, lineHeight: 1 }} aria-hidden="true">{texte}</div>
}

export default function DecorFete({ decor, annee }: { decor: Decor; annee?: number }) {
  return (
    <div className="fete-decor">
      <style>{STYLE}</style>
      {decor === 'noel' && <><Neige /><PereNoel /></>}
      {decor === 'nouvel_an' && <FeuArtifice annee={annee} />}
      {decor === 'benin' && <DrapeauBenin />}
      {decor === 'femmes' && <Embleme texte="💐" />}
      {decor === 'travail' && <Embleme texte="🛠️" />}
    </div>
  )
}
