const socket = io();
let chatKey, currentUser, currentChat = 'global', selectedMsgId, selectedMsgText;
let pc, localStream;

// --- АВТОРИЗАЦИЯ ---
async function handleAuth() {
    const email = document.getElementById('email').value, pass = document.getElementById('pass').value,
          nick = document.getElementById('nick').value, seed = document.getElementById('seed').value,
          key = document.getElementById('netKey').value;
    const mode = document.getElementById('reg-box').classList.contains('hidden') ? 'login' : 'register';
    if (!email || !pass || !key || !nick) return alert("Заполните все поля!");
    try { await navigator.mediaDevices.getUserMedia({ audio: true }); } catch(e){}
    chatKey = await deriveKey(key);
    socket.emit('auth_action', { type: mode, identity: email, password: pass, username: nick, seed });
}

socket.on('auth_success', (u) => { currentUser = u; document.getElementById('auth-screen').classList.add('hidden'); });
socket.on('auth_error', (msg) => alert(msg));

async function deriveKey(p) {
    const enc = new TextEncoder(), salt = enc.encode('flourty-v5-pro-salt');
    const base = await crypto.subtle.importKey('raw', enc.encode(p), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

// --- КОНТАКТЫ И ЧАТЫ ---
function openContacts() { socket.emit('get_all_users'); document.getElementById('contact-modal').classList.remove('hidden'); }
function closeContacts() { document.getElementById('contact-modal').classList.add('hidden'); }

socket.on('all_users_list', (users) => {
    const list = document.getElementById('contacts-list'); list.innerHTML = '';
    users.forEach(u => {
        if (u.username === currentUser.username) return;
        const div = document.createElement('div');
        div.className = 'chat-item';
        div.innerHTML = `<img src="${u.avatar || 'https://icons8.com'}" class="chat-av"><div><b>${u.username}</b></div>`;
        div.onclick = () => {
            const roomId = [currentUser.username, u.username].sort().join('_');
            addChatToSidebar(roomId, u.username, u.avatar);
            closeContacts();
            switchChat(roomId, u.username, u.avatar);
        };
        list.appendChild(div);
    });
});

function addChatToSidebar(id, name, av) {
    if (document.getElementById(`chat-${id}`)) return;
    const list = document.getElementById('chat-list');
    const div = document.createElement('div');
    div.id = `chat-${id}`; div.className = 'chat-item';
    div.innerHTML = `<img src="${av || 'https://icons8.com'}" class="chat-av"><div><b>${name}</b></div>`;
    div.onclick = () => switchChat(id, name, av);
    list.appendChild(div);
}

function switchChat(id, name, av) {
    currentChat = id;
    document.getElementById('chat').innerHTML = '';
    document.getElementById('active-chat-name').innerText = name;
    document.getElementById('active-chat-av').src = av || 'https://icons8.com';
    socket.emit('join_group', id);
}

// --- СООБЩЕНИЯ ---
async function send() {
    const m = document.getElementById('msg'); if(!m.value) return;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const enc = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, chatKey, new TextEncoder().encode(m.value));
    const data = { user: currentUser.username, avatar: currentUser.avatar, color: currentUser.color, cipher: btoa(String.fromCharCode(...new Uint8Array(enc))), iv: btoa(String.fromCharCode(...iv)), chat: currentChat, time: new Date().toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'}) };
    socket.emit('chat message', data);
    displayMessage(currentUser.username, m.value, 'me', data.time, Date.now(), currentUser.avatar, currentUser.color);
    m.value = '';
}

function displayMessage(user, text, cls, time, id, avatar, color) {
    const chat = document.getElementById('chat'), div = document.createElement('div');
    div.className = `msg ${cls}`; div.id = `msg-${id}`;
    div.innerHTML = `<img src="${avatar || 'https://icons8.com'}" style="width:30px;height:30px;border-radius:50%"><div class="msg-bubble"><div style="font-size:10px;font-weight:bold;color:${color || '#00ff41'}">@${user}</div><div>${text}</div><div style="font-size:9px;opacity:0.5;text-align:right">${time} ✓✓</div></div>`;
    div.oncontextmenu = (e) => { e.preventDefault(); selectedMsgId = id; selectedMsgText = text; const menu = document.getElementById('context-menu'); menu.style.display = 'block'; menu.style.left = e.pageX + 'px'; menu.style.top = e.pageY + 'px'; document.onclick = () => menu.style.display = 'none'; };
    chat.appendChild(div); chat.scrollTop = chat.scrollHeight;
}

socket.on('chat message', async (d) => {
    try {
        const iv = Uint8Array.from(atob(d.iv), c => c.charCodeAt(0)), cipher = Uint8Array.from(atob(d.cipher), c => c.charCodeAt(0));
        const dec = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, chatKey, cipher);
        displayMessage(d.user, new TextDecoder().decode(dec), 'others', d.time, Date.now(), d.avatar, d.color);
    } catch(e){}
});

// --- НАСТРОЙКИ ---
function openSettings() { document.getElementById('settings-modal').classList.remove('hidden'); }
function closeSettings() { document.getElementById('settings-modal').classList.add('hidden'); }
function saveSettings() { currentUser.avatar = document.getElementById('set-av').value; currentUser.color = document.getElementById('set-color').value; alert("Обновлено!"); closeSettings(); }
function toggleAuth() { document.getElementById('reg-box').classList.toggle('hidden'); }
function copyAction() { navigator.clipboard.writeText(selectedMsgText); }
function deleteAction() { document.getElementById(`msg-${selectedMsgId}`).remove(); }
function replyAction() { document.getElementById('msg').value = `@ответ: ${selectedMsgText.substring(0,10)}... `; document.getElementById('msg').focus(); }
