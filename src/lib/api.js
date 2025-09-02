// src/lib/api.js
import { supabase } from './supabase'

export const fetchPosts = async (sortBy = 'hot', communityName = null) => {
  console.log('🎯 fetchPosts(safe) →', { sortBy, communityName });

  // Session probe (helper SQL function: test_authorization_header)
  const { data: jwtInfo, error: jwtErr } = await supabase.rpc('test_authorization_header');
  console.log('🔐 JWT role/sub at fetch time:', jwtInfo, jwtErr);

  // 1) Base posts (no joins)
  let base = supabase
    .from('posts')
    .select('id,title,content,author_id,community_id,upvotes,downvotes,comment_count,created_at');

  if (sortBy === 'top' || sortBy === 'popular') {
    base = base.order('upvotes', { ascending: false });
  } else {
    base = base.order('created_at', { ascending: false });
  }

  // 1.1) Log right before awaiting to catch hangs
  console.log('🧪 Running base.limit(30)...');
  const { data: posts, error: postsErr } = await base.limit(30);
  console.log('🧪 base.limit(30) result:', { len: posts?.length ?? null, postsErr });

  if (postsErr) throw postsErr;
  if (!posts?.length) return [];

  // 2) Resolve authors
  const authorIds = [...new Set(posts.map(p => p.author_id).filter(Boolean))];
  const authorsById = {};
  if (authorIds.length) {
    const { data: authors, error: authorsErr } = await supabase
      .from('profiles')
      .select('id,username,display_name,avatar_url')
      .in('id', authorIds);
    console.log('👤 authors result:', { count: authors?.length ?? 0, authorsErr });
    authors?.forEach(a => { authorsById[a.id] = a; });
  }

  // 3) Resolve communities
  const commIds = [...new Set(posts.map(p => p.community_id).filter(Boolean))];
  const commById = {};
  if (commIds.length) {
    const { data: comms, error: commsErr } = await supabase
      .from('communities')
      .select('id,name,display_name')
      .in('id', commIds);
    console.log('🏘️ communities result:', { count: comms?.length ?? 0, commsErr });
    comms?.forEach(c => { commById[c.id] = c; });
  }

  const filtered = communityName
    ? posts.filter(p => commById[p.community_id]?.name === communityName)
    : posts;

  return filtered.map(p => ({
    ...p,
    profiles: authorsById[p.author_id] || { username: 'unknown', display_name: 'Unknown User' },
    communities: commById[p.community_id] || { name: 'general', display_name: 'General' },
    user_vote: null,
    net_votes: (p.upvotes || 0) - (p.downvotes || 0),
  }));
};

export const fetchPost = async (postId) => {
  try {
    const { data, error } = await supabase
      .from('posts')
      .select(`
        *,
        profiles:author_id (
          id,
          username,
          avatar_url,
          display_name
        ),
        communities:community_id (
          id,
          name,
          display_name
        )
      `)
      .eq('id', postId)
      .single();

    if (error) throw error;

    // Get user's vote for this post
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      const { data: userVote } = await supabase
        .from('votes')
        .select('vote_type')
        .eq('user_id', user.id)
        .eq('post_id', postId)
        .maybeSingle();

      return {
        ...data,
        user_vote: userVote?.vote_type || null,
        net_votes: (data.upvotes || 0) - (data.downvotes || 0)
      };
    }

    return {
      ...data,
      user_vote: null,
      net_votes: (data.upvotes || 0) - (data.downvotes || 0)
    };
  } catch (error) {
    console.error('Error fetching post:', error);
    throw error;
  }
};

export const createPost = async (title, content, communityId = null, contentType = 'text', url = null) => {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const { data, error } = await supabase
      .from('posts')
      .insert({
        title,
        content,
        content_type: contentType,
        url,
        author_id: user.id,
        community_id: communityId
      })
      .select(`
        *,
        profiles:author_id (
          id,
          username,
          avatar_url,
          display_name
        ),
        communities:community_id (
          id,
          name,
          display_name
        )
      `)
      .single();

    if (error) throw error;
    return data;
  } catch (error) {
    console.error('Error creating post:', error);
    throw error;
  }
};

export const voteOnPost = async (postId, voteType) => {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    // Check existing vote
    const { data: existingVote } = await supabase
      .from('votes')
      .select('*')
      .eq('user_id', user.id)
      .eq('post_id', postId)
      .maybeSingle();

    if (existingVote) {
      if (existingVote.vote_type === voteType) {
        // Remove vote (toggle off)
        await supabase.from('votes').delete().eq('id', existingVote.id);
        return null;
      } else {
        // Change vote
        await supabase.from('votes').update({ vote_type: voteType }).eq('id', existingVote.id);
        return voteType;
      }
    } else {
      // New vote
      await supabase.from('votes').insert({
        user_id: user.id,
        post_id: postId,
        vote_type: voteType
      });
      return voteType;
    }
  } catch (error) {
    console.error('Error voting on post:', error);
    throw error;
  }
};

