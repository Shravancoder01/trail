// src/pages/PopularPage.jsx (updated)
import React, { useEffect, useState } from 'react'
import PostCard from '../components/PostCard'
import { fetchPosts } from '../lib/api'

export default function PopularPage() {
  const [posts, setPosts] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    let ignore = false

    async function load() {
      try {
        setLoading(true)
        setError(null)
        // Equivalent to usePosts('popular')
        const data = await fetchPosts('popular', null)
        if (!ignore) setPosts(Array.isArray(data) ? data : [])
      } catch (e) {
        if (!ignore) setError(e.message || 'Failed to load posts')
      } finally {
        if (!ignore) setLoading(false)
      }
    }

    load()
    return () => { ignore = true } // cleanup to avoid state updates after unmount
  }, []) // fetch once for popular feed [3][6]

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
          <p className="text-red-700 dark:text-red-400">Error loading posts: {error}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-4xl mx-auto p-4">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">
          Popular Posts
        </h1>
        <p className="text-gray-600 dark:text-gray-400">
          The most upvoted posts across all communities
        </p>
      </div>

      {posts.length === 0 ? (
        <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-8 text-center">
          <h3 className="text-lg font-medium text-gray-900 dark:text-white mb-2">No popular posts yet</h3>
          <p className="text-gray-500 dark:text-gray-400">
            Posts with high vote counts will appear here
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {posts.map((post) => (
            <PostCard key={post.id} post={post} />
          ))}
        </div>
      )}
    </div>
  )
}
