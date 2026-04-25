const socket = io({ transports: ['websocket', 'polling'] });
let chatKey, currentUser, isRecording = false, mediaRecorder, audioChunks = [], typingTimeout;

// 1. АВТОРИЗАЦИЯ И ВХОД
async function login() {
    const username = document.getElementById('nick').value;
    const pass = document.getElementById('key').value;
    if (!username || !pass) return alert("Введите никнейм и ключ сети!");
    
    // Генерируем ключ шифрования из пароля
    chatKey = await deriveKey(pass);
    // Отправляем серверу сигнал о входе
    socket.emit('auth', { username });
}

// Когда сервер подтвердил вход
socket.on('auth_success', (user) => {
    currentUser = user;
    document.getElementById('auth-screen').classList.add('hidden');
    document.getElementById('user-display').innerText = `@${user.username}`;
    
    // Разблокируем интерфейс
    document.querySelectorAll('#input-area button, #input-area input').forEach(el => el.disabled = false);
    console.log("Flourty: Узел активирован. Шифрование готово.");
});

// 2. КРИПТОГРАФИЯ (AES-256-GCM)
async function deriveKey(password) {
    const encoder = new TextEncoder();
    const salt = encoder.encode('flourty-v1-salt-permanent'); // Уникальная соль для нашего бренда
    const baseKey = await window.crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']);
    return window.crypto.subtle.deriveKey(
        { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
        baseKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']
    );
}

// Универсальная функция шифрования
async function encryptAndSend(content, type) {
    const iv = window.crypto.getRandomValues(new Uint8Array(12));
    const encrypted = await window.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, chatKey, new TextEncoder().encode(content));
    socket.emit('chat message', {
        user: currentUser.username,
        cipher: btoa(String.fromCharCode(...new Uint8Array(encrypted))),
        iv: btoa(String.fromCharCode(...iv)),
        type: type,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    });
}

// 3. МЕДИА: ФОТО И ГОЛОС
async function handleVoice() {
    const btn = document.getElementById('mic');
    if (!isRecording) {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            mediaRecorder = new MediaRecorder(stream);
            audioChunks = [];
            mediaRecorder.ondataavailable = e => audioChunks.push(e.data);
            mediaRecorder.onstop = async () => {
                const blob = new Blob(audioChunks, { type: 'audio/webm' });
                const reader = new FileReader();
                reader.onload = async (e) => {
                    await encryptAndSend(e.target.result, 'audio');
                    displayMessage('Вы', `<audio controls src="${e.target.result}"></audio>`, 'me', 'сейчас');
                };
                reader.readAsDataURL(blob);
            };
            mediaRecorder.start();
            isRecording = true;
            btn.classList.add('recording');
        } catch (e) { alert("Ошибка: Микрофон недоступен. Проверьте HTTPS."); }
    } else {
        mediaRecorder.stop();
        isRecording = false;
        btn.classList.remove('recording');
    }
}

async function sendImage() {
    const fileInput = document.getElementById('file');
    if (!fileInput.files[0]) return;
    const reader = new FileReader();
    reader.onload = async (e) => {
        await encryptAndSend(e.target.result, 'image');
        displayMessage('Вы', `<img src="${e.target.result}">`, 'me', 'сейчас');
    };
    reader.readAsDataURL(fileInput.files[0]);
    fileInput.value = ''; // Сброс выбора
}

// 4. ТЕКСТ: ОТПРАВКА И ПРИЕМ
async function send() {
    const input = document.getElementById('msg');
    if (!input.value || !chatKey) return;
    await encryptAndSend(input.value, 'text');
    displayMessage('Вы', input.value, 'me', new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    input.value = '';
    socket.emit('typing', false);
}

socket.on('chat message', async (data) => {
    try {
        const iv = Uint8Array.from(atob(data.iv), c => c.charCodeAt(0));
        const cipher = Uint8Array.from(atob(data.cipher), c => c.charCodeAt(0));
        const decrypted = await window.crypto.subtle.decrypt({ name: 'AES-GCM', iv }, chatKey, cipher);
        const content = new TextDecoder().decode(decrypted);
        
        let html = content;
        if (data.type === 'image') html = `<img src="${content}">`;
        if (data.type === 'audio') html = `<audio controls src="${content}"></audio>`;
        
        displayMessage(data.user, html, 'others', data.time);
        new Audio('https://mixkit.co').play().catch(()=>{});
    } catch (e) { console.log("Flourty: Ошибка дешифровки. Проверьте ключ сети."); }
});

// 5. ИНТЕРФЕЙС И ВСПОМОГАТЕЛЬНОЕ
function displayMessage(user, html, className, time) {
    const chat = document.getElementById('chat');
    const div = document.createElement('div');
    div.className = `msg ${className}`;
    div.innerHTML = `
        <small style="display:block; font-size:10px; color:var(--main); margin-bottom:4px">@${user}</small>
        ${html}
        <div class="msg-info">${time}</div>
    `;
    chat.appendChild(div);
    chat.scrollTop = chat.scrollHeight;
}

// Статусы
socket.on('status', c => document.getElementById('online').innerText = `В сети: ${c}`);
socket.on('display typing', d => document.getElementById('typing').innerText = d ? 'Бро печатает...' : '');

document.getElementById('msg').addEventListener('input', () => {
    socket.emit('typing', true);
    clearTimeout(typingTimeout);
    typingTimeout = setTimeout(() => socket.emit('typing', false), 2000);
});

// Настройки и темы
function openSettings() {
    const s = document.getElementById('settings');
    s.style.display = (s.style.display === 'flex') ? 'none' : 'flex';
}

function changeTheme() {
    const themes = [
        ['#00ff41', '#0a0a0a'], // Matrix
        ['#ff00ff', '#0f051a'], // Cyberpunk
        ['#00d4ff', '#05101a'], // Ocean
        ['#ffffff', '#222222']  // Light
    ];
    const t = themes[Math.floor(Math.random() * themes.length)];
    document.documentElement.style.setProperty('--main', t[0]);
    document.documentElement.style.setProperty('--bg', t[1]);
}

function switchTab(t, el) {
    document.querySelectorAll('.folder').forEach(f => f.classList.remove('active'));
    el.classList.add('active');
    document.getElementById('chat').innerHTML = `<div style="text-align:center; opacity:0.2; margin-top:50px">Папка [${t}] пуста</div>`;
}

// Обработка Enter
document.addEventListener('keypress', (e) => {
    if (e.key === 'Enter' && !document.getElementById('msg').disabled) send();
});
