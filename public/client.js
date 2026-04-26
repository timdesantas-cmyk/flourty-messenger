const socket = io();
let chatKey, currentUser, currentGroup = 'all', selectedMsgId, selectedMsgText;
let pc, localStream;

// --- AUTH ---
async function handleAuth() {
    const email = document.getElementById('email').value, pass = document.getElementById('pass').value,
          nick = document.getElementById('nick').value, seed = document.getElementById('seed').value,
          key = document.getElementById('netKey').value;
    const mode = document.getElementById('reg-box').classList.contains('hidden') ? 'login' : 'register';
    if (!email || !pass || !key) return alert("Заполните поля");
    try { await navigator.mediaDevices.getUserMedia({ audio: true }); } catch(e){}
    chatKey = await deriveKey(key);
    socket.emit('auth_action', { type: mode, identity: email, password: pass, username: nick, seed });
}

socket.on('auth_success', (u) => { currentUser = u; document.getElementById('auth-screen').style.display='none'; });

async function deriveKey(p) {
    const enc = new TextEncoder(), salt = enc.encode('flourty-v4-salt');
    const base = await crypto.subtle.importKey('raw', enc.encode(p), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

// --- MESSAGES & CONTEXT MENU ---
async function send() {
    const m = document.getElementById('msg'); if(!m.value) return;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const enc = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, chatKey, new TextEncoder().encode(m.value));
    socket.emit('chat message', { user: currentUser.username || currentUser.identity, cipher: btoa(String.fromCharCode(...new Uint8Array(enc))), iv: btoa(String.fromCharCode(...iv)), group: currentGroup, time: new Date().toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'}) });
    displayMessage('Вы', m.value, 'me', 'сейчас', Date.now()); m.value = '';
}

function displayMessage(user, html, cls, time, id) {
    const chat = document.getElementById('chat'), div = document.createElement('div');
    div.className = `msg ${cls}`; div.id = `msg-${id}`;
    div.innerHTML = `<div style="font-size: 10px; color: var(--main);">@${user}</div>${html}<div style="font-size: 9px; opacity:0.5; text-align:right;">${time} ✓✓</div>`;
    
    // Правая кнопка мыши (Контекстное меню)
    div.oncontextmenu = (e) => {
        e.preventDefault();
        selectedMsgId = id; selectedMsgText = html;
        const menu = document.getElementById('context-menu');
        menu.style.display = 'block'; menu.style.left = e.pageX + 'px'; menu.style.top = e.pageY + 'px';
        document.onclick = () => menu.style.display = 'none';
    };
    chat.appendChild(div); chat.scrollTop = chat.scrollHeight;
}

socket.on('chat message', async (d) => {
    try {
        const iv = Uint8Array.from(atob(d.iv), c => c.charCodeAt(0)), cipher = Uint8Array.from(atob(d.cipher), c => c.charCodeAt(0));
        const dec = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, chatKey, cipher);
        displayMessage(d.user, new TextDecoder().decode(dec), 'others', d.time, Date.now());
    } catch(e){}
});

socket.on('msg_deleted', (id) => { document.getElementById(`msg-${id}`)?.remove(); });

// --- MENU ACTIONS ---
function replyAction() { document.getElementById('msg').value = `@reply: ${selectedMsgText.substring(0,20)}... `; document.getElementById('msg').focus(); }
function copyAction() { navigator.clipboard.writeText(selectedMsgText); }
function deleteAction() { socket.emit('delete_msg', { id: selectedMsgId, group: currentGroup }); }

// --- CALLS ---
async function startCall() {
    document.getElementById('call-overlay').style.display='flex';
    localStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:://google.com' }] });
    localStream.getTracks().forEach(t => pc.addTrack(t, localStream));
    pc.onicecandidate = e => e.candidate && socket.emit('call_signal', { type: 'ice', to: currentGroup, candidate: e.candidate });
    pc.ontrack = e => document.getElementById('remote-audio').srcObject = e.streams[0];
    const offer = await pc.createOffer(); await pc.setLocalDescription(offer);
    socket.emit('call_signal', { type: 'offer', to: currentGroup, from: currentUser.username, offer });
}

socket.on('call_signal', async (d) => {
    if (d.type === 'offer') { document.getElementById('call-overlay').style.display='flex'; document.getElementById('acc-btn').classList.remove('hidden'); window.offer = d.offer; }
    else if (d.type === 'answer') await pc.setRemoteDescription(new RTCSessionDescription(d.answer));
    else if (d.type === 'ice' && pc) await pc.addIceCandidate(new RTCIceCandidate(d.candidate));
});

async function acceptCall() {
    localStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    pc = new RTCPeerConnection();
    localStream.getTracks().forEach(t => pc.addTrack(t, localStream));
    pc.ontrack = e => document.getElementById('remote-audio').srcObject = e.streams[0];
    await pc.setRemoteDescription(new RTCSessionDescription(window.offer));
    const ans = await pc.createAnswer(); await pc.setLocalDescription(ans);
    socket.emit('call_signal', { type: 'answer', to: currentGroup, answer: ans });
    document.getElementById('acc-btn').classList.add('hidden');
}

function endCall() { pc?.close(); localStream?.getTracks().forEach(t=>t.stop()); socket.emit('hangup', currentGroup); document.getElementById('call-overlay').style.display='none'; }
socket.on('call_ended', () => endCall());
function toggleAuth() { document.getElementById('reg-box').classList.toggle('hidden'); }
function joinGroup() { const n = prompt("Group Name:"); if(n) socket.emit('manage_group', { name: n, creator: currentUser.username }); }
