import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Header from "../component/layout/Header";
import Footer from "../component/layout/Footer";
import "./SavedNewsPage.css";

interface SavedArticle {
    id: string;
    title: string;
    thumbnail: string;
    date: string;
}

const fallbackImage = "https://via.placeholder.com/300x200?text=No+Image";

function SavedNewsPage() {
    const [savedArticles, setSavedArticles] = useState<SavedArticle[]>([]);

    const loadSavedArticles = () => {
        try {
            const raw = localStorage.getItem("saved_news") || "[]";
            const parsed = JSON.parse(raw);
            setSavedArticles(Array.isArray(parsed) ? parsed : []);
        } catch {
            setSavedArticles([]);
        }
    };

    useEffect(() => {
        document.title = "Tin đã lưu - Báo Giáo dục & Thời đại";
        loadSavedArticles();

        window.addEventListener("saved_news_updated", loadSavedArticles);
        window.addEventListener("storage", loadSavedArticles);

        return () => {
            window.removeEventListener("saved_news_updated", loadSavedArticles);
            window.removeEventListener("storage", loadSavedArticles);
        };
    }, []);

    const handleRemove = (id: string) => {
        const updated = savedArticles.filter((item) => item.id !== id);
        setSavedArticles(updated);
        localStorage.setItem("saved_news", JSON.stringify(updated));
        window.dispatchEvent(new Event("saved_news_updated"));
    };

    const handleClearAll = () => {
        setSavedArticles([]);
        localStorage.setItem("saved_news", "[]");
        window.dispatchEvent(new Event("saved_news_updated"));
    };

    const formatDate = (dateStr?: string) => {
        if (!dateStr) return "Mới cập nhật";
        const d = new Date(dateStr);
        return isNaN(d.getTime()) ? "Mới cập nhật" : d.toLocaleDateString("vi-VN");
    };

    const handleImageError = (e: React.SyntheticEvent<HTMLImageElement>) => {
        const target = e.currentTarget;
        if (target.src !== fallbackImage) {
            target.src = fallbackImage;
        }
    };

    return (
        <>
            <Header />
            <main className="container saved-page">
                <div className="saved-breadcrumb">
                    <Link to="/">Trang chủ</Link>
                    <span className="mx-2">/</span>
                    <span className="text-muted">Tin đã lưu</span>
                </div>

                <div className="saved-header">
                    <h1 className="saved-title">
                        Tin đã lưu ({savedArticles.length})
                    </h1>
                    {savedArticles.length > 0 && (
                        <button
                            type="button"
                            className="btn-clear-all"
                            onClick={handleClearAll}
                        >
                            Xóa tất cả
                        </button>
                    )}
                </div>

                {savedArticles.length === 0 ? (
                    <div className="saved-empty">
                        <i className="fa-regular fa-bookmark"></i>
                        <h4>Bạn chưa lưu bài viết nào</h4>
                        <p>
                            Hãy bấm nút <strong>Lưu bài</strong> trong trang chi tiết để đọc lại sau.
                        </p>
                        <Link to="/" className="btn-back-home">
                            Khám phá tin mới
                        </Link>
                    </div>
                ) : (
                    <div className="saved-grid">
                        {savedArticles.map((article) => (
                            <article key={article.id} className="saved-card">
                                <Link to={`/bai-viet/${article.id}`} className="saved-card-thumb">
                                    <img
                                        src={article.thumbnail}
                                        alt={article.title}
                                        onError={handleImageError}
                                    />
                                </Link>
                                <div className="saved-card-body">
                                    <h2 className="saved-card-title">
                                        <Link to={`/bai-viet/${article.id}`}>
                                            {article.title}
                                        </Link>
                                    </h2>
                                    <div className="saved-card-footer">
                                        <time className="saved-card-date">
                                            {formatDate(article.date)}
                                        </time>
                                        <button
                                            type="button"
                                            className="btn-remove-saved"
                                            onClick={() => handleRemove(article.id)}
                                        >
                                            Bỏ lưu
                                        </button>
                                    </div>
                                </div>
                            </article>
                        ))}
                    </div>
                )}
            </main>
            <Footer />
        </>
    );
}

export default SavedNewsPage;