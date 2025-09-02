// src/pages/CommunityPage.jsx (updated)
import React, { useState, useEffect } from 'react'
import { useParams, Link } from 'react-router-dom'
import { PlusIcon, UserGroupIcon } from '@heroicons/react/24/outline'
import { useAuth } from '../contexts/AuthContext'
import {
  fetchCommunity,
  fetchPosts,
  joinCommunity,
  leaveCommunity,
  isMemberOfCommunity
} from '../lib/api'
import PostCard from '../components/PostCard'
import toast from 'react-hot-toast'

export default function CommunityPage() {
  const { communityName } = useParams() // assumes route like /r/:communityName
  const { user } = useAuth()

  const [community, setCommunity] = useState(null)
  const [posts, setPosts] = useState([])
  const [loading, setLoading] = useState(true)
  const [isMember, setIsMember] = useState(false)
  const [sortBy, setSortBy] = useState('hot')
  const [error, setError] = useState(null)

  // Load community info + posts
  useEffect(() => {
    let ignore = false
    async function load() {
      try {
        setLoading(true)
        setError(null)
        const [communityData, postsData] = await Promise.all([
          fetchCommunity(communityName),
          fetchPosts(sortBy, communityName),
        ])
        if (!ignore) {
          setCommunity(communityData || null)
          setPosts(Array.isArray(postsData) ? postsData : [])
        }
      } catch (e) {
        if (!ignore) setError(e.message || 'Failed to load community')
      } finally {
        if (!ignore) setLoading(false)
      }
    }
    load()
    return () => { ignore = true } // cleanup to avoid state updates after unmount
  }, [communityName, sortBy]) // refetch on param or sort change [2][3]

  // Check membership for authenticated users when we have a community id
  useEffect(() => {
    let ignore = false
    async function checkMembership() {
      if (!user || !community?.id) return
      try {
        const memberStatus = await isMemberOfCommunity(community.id)
        if (!ignore) setIsMember(Boolean(memberStatus))
      } catch (e) {
        if (!ignore) console.error('Error checking membership:', e)
      }
    }
    checkMembership()
    return () => { ignore = true }
  }, [user, community?.id]) // run when user or community id changes [2]

  const handleJoinLeave = async () => {
    if (!user) {
      toast.error('Please login to join communities')
      return
    }
    if (!community?.id) return

    try {
      if (isMember) {
        await leaveCommunity(community.id)
        setIsMember(false)
        setCommunity(prev => prev ? { ...prev, member_count: Math.max(0, (prev.member_count || 0) - 1) } : prev)
        toast.success(`Left r/${communityName}`)
      } else {
        await joinCommunity(community.id)
        setIsMember(true)
        setCommunity(prev => prev ? { ...prev, member_count: (prev.member_count || 0) + 1 } : prev)
        toast.success(`Joined r/${communityName}`)
      }
    } catch (e) {
      console.error('Error joining/leaving community:', e)
      toast.error('Failed to update membership')
    }
  }

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto p-4">
        <div className="animate-pulse">
          <div className="h-32 bg-gray-300 dark:bg-gray-700 rounded-lg mb-4"></div>
          <div className="h-8 bg-gray-300 dark:bg-gray-700 rounded w-1/3 mb-6"></div>
          <div className="space-y-4">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="h-24 bg-gray-300 dark:bg-gray-700 rounded-lg"></div>
            ))}
          </div>
        </div>
      </div>
    )
  }

  if (error || !community) {
    return (
      <div className="max-w-6xl mx-auto p-4">
        <div className="text-center py-12">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-4">
            Community Not Found
          </h2>
          <p className="text-gray-600 dark:text-gray-400 mb-6">
            The community r/{communityName} doesn't exist or has been removed.
          </p>
          <Link
            to="/"
            className="bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700 transition-colors"
          >
            Back to Home
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-6xl mx-auto p-4">
      <div className="flex flex-col lg:flex-row gap-6">
        {/* Main Content */}
        <div className="flex-1">
          {/* Community Header */}
          <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-6 mb-6">
            <div className="flex items-start justify-between">
              <div className="flex-1">
                <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-2">
                  r/{community.name}
                </h1>
                <h2 className="text-xl text-gray-700 dark:text-gray-300 mb-4">
                  {community.display_name}
                </h2>
                {community.description && (
                  <p className="text-gray-600 dark:text-gray-400 mb-4">
                    {community.description}
                  </p>
                )}
                <div className="flex items-center space-x-4 text-sm text-gray-500 dark:text-gray-400">
                  <div className="flex items-center">
                    <UserGroupIcon className="h-4 w-4 mr-1" />
                    {community.member_count?.toLocaleString?.() ?? community.member_count} members
                  </div>
                  <div>{community.post_count} posts</div>
                </div>
              </div>

              {user && (
                <button
                  onClick={handleJoinLeave}
                  className={`px-6 py-2 rounded-lg font-medium transition-colors ${
                    isMember
                      ? 'bg-gray-200 dark:bg-gray-700 text-gray-900 dark:text-white hover:bg-gray-300 dark:hover:bg-gray-600'
                      : 'bg-blue-600 text-white hover:bg-blue-700'
                  }`}
                >
                  {isMember ? 'Leave' : 'Join'}
                </button>
              )}
            </div>
          </div>

          {/* Create Post */}
          {user && (
            <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-4 mb-6">
              <Link
                to={`/submit?community=${communityName}`}
                className="flex items-center space-x-3 w-full p-3 text-left bg-gray-50 dark:bg-gray-700 rounded-lg border-2 border-dashed border-gray-300 dark:border-gray-600 hover:border-blue-500 dark:hover:border-blue-400 transition-colors"
              >
                <PlusIcon className="h-5 w-5 text-gray-500 dark:text-gray-400" />
                <span className="text-gray-500 dark:text-gray-400">
                  Create a post in r/{communityName}
                </span>
              </Link>
            </div>
          )}

          {/* Sort Options */}
          <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-4 mb-6">
            <div className="flex space-x-4">
              {['hot', 'new', 'top'].map((sort) => (
                <button
                  key={sort}
                  onClick={() => setSortBy(sort)}
                  className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                    sortBy === sort
                      ? 'bg-blue-600 text-white'
                      : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-700'
                  }`}
                >
                  {sort === 'hot' ? '🔥 Hot' : sort === 'new' ? '🆕 New' : '📈 Top'}
                </button>
              ))}
            </div>
          </div>

          {/* Posts */}
          {posts.length === 0 ? (
            <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-8 text-center">
              <h3 className="text-lg font-medium text-gray-900 dark:text-white mb-2">
                No posts yet in r/{communityName}
              </h3>
              <p className="text-gray-500 dark:text-gray-400 mb-4">
                Be the first to start a discussion in this community!
              </p>
              {user && (
                <Link
                  to={`/submit?community=${communityName}`}
                  className="inline-flex items-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                >
                  <PlusIcon className="h-4 w-4 mr-2" />
                  Create First Post
                </Link>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {posts.map((post) => (
                <PostCard key={post.id} post={post} />
              ))}
            </div>
          )}
        </div>

        {/* Sidebar */}
        <div className="lg:w-80">
          <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-6">
            <h3 className="font-bold text-gray-900 dark:text-white mb-4">
              About r/{community.name}
            </h3>

            <div className="space-y-4">
              <div>
                <div className="text-sm text-gray-500 dark:text-gray-400">Created</div>
                <div className="font-medium">
                  {new Date(community.created_at).toLocaleDateString()}
                </div>
              </div>

              <div>
                <div className="text-sm text-gray-500 dark:text-gray-400">Members</div>
                <div className="font-medium">
                  {community.member_count?.toLocaleString?.() ?? community.member_count}
                </div>
              </div>

              <div>
                <div className="text-sm text-gray-500 dark:text-gray-400">Posts</div>
                <div className="font-medium">{community.post_count}</div>
              </div>
            </div>

            {user && (
              <div className="mt-6 pt-6 border-t border-gray-200 dark:border-gray-700">
                <Link
                  to={`/submit?community=${communityName}`}
                  className="w-full bg-blue-600 text-white py-2 px-4 rounded-lg hover:bg-blue-700 transition-colors flex items-center justify-center"
                >
                  <PlusIcon className="h-4 w-4 mr-2" />
                  Create Post
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
