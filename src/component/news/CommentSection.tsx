import React, { useState, useEffect, useMemo, useCallback} from "react";
import {text} from "express";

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
    const [sortType, setSortType] = useState<SortType>("newest");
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
                    comments: text.trim(),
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
        const nextMyIds = myCommentIds.filter((id) => id !== id);
        setMyCommentIds(nextMyIds);
        localStorage.setItem("gdtd_my_comments", JSON.stringify(nextMyIds));
        try{
            await fetch(`${API_URL}/api/comments/${id}`, {method: "DELETE"});
        } catch {}
    };
}