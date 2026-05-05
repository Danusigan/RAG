// ============================================================
// DOM references
// ============================================================
const uploadArea    = document.getElementById('uploadArea');
const fileInput     = document.getElementById('fileInput');
const uploadBtn     = document.getElementById('uploadBtn');
const uploadStatus  = document.getElementById('uploadStatus');
const docInfo       = document.getElementById('docInfo');
const docName       = document.getElementById('docName');
const docMeta       = document.getElementById('docMeta');
const statChunks    = document.getElementById('statChunks');

const questionInput = document.getElementById('questionInput');
const askBtn        = document.getElementById('askBtn');
const chatMessages  = document.getElementById('chatMessages');

const statusDot     = document.getElementById('statusDot');
const statusLabel   = document.getElementById('statusLabel');
const clearBtn      = document.getElementById('clearBtn');
const exampleBtns   = document.querySelectorAll('.example-btn');

const loadingOverlay = document.getElementById('loadingOverlay');
const loadingTitle   = document.getElementById('loadingTitle');
const loadingSub     = document.getElementById('loadingSub');

let documentLoaded = false;
let typingIdSeq    = 0;

// ============================================================
// Status helpers
// ============================================================
function setStatus(state, label) {
    statusDot.setAttribute('data-state', state);
    statusLabel.textContent = label;
}

// ============================================================
// Upload — drag & drop + click
// ============================================================
uploadArea.addEventListener('click', () => fileInput.click());

uploadArea.addEventListener('dragover', (e) => {
    e.preventDefault();
    uploadArea.classList.add('drag-over');
});

uploadArea.addEventListener('dragleave', (e) => {
    if (!uploadArea.contains(e.relatedTarget)) {
        uploadArea.classList.remove('drag-over');
    }
});

uploadArea.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadArea.classList.remove('drag-over');
    if (e.dataTransfer.files.length > 0) {
        fileInput.files = e.dataTransfer.files;
        handleFileSelect();
    }
});

fileInput.addEventListener('change', handleFileSelect);

function handleFileSelect() {
    if (!fileInput.files.length) return;
    const file = fileInput.files[0];

    if (file.type !== 'application/pdf') {
        setUploadStatus('error', 'Please select a valid PDF file.');
        uploadBtn.disabled = true;
        uploadArea.classList.remove('has-file');
        return;
    }

    const label    = uploadArea.querySelector('.upload-label');
    const sublabel = uploadArea.querySelector('.upload-sublabel');
    label.textContent    = truncate(file.name, 28);
    sublabel.textContent = formatBytes(file.size);
    uploadArea.classList.add('has-file');

    uploadBtn.disabled = false;
    setUploadStatus('loading', `Ready: ${file.name}`);
}

uploadBtn.addEventListener('click', uploadFile);

async function uploadFile() {
    if (!fileInput.files.length) return;
    const file = fileInput.files[0];

    const formData = new FormData();
    formData.append('file', file);

    uploadBtn.disabled = true;
    uploadBtn.classList.add('loading');
    setUploadStatus('loading', 'Uploading…');
    setStatus('loading', 'Processing document…');
    showOverlay('Processing Document', 'Building vector embeddings…');

    try {
        const res = await fetch('/upload', { method: 'POST', body: formData });

        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Upload failed');
        }

        const data = await res.json();

        // Update sidebar document card
        docName.textContent   = data.filename;
        docMeta.textContent   = 'Ready for questions';
        statChunks.textContent = data.chunks_created;
        docInfo.style.display  = 'block';

        setUploadStatus('success', `${data.chunks_created} text chunks created`);
        setStatus('ready', `Active: ${data.filename}`);

        // Enable chat
        documentLoaded = true;
        questionInput.disabled = false;
        askBtn.disabled        = false;
        clearBtn.style.display = 'inline-flex';
        exampleBtns.forEach(b => b.classList.add('active'));

        // Reset upload zone
        const label    = uploadArea.querySelector('.upload-label');
        const sublabel = uploadArea.querySelector('.upload-sublabel');
        label.textContent    = 'Drop PDF here';
        sublabel.textContent = 'Upload another document';
        uploadArea.classList.remove('has-file');
        fileInput.value = '';
        uploadBtn.classList.remove('loading');

        // Greet in chat
        removeWelcomeState();
        appendMessage(
            'assistant',
            `I've processed **${data.filename}** into ${data.chunks_created} chunks. What would you like to know?`
        );
        questionInput.focus();

    } catch (err) {
        setUploadStatus('error', err.message);
        setStatus('error', 'Upload failed');
        uploadBtn.disabled = false;
        uploadBtn.classList.remove('loading');
    } finally {
        hideOverlay();
    }
}

// ============================================================
// Example question buttons
// ============================================================
exampleBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        if (!btn.classList.contains('active')) return;
        questionInput.value = btn.dataset.question || btn.textContent.trim();
        autoResize();
        questionInput.focus();
    });
});