/* ---------------------- COMMENTS API ---------------------- */

export const fetchComments = async (postId) => {
  try {
    const { data, error } = await supabase
      .from('comments')
      .select(`
        *,
        profiles:author_id (
          id,
          username,
          avatar_url,
          display_name
        )
      `)
      .eq('post_id', postId)
      .order('created_at', { ascending: true });

    if (error) throw error;

    // Build comment tree
    const commentsMap = new Map();
    const rootComments = [];

    // First pass - create comment objects
    (data || []).forEach(comment => {
      const obj = {
        ...comment,
        user_vote: null,
        net_votes: (comment.upvotes || 0) - (comment.downvotes || 0),
        replies: []
      };
      commentsMap.set(comment.id, obj);
    });

    // Second pass - build tree structure
    (data || []).forEach(comment => {
      const obj = commentsMap.get(comment.id);
      if (comment.parent_id) {
        const parent = commentsMap.get(comment.parent_id);
        if (parent) parent.replies.push(obj);
      } else {
        rootComments.push(obj);
      }
    });

    return rootComments;
  } catch (error) {
    console.error('Error fetching comments:', error);
    throw error;
  }
};

export const createComment = async (postId, content, parentId = null) => {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    // Calculate depth for nested comments
    let depth = 0;
    if (parentId) {
      const { data: parentComment } = await supabase
        .from('comments')
        .select('depth')
        .eq('id', parentId)
        .maybeSingle();
      depth = (parentComment?.depth || 0) + 1;
    }

    // 1) Insert the comment
    const { data, error } = await supabase
      .from('comments')
      .insert({
        post_id: postId,
        parent_id: parentId,
        content,
        author_id: user.id,
        depth
      })
      .select(`
        *,
        profiles:author_id (
          id,
          username,
          avatar_url,
          display_name
        )
      `)
      .single();

    if (error) throw error;

    // 2) Increment post.comment_count via RPC (atomic increment)
    const { error: rpcErr } = await supabase.rpc('increment_comment_count', { post_id_param: postId });
    if (rpcErr) console.warn('Failed to increment comment_count:', rpcErr?.message);

    return data;
  } catch (error) {
    console.error('Error creating comment:', error);
    throw error;
  }
};

/* ---------------------- COMMUNITIES API ---------------------- */

export const fetchCommunities = async () => {
  try {
    const { data, error } = await supabase
      .from('communities')
      .select('*')
      .order('member_count', { ascending: false });

    if (error) throw error;
    return data;
  } catch (error) {
    console.error('Error fetching communities:', error);
    throw error;
  }
};

export const fetchCommunity = async (communityName) => {
  try {
    const { data, error } = await supabase
      .from('communities')
      .select('*')
      .eq('name', communityName)
      .single();

    if (error) throw error;
    return data;
  } catch (error) {
    console.error('Error fetching community:', error);
    throw error;
  }
};

/* ---------------------- SEARCH API ---------------------- */

export const searchPosts = async (query) => {
  try {
    const { data, error } = await supabase
      .from('posts')
      .select(`
        *,
        profiles:author_id (
          id,
          username,
          avatar_url,
          display_name
        ),
        communities:community_id (
          id,
          name,
          display_name
        )
      `)
      .or(`title.ilike.%${query}%,content.ilike.%${query}%`)
      .order('created_at', { ascending: false })
      .limit(20);

    if (error) throw error;

    return (data || []).map(post => ({
      ...post,
      user_vote: null,
      net_votes: (post.upvotes || 0) - (post.downvotes || 0)
    }));
  } catch (error) {
    console.error('Error searching posts:', error);
    throw error;
  }
};

/* ---------------------- USER API ---------------------- */

export const fetchUserProfile = async (username) => {
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('username', username)
      .single();

    if (error) throw error;
    return data;
  } catch (error) {
    console.error('Error fetching user profile:', error);
    throw error;
  }
};

export const updateUserProfile = async (updates) => {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const { data, error } = await supabase
      .from('profiles')
      .update(updates)
      .eq('id', user.id)
      .select()
      .single();

    if (error) throw error;
    return data;
  } catch (error) {
    console.error('Error updating profile:', error);
    throw error;
  }
};

