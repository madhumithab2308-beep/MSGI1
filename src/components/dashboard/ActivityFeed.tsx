import React, { useState } from 'react';
import {
  Heart,
  MessageCircle,
  Share2,
  Send,
  Sparkles,
  Award,
  GraduationCap,
  Users,
  Image,
} from 'lucide-react';
import { ActivityPost } from '../../types';
import { sanitizeAvatarUrl, sanitizeHttpsUrl } from '../../utils/urlSanitizer';

interface ActivityFeedProps {
  posts: ActivityPost[];
  currentUserName: string;
  currentUserAvatar: string;
  onToggleLike: (postId: string) => void;
  onAddComment: (postId: string, text: string) => void;
  onSharePost: (postId: string) => void;
  onCreatePost: (content: string) => void;
  onFeatureNotice?: (title: string, message: string) => void;
}

export const ActivityFeed: React.FC<ActivityFeedProps> = ({
  posts,
  currentUserName,
  currentUserAvatar,
  onToggleLike,
  onAddComment,
  onSharePost,
  onCreatePost,
  onFeatureNotice,
}) => {
  const [commentInputs, setCommentInputs] = useState<Record<string, string>>({});
  const [activeCommentSection, setActiveCommentSection] = useState<string | null>(null);
  const [newPostContent, setNewPostContent] = useState('');
  const [isPosting, setIsPosting] = useState(false);

  const handleCommentSubmit = (postId: string, e: React.FormEvent) => {
    e.preventDefault();
    const text = commentInputs[postId]?.trim();
    if (!text) return;
    onAddComment(postId, text);
    setCommentInputs((prev) => ({ ...prev, [postId]: '' }));
  };

  const handleCreatePostSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPostContent.trim()) return;
    setIsPosting(true);
    setTimeout(() => {
      onCreatePost(newPostContent.trim());
      setNewPostContent('');
      setIsPosting(false);
    }, 400);
  };

  const getCategoryBadge = (category: string) => {
    switch (category) {
      case 'achievement':
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
            <Award className="w-3 h-3 text-[#E9B52E]" /> Achievement
          </span>
        );
      case 'mentorship':
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200">
            <GraduationCap className="w-3 h-3 text-blue-600" /> Mentorship
          </span>
        );
      case 'reunion':
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-purple-50 text-purple-800 border border-purple-200">
            <Users className="w-3 h-3 text-purple-600" /> Campus Reunion
          </span>
        );
      case 'collaboration':
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
            <Sparkles className="w-3 h-3 text-emerald-600" /> Startup / Collab
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
            Community
          </span>
        );
    }
  };

  return (
    <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/90 shadow-sm">
      {/* Header */}
      <div className="flex items-center justify-between pb-6 border-b border-slate-100 mb-6">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-blue-50 text-[#09285C] border border-blue-100">
            <Sparkles className="w-5 h-5 text-[#164B91]" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">
              Community Activity & Spotlights
            </h2>
            <p className="text-xs text-slate-500">
              Real-time updates, achievements, mentorships, and announcements from MSGI alumni
            </p>
          </div>
        </div>
      </div>

      {/* Share an update box */}
      <div className="mb-6 p-4 rounded-2xl bg-slate-50 border border-slate-200/80">
        <form onSubmit={handleCreatePostSubmit}>
          <div className="flex items-start gap-3">
            <img
              src={sanitizeAvatarUrl(currentUserAvatar, currentUserName)}
              alt={currentUserName}
              className="w-10 h-10 rounded-full object-cover border border-[#164B91] shrink-0"
            />
            <div className="flex-1">
              <textarea
                value={newPostContent}
                onChange={(e) => setNewPostContent(e.target.value)}
                placeholder="Share a milestone, referral opportunity, or memory with MSGI alumni..."
                rows={2}
                className="w-full text-xs sm:text-sm bg-white border border-slate-200 rounded-xl p-3 text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91] resize-none"
              />

              <div className="mt-2.5 flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <button
                    type="button"
                    onClick={() =>
                      onFeatureNotice?.(
                        'Media Upload',
                        'Photo attachments will be backed by Firebase Storage in Phase 4.'
                      )
                    }
                    className="flex items-center gap-1 hover:text-slate-700 cursor-pointer"
                  >
                    <Image className="w-3.5 h-3.5 text-blue-600" /> Photo
                  </button>
                  <span>•</span>
                  <button
                    type="button"
                    onClick={() =>
                      onFeatureNotice?.(
                        'Milestone Tag',
                        'Include a milestone summary in your update above to share it with the community.'
                      )
                    }
                    className="flex items-center gap-1 hover:text-slate-700 cursor-pointer"
                  >
                    <Award className="w-3.5 h-3.5 text-[#E9B52E]" /> Milestone
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={!newPostContent.trim() || isPosting}
                  className="px-4 py-1.5 rounded-xl bg-[#09285C] hover:bg-[#164B91] disabled:opacity-50 text-white text-xs font-bold transition-all shadow-xs active:scale-95 flex items-center gap-1.5"
                >
                  <Send className="w-3 h-3" />
                  <span>{isPosting ? 'Posting...' : 'Post Update'}</span>
                </button>
              </div>
            </div>
          </div>
        </form>
      </div>

      {/* Posts List */}
      <div className="space-y-6">
        {posts.map((post) => {
          const isCommentsOpen = activeCommentSection === post.id;
          const currentCommentText = commentInputs[post.id] || '';

          return (
            <article
              key={post.id}
              className="bg-slate-50/50 rounded-2xl p-5 border border-slate-200/80 hover:border-blue-200 transition-colors"
            >
              {/* Post Header */}
              <div className="flex items-start justify-between gap-3 mb-3">
                <div className="flex items-center gap-3">
                  <img
                    src={sanitizeAvatarUrl(post.author.avatar, post.author.name)}
                    alt={post.author.name}
                    className="w-11 h-11 rounded-full object-cover border border-slate-200"
                  />
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-bold text-slate-900">{post.author.name}</h3>
                      <span className="text-[10px] font-semibold px-2 py-0.2 rounded bg-white text-slate-600 border border-slate-200">
                        Batch '{String(post.author.batch).slice(2)} ({post.author.department})
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 font-medium">
                      {post.author.role} @ <strong className="text-slate-700">{post.author.company}</strong>
                    </p>
                    <span className="text-[10px] text-slate-400 mt-0.5 block">{post.timestamp}</span>
                  </div>
                </div>

                {getCategoryBadge(post.category)}
              </div>

              {/* Post Content */}
              <p className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                {post.content}
              </p>

              {/* Tags */}
              {post.tags && post.tags.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {post.tags.map((tag) => (
                    <span
                      key={tag}
                      className="text-[11px] font-semibold text-[#164B91] hover:underline cursor-pointer"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}

              {/* Media Attachment */}
              {sanitizeHttpsUrl(post.mediaUrl) && (
                <div className="mt-4 rounded-xl overflow-hidden border border-slate-200 max-h-80 bg-slate-100">
                  <img
                    src={sanitizeHttpsUrl(post.mediaUrl)}
                    alt="Post attachment"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}

              {/* Interaction Bar (Like, Comment, Share) */}
              <div className="mt-4 pt-3 border-t border-slate-200/70 flex items-center justify-between text-xs text-slate-500">
                <div className="flex items-center gap-4 sm:gap-6">
                  {/* Like Button */}
                  <button
                    onClick={() => onToggleLike(post.id)}
                    className={`flex items-center gap-1.5 font-semibold transition-colors ${
                      post.isLiked
                        ? 'text-rose-600'
                        : 'text-slate-600 hover:text-rose-600'
                    }`}
                  >
                    <Heart
                      className="w-4 h-4 transition-transform active:scale-125"
                      fill={post.isLiked ? 'currentColor' : 'none'}
                    />
                    <span>{post.likes}</span>
                  </button>

                  {/* Comment Button */}
                  <button
                    onClick={() =>
                      setActiveCommentSection(isCommentsOpen ? null : post.id)
                    }
                    className="flex items-center gap-1.5 font-semibold text-slate-600 hover:text-[#164B91] transition-colors"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>{post.comments.length} Comments</span>
                  </button>

                  {/* Share Button */}
                  <button
                    onClick={() => onSharePost(post.id)}
                    className="flex items-center gap-1.5 font-semibold text-slate-600 hover:text-[#164B91] transition-colors"
                  >
                    <Share2 className="w-4 h-4" />
                    <span>{post.shares} Shares</span>
                  </button>
                </div>

                <span className="text-[11px] text-slate-400 hidden sm:inline">
                  MSGI Network Activity
                </span>
              </div>

              {/* Interactive Comments Section */}
              {isCommentsOpen && (
                <div className="mt-4 pt-3 border-t border-slate-200 space-y-3">
                  {/* Previous Comments */}
                  {post.comments.length > 0 && (
                    <div className="space-y-2.5">
                      {post.comments.map((comment) => (
                        <div key={comment.id} className="flex items-start gap-2.5 text-xs">
                          <img
                            src={sanitizeAvatarUrl(comment.avatar, comment.author)}
                            alt={comment.author}
                            className="w-7 h-7 rounded-full object-cover shrink-0 mt-0.5 border border-slate-200"
                          />
                          <div className="flex-1 bg-white p-2.5 rounded-xl border border-slate-200">
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-slate-900">{comment.author}</span>
                              <span className="text-[10px] text-slate-400">
                                {comment.timestamp}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 font-medium">{comment.role}</p>
                            <p className="mt-1 text-slate-700">{comment.text}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Add Comment Input */}
                  <form
                    onSubmit={(e) => handleCommentSubmit(post.id, e)}
                    className="flex items-center gap-2 pt-1"
                  >
                    <img
                      src={sanitizeAvatarUrl(currentUserAvatar, currentUserName)}
                      alt={currentUserName}
                      className="w-7 h-7 rounded-full object-cover shrink-0 border border-slate-200"
                    />
                    <input
                      type="text"
                      placeholder={`Write a comment as ${currentUserName}...`}
                      value={currentCommentText}
                      onChange={(e) =>
                        setCommentInputs({ ...commentInputs, [post.id]: e.target.value })
                      }
                      className="flex-1 text-xs bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#164B91]"
                    />
                    <button
                      type="submit"
                      disabled={!currentCommentText.trim()}
                      className="px-3 py-2 bg-[#164B91] disabled:opacity-40 text-white rounded-xl text-xs font-bold hover:bg-[#09285C] transition-colors"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </form>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
};
