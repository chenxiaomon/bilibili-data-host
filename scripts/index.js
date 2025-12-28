const puppeteer = require('puppeteer');
const fs = require('fs');
const path = require('path');
const https = require('https');
const axios = require('axios');

// Configuration
const TARGET_KEYWORD = '三国';
const TARGET_COUNT = 100;
const DATA_DIR = path.resolve(__dirname, '../dist');
const IMAGES_DIR = path.join(DATA_DIR, 'images');
const DATA_FILE = path.join(DATA_DIR, 'data.json');

// Ensure directories exist
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR);
if (!fs.existsSync(IMAGES_DIR)) fs.mkdirSync(IMAGES_DIR);

// Helper function to format date
function formatDate(date) {
    const pad = (n) => n.toString().padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

// Helper function to parse number (e.g., "6.5万" -> 65000)
function parseNumber(str) {
    if (!str) return 0;
    str = str.trim();
    if (str.endsWith('万')) {
        return Math.floor(parseFloat(str.replace('万', '')) * 10000);
    }
    if (str.endsWith('亿')) {
        return Math.floor(parseFloat(str.replace('亿', '')) * 100000000);
    }
    return parseInt(str, 10) || 0;
}

// Helper function to parse time (e.g., "16小时前", "11-20", "刚刚")
function parseTime(str) {
    if (!str) return '';
    str = str.replace('·', '').trim(); // Remove '· ' prefix if present
    const now = new Date();

    if (str === '刚刚') {
        return now.getTime();
    }

    if (str.includes('分钟前')) {
        const mins = parseInt(str.replace('分钟前', ''));
        return now.getTime() - mins * 60 * 1000;
    }

    if (str.includes('小时前')) {
        const hours = parseInt(str.replace('小时前', ''));
        return now.getTime() - hours * 60 * 60 * 1000;
    }

    if (str.includes('昨天')) {
        // rough estimate or need specific time? Usually "昨天 12:00". If just "昨天", assume 24h ago or start of yesterday.
        // But usually it has time. If simply "昨天", let's assume 1 day ago.
        return now.getTime() - 24 * 60 * 60 * 1000;
    }

    if (str.match(/^\d{1,2}-\d{1,2}$/)) { // 11-20
        const [month, day] = str.split('-').map(Number);
        const year = now.getFullYear();
        const date = new Date(year, month - 1, day);
        if (date > now) {
            date.setFullYear(year - 1);
        }
        return date.getTime();
    }

    if (str.match(/^\d{4}-\d{1,2}-\d{1,2}$/)) { // 2024-11-20
        const [year, month, day] = str.split('-').map(Number);
        return new Date(year, month - 1, day).getTime();
    }

    return str; // Fallback
}

// Helper to download image
async function downloadImage(url, filepath) {
    const writer = fs.createWriteStream(filepath);

    // Handle protocol relative URLs
    if (url.startsWith('//')) {
        url = 'https:' + url;
    }

    const response = await axios({
        url,
        method: 'GET',
        responseType: 'stream'
    });

    response.data.pipe(writer);

    return new Promise((resolve, reject) => {
        writer.on('finish', resolve);
        writer.on('error', reject);
    });
}

(async () => {
    const browser = await puppeteer.launch({
        headless: false, // User might want to see it, or set to true for speed. Let's use false for now for debugging if needed.
        defaultViewport: { width: 1920, height: 1080 }
    });
    const page = await browser.newPage();

    let collectedVideos = [];
    let pageNum = 1;

    while (collectedVideos.length < TARGET_COUNT) {
        let url;
        if (pageNum === 1) {
            url = `https://search.bilibili.com/all?keyword=${TARGET_KEYWORD}`;
        } else {
            const o = (pageNum - 1) * 36;
            // Trying to follow strictly: page 2 has vt, page 3 no vt.
            // But usually vt is visitor token, not strictly required for scraping or hard to guess.
            // I will use the format provided for page 3 for all subsequent pages as it's cleaner.
            // If page 2 really needs vt, we might skip it or use a hardcoded one, but that's risky.
            // I will skip vt unless it fails.
            url = `https://search.bilibili.com/all?keyword=${TARGET_KEYWORD}&page=${pageNum}&o=${o}`;
        }

        console.log(`Navigating to ${url}`);
        await page.goto(url, { waitUntil: 'networkidle2' });

        // Wait for cards to load
        await page.waitForSelector('.bili-video-card');

        // Extract data
        const videos = await page.evaluate(() => {
            const cards = document.querySelectorAll('.bili-video-card');
            const results = [];

            cards.forEach(card => {
                try {
                    // Title
                    const titleEl = card.querySelector('.bili-video-card__info--tit');
                    const title = titleEl ? titleEl.textContent.trim() : '';
                    if (!title) return; // Skip skeletons

                    // Link
                    const linkEl = card.querySelector('.bili-video-card__wrap > a');
                    const link = linkEl ? linkEl.href : '';

                    // Cover
                    const imgEl = card.querySelector('.bili-video-card__cover img');
                    let coverUrl = '';
                    if (imgEl) {
                        coverUrl = imgEl.src || imgEl.getAttribute('data-src') || '';
                        // Sometimes src is empty, check srcset? User said skeleton has skeleton--cover.
                        // Real card has picture > img.
                    }

                    // Duration
                    const durEl = card.querySelector('.bili-video-card__stats__duration');
                    const duration = durEl ? durEl.textContent.trim() : '';

                    // Stats
                    const statsItems = card.querySelectorAll('.bili-video-card__stats--item span');
                    let playCountStr = '0';
                    let dmCountStr = '0';
                    if (statsItems.length >= 2) {
                        playCountStr = statsItems[0].textContent.trim();
                        dmCountStr = statsItems[statsItems.length - 1].textContent.trim(); // usually last is danmaku or comment? 
                        // Icon check: 
                        // First icon is play (usually). Second is like/comment/danmaku.
                        // In the provided HTML: first item has play icon, second item has something else (0).
                        // Let's assume order: Play, Danmaku/Comment.
                    }

                    // Author
                    const authorEl = card.querySelector('.bili-video-card__info--author');
                    const author = authorEl ? authorEl.textContent.trim() : '';

                    // Date
                    const dateEl = card.querySelector('.bili-video-card__info--date');
                    const dateStr = dateEl ? dateEl.textContent.trim() : '';

                    results.push({
                        title,
                        link,
                        coverUrl,
                        duration,
                        playCountStr,
                        dmCountStr,
                        author,
                        dateStr
                    });
                } catch (e) {
                    console.error('Error parsing card', e);
                }
            });
            return results;
        });

        console.log(`Found ${videos.length} videos on page ${pageNum}`);

        for (const video of videos) {
            if (collectedVideos.length >= TARGET_COUNT) break;

            // Process data
            const playCount = parseNumber(video.playCountStr);
            const dmCount = parseNumber(video.dmCountStr); // Usually danmaku
            const publishTime = parseTime(video.dateStr);

            // Download Image
            let imageName = '';
            if (video.coverUrl) {
                const ext = path.extname(video.coverUrl.split('@')[0]) || '.jpg'; // Handle @ params
                imageName = `img_${Date.now()}_${Math.random().toString(36).substr(2, 5)}${ext}`;
                const imagePath = path.join(IMAGES_DIR, imageName);
                try {
                    await downloadImage(video.coverUrl, imagePath);
                } catch (err) {
                    console.error('Failed to download image', video.coverUrl, err.message);
                    imageName = ''; // Reset if failed
                }
            }

            collectedVideos.push({
                cover: imageName, // "封面图" -> saved name
                play_count: playCount, // "播放数量"
                danmaku_count: dmCount, // "弹幕数量"
                duration: video.duration, // "视频时长"
                title: video.title, // "标题"
                uploader: video.author, // "up主"
                publish_time: publishTime, // "发布时间"
                // original_link: video.link // Not strictly asked but good to have? User asked for specific fields.
            });
        }

        pageNum++;
        // Small delay
        await new Promise(r => setTimeout(r, 2000));
    }

    // Save Data
    const currentProjectData = {
        name: `${TARGET_KEYWORD}-${formatDate(new Date()).replace(/[- :]/g, '').slice(0, 12)}`, // Format: keyword-202512272138
        createTime: formatDate(new Date()),
        data: collectedVideos
    };

    let allProjects = [];
    if (fs.existsSync(DATA_FILE)) {
        try {
            const fileContent = fs.readFileSync(DATA_FILE, 'utf8');
            const parsed = JSON.parse(fileContent);

            // Backwards compatibility: if it's the old object format, wrap it in array
            if (!Array.isArray(parsed)) {
                allProjects = [parsed];
            } else {
                allProjects = parsed;
            }
        } catch (err) {
            console.error('Error reading existing data, creating new file:', err.message);
        }
    }

    allProjects.push(currentProjectData);

    fs.writeFileSync(DATA_FILE, JSON.stringify(allProjects, null, 4), 'utf8');
    console.log(`Saved project "${currentProjectData.name}" to ${DATA_FILE}`);
    console.log(`Total projects stored: ${allProjects.length}`);

    await browser.close();
})();
