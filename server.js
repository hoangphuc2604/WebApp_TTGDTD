import express from 'express';
import cors from 'cors';
import Parser from 'rss-parser';
import axios from 'axios';
import * as cheerio from 'cheerio';

const app = express();
app.use(cors());
app.use(express.json());

const parser = new Parser({ timeout: 20000 });

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

const RSS_FEEDS = [
    { url: 'https://giaoducthoidai.vn/rss/home.rss', category: 'tin-moi-nhat' },
    { url: 'https://giaoducthoidai.vn/rss/giao-duc.rss', category: 'giao-duc' },
    { url: 'https://giaoducthoidai.vn/rss/chinh-sach-27.rss', category: 'chinh-sach' },
    { url: 'https://giaoducthoidai.vn/rss/dia-phuong-78.rss', category: 'dia-phuong' },
    { url: 'https://giaoducthoidai.vn/rss/thoi-su.rss', category: 'thoi-su' },
    { url: 'https://giaoducthoidai.vn/rss/phap-luat-phap-luat.rss', category: 'giao-duc-phap-luat' },
    { url: 'https://giaoducthoidai.vn/rss/ket-noi.rss', category: 'ket-noi' },
    { url: 'https://giaoducthoidai.vn/rss/trao-doi.rss', category: 'trao-doi' },
    { url: 'https://giaoducthoidai.vn/rss/hoc-duong.rss', category: 'hoc-duong' },
    { url: 'https://giaoducthoidai.vn/rss/nhan-ai.rss', category: 'nhan-ai' },
    { url: 'https://giaoducthoidai.vn/rss/the-gioi.rss', category: 'the-gioi' },
    { url: 'https://giaoducthoidai.vn/rss/suc-khoe.rss', category: 'suc-khoe' },
    { url: 'https://giaoducthoidai.vn/rss/van-hoa.rss', category: 'van-hoa' },
    { url: 'https://giaoducthoidai.vn/rss/the-thao.rss', category: 'the-thao' },
];
let trendingCache = {data : null, updateAt: 0};
const CACHE_TTL = 15*60*1000;

