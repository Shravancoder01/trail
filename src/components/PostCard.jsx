// src/components/PostCard.jsx
import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowUpIcon,
  ArrowDownIcon,
  ChatBubbleLeftIcon,
  ShareIcon,
  BookmarkIcon
} from '@heroicons/react/24/outline'
import {
  ArrowUpIcon as ArrowUpSolid,
  ArrowDownIcon as ArrowDownSolid
} from '@heroicons/react/24/solid'
import { formatDistanceToNow } from 'date-fns'
import { useAuth } from '../contexts/AuthContext'
import { useQueryClient } from '@tanstack/react-query'
import {
  voteOnPost,
  savePost,
  unsavePost,
  isPostSaved
} from '../lib/api'
import toast from 'react-hot-toast'

export default function PostCard({ post: initialPost }) {
  const { user } = useAuth()
  const queryClient = useQueryClient()

  // Local copies so the card updates immediately
  const [post, setPost] = useState(initialPost)
  const [isVoting, setIsVoting] = useState(false)

  // Save state
  const [isSaved, setIsSaved] = useState(false)
  const [saving, setSaving] = useState(false)

  const netVotes = (post.upvotes || 0) - (post.downvotes || 0)

  // Initialize saved state with a cleanup guard
  useEffect(() => {
    let ignore = false
    async function checkSaved() {
      try {
        if (!user) { if (!ignore) setIsSaved(false); return }
        const saved = await isPostSaved(post.id)
        if (!ignore) setIsSaved(!!saved)
      } catch {
        if (!ignore) setIsSaved(false)
      }
    }
    checkSaved()
    return () => { ignore = true }
  }, [post.id, user])

  const handleVote = async (voteType) => {
    if (!user) {
      toast.error('Please login to vote')
      return
    }
    if (isVoting) return
    setIsVoting(true)
    try {
      const newVote = await voteOnPost(post.id, voteType)
      setPost(prevPost => {
        let newUpvotes = prevPost.upvotes || 0
        let newDownvotes = prevPost.downvotes || 0
        if (prevPost.user_vote === 1) newUpvotes--
        if (prevPost.user_vote === -1) newDownvotes--
        if (newVote === 1) newUpvotes++
        if (newVote === -1) newDownvotes++
        return {
          ...prevPost,
          user_vote: newVote,
          upvotes: Math.max(0, newUpvotes),
          downvotes: Math.max(0, newDownvotes)
        }
      })
    } catch (error) {
      console.error('Error voting:', error)
      toast.error('Failed to vote')
    } finally {
      setIsVoting(false)
    }
  }

  // Share with Web Share API + clipboard fallback
  const handleShare = async () => {
    const url = `${window.location.origin}/post/${post.id}`
    try {
      const data = { title: post.title, text: `Check this post: ${post.title}`, url }
      if (navigator.share && (!navigator.canShare || navigator.canShare(data))) {
        await navigator.share(data) // must be user-initiated click
        toast.success('Share dialog opened')
        return
      }
      await navigator.clipboard.writeText(url) // secure context required
      toast.success('Link copied to clipboard!')
    } catch (error) {
      console.log('Share failed:', error)
      toast.error('Unable to share')
    }
  }

  // Save/Unsave
  const toggleSave = async () => {
    if (!user) {
      toast.error('Login required')
      return
    }
    setSaving(true)
    try {
      if (isSaved) {
        await unsavePost(post.id)
        setIsSaved(false)
      } else {
        await savePost(post.id)
        setIsSaved(true)
      }
      // Refresh lists that depend on saved or post aggregates
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['saved'] }),
        queryClient.invalidateQueries({ queryKey: ['posts'] }),
      ])
    } catch {
      toast.error('Failed to update saved state')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 hover:shadow-md transition-shadow">
      <div className="flex">
        {/* Vote Section */}
        <div className="flex flex-col items-center p-3 bg-gray-50 dark:bg-gray-700 rounded-l-lg">
          <button
            onClick={() => handleVote(1)}
            disabled={isVoting || !user}
            className={`p-1 rounded hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors ${
              post.user_vote === 1 ? 'text-orange-500' : 'text-gray-500 dark:text-gray-400'
            } ${!user ? 'cursor-not-allowed opacity-50' : ''}`}
          >
            {post.user_vote === 1 ? (
              <ArrowUpSolid className="h-5 w-5" />
            ) : (
              <ArrowUpIcon className="h-5 w-5" />
            )}
          </button>

          <span
            className={`text-sm font-medium ${
              netVotes > 0 ? 'text-orange-500' : netVotes < 0 ? 'text-blue-500' : 'text-gray-500 dark:text-gray-400'
            }`}
          >
            {netVotes}
          </span>

          <button
            onClick={() => handleVote(-1)}
            disabled={isVoting || !user}
            className={`p-1 rounded hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors ${
              post.user_vote === -1 ? 'text-blue-500' : 'text-gray-500 dark:text-gray-400'
            } ${!user ? 'cursor-not-allowed opacity-50' : ''}`}
          >
            {post.user_vote === -1 ? (
              <ArrowDownSolid className="h-5 w-5" />
            ) : (
              <ArrowDownIcon className="h-5 w-5" />
            )}
          </button>
        </div>

        {/* Content Section */}
        <div className="flex-1 p-4">
          {/* Post Meta */}
          <div className="flex items-center text-xs text-gray-500 dark:text-gray-400 mb-2">
            {post.communities && (
              <>
                <Link to={`/r/${post.communities.name}`} className="font-medium hover:underline">
                  r/{post.communities.name}
                </Link>
                <span className="mx-1">•</span>
              </>
            )}
            <span>Posted by</span>
            <Link to={`/user/${post.profiles?.username || 'deleted'}`} className="ml-1 hover:underline">
              u/{post.profiles?.username || 'deleted'}
            </Link>
            <span className="mx-1">•</span>
            <span>{formatDistanceToNow(new Date(post.created_at), { addSuffix: true })}</span>
          </div>

          {/* Post Title */}
          <Link to={`/post/${post.id}`}>
            <h3 className="text-lg font-medium text-gray-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
              {post.title}
            </h3>
          </Link>

          {/* Post Content Preview */}
          {post.content && (
            <p className="text-gray-700 dark:text-gray-300 mt-2 line-clamp-3">
              {post.content.substring(0, 200)}
              {post.content.length > 200 && '...'}
            </p>
          )}

          {/* Post URL Preview */}
          {post.url && (
            <a
              href={post.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block mt-2 text-blue-600 dark:text-blue-400 hover:underline text-sm"
            >
              {post.url}
            </a>
          )}

          {/* Post Actions */}
          <div className="flex items-center space-x-4 mt-3">
            <Link
              to={`/post/${post.id}`}
              className="flex items-center space-x-1 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition-colors"
            >
              <ChatBubbleLeftIcon className="h-4 w-4" />
              <span className="text-sm">{post.comment_count || 0} Comments</span>
            </Link>

            <button
              onClick={handleShare}
              className="flex items-center space-x-1 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition-colors"
            >
              <ShareIcon className="h-4 w-4" />
              <span className="text-sm">Share</span>
            </button>

            {user && (
              <button
                onClick={toggleSave}
                disabled={saving}
                className="flex items-center space-x-1 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition-colors disabled:opacity-50"
              >
                <BookmarkIcon className="h-4 w-4" />
                <span className="text-sm">{isSaved ? 'Unsave' : 'Save'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
