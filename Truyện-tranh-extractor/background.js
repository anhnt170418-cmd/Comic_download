// --- CÁC HÀM XỬ LÝ TÊN FILE/FOLDER ---

// Hàm 1: Xóa ký tự đặc biệt bị cấm trong tên file Windows/Mac (: / \ ? * ...)
function sanitizeName(name) {
    // Nếu name bị null/undefined thì trả về chuỗi rỗng để tránh lỗi
    if (!name) return "NoName";
    return name.replace(/[<>:"/\\|?*]+/g, '').trim();
}

// Hàm 2: Định dạng tên thư mục con
function formatChapterName(rawName) {
    if (!rawName) return "Unknown";

    // Trường hợp 1: Nếu tên có chứa "Chap" hoặc "Chương" -> Quy về "Chapter X"
    // Ví dụ: "Chapter 1: Mở đầu" -> "Chapter 1"
    if (rawName.match(/chap|chuong/i)) { 
        let match = rawName.match(/(\d+(\.\d+)?)/);
        if (match) return `Chapter ${match[0]}`;
    }

    // Trường hợp 2: Oneshot, Ngoại truyện, Vol... -> Giữ nguyên tên gốc (chỉ làm sạch)
    // Ví dụ: "Oneshot: Giáng Sinh" -> "Oneshot Giáng Sinh"
    return sanitizeName(rawName);
}

// --- LẮNG NGHE SỰ KIỆN TỪ EXTENSION ---

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {

    // 1. Inject & Scan
    if (msg.action === 'INJECT_AND_SCAN') {
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            if (tabs.length === 0) return;
            const tabId = tabs[0].id;
            chrome.scripting.executeScript({
                target: { tabId: tabId },
                files: ['content.js']
            }, () => {
                if (!chrome.runtime.lastError) {
                    chrome.tabs.sendMessage(tabId, { action: 'SCAN_DOM' });
                }
            });
        });
    }

    // 2. Bắt đầu quy trình tải (Chuyền lệnh sang content.js)
    if (msg.action === 'START_DOWNLOAD') {
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            if (tabs.length === 0) return;
            chrome.tabs.sendMessage(tabs[0].id, { 
                action: 'PROCESS_BATCH', 
                chapters: msg.chapters 
            });
        });
    }

    // 3. Tải Ảnh Bìa (Cover)
    if (msg.action === 'DOWNLOAD_COVER') {
        let folder = sanitizeName(msg.comicTitle);
        let ext = msg.url.split('.').pop().split('?')[0] || 'jpg';
        
        chrome.downloads.download({
            url: msg.url,
            filename: `${folder}/cover.${ext}`,
            conflictAction: 'overwrite'
        });
    }

    // 4. Lưu File Info.txt
    if (msg.action === 'SAVE_INFO') {
        let folder = sanitizeName(msg.comicTitle);
        // Thêm BOM \uFEFF để hiển thị tiếng Việt đúng
        const blob = new Blob(['\uFEFF' + msg.content], { type: 'text/plain' });
        const reader = new FileReader();
        reader.readAsDataURL(blob);
        reader.onload = function() {
            chrome.downloads.download({
                url: reader.result,
                filename: `${folder}/info.txt`,
                conflictAction: 'overwrite'
            });
        };
    }

    // 5. TẢI ẢNH CHAPTER (Trái tim của việc download)
    if (msg.action === 'DOWNLOAD_IMAGE') {
        // Tạo tên thư mục truyện
        let safeComicTitle = sanitizeName(msg.comicTitle);
        
        // Tạo tên thư mục chapter (Chapter 1 hoặc Oneshot ABC...)
        let safeChapterName = formatChapterName(msg.chapterName);
        
        // Tạo đường dẫn đầy đủ: TenTruyen/TenChap/page_001.jpg
        const filename = `${safeComicTitle}/${safeChapterName}/${msg.imageName}`;
        
        // Gọi API tải của Chrome
        chrome.downloads.download({
            url: msg.url,
            filename: filename,
            conflictAction: 'overwrite'
        }, (downloadId) => {
            // Kiểm tra lỗi nếu có (ví dụ tên file quá dài hoặc ký tự lạ vẫn lọt lưới)
            if(chrome.runtime.lastError) {
                console.error("Lỗi Background Download:", chrome.runtime.lastError.message, filename);
            }
        });
    }

    // Relay (Chuyển tiếp) các tin nhắn cập nhật giao diện
    if (msg.action === 'SCAN_RESULT' || msg.action === 'UPDATE_PROGRESS' || msg.action === 'INFO_DONE') {
        chrome.runtime.sendMessage(msg);
    }
});