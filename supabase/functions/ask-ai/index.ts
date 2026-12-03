// Keeps the Gemini key off the client: the app sends the prompt, this adds the key and Google Search grounding.
// Secrets: GEMINI_API_KEY (required), ALLOWED_EMAILS (required, comma-separated), GEMINI_MODEL (optional).
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })

  const auth = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  })
  const { data } = await auth.auth.getUser()
  const allowed = (Deno.env.get('ALLOWED_EMAILS') ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)
  // Sign-ups may be open, so a valid login alone isn't enough to spend the quota.
  if (!data.user?.email || !allowed.includes(data.user.email.toLowerCase())) return json(403, { error: { message: 'Not allowed' } })

  const { prompt } = await req.json().catch(() => ({}))
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 4000) return json(400, { error: { message: 'Bad prompt' } })

  const key = Deno.env.get('GEMINI_API_KEY')
  if (!key) return json(500, { error: { message: 'GEMINI_API_KEY is not set' } })
  const model = Deno.env.get('GEMINI_MODEL') || 'gemini-flash-latest'
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], tools: [{ google_search: {} }], generationConfig: { temperature: 0.2 } }),
  })
  return new Response(await res.text(), { status: res.status, headers: { ...cors, 'Content-Type': 'application/json' } })
})