// ============================================================
// Clear chat
// ============================================================
clearBtn.addEventListener('click', () => {
    chatMessages.innerHTML = '';
    appendMessage('assistant', 'Chat cleared. What would you like to know about your document?');
});

// ============================================================
// Chat input
// ============================================================
questionInput.addEventListener('input', autoResize);

questionInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        if (documentLoaded && questionInput.value.trim()) {
            askQuestion();
        }
    }
});

askBtn.addEventListener('click', askQuestion);

async function askQuestion() {
    const question = questionInput.value.trim();
    if (!question || !documentLoaded) return;

    appendMessage('user', question);
    questionInput.value = '';
    autoResize();
    askBtn.disabled = true;

    const tid = showTyping();

    try {
        const res = await fetch('/ask', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ question })
        });

        removeTyping(tid);

        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Request failed');
        }

        const data = await res.json();
        appendMessage('assistant', data.answer, data.sources || []);

    } catch (err) {
        removeTyping(tid);
        appendMessage('assistant', `Error: ${err.message}`, [], true);
    } finally {
        askBtn.disabled = false;
        questionInput.focus();
    }
}

// ============================================================
// Message rendering
// ============================================================
function removeWelcomeState() {
    const ws = document.getElementById('welcomeState');
    if (ws) ws.remove();
}

function appendMessage(sender, text, sources = [], isError = false) {
    removeWelcomeState();

    const row = document.createElement('div');
    row.className = `message-row ${sender}`;

    const senderEl = document.createElement('div');
    senderEl.className = 'message-sender';
    senderEl.textContent = sender === 'user' ? 'You' : 'DocTalk';

    const bubble = document.createElement('div');
    bubble.className = `message-bubble${isError ? ' is-error' : ''}`;
    // Render **bold** markdown in assistant messages only
    if (sender === 'assistant' && !isError) {
        bubble.innerHTML = renderBold(escapeHtml(text));
    } else {
        bubble.textContent = text;
    }

    const timeEl = document.createElement('div');
    timeEl.className = 'message-time';
    timeEl.textContent = formatTime(new Date());

    row.appendChild(senderEl);
    row.appendChild(bubble);
    row.appendChild(timeEl);

    if (sender === 'assistant' && sources.length > 0) {
        row.appendChild(buildSources(sources));
    }

    chatMessages.appendChild(row);
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

function buildSources(sources) {
    const section = document.createElement('div');
    section.className = 'sources-section';

    const toggle = document.createElement('button');
    toggle.className = 'sources-toggle';
    toggle.setAttribute('aria-expanded', 'false');
    toggle.innerHTML = `
        <svg class="icon-doc" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
            <polyline points="14 2 14 8 20 8"/>
        </svg>
        ${sources.length} source${sources.length !== 1 ? 's' : ''} retrieved
        <svg class="icon-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="6 9 12 15 18 9"/>
        </svg>
    `;

    const list = document.createElement('div');
    list.className = 'sources-list';

    sources.forEach((src, i) => {
        const item = document.createElement('div');
        item.className = 'source-item';
        item.innerHTML = `<span class="source-num">${i + 1}</span><span>${escapeHtml(src)}</span>`;
        list.appendChild(item);
    });

    toggle.addEventListener('click', () => {
        const open = list.classList.toggle('open');
        toggle.setAttribute('aria-expanded', String(open));
    });

    section.appendChild(toggle);
    section.appendChild(list);
    return section;
}

// ============================================================
// Typing indicator
// ============================================================
function showTyping() {
    const id = ++typingIdSeq;
    const row = document.createElement('div');
    row.className = 'typing-row';
    row.id = `typing-${id}`;
    row.innerHTML = `
        <div class="typing-bubble">
            <div class="typing-dot"></div>
            <div class="typing-dot"></div>
            <div class="typing-dot"></div>
        </div>`;
    chatMessages.appendChild(row);
    chatMessages.scrollTop = chatMessages.scrollHeight;
    return id;
}

function removeTyping(id) {
    const el = document.getElementById(`typing-${id}`);
    if (el) el.remove();
}

// ============================================================
// Loading overlay
// ============================================================
function showOverlay(title, sub) {
    loadingTitle.textContent = title;
    loadingSub.textContent   = sub;
    loadingOverlay.style.display = 'flex';
}

function hideOverlay() {
    loadingOverlay.style.display = 'none';
}

// ============================================================
// Upload status helper
// ============================================================
function setUploadStatus(type, msg) {
    uploadStatus.className   = `upload-status ${type}`;
    uploadStatus.textContent = msg;
}

// ============================================================
// Utility helpers
// ============================================================
function autoResize() {
    questionInput.style.height = 'auto';
    questionInput.style.height = Math.min(questionInput.scrollHeight, 120) + 'px';
}

function formatTime(date) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatBytes(bytes) {
    if (bytes < 1024)        return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function truncate(str, max) {
    return str.length > max ? str.slice(0, max - 1) + '…' : str;
}

function escapeHtml(str) {
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function renderBold(html) {
    return html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
}
