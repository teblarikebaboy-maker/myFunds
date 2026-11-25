import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return json({ success: false, message: 'Method not allowed.' }, 405)

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const inviteRedirectUrl = Deno.env.get('INVITE_REDIRECT_URL')
  const authorization = request.headers.get('Authorization')
  if (!supabaseUrl || !anonKey || !serviceRoleKey || !authorization) {
    return json({ success: false, message: 'The member-management function is not configured.' }, 500)
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
  })
  const { data: userData, error: userError } = await userClient.auth.getUser()
  if (userError || !userData.user) return json({ success: false, message: 'Sign in is required.' }, 401)

  const { data: profile, error: profileError } = await userClient
    .from('profiles')
    .select('role')
    .eq('id', userData.user.id)
    .single()
  if (profileError || profile.role !== 'admin') {
    return json({ success: false, message: 'Only an administrator can manage member accounts.' }, 403)
  }

  let payload: { action?: string; email?: string; name?: string }
  try {
    payload = await request.json()
  } catch {
    return json({ success: false, message: 'Invalid request body.' }, 400)
  }
  const email = payload.email?.trim().toLowerCase()
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ success: false, message: 'Enter a valid email address.' }, 400)
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  if (payload.action === 'invite') {
    const name = payload.name?.trim()
    if (!name) return json({ success: false, message: 'Enter the member name.' }, 400)
    if (!inviteRedirectUrl) {
      return json({ success: false, message: 'Set the INVITE_REDIRECT_URL function secret before sending invites.' }, 500)
    }
    let page = 1
    while (true) {
      const { data, error } = await adminClient.auth.admin.listUsers({ page, perPage: 200 })
      if (error) return json({ success: false, message: error.message }, 500)
      if (data.users.some((user) => user.email?.toLowerCase() === email)) {
        return json({ success: true, alreadyExists: true })
      }
      if (data.users.length < 200) break
      page += 1
    }
    const { error } = await adminClient.auth.admin.inviteUserByEmail(email, {
      data: { name },
      redirectTo: inviteRedirectUrl,
    })
    if (error) return json({ success: false, message: error.message }, 400)
    return json({ success: true })
  }

  if (payload.action === 'remove') {
    let page = 1
    let userId: string | undefined
    while (!userId) {
      const { data, error } = await adminClient.auth.admin.listUsers({ page, perPage: 200 })
      if (error) return json({ success: false, message: error.message }, 500)
      const matchedUser = data.users.find((user) => user.email?.toLowerCase() === email)
      if (matchedUser) userId = matchedUser.id
      else if (data.users.length < 200) break
      else page += 1
    }
    if (userId === userData.user.id) {
      return json({ success: false, message: 'You cannot remove your own administrator account.' }, 400)
    }
    if (userId) {
      const { data: targetProfile, error: targetError } = await adminClient
        .from('profiles')
        .select('role')
        .eq('id', userId)
        .maybeSingle()
      if (targetError) return json({ success: false, message: targetError.message }, 500)
      if (targetProfile?.role === 'admin') {
        return json({ success: false, message: 'Administrator accounts cannot be removed as members.' }, 400)
      }
      const { error } = await adminClient.auth.admin.deleteUser(userId)
      if (error) return json({ success: false, message: error.message }, 500)
    }
    return json({ success: true })
  }

  return json({ success: false, message: 'Unsupported member action.' }, 400)
})

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}
