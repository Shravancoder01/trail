// src/pages/SavedPage.jsx
import React, { useEffect, useState } from 'react'
import PostCard from '../components/PostCard'
import { fetchSavedPosts, unsavePost } from '../lib/api'
import { useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'

export default function SavedPage() {
  const [posts, setPosts] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const queryClient = useQueryClient()

  useEffect(() => {
    let ignore = false
    async function load() {
      try {
        setLoading(true); setError(null)
        const data = await fetchSavedPosts()
        if (!ignore) setPosts(Array.isArray(data) ? data : [])
      } catch (e) {
        if (!ignore) setError(e.message || 'Failed to load saved posts')
      } finally {
        if (!ignore) setLoading(false)
      }
    }
    load()
    return () => { ignore = true }
  }, [])

  const handleUnsave = async (postId) => {
    try {
      await unsavePost(postId)
      setPosts(p => p.filter(x => x.id !== postId))
      queryClient.invalidateQueries({ queryKey: ['posts'] })
      toast.success('Removed from saved')
    } catch (e) {
      toast.error('Failed to remove')
    }
  }

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto p-4">
        <div className="space-y-4">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-4 animate-pulse">
              <div className="h-4 bg-gray-300 dark:bg-gray-600 rounded w-3/4 mb-2"></div>
              <div className="h-3 bg-gray-300 dark:bg-gray-600 rounded w-1/2"></div>
            </div>
          ))}
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="max-w-4xl mx-auto p-4">
        <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-4">
          <p className="text-red-700 dark:text-red-400">Error: {error}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-4xl mx-auto p-4">
      <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-6">Saved Posts</h1>
      {posts.length === 0 ? (
        <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-8 text-center">
          <p className="text-gray-600 dark:text-gray-400">No saved posts yet</p>
        </div>
      ) : (
        <div className="space-y-4">
          {posts.map((post) => (
            <div key={post.id} className="relative">
              <PostCard post={post} />
              <button
                onClick={() => handleUnsave(post.id)}
                className="absolute top-2 right-2 px-3 py-1 text-sm bg-gray-100 dark:bg-gray-700 rounded hover:bg-gray-200 dark:hover:bg-gray-600"
              >
                Unsave
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
