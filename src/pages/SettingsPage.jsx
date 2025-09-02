// src/pages/SettingsPage.jsx
import React, { useEffect, useState } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { fetchUserProfile, updateUserProfile } from '../lib/api'
import { supabase } from '../lib/supabase'
import { useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'

export default function SettingsPage() {
  const { user } = useAuth()
  const qc = useQueryClient()

  const [form, setForm] = useState({ display_name: '', bio: '' })
  const [avatarUrl, setAvatarUrl] = useState('')
  const [uploading, setUploading] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let ignore = false
    async function load() {
      try {
        setLoading(true)
        if (!user?.user_metadata?.username) return
        const profile = await fetchUserProfile(user.user_metadata.username)
        if (!ignore && profile) {
          setForm({
            display_name: profile.display_name || '',
            bio: profile.bio || '',
          })
          setAvatarUrl(profile.avatar_url || '')
        }
      } catch (e) {
        if (!ignore) toast.error('Failed to load profile')
      } finally {
        if (!ignore) setLoading(false)
      }
    }
    load()
    return () => { ignore = true } // cleanup guard per React docs [4]
  }, [user])

  // inside SettingsPage.jsx
const uploadAvatar = async (file) => {
  if (!file || !user?.id) return
  try {
    setUploading(true)
    const ext = (file.name?.split('.').pop() || 'png').toLowerCase()
    const key = `${user.id}/${Date.now()}.${ext}` // bucket-relative key [3]
    const { error } = await supabase
      .storage
      .from('avatars')
      .upload(key, file, {
        upsert: true,
        contentType: file.type || 'image/png',
        cacheControl: '3600',
      }) // Standard Uploads flow [3]
    if (error) {
      console.error('Upload error:', error) // read message: e.g. "Invalid file path" or "Permission denied"
      throw error
    }
    const { data: { publicUrl } } = supabase.storage.from('avatars').getPublicUrl(key)
    setAvatarUrl(publicUrl)
    toast.success('Avatar updated')
  } catch {
    toast.error('Avatar upload failed')
  } finally {
    setUploading(false)
  }
}


  const save = async () => {
    try {
      const payload = { ...form, avatar_url: avatarUrl }
      await updateUserProfile(payload)
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['posts'] }),
        qc.invalidateQueries({ queryKey: ['user', user?.user_metadata?.username] }),
      ]) // refresh lists/dashboards after mutation [3]
      toast.success('Settings saved')
    } catch (e) {
      toast.error('Failed to save settings')
    }
  }

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto p-4">
        <div className="space-y-4 animate-pulse">
          <div className="h-10 bg-gray-300 dark:bg-gray-700 rounded" />
          <div className="h-32 bg-gray-300 dark:bg-gray-700 rounded" />
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-3xl mx-auto p-4 space-y-6">
      <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Settings</h1>

      <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-6 space-y-4">
        <div>
          <label className="block text-sm mb-2">Display name</label>
          <input
            className="input"
            value={form.display_name}
            onChange={(e) => setForm(f => ({ ...f, display_name: e.target.value }))}
          />
        </div>

        <div>
          <label className="block text-sm mb-2">Bio</label>
          <textarea
            className="input"
            rows={4}
            value={form.bio}
            onChange={(e) => setForm(f => ({ ...f, bio: e.target.value }))}
          />
        </div>

        <div>
          <label className="block text-sm mb-2">Avatar</label>
          <div className="flex items-center gap-4">
            <img
              src={avatarUrl || 'https://placehold.co/64x64?text=Avatar'}
              alt="avatar"
              className="h-16 w-16 rounded-full object-cover border border-gray-200 dark:border-gray-700"
            />
            <input
              type="file"
              accept="image/*"
              onChange={(e) => uploadAvatar(e.currentTarget.files?.[0] || null)}
              disabled={uploading}
            />
          </div>
          {uploading && <p className="text-sm text-gray-500 mt-1">Uploading…</p>}
        </div>

        <div className="flex justify-end">
          <button onClick={save} className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700">
            Save changes
          </button>
        </div>
      </div>
    </div>
  )
}
