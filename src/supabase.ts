import { AuthApiError, createClient } from '@supabase/supabase-js'
import type {
  AppUndoTransaction,
  Borrower,
  DeletedLoanRecord,
  DeletedProfitTransaction,
  DeletedSavingsTransaction,
  Member,
  OtherProfit,
  ProfitCashout,
  ProfitTransfer,
  RemovedBorrowerTransaction,
} from './database'

export type SharedAppData = {
  members: Member[]
  borrowers: Borrower[]
  removedBorrowerTransactions: RemovedBorrowerTransaction[]
  profitTransfers: ProfitTransfer[]
  otherProfits: OtherProfit[]
  profitCashouts: ProfitCashout[]
  deletedSavingsTransactions: DeletedSavingsTransaction[]
  deletedProfitTransactions: DeletedProfitTransaction[]
  deletedLoans: DeletedLoanRecord[]
  undoTransactions: AppUndoTransaction[]
}

export type UserProfile = {
  id: string
  email: string
  name: string
  role: 'admin' | 'member'
  createdAt: string
}

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey)

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true,
    },
  })
  : null

const requireSupabase = () => {
  if (!supabase) {
    throw new Error('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.')
  }
  return supabase
}

export const signInWithPassword = async (email: string, password: string) => {
  const { data, error } = await requireSupabase().auth.signInWithPassword({ email, password })
  if (error) throw error
  return data
}

export const signOut = async () => {
  const { error } = await requireSupabase().auth.signOut()
  if (error) throw error
}

export const updatePassword = async (password: string) => {
  const { error } = await requireSupabase().auth.updateUser({ password })
  if (error) throw error
}

export const getCurrentUser = async () => {
  const { data, error } = await requireSupabase().auth.getUser()
  if (error) throw error
  return data.user
}

export const getUserProfile = async (userId: string): Promise<UserProfile> => {
  const { data, error } = await requireSupabase()
    .from('profiles')
    .select('id, email, name, role, created_at')
    .eq('id', userId)
    .single()
  if (error) throw error
  return {
    id: data.id,
    email: data.email,
    name: data.name,
    role: data.role,
    createdAt: data.created_at,
  }
}

export const getUserProfiles = async (): Promise<UserProfile[]> => {
  const { data, error } = await requireSupabase()
    .from('profiles')
    .select('id, email, name, role, created_at')
    .order('created_at')
  if (error) throw error
  return data.map((profile) => ({
    id: profile.id,
    email: profile.email,
    name: profile.name,
    role: profile.role,
    createdAt: profile.created_at,
  }))
}

export const loadSharedAppData = async (): Promise<SharedAppData | null> => {
  const { data, error } = await requireSupabase()
    .from('app_state')
    .select('data')
    .eq('id', 'shared')
    .maybeSingle()
  if (error) throw error
  return data?.data as SharedAppData | null
}

export const saveSharedAppData = async (state: SharedAppData) => {
  const { error } = await requireSupabase()
    .from('app_state')
    .upsert({ id: 'shared', data: state, updated_at: new Date().toISOString() })
  if (error) throw error
}

export const addOwnSavingsContribution = async (
  memberName: string,
  amount: number,
  date: string,
  recordedBy?: string,
  source?: 'member profit',
) => {
  const { error } = await requireSupabase().rpc('add_own_savings_contribution', {
    p_member_name: memberName,
    p_amount: amount,
    p_date: date,
    p_recorded_by: recordedBy ?? null,
    p_source: source ?? null,
  })
  if (error) throw error
}

export const verifyCurrentPassword = async (email: string, password: string) => {
  await signInWithPassword(email, password)
}

export const verifyPassword = async (password: string, account: { email: string }) => {
  try {
    await verifyCurrentPassword(account.email, password)
    return true
  } catch (error) {
    if (error instanceof AuthApiError && error.code === 'invalid_credentials') return false
    throw error
  }
}

export const inviteMember = async (email: string, name: string) => {
  const { data, error } = await requireSupabase().functions.invoke('manage-member', {
    body: { action: 'invite', email, name },
  })
  if (error) throw error
  if (!data?.success) throw new Error(data?.message ?? 'Could not invite this member.')
}

export const removeMemberAccount = async (email: string) => {
  const { data, error } = await requireSupabase().functions.invoke('manage-member', {
    body: { action: 'remove', email },
  })
  if (error) throw error
  if (!data?.success) throw new Error(data?.message ?? 'Could not remove this member account.')
}
