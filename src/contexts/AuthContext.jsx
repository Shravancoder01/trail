import { createContext, useContext, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

const AuthContext = createContext(null)

export const useAuth = () => {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider')
  return ctx
}

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)

  // 1) Initial user (network-verified)
  useEffect(() => {
    const init = async () => {
      const { data: { user }, error } = await supabase.auth.getUser()
      if (error) console.warn('getUser error:', error)
      setUser(user || null)
      setLoading(false)
    }
    init()
  }, [])

  // 2) Auth listener: DO NOT await Supabase queries here
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      console.log('Auth event:', event)
      setUser(session?.user ?? null)
      if (event === 'SIGNED_OUT') setProfile(null)
      // no awaited DB calls here
    })
    return () => subscription?.unsubscribe()
  }, [])

  // 3) Fetch/create profile WHEN user changes (safe place for Supabase ops)
  useEffect(() => {
    const run = async () => {
      if (!user) return
      const { data, error, status } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .single()
      if (!error && data) {
        setProfile(data)
        return
      }
      // Not found -> create (PGRST116/406 path)
      if (status === 406 || error?.code === 'PGRST116') {
        const username = user.user_metadata?.username || `user_${user.id.slice(-8)}`
        const { data: created, error: insertErr } = await supabase
          .from('profiles')
          .insert({ id: user.id, username, display_name: username })
          .select()
          .single()
        if (!insertErr) setProfile(created || null)
        else console.error('Create profile error:', insertErr)
      } else if (error) {
        console.error('Get profile error:', error)
      }
    }
    run()
  }, [user])

  return (
    <AuthContext.Provider value={{ user, profile, loading }}>
      {children}
    </AuthContext.Provider>
  )
}
