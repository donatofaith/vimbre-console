import { createClient } from '@supabase/supabase-js'

const allowedOrigins = new Set([
  'https://admin.vimbre.com',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  Deno.env.get('CONSOLE_ALLOWED_ORIGIN'),
].filter((value): value is string => Boolean(value)))

Deno.serve(async (req: Request) => {
  const origin = req.headers.get('origin')
  const headers = {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    'Vary': 'Origin',
    'Access-Control-Allow-Origin': origin && allowedOrigins.has(origin) ? origin : 'https://admin.vimbre.com',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  }
  const respond = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers })
  if (origin && !allowedOrigins.has(origin)) return respond(403, { ok: false, code: 'access_denied' })
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (req.method !== 'POST') return respond(405, { ok: false, code: 'invalid_input' })

  const token = req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]
  if (!token) return respond(401, { ok: false, code: 'sign_in' })
  const url = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const brevoKey = Deno.env.get('BREVO_API_KEY')
  const senderEmail = Deno.env.get('BREVO_SENDER_EMAIL')
  if (!url || !anonKey || !brevoKey || !senderEmail) {
    console.error('Support notification configuration is incomplete')
    return respond(503, { ok: false, code: 'email_unavailable' })
  }

  try {
    const text = await req.text()
    if (text.length > 2048) return respond(400, { ok: false, code: 'invalid_input' })
    const payload = JSON.parse(text)
    if (!payload || typeof payload.ticket_id !== 'string' || !/^[0-9a-f-]{36}$/i.test(payload.ticket_id)) {
      return respond(400, { ok: false, code: 'invalid_input' })
    }

    const client = createClient(url, anonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data: identity, error: authError } = await client.auth.getUser(token)
    if (authError || !identity.user?.email_confirmed_at || identity.user.is_anonymous) {
      return respond(401, { ok: false, code: 'sign_in' })
    }

    // This RPC enforces the Console's confirmed user, MFA, live-session and staff-role checks.
    const { data, error } = await client.rpc('console_stage_one', {
      p_action: 'support_detail',
      p_payload: { ticket_id: payload.ticket_id },
    })
    if (error || !data?.ok || !data.data?.ticket || !Array.isArray(data.data.messages)) {
      return respond(403, { ok: false, code: 'access_denied' })
    }
    const ticket = data.data.ticket
    const messages = data.data.messages
    const latest = messages[messages.length - 1]
    if (!latest || latest.sender_kind !== 'staff' || !ticket.customer_email) {
      return respond(409, { ok: false, code: 'no_staff_reply' })
    }

    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': brevoKey, 'Content-Type': 'application/json', 'Accept': 'application/json' },
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify({
        sender: { email: senderEmail, name: Deno.env.get('BREVO_SENDER_NAME') || 'Vimbre Support' },
        to: [{ email: ticket.customer_email, name: ticket.customer_name || undefined }],
        subject: `Vimbre support replied to ticket #${ticket.ticket_number}`,
        textContent: `Hello ${ticket.customer_name || 'there'},\n\nVimbre Support has replied to your request: "${ticket.subject}".\n\nSign in to Vimbre and open Help and support to read the reply and continue the conversation.\n\nhttps://vimbre.com/app/help\n\nVimbre Support`,
      }),
    })
    if (!response.ok) {
      console.error('Brevo support notification failed', { status: response.status })
      return respond(502, { ok: false, code: 'email_failed' })
    }
    return respond(200, { ok: true, delivery: 'accepted' })
  } catch (error) {
    console.error('Support notification failed', { kind: error instanceof Error ? error.name : 'UnknownError' })
    return respond(503, { ok: false, code: 'unavailable' })
  }
})