export const fetchUserPosts = async (username) => {
  try {
    const { data, error } = await supabase
      .from('posts')
      .select(`
        *,
        profiles:author_id (
          id,
          username,
          avatar_url,
          display_name
        ),
        communities:community_id (
          id,
          name,
          display_name
        )
      `)
      .eq('profiles.username', username) // may require join policy allowances
      .order('created_at', { ascending: false });

    if (error) throw error;

    const { data: { user } } = await supabase.auth.getUser();
    if (user && (data?.length || 0) > 0) {
      const postIds = data.map(post => post.id);
      const { data: userVotes } = await supabase
        .from('votes')
        .select('post_id, vote_type')
        .eq('user_id', user.id)
        .in('post_id', postIds);

      const voteMap = {};
      userVotes?.forEach(vote => { voteMap[vote.post_id] = vote.vote_type; });

      return data.map(post => ({
        ...post,
        user_vote: voteMap[post.id] || null,
        net_votes: (post.upvotes || 0) - (post.downvotes || 0)
      }));
    }

    return (data || []).map(post => ({
      ...post,
      user_vote: null,
      net_votes: (post.upvotes || 0) - (post.downvotes || 0)
    }));
  } catch (error) {
    console.error('Error fetching user posts:', error);
    throw error;
  }
};

export const fetchUserComments = async (username) => {
  try {
    const { data, error } = await supabase
      .from('comments')
      .select(`
        *,
        profiles:author_id (
          id,
          username,
          avatar_url,
          display_name
        ),
        posts (
          id,
          title,
          communities (
            name,
            display_name
          )
        )
      `)
      .eq('profiles.username', username)
      .order('created_at', { ascending: false })
      .limit(20);

    if (error) throw error;
    return data;
  } catch (error) {
    console.error('Error fetching user comments:', error);
    throw error;
  }
};

/* ---------------------- SAVED POSTS API ---------------------- */

export const savePost = async (postId) => {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const { data, error } = await supabase
      .from('saved_posts')
      .upsert({
        user_id: user.id,
        post_id: postId
      })
      .select();

    if (error) throw error;
    return data;
  } catch (error) {
    console.error('Error saving post:', error);
    throw error;
  }
};

export const unsavePost = async (postId) => {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const { error } = await supabase
      .from('saved_posts')
      .delete()
      .eq('user_id', user.id)
      .eq('post_id', postId);

    if (error) throw error;
  } catch (error) {
    console.error('Error unsaving post:', error);
    throw error;
  }
};

export const fetchSavedPosts = async () => {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const { data, error } = await supabase
      .from('saved_posts')
      .select(`
        *,
        posts (
          *,
          profiles:author_id (
            id,
            username,
            avatar_url,
            display_name
          ),
          communities:community_id (
            id,
            name,
            display_name
          )
        )
      `)
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (error) throw error;

    return (data || []).map(saved => ({
      ...saved.posts,
      saved_at: saved.created_at,
      user_vote: null,
      net_votes: (saved.posts.upvotes || 0) - (saved.posts.downvotes || 0)
    }));
  } catch (error) {
    console.error('Error fetching saved posts:', error);
    throw error;
  }
};

export const isPostSaved = async (postId) => {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return false;

    const { data, error } = await supabase
      .from('saved_posts')
      .select('id')
      .eq('user_id', user.id)
      .eq('post_id', postId)
      .maybeSingle();

    if (error && error.code !== 'PGRST116') throw error;
    return !!data;
  } catch (error) {
    console.error('Error checking if post is saved:', error);
    return false;
  }
};

/* ---------------------- COMMUNITY MEMBERS API ---------------------- */

export const joinCommunity = async (communityId) => {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const { data, error } = await supabase
      .from('community_members')
      .upsert({
        user_id: user.id,
        community_id: communityId,
        role: 'member'
      })
      .select();

    if (error) throw error;
    return data;
  } catch (error) {
    console.error('Error joining community:', error);
    throw error;
  }
};

export const leaveCommunity = async (communityId) => {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const { error } = await supabase
      .from('community_members')
      .delete()
      .eq('user_id', user.id)
      .eq('community_id', communityId);

    if (error) throw error;
  } catch (error) {
    console.error('Error leaving community:', error);
    throw error;
  }
};

export const isMemberOfCommunity = async (communityId) => {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return false;

    const { data, error } = await supabase
      .from('community_members')
      .select('id')
      .eq('user_id', user.id)
      .eq('community_id', communityId)
      .maybeSingle();

    if (error && error.code !== 'PGRST116') throw error;
    return !!data;
  } catch (error) {
    console.error('Error checking community membership:', error);
    return false;
  }
};
// src/lib/api.js (additions)
export const createInvite = async (communityId, opts = {}) => {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')
  const { data, error } = await supabase.rpc('create_invite', {
    p_community: communityId,
    p_expires_at: opts.expiresAt ?? null,
    p_max_uses: opts.maxUses ?? null,
  })
  if (error) throw error
  return data // token (uuid string)
}

export const acceptInvite = async (token) => {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')
  const { data, error } = await supabase.rpc('accept_invite', { p_token: token })
  if (error) throw error
  return data // community_id
}

