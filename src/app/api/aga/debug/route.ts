import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase-server'
import { modelesTexteGemini } from '@/lib/gemini-modeles'

export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'non authentifié' }, { status: 401 })

  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) return NextResponse.json({ ok: false, problem: 'GEMINI_API_KEY absent' })

  const models = await modelesTexteGemini(apiKey).catch(() => [] as string[])
  const flashModel = models[0]
  if (!flashModel) {
    return NextResponse.json({ ok: false, problem: 'Aucun modèle Gemini texte disponible sur cette clé (ou erreur réseau)' })
  }

  const testRes = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/${flashModel}:generateContent?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: 'Dis bonjour.' }] }],
        generationConfig: { maxOutputTokens: 20 },
      }),
    }
  )

  const testBody = await testRes.json()
  const reply = testBody?.candidates?.[0]?.content?.parts?.[0]?.text ?? null

  return NextResponse.json({
    ok: testRes.ok,
    recommended_model: flashModel,
    candidats: models.slice(0, 6),
    reply,
    error: testRes.ok ? null : testBody,
  })
}
