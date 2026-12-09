import React, { useState, useEffect, useMemo, useCallback} from "react";
import "./CommentSection.css";

export interface CommentItem {
    id: string;
    articleId: string;
    parentId: string | null;
    author: string;
    email?: string;
    content: string;
    likes: number;
    createdAt: string;
}
interface CommentSectionProps {
    articleId: string;
}
type SortType = "newest" | "popular";
const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";
function CommentSection({articleId}: CommentSectionProps) {
    const [comments, setComments] = useState<CommentItem[]>([]);
    const [loading, setLoading] = useState<boolean>(false);
    const [submitting, setSubmitting] = useState<boolean>(false);
    const [sortBy, setSortBy] = useState<SortType>("newest");
    const [content, setContent] = useState("");
    const [author, setAuthor] = useState(() => localStorage.getItem("gdtd_reader_name") || "");
    const [email, setEmail] = useState(() => localStorage.getItem("gdtd_reader_email") || "");
    const [isExpanded, setIsExpanded] = useState(false);
    const [errorMsg, setErrorMsg] = useState("");
    const [successMsg, setSuccessMsg] = useState("");
    const [replyingToId, setReplyingToId] = useState<string | null>(null);
    const [replyContent, setReplyContent] = useState("");
    const [likedIds, setLikedIds] = useState<string[]>(() => {
        try {
            return JSON.parse(localStorage.getItem("gdtd_liked_comments") || "[]");
        } catch {
            return [];
        }
    });
    const [myCommentIds, setMyCommentIds] = useState<string[]>(() => {
        try {
            return JSON.parse(localStorage.getItem("gdtd_my_comments") || "[]");
        } catch {
            return [];
        }
    });
    useEffect(() => {
        if (!articleId) return;
        const controller = new AbortController();
        setLoading(true);
        setReplyingToId(null);
        setSuccessMsg("");
        fetch(`${API_URL}/api/comments?articleId=${encodeURIComponent(articleId)}`, {
            signal: controller.signal,
        }).then((response) => {
            if(!response.ok) throw new Error("Lỗi tải bình luận");
            return response.json();
        }).then((data:CommentItem[]) => {
            setComments(Array.isArray(data) ? data : []);
            setLoading(false);
        }).catch((err) => {
            if(err.name !== "AbortError") {
                setLoading(false);
            }
        });
        return () => controller.abort();
    },[articleId]);
    const formatDate = useCallback((dateStr: string) => {
        const date = new Date(dateStr);
        if (isNaN(date.getTime())) return "Vừa xong";
        const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
        if (diffSec < 60) return "Vừa xong";
        if (diffSec < 3600) return `${Math.floor(diffSec / 60)} phút trước`;
        if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} giờ trước`;
        return date.toLocaleDateString("vi-VN", {
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
        });
    },[]);
    const submitComment = async (text:string, parentId: string|null=null) => {
        setErrorMsg("");
        setSuccessMsg("");
        if(!text.trim()){
            setErrorMsg("Vui lòng nhập nội dung bình luận");
            return false;
        }
        if(!author.trim()){
            setIsExpanded(true);
            setErrorMsg("Vui lòng nhập họ tên của bạn")
            return false;
        }
        setSubmitting(true);
        try{
            const res = await fetch(`${API_URL}/api/comments`,{
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({
                    articleId,
                    parentId,
                    author: author.trim(),
                    email: email.trim(),
                    contents: text.trim(),
                }),
            });
            if(!res.ok) throw new Error("Lỗi gửi bình luận");
            const created: CommentItem = await res.json();
            localStorage.setItem("gdtd_reader_name", author.trim());
            localStorage.setItem("gdtd_reader_email", email.trim());
            const updatedMyIds = [created.id, ...myCommentIds];
            setMyCommentIds(updatedMyIds);
            localStorage.setItem("gdtd_my_comments", JSON.stringify(updatedMyIds));
            setComments((prev)=>[created, ...prev]);
            setSuccessMsg("Gửi bình luận thành công");
            setTimeout(() => { setSuccessMsg(""); }, 3000);
            return true;
        } catch {
            setErrorMsg("Không kết nối được tới server bình luận");
            return false;
        } finally {
            setSubmitting(false);
        }
    }
    const handleMainSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const ok = await submitComment(content, null);
        if (ok) setContent("");
    }
    const handleReplySubmit = async (e: React.FormEvent, parentId: string) => {
        e.preventDefault();
        const ok = await submitComment(replyContent, parentId);
        if (ok) {
            setReplyContent("");
            setReplyingToId(null);
        }
    };
    const handleToggleLike = async (comment: CommentItem) => {
        const isLiked = likedIds.includes(comment.id);
        const nextLikes = isLiked? Math.max(0, comment.likes - 1) : comment.likes + 1;
        const nextLikedIds = isLiked ? likedIds.filter((id) => id !== comment.id) : [...likedIds, comment.id];
        setLikedIds(nextLikedIds);
        localStorage.setItem("gdtd_liked_comments", JSON.stringify(nextLikedIds));
        setComments((prev)=> prev.map((c)=> (c.id === comment.id ?{ ...c, likes: nextLikes } : c)));
        try{
            await fetch(`${API_URL}/api/comments/${comment.id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ likes: nextLikes }),
            });
        } catch {}
    };
    const handleDelete = async (id: string) => {
        if (!window.confirm("Bạn muốn xóa bình luận này?")) return;
        setComments((prev) => prev.filter((c) => c.id !== id && c.parentId !== id));
        const nextMyIds = myCommentIds.filter((item) => item !== id);
        setMyCommentIds(nextMyIds);
        localStorage.setItem("gdtd_my_comments", JSON.stringify(nextMyIds));
        try{
            await fetch(`${API_URL}/api/comments/${id}`, {method: "DELETE"});
        } catch {}
    };
    const { rootComments, repliesMap } = useMemo(() =>{
        const root : CommentItem[] = [];
        const map: Record<string, CommentItem[]> = {};
        for (const comment of comments) {
            if (!comment.parentId) {
                root.push(comment);
            } else {
                if(!map[comment.parentId]) map[comment.parentId] = [];
                map[comment.parentId].push(comment);
            }
        }
        root.sort((a, b) => {
            if (sortBy === "popular") return b.likes - a.likes;
            return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        });
        Object.keys(map).forEach(key => {
            map[key].sort(
                (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
            )
        });
        return { rootComments: root, repliesMap: map };
    }, [comments, sortBy]);
    const getInitials = (name: string) => {
        const parts = name.trim().split(" ");
        return parts[parts.length - 1]?.charAt(0).toUpperCase() || "Đ";
    };
    return (
        <section className="gdtd-comment-section mb-5">
            <div className="gdtd-comment-header">
                <h4 className="gdtd-comment-title">
                    Bình luận <span className="gdtd-comment-count">({comments.length})</span>
                </h4>
            </div>
            <form className="gdtd-comment-form" onSubmit={handleMainSubmit}>
                <textarea
                    className="form-control gdtd-comment-textarea"
                    rows={3}
                    placeholder="* Ý kiến của bạn sẽ được biên tập trước khi đăng. Xin vui lòng gõ Tiếng Việt có dấu."
                    value={content}
                    onFocus={() => setIsExpanded(true)}
                    onChange={(e) => setContent(e.target.value)}
                />
                {isExpanded && (
                    <div className="row g-2 mt-2">
                        <div className="col-sm-6">
                            <input
                                type="text"
                                className="form-control form-control-sm"
                                placeholder="Họ và tên (bắt buộc) *"
                                value={author}
                                onChange={(e) => setAuthor(e.target.value)}
                            />
                        </div>
                        <div className="col-sm-6">
                            <input
                                type="text"
                                className="form-control form-control-sm"
                                placeholder="Email (không hiển thị công khai)"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                            />
                        </div>
                    </div>
                )}
                {errorMsg && <div className="text-danger small mt-2">{errorMsg}</div>}
                {successMsg && <div className="text-success small mt-2">{successMsg}</div>}
                <div className="d-flex justify-content-between align-items-center mt-2">
                    <span className="text-muted small">
                        {author ? `Bình luận với tên: ${author}` :"Nhập ý kiến của bạn"}
                    </span>
                    <button type="submit" className="btn btn-danger btn-sm px-3 fw-semibold" disabled={submitting}>
                        {submitting ? "Đang gửi...":"Gửi bình luận"}
                    </button>
                </div>
            </form>
            {comments.length>0 && (
                <div className="gdtd-comment-sort-bar">
                    <button type="button" className={`sort-tab ${sortBy ==="newest"?"active":""}`} onClick={() => setSortBy("newest")}>
                        Mới nhất
                    </button>
                    <button type="button" className={`sort-tab ${sortBy ==="popular"?"active":""}`} onClick={() => setSortBy("popular")}>
                        Quan tâm nhất
                    </button>
                </div>
            )}
            {loading ? (
                <div className="text-center text-muted py-4 small">
                    <span className="spinner-border spinner-border-sm me-2"></span>
                    Đang tải bình luận...
                </div>
            ): rootComments.length === 0 ? (
                <div className="text-center text-muted py-4 small">
                    Chưa có bình luận nào. Hãy là người đầu tiên chia sẻ ý kiến!
                </div>
            ): (
                <div className="gdtd-comment-list">
                    {rootComments.map((comment) => {
                        const isLiked = likedIds.includes(comment.id);
                        const isMine = myCommentIds.includes(comment.id);
                        const replies = repliesMap[comment.id]||[];
                        return (
                            <div className="gdtd-comment-item" key={comment.id}>
                                <div className="gdtd-avatar">{getInitials(comment.author)}</div>
                                <div className="gdtd-comment-body">
                                    <div className="gdtd-comment-meta">
                                        <span className="gdtd-author-name">{comment.author}</span>
                                        <span className="gdtd-comment-time">
                                            {formatDate(comment.createdAt)}
                                        </span>
                                    </div>
                                    <p className="gdtd-comment-text">{comment.content}</p>
                                    <div className="gdtd-comment-actions">
                                        <button type="button" className={`action-btn ${isLiked ? "liked":""}`} onClick={() => handleToggleLike(comment)}>
                                            <i className={`${isLiked ? "fa-solid" : "fa-regular"} fa-thumbs-up me-1`}></i>
                                            Thích {comment.likes > 0 && `(${comment.likes})`}
                                        </button>
                                        <button type="button" className="action-btn" onClick={() =>{
                                            setReplyingToId(replyingToId === comment.id ? null : comment.id);
                                            setReplyContent("");
                                        }}>
                                            <i className="fa-regular fa-comment-dots me-1"></i>
                                            Trả lời
                                        </button>
                                        {isMine && (
                                            <button type="button" className="action-btn text-danger" onClick={() =>{handleDelete(comment.id)}}>
                                                Xóa
                                            </button>
                                        )}
                                    </div>
                                    {replyingToId === comment.id && (
                                        <form className="gdtd-reply-form mt-2" onSubmit={(e) => handleReplySubmit(e,comment.id)}>
                                            {!author && (
                                                <input type="text" className="form-control form-control-sm mb-2" placeholder="Họ và tên của bạn *" value={author} onChange={(e) => setAuthor(e.target.value)} />
                                            )}
                                            <textarea className="form-control form-control-sm" rows={2} placeholder={`Trả lời ${comment.author}...`} value={replyContent} onChange={(e) => setReplyContent(e.target.value)} autoFocus/>
                                            <div className="d-flex justify-content-end gap-2 mt-2">
                                                <button type="button" className="btn btn-light btn-sm" onClick={() => setReplyingToId(null)}>
                                                    Hủy
                                                </button>
                                                <button type="submit" className="btn btn-danger btn-sm" disabled={submitting}>
                                                    Gửi trả lời
                                                </button>
                                            </div>
                                        </form>
                                    )}
                                    {replies.length > 0 && (
                                        <div className="gdtd-replies-list">
                                            {replies.map((replie) => {
                                                const repLiked = likedIds.includes(replie.id);
                                                const repMine = myCommentIds.includes(replie.id);
                                                return (
                                                    <div className="gdtd-comment-item is-reply" key={replie.id}>
                                                        <div className="gdtd-avatar sm">
                                                            {getInitials(replie.author)}
                                                        </div>
                                                        <div className="gdtd-comment-body">
                                                            <div className="gdtd-comment-meta">
                                                                <span className="gdtd-author-name">{replie.author}</span>
                                                                <span className="gdtd-comment-time">{formatDate(replie.createdAt)}</span>
                                                            </div>
                                                            <p className="gdtd-comment-text">{replie.content}</p>
                                                            <div className="gdtd-comment-actions">
                                                                <button type="button" className={`action-btn ${repLiked ? "liked" : ""}`} onClick={()=>handleToggleLike(replie)}>
                                                                    <i className={`${repLiked ? "fa-solid" : "fa-regular"} fa-thumbs-up me-1`}></i>
                                                                    Thích {replie.likes >0 && `(${replie.likes})`}
                                                                </button>
                                                                {repMine && (
                                                                    <button type="button" className="action-btn text-danger" onClick={() => handleDelete(replie.id)}>
                                                                        Xóa
                                                                    </button>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>
                                                )
                                            })}
                                        </div>
                                    )}
                                </div>
                            </div>
                        )
                    })}
                </div>
            )}
        </section>
    )
}
export default CommentSection;