// src/pages/PostDetail.jsx
import React, { useState, useEffect } from 'react'
import { useParams, Link } from 'react-router-dom'
import {
  ArrowUpIcon, ArrowDownIcon, ChatBubbleLeftIcon, ShareIcon, BookmarkIcon
} from '@heroicons/react/24/outline'
import { ArrowUpIcon as ArrowUpSolid, ArrowDownIcon as ArrowDownSolid } from '@heroicons/react/24/solid'
import { formatDistanceToNow } from 'date-fns'
import { useAuth } from '../contexts/AuthContext'
import {
  fetchPost, fetchComments, voteOnPost, createComment,
  savePost, unsavePost, isPostSaved
} from '../lib/api'
import { useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'

function CommentItem({ comment, onReply }) {
  const { user } = useAuth()
  const [showReplyForm, setShowReplyForm] = useState(false)
  const [replyContent, setReplyContent] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const handleReply = async (e) => {
    e.preventDefault()
    if (!replyContent.trim() || !user) return
    setSubmitting(true)
    try {
      await onReply(comment.post_id, replyContent, comment.id)
      setReplyContent('')
      setShowReplyForm(false)
      toast.success('Reply posted!')
    } catch {
      toast.error('Failed to post reply')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className={`border-l-2 border-gray-200 dark:border-gray-700 ${comment.depth > 0 ? 'ml-4 pl-4' : 'pl-4'}`}>
      <div className="bg-white dark:bg-gray-800 rounded-lg p-4 mb-4">
        <div className="flex items-center text-xs text-gray-500 dark:text-gray-400 mb-2">
          <Link to={`/user/${comment.profiles?.username || 'deleted'}`} className="font-medium hover:underline">
            u/{comment.profiles?.username || 'deleted'}
          </Link>
          <span className="mx-2">•</span>
          <span>{formatDistanceToNow(new Date(comment.created_at), { addSuffix: true })}</span>
        </div>

        <div className="text-gray-900 dark:text-white mb-3">{comment.content}</div>

        <div className="flex items-center space-x-4">
          <div className="flex items-center space-x-1">
            <button className="p-1 rounded hover:bg-gray-100 dark:hover:bg-gray-700">
              <ArrowUpIcon className="h-4 w-4 text-gray-500" />
            </button>
            <span className="text-sm font-medium text-gray-600 dark:text-gray-400">{comment.net_votes || 0}</span>
            <button className="p-1 rounded hover:bg-gray-100 dark:hover:bg-gray-700">
              <ArrowDownIcon className="h-4 w-4 text-gray-500" />
            </button>
          </div>

          {user && (
            <button
              onClick={() => setShowReplyForm(!showReplyForm)}
              className="text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
            >
              Reply
            </button>
          )}
        </div>

        {showReplyForm && (
          <form onSubmit={handleReply} className="mt-4">
            <textarea
              value={replyContent}
              onChange={(e) => setReplyContent(e.target.value)}
              placeholder="What are your thoughts?"
              className="w-full p-3 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              rows="3"
            />
            <div className="flex justify-end space-x-2 mt-2">
              <button
                type="button"
                onClick={() => setShowReplyForm(false)}
                className="px-3 py-1 text-sm text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!replyContent.trim() || submitting}
                className="px-3 py-1 text-sm bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50"
              >
                {submitting ? 'Posting...' : 'Reply'}
              </button>
            </div>
          </form>
        )}
      </div>

      {comment.replies && comment.replies.length > 0 && (
        <div className="ml-4">
          {comment.replies.map((reply) => (
            <CommentItem key={reply.id} comment={reply} onReply={onReply} />
          ))}
        </div>
      )}
    </div>
  )
}

export default function PostDetail() {
  const { id } = useParams()
  const { user } = useAuth()
  const [post, setPost] = useState(null)
  const [comments, setComments] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [commentContent, setCommentContent] = useState('')
  const [submitting, setSubmitting] = useState(false)

  // Saved state
  const queryClient = useQueryClient()
  const [isSaved, setIsSaved] = useState(false)
  const [saving, setSaving] = useState(false)

  // Load post + comments
  useEffect(() => {
    let ignore = false
    async function load() {
      try {
        setLoading(true); setError(null)
        const [postData, commentsData] = await Promise.all([fetchPost(id), fetchComments(id)])
        if (!ignore) { setPost(postData); setComments(commentsData) }
      } catch (e) {
        if (!ignore) setError(e.message || 'Failed to load post')
      } finally {
        if (!ignore) setLoading(false)
      }
    }
    if (id) load()
    return () => { ignore = true }
  }, [id])

  // Check saved state when post/user changes
  useEffect(() => {
    let ignore = false
    async function checkSaved() {
      if (!post?.id || !user) { if (!ignore) setIsSaved(false); return }
      try {
        const saved = await isPostSaved(post.id)
        if (!ignore) setIsSaved(!!saved)
      } catch {
        if (!ignore) setIsSaved(false)
      }
    }
    checkSaved()
    return () => { ignore = true }
  }, [post?.id, user])

  const handleVote = async (voteType) => {
    if (!user) { toast.error('Please login to vote'); return }
    try {
      const newVote = await voteOnPost(post.id, voteType)
      setPost(prev => {
        let up = prev.upvotes || 0, down = prev.downvotes || 0
        if (prev.user_vote === 1) up--
        if (prev.user_vote === -1) down--
        if (newVote === 1) up++
        if (newVote === -1) down++
        return { ...prev, user_vote: newVote, upvotes: Math.max(0, up), downvotes: Math.max(0, down) }
      })
    } catch {
      toast.error('Failed to vote')
    }
  }

  const handleComment = async (e) => {
    e.preventDefault()
    if (!commentContent.trim() || !user) return
    setSubmitting(true)
    const temp = {
      id: `tmp-${Date.now()}`, post_id: id, content: commentContent,
      created_at: new Date().toISOString(), profiles: { username: user.user_metadata?.username || 'me' },
      net_votes: 0, replies: [], depth: 0
    }
    setComments(cs => [temp, ...cs])
    try {
      await createComment(id, commentContent)
      const fresh = await fetchComments(id)
      setComments(fresh)
      setCommentContent('')
      toast.success('Comment posted!')
    } catch {
      setComments(cs => cs.filter(c => c.id !== temp.id))
      toast.error('Failed to post comment')
    } finally {
      setSubmitting(false)
    }
  }

  const handleReply = async (postId, content, parentId) => {
    const optimistic = {
      id: `tmp-${Date.now()}`, post_id: postId, content,
      created_at: new Date().toISOString(), profiles: { username: user?.user_metadata?.username || 'me' },
      net_votes: 0, replies: [], depth: 1, parent_id: parentId
    }
    setComments(cs => {
      const flat = [...cs]
      const attach = (list) => {
        for (const c of list) {
          if (c.id === parentId) { c.replies = [...(c.replies || []), optimistic]; return true }
          if (c.replies && c.replies.length && attach(c.replies)) return true
        }
        return false
      }
      attach(flat)
      return [...flat]
    })
    try {
      await createComment(postId, content, parentId)
      const fresh = await fetchComments(postId)
      setComments(fresh)
    } catch {
      const fresh = await fetchComments(postId)
      setComments(fresh)
      toast.error('Failed to post reply')
    }
  }

  // Toggle save/unsave
  const toggleSave = async () => {
    if (!user || !post?.id) { toast.error('Login required'); return }
    setSaving(true)
    try {
      if (isSaved) {
        await unsavePost(post.id)
        setIsSaved(false)
      } else {
        await savePost(post.id)
        setIsSaved(true)
      }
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

  // Share handler with Web Share API + clipboard fallback
  const handleShare = async () => {
    try {
      const shareUrl = window.location.href
      const shareData = {
        title: post?.title || 'Discuss.io',
        text: post?.title ? `Check this post: ${post.title}` : 'Check this post',
        url: shareUrl,
      }

      // Prefer Web Share API when supported (requires user activation)
      if (navigator.share && (!navigator.canShare || navigator.canShare(shareData))) {
        await navigator.share(shareData) // Web Share API requires a click/user gesture
        toast.success('Share dialog opened')
        return
      }

      // Fallback: copy link to clipboard
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl)
        toast.success('Link copied to clipboard')
      } else {
        // Legacy fallback
        const ta = document.createElement('textarea')
        ta.value = shareUrl
        ta.style.position = 'fixed'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.select()
        document.execCommand('copy')
        document.body.removeChild(ta)
        toast.success('Link copied')
      }
    } catch (err) {
      toast.error('Unable to share')
    }
  }

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto p-4">
        <div className="animate-pulse space-y-4">
          <div className="h-64 bg-gray-300 dark:bg-gray-700 rounded-lg"></div>
          <div className="h-32 bg-gray-300 dark:bg-gray-700 rounded-lg"></div>
        </div>
      </div>
    )
  }

  if (error || !post) {
    return (
      <div className="max-w-4xl mx-auto p-4 text-center">
        <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-4">Post Not Found</h2>
        <Link to="/" className="text-blue-600 hover:underline">Back to Home</Link>
      </div>
    )
  }

  const netVotes = (post.upvotes || 0) - (post.downvotes || 0)

  return (
    <div className="max-w-4xl mx-auto p-4">
      {/* Post */}
      <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 mb-6">
        <div className="flex">
          {/* Vote Section */}
          <div className="flex flex-col items-center p-4 bg-gray-50 dark:bg-gray-700 rounded-l-lg">
            <button
              onClick={() => handleVote(1)}
              disabled={!user}
              className={`p-2 rounded hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors ${post.user_vote === 1 ? 'text-orange-500' : 'text-gray-500 dark:text-gray-400'}`}
            >
              {post.user_vote === 1 ? <ArrowUpSolid className="h-6 w-6" /> : <ArrowUpIcon className="h-6 w-6" />}
            </button>

            <span className={`text-lg font-bold ${netVotes > 0 ? 'text-orange-500' : netVotes < 0 ? 'text-blue-500' : 'text-gray-500'}`}>
              {netVotes}
            </span>

            <button
              onClick={() => handleVote(-1)}
              disabled={!user}
              className={`p-2 rounded hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors ${post.user_vote === -1 ? 'text-blue-500' : 'text-gray-500 dark:text-gray-400'}`}
            >
              {post.user_vote === -1 ? <ArrowDownSolid className="h-6 w-6" /> : <ArrowDownIcon className="h-6 w-6" />}
            </button>
          </div>

          {/* Content Section */}
          <div className="flex-1 p-6">
            {/* Post Meta */}
            <div className="flex items-center text-sm text-gray-500 dark:text-gray-400 mb-3">
              {post.communities && (
                <>
                  <Link to={`/r/${post.communities.name}`} className="font-medium hover:underline">
                    r/{post.communities.name}
                  </Link>
                  <span className="mx-2">•</span>
                </>
              )}
              <span>Posted by</span>
              <Link to={`/user/${post.profiles?.username || 'deleted'}`} className="ml-1 hover:underline">
                u/{post.profiles?.username || 'deleted'}
              </Link>
              <span className="mx-2">•</span>
              <span>{formatDistanceToNow(new Date(post.created_at), { addSuffix: true })}</span>
            </div>

            {/* Post Title */}
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-4">{post.title}</h1>

            {/* Post Content */}
            {post.content && (
              <div className="prose dark:prose-invert max-w-none mb-4">
                <p className="text-gray-700 dark:text-gray-300 whitespace-pre-wrap">{post.content}</p>
              </div>
            )}

            {/* Post URL */}
            {post.url && (
              <a href={post.url} target="_blank" rel="noopener noreferrer" className="inline-block mb-4 text-blue-600 dark:text-blue-400 hover:underline">
                {post.url}
              </a>
            )}

            {/* Post Actions */}
            <div className="flex items-center space-x-6 pt-4 border-t border-gray-200 dark:border-gray-700">
              <div className="flex items-center space-x-1 text-gray-500 dark:text-gray-400">
                <ChatBubbleLeftIcon className="h-5 w-5" />
                <span>{comments.length} Comments</span>
              </div>

              <button
                onClick={handleShare}
                className="flex items-center space-x-1 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
              >
                <ShareIcon className="h-5 w-5" />
                <span>Share</span>
              </button>

              {user && (
                <button
                  onClick={toggleSave}
                  disabled={saving}
                  className="flex items-center space-x-1 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 disabled:opacity-50"
                >
                  <BookmarkIcon className="h-5 w-5" />
                  <span>{isSaved ? 'Unsave' : 'Save'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Comment Form */}
      {user ? (
        <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-6 mb-6">
          <form onSubmit={handleComment}>
            <div className="mb-4">
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                Comment as u/{user.user_metadata?.username || user.email?.split('@')}
              </label>
              <textarea
                value={commentContent}
                onChange={(e) => setCommentContent(e.target.value)}
                placeholder="What are your thoughts?"
                className="w-full p-3 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                rows="4"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={!commentContent.trim() || submitting}
                className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {submitting ? 'Posting...' : 'Comment'}
              </button>
            </div>
          </form>
        </div>
      ) : (
        <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-6 mb-6 text-center">
          <p className="text-gray-600 dark:text-gray-400 mb-4">Log in or sign up to leave a comment</p>
          <div className="space-x-4">
            <Link to="/login" className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700">Login</Link>
            <Link to="/signup" className="px-4 py-2 border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700">Sign Up</Link>
          </div>
        </div>
      )}

      {/* Comments */}
      <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700">
        <div className="p-6 border-b border-gray-200 dark:border-gray-700">
          <h2 className="text-xl font-bold text-gray-900 dark:text-white">Comments ({comments.length})</h2>
        </div>
        <div className="p-6">
          {comments.length === 0 ? (
            <div className="text-center py-8">
              <p className="text-gray-500 dark:text-gray-400">No comments yet. Be the first to share your thoughts!</p>
            </div>
          ) : (
            <div className="space-y-4">
              {comments.map((comment) => (
                <CommentItem key={comment.id} comment={comment} onReply={handleReply} />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
