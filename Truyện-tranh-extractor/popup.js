function sendToBackground(action, payload = {}) {
    return new Promise((resolve, reject) => {
        chrome.runtime.sendMessage({ action, ...payload }, (response) => {
            if (chrome.runtime.lastError) resolve(null);
            else resolve(response);
        });
    });
}

// 1. Nút Quét
document.getElementById('btn-scan').addEventListener('click', async () => {
    document.getElementById('btn-scan').disabled = true;
    document.getElementById('status-log').innerText = "Đang inject & quét...";
    await sendToBackground('INJECT_AND_SCAN');
});

// 2. Nút Tải Chapter (Giữ nguyên)
document.getElementById('btn-download').addEventListener('click', () => {
    const select = document.getElementById('chapter-list');
    const selectedOptions = Array.from(select.selectedOptions);
    if (selectedOptions.length === 0) {
        alert("Chưa chọn chapter nào!");
        return;
    }
    const chaptersToDownload = selectedOptions.map(opt => ({
        name: opt.text.trim(),
        url: opt.value
    }));

    // UI
    document.getElementById('btn-download').disabled = true;
    document.getElementById('btn-info').disabled = true; // Khóa luôn nút Info
    document.getElementById('progress-container').style.display = 'block';
    document.getElementById('progress-bar').style.width = '0%';
    
    sendToBackground('START_DOWNLOAD', { chapters: chaptersToDownload });
});

// 3. NÚT MỚI: Tải Info & Bìa
document.getElementById('btn-info').addEventListener('click', () => {
    document.getElementById('status-log').innerText = "Đang lấy thông tin & bìa...";
    // Gửi lệnh riêng: GET_METADATA
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        chrome.tabs.sendMessage(tabs[0].id, { action: 'GET_METADATA' });
    });
});

// 4. Lắng nghe phản hồi
chrome.runtime.onMessage.addListener((msg) => {
    if (msg.action === 'SCAN_RESULT') {
        const titleEl = document.getElementById('manga-title');
        const listEl = document.getElementById('chapter-list');
        
        if (msg.success) {
            titleEl.innerText = msg.title;
            listEl.innerHTML = ''; 
            msg.chapters.forEach(chap => {
                const opt = document.createElement('option');
                opt.value = chap.url;
                opt.text = chap.name;
                listEl.appendChild(opt);
            });
            document.getElementById('status-log').innerText = `Tìm thấy ${msg.chapters.length} chap.`;
            
            // Kích hoạt cả 2 nút sau khi quét xong
            document.getElementById('btn-download').disabled = false;
            document.getElementById('btn-info').disabled = false;
            document.getElementById('btn-scan').disabled = false;
        } else {
            document.getElementById('status-log').innerText = "Lỗi: " + msg.error;
            document.getElementById('btn-scan').disabled = false;
        }
    }

    if (msg.action === 'UPDATE_PROGRESS') {
        document.getElementById('status-log').innerText = msg.status;
        if (msg.percent) document.getElementById('progress-bar').style.width = msg.percent + '%';
        if (msg.done) {
            document.getElementById('btn-download').disabled = false;
            document.getElementById('btn-info').disabled = false;
        }
    }

    // Thông báo khi tải Info xong
    if (msg.action === 'INFO_DONE') {
        document.getElementById('status-log').innerText = "✅ Đã lưu Info & Bìa!";
    }
});