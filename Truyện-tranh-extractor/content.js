if (typeof window.hasRun === 'undefined') {
    window.hasRun = true;

    const CONFIG = {
        // Selector cũ (để fallback)
        mangaTitleText: "h1, .story-title, .title-manga, .entry-title", 
        // Selector mới (Ưu tiên số 1)
        coverImg: ".cover-frame img", 
        
        chapterList: "#chapterList a, .list-chapter a",
        cdnSignature: "dcnvn2",
        infoLabel: "span"
    };

    chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
        if (msg.action === 'SCAN_DOM') scanChapters();
        
        if (msg.action === 'GET_METADATA') {
            scrapeAndSaveInfo();
        }

        if (msg.action === 'PROCESS_BATCH') {
            processChapters(msg.chapters);
        }
    });

    // --- HÀM TRỢ GIÚP: LẤY TÊN TRUYỆN CHUẨN ---
    function getMangaTitle() {
        // Ưu tiên 1: Lấy từ Alt của ảnh bìa (theo yêu cầu của bạn)
        let cover = document.querySelector(CONFIG.coverImg);
        if (cover && cover.alt && cover.alt.trim() !== "") {
            return cover.alt.trim();
        }

        // Ưu tiên 2: Nếu không có ảnh bìa, tìm thẻ H1 (dự phòng)
        let h1 = document.querySelector(CONFIG.mangaTitleText);
        if (h1) return h1.innerText.trim();

        return "Truyen_Tranh"; // Fallback cuối cùng
    }

    // --- HÀM 1: LẤY INFO & COVER ---
    function scrapeAndSaveInfo() {
        try {
            // SỬA: Dùng hàm mới lấy tên truyện
            let title = getMangaTitle(); 

            // Cover
            let coverEl = document.querySelector(CONFIG.coverImg);
            if (coverEl && coverEl.src) {
                chrome.runtime.sendMessage({ action: 'DOWNLOAD_COVER', url: coverEl.src, comicTitle: title });
            }

            // Info text
            function getInfoByLabel(labelText) {
                let spans = document.querySelectorAll(CONFIG.infoLabel);
                for (let span of spans) {
                    if (span.innerText.includes(labelText)) {
                        let nextEl = span.nextElementSibling;
                        if (nextEl) return nextEl.innerText.trim();
                    }
                }
                return "";
            }

            let infoContent = 
`Tên truyện: ${title}
Tên khác: ${getInfoByLabel("Tên khác:")}
Thể loại: 
Tác giả: ${getInfoByLabel("Tác giả:")}
Tình trạng: ${getInfoByLabel("Tình trạng:")}
Lần cuối: `;

            chrome.runtime.sendMessage({ action: 'SAVE_INFO', content: infoContent, comicTitle: title });
            
            chrome.runtime.sendMessage({ action: 'INFO_DONE' });

        } catch (e) {
            console.error(e);
        }
    }

    // --- HÀM QUÉT CHAPTER (Cập nhật) ---
    function scanChapters() {
        try {
            let title = getMangaTitle();
            let chapterNodes = document.querySelectorAll(CONFIG.chapterList);
            let chapters = [];
            
            chapterNodes.forEach(node => {
                // SỬA: Thêm 'oneshot' vào regex nhận diện
                // Link hợp lệ: chứa 'chap', 'chuong', 't[số]', hoặc 'oneshot'
                if(node.href && (node.href.match(/chap|chuong|t\d+|oneshot/i) )) {
                    chapters.push({ name: node.innerText.trim(), url: node.href });
                }
            });
            
            chrome.runtime.sendMessage({ action: 'SCAN_RESULT', success: true, title: title, chapters: chapters });
        } catch (e) {
            chrome.runtime.sendMessage({ action: 'SCAN_RESULT', success: false, error: e.message });
        }
    }

    // --- HÀM 3: TẢI CHAPTER (BẮN TỈA CDN) ---
    async function processChapters(chapters) {
        // SỬA: Dùng hàm mới lấy tên truyện
        let title = getMangaTitle();
        let total = chapters.length;

        for (let i = 0; i < total; i++) {
            let chap = chapters[i];
            
            chrome.runtime.sendMessage({
                action: 'UPDATE_PROGRESS',
                status: `Đang quét CDN: ${chap.name}...`,
                percent: Math.round(((i) / total) * 100),
                done: false
            });

            try {
                let response = await fetch(chap.url);
                let htmlText = await response.text();
                
                // Logic regex tìm link dcnvn2
                const regex = /(https?:\\?\/\\?\/[^"'\s<>]+?\.(?:jpg|jpeg|png|webp))/gi;
                let matches = htmlText.match(regex) || [];

                let validImages = [];
                let seen = new Set();

                matches.forEach(link => {
                    let cleanLink = link.replace(/\\/g, '');
                    if (cleanLink.includes(CONFIG.cdnSignature)) {
                        if (!seen.has(cleanLink)) {
                            seen.add(cleanLink);
                            validImages.push(cleanLink);
                        }
                    }
                });

                if (validImages.length === 0) { continue; }

                validImages.forEach((src, index) => {
                    let ext = src.split('.').pop().split('?')[0] || 'jpg';
                    if(ext.length > 4) ext = 'jpg';
                    let pageNum = (index + 1).toString().padStart(3, '0');
                    let imageName = `page_${pageNum}.${ext}`;

                    chrome.runtime.sendMessage({
                        action: 'DOWNLOAD_IMAGE',
                        url: src,
                        comicTitle: title, // Gửi tên chuẩn sang background để tạo folder
                        chapterName: chap.name,
                        imageName: imageName
                    });
                });
            } catch (err) { console.error(err); }
            
            await new Promise(r => setTimeout(r, 800));
        }

        chrome.runtime.sendMessage({ action: 'UPDATE_PROGRESS', status: "Hoàn tất!", percent: 100, done: true });
    }
}