async function fetchAndParseRss(feed) {
    const response = await fetch(feed.url, {
        headers: {
            'User-Agent': USER_AGENT,
            'Accept': 'application/rss+xml, application/xml, text/xml, */*',
            'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.8',
        },
    });

    if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText}`);
    }

    const xml = await response.text();

    if (!xml || xml.trim().length === 0) {
        throw new Error('Response rỗng');
    }

    if (xml.trim().startsWith('<!DOCTYPE html') || xml.trim().startsWith('<html')) {
        throw new Error('Nhận về HTML thay vì RSS (có thể bị chặn)');
    }

    const parsed = await parser.parseString(xml);
    return parsed;
}

function mapItemToArticle(item, feed, index) {
    let thumbnail = item.enclosure?.url || '';

    if (!thumbnail && item.content) {
        const match = item.content.match(/src="([^"]+)"/);
        if (match) thumbnail = match[1];
    }

    if (!thumbnail && item['content:encoded']) {
        const match = item['content:encoded'].match(/src="([^"]+)"/);
        if (match) thumbnail = match[1];
    }

    return {
        id: `${feed.category}-${index}`,
        title: item.title || '',
        thumbnail: thumbnail || 'https://via.placeholder.com/300x200?text=No+Image',
        description: item.contentSnippet || item.content || '',
        content: item.content || item['content:encoded'] || '',
        author: item.creator || item.author || 'Ban Biên Tập',
        date: item.pubDate || item.isoDate || new Date().toISOString(),
        link: item.link || '',
        category: feed.category,
        tags: articlesTagsCache.get(item.link || '') || [],
    };
}

const articlesTagsCache = new Map();
async function prewarmTags(articles) {
    const uncached = articles.filter(article => article.link && !articlesTagsCache.has(article.link));
    for(let i = 0; i < uncached.length; i += 5) {
        const batch = uncached.slice(i, i + 5);
        await Promise.all(batch.map(async (a) => {
            try {
                const res = await axios.get(a.link, {
                    headers: { 'User-Agent': USER_AGENT },
                    timeout: 8000,
                });
                const $ = cheerio.load(res.data);
                const tagsSet = new Set();
                $('.article__tag .box-content a, .article__tag a, a[href*="/tu-khoa/"]').each((_,el) =>{
                    const tagText = $(el).text().trim();
                    if(tagText) {
                        tagsSet.add(tagText);
                    }
                })
                articlesTagsCache.set(a.link, Array.from(tagsSet).slice(0, 6));
            } catch {}
        }))
    }
}

app.get('/api/news', async (req, res) => {
    const debug = req.query.debug === '1';
    const diagnostics = [];

    try {
        const fetchPromises = RSS_FEEDS.map(async (feed) => {
            try {
                const parsed = await fetchAndParseRss(feed);
                const items = (parsed.items || []).map((item, index) =>
                    mapItemToArticle(item, feed, index)
                );
                diagnostics.push({
                    feed: feed.category,
                    url: feed.url,
                    status: 'OK',
                    count: items.length,
                });

                return items;
            } catch (e) {
                diagnostics.push({
                    feed: feed.category,
                    url: feed.url,
                    status: 'FAIL',
                    error: e.message,
                });
                return [];
            }
        });

        const results = await Promise.all(fetchPromises);
        const map = new Map();
        results.flat().forEach((article) => {
            const key = (article.link||article.title).trim();
            const existing = map.get(key);
            if (!existing||(existing.category === 'tin-moi-nhat' && article.category !== 'tin-moi-nhat')) {
                map.set(key, article);
            }
        })

        const allArticles = Array.from(map.values()).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
        if (debug) {
            return res.status(200).json({
                total: allArticles.length,
                diagnostics,
                sample: allArticles.slice(0, 2),
            });
        }
        prewarmTags(allArticles);

        res.status(200).json(allArticles);
    } catch (err) {
        console.error('[API ERROR]', err);
        res.status(500).json({ message: 'Lỗi server', error: err.message });
    }
});

app.get('/api/news/detail', async (req, res) => {
    const articleUrl = req.query.url;
    if (!articleUrl) {
        return res.status(400).json({ message: 'Thiếu đường link bài viết' });
    }
    try {
        const response = await axios.get(articleUrl, {
            headers: {'User-Agent': USER_AGENT}
        });
        const $ = cheerio.load(response.data);
        const tagsSet = new Set();
        $('.article__tag .box-content a, .article__tag a, a[href*="/tu-khoa/"]').each((_,el) =>{
            const tagText = $(el).text().trim();
            if(tagText) {
                tagsSet.add(tagText);
            }
        })
        if (tagsSet.size === 0) {
            const metaKeywords = $('meta[name="news_keywords"]').attr('content') || $('meta[name="keywords"]').attr('content');
            if (metaKeywords) {
                metaKeywords.split(',').forEach(kw => {
                    const cleanKw = kw.trim();
                    if (cleanKw) tagsSet.add(cleanKw);
                });
            }
        }
        const tags = Array.from(tagsSet).slice(0,6);
        articlesTagsCache.set(articleUrl, tags);
        $('script, style, iframe, .box-related, .relate-news, .author-info').remove();
        $('.article__body img, .detail-content img, .story__content img').each((i, el) => {
            let src = $(el).attr('data-src') || $(el).attr('src');
            if (src && src.startsWith('/')) {
                src = 'https://giaoducthoidai.vn' + src;
            }
            if (src){
                $(el).attr('src', src);
                $(el).removeAttr('data-src');
                $(el).removeAttr('loading');
                $(el).removeClass('lazy');
            }
        });
        const contentHtml = $('.article__body, .detail-content, .story__content').html();
        if (!contentHtml) {
            return res.status(404).json({message: 'Không cào được nội dung'});
        }
        res.status(200).json({fullContent: contentHtml, tags});
    } catch (err) {
        console.error('Lỗi chi tiết: ', err.message);
        res.status(500).json({message: 'Lỗi server khi cào bài báo', error: err.message});
    }
});
app.get('/api/trending', async (req, res) => {
    const fallbackTopics = [
        'Xây dựng Luật Nhà giáo',
        'Đưa nghị quyết Đại hội XIV vào cuộc sống',
        'Chuyển đổi số trong giáo dục',
        'Tuyển sinh Đại học 2026'
    ];
    if(trendingCache.data && Date.now() - trendingCache.updateAt < CACHE_TTL) {
        return res.status(200).json(trendingCache.data);
    }
    try {
        const response = await axios.get('https://giaoducthoidai.vn/',{
            headers: {'User-Agent': USER_AGENT},
            timeout: 100000
        });
        const $ = cheerio.load(response.data);
        const topicsSet = new Set();
        $('a[href*="/chu-de/"],a[href*="/su-kien/"], .box-event a, .event-list a, .trending a').each((_, el) => {
            const text = $(el).text().trim().replace(/^#/,'').replace(/\s+/g,' ');
            if(text.length>=8 && text.length<=70){
                topicsSet.add(text);
            }
        })
        const topics = Array.from(topicsSet).slice(0,6);
        const results = topics.length>0 ? topics : fallbackTopics;
        trendingCache =  {data: results, updateAt: Date.now()};
        res.status(200).json(results);
    } catch (err) {
        console.error('Lỗi lấy trending topics:', err.message);
        res.status(200).json(trendingCache.data|| fallbackTopics);
    }
})
let commentsStore = [
    {
        id: 'cmt-1',
        articleId: 'GLOBAL_SAMPLE',
        parentId: null,
        author: 'Nguyễn Minh Tuấn',
        email: 'tuannguyen@gmail.com',
        content: 'Thông tin rất kịp thời và hữu ích cho phụ huynh, học sinh nắm bắt kế hoạch năm học.',
        likes: 12,
        createdAt: new Date(Date.now() - 3600 * 1000 * 2).toISOString(),
    },
    {
        id: 'cmt-2',
        articleId: 'GLOBAL_SAMPLE',
        parentId: 'cmt-1',
        author: 'Lê Thu Hà',
        email: '',
        content: 'Đồng quan điểm với bạn, mong nhà trường sớm có hướng dẫn chi tiết.',
        likes: 4,
        createdAt: new Date(Date.now() - 3600 * 1000).toISOString(),
    }
]
app.get('/api/comments', async (req, res) => {
    const {articleId} = req.query;
    const result = commentsStore.filter((c) => c.articleId === articleId || c.articleId === 'GLOBAL_SAMPLE');
    res.status(200).json(result);
})
app.post('/api/comments', async (req, res) => {
    const {articleId, parentId = null, author, email ='', content} = req.body;
    if(!articleId || !author?.trim() || !content?.trim()) {
        return res.status(400).json({message: 'Vui lòng nhập đầy đủ họ tên và nội dung'});
    }
    const newComment = {
        id: `cmt-${Date.now()}`,
        articleId,
        parentId,
        author: author.trim(),
        email: email.trim(),
        content: content.trim(),
        likes: 0,
        createdAt: new Date().toISOString(),
    }
    commentsStore.unshift(newComment);
    res.status(201).json(newComment);
})
app.patch('/api/comments/:id', async (req, res) => {
    const {id} = req.params;
    const {likes} = req.body;
    const target = commentsStore.find((comment) => comment.id === id);
    if (!target) {
        return res.status(404).json({message: 'Không tìm thấy bình luận'})
    }
    if(typeof likes === 'number') {
        target.likes = Math.max(0, likes);
    }
    res.status(200).json(target);
})
app.delete('/api/comments/:id', async (req, res) => {
    const {id} = req.params;
    commentsStore = commentsStore.filter((comment) => comment.id !== id && comment.parentId !== id);
    res.status(200).json({success:true});
})
const weatherStore = {
    'TP. Hồ Chí Minh': {
        temperature: 32,
        humidity: 68,
        windSpeed: 14,
        weatherCode: 1,
        forecast: [
            { offsetDays: 1, minTemp: 25, maxTemp: 33, weatherCode: 1 },
            { offsetDays: 2, minTemp: 24, maxTemp: 31, weatherCode: 61 },
            { offsetDays: 3, minTemp: 25, maxTemp: 32, weatherCode: 0 },
        ],
    },
    'Hà Nội': {
        temperature: 21,
        humidity: 75,
        windSpeed: 11,
        weatherCode: 3,
        forecast: [
            { offsetDays: 1, minTemp: 17, maxTemp: 22, weatherCode: 2 },
            { offsetDays: 2, minTemp: 16, maxTemp: 20, weatherCode: 61 },
            { offsetDays: 3, minTemp: 18, maxTemp: 24, weatherCode: 0 },
        ],
    },
    'Đà Nẵng': {
        temperature: 26,
        humidity: 78,
        windSpeed: 16,
        weatherCode: 61,
        forecast: [
            { offsetDays: 1, minTemp: 22, maxTemp: 27, weatherCode: 2 },
            { offsetDays: 2, minTemp: 23, maxTemp: 28, weatherCode: 1 },
            { offsetDays: 3, minTemp: 23, maxTemp: 29, weatherCode: 0 },
        ],
    },
    'Huế': {
        temperature: 24,
        humidity: 82,
        windSpeed: 13,
        weatherCode: 61,
        forecast: [
            { offsetDays: 1, minTemp: 20, maxTemp: 25, weatherCode: 61 },
            { offsetDays: 2, minTemp: 21, maxTemp: 26, weatherCode: 2 },
            { offsetDays: 3, minTemp: 21, maxTemp: 27, weatherCode: 1 },
        ],
    },
    'Cần Thơ': {
        temperature: 31,
        humidity: 72,
        windSpeed: 12,
        weatherCode: 1,
        forecast: [
            { offsetDays: 1, minTemp: 24, maxTemp: 32, weatherCode: 1 },
            { offsetDays: 2, minTemp: 24, maxTemp: 31, weatherCode: 80 },
            { offsetDays: 3, minTemp: 25, maxTemp: 32, weatherCode: 0 },
        ],
    },
    'Hải Phòng': {
        temperature: 20,
        humidity: 76,
        windSpeed: 15,
        weatherCode: 2,
        forecast: [
            { offsetDays: 1, minTemp: 16, maxTemp: 21, weatherCode: 2 },
            { offsetDays: 2, minTemp: 15, maxTemp: 19, weatherCode: 61 },
            { offsetDays: 3, minTemp: 17, maxTemp: 23, weatherCode: 0 },
        ],
    },
};
app.get('/api/weather', (req, res) => {
    const city = req.query.city || 'TP. Hồ Chí Minh';
    const cityData = weatherStore[city] || weatherStore['TP. Hồ Chí Minh'];
    const daily = cityData.forecast.map((item) =>{
        const target = new Date();
        target.setDate(target.getDate() + item.offsetDays);
        return {
            date: target.toISOString().split('T')[0],
            minTemp: item.minTemp,
            maxTemp: item.maxTemp,
            weatherCode: item.weatherCode,
        };
    });
    res.status(200).json({
        city,
        cities: Object.keys(weatherStore),
        current: {
            temperature: cityData.temperature,
            humidity: cityData.humidity,
            windSpeed: cityData.windSpeed,
            weatherCode: cityData.weatherCode,
        },
        daily,
    });
})
const port = process.env.PORT || 5000;
app.listen(port, () => {
    console.log(`API RSS Server đang chạy tại cổng ${port}`);
});