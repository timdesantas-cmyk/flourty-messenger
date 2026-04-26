const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const low = require('lowdb');
const FileSync = require('lowdb/adapters/FileSync');

const db = low(new FileSync('db.json'));
db.defaults({ users: [], groups: [] }).write();

const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 1e8, cors: { origin: "*" } });

app.use(express.static(path.join(__dirname, 'public')));

io.on('connection', (socket) => {
    // Авторизация
    socket.on('auth_action', (data) => {
        const { type, identity, password, username, seed } = data;
        let user = db.get('users').find({ identity }).value();

        if (type === 'register') {
            if (user) return socket.emit('auth_error', 'Этот логин уже занят');
            const newUser = { identity, password, username, seed: seed.toLowerCase().trim(), avatar: '', color: '#00ff41', bio: 'Пользователь Flourty' };
            db.get('users').push(newUser).write();
            socket.emit('auth_success', newUser);
        } else {
            if (!user || user.password !== password || user.username !== username) {
                return socket.emit('auth_error', 'Неверные данные (Логин, Ник или Пароль)');
            }
            socket.emit('auth_success', user);
        }
    });

    // Получение списка всех пользователей
    socket.on('get_all_users', () => {
        const users = db.get('users').map(u => ({ username: u.username, avatar: u.avatar, bio: u.bio })).value();
        socket.emit('all_users_list', users);
    });

    socket.on('join_group', (room) => {
        socket.leaveAll();
        socket.join(room);
    });

    socket.on('chat message', (data) => {
        socket.to(data.chat).emit('chat message', data);
    });

    socket.on('call_signal', (data) => socket.to(data.to).emit('call_signal', data));
    socket.on('hangup', (room) => io.to(room).emit('call_ended'));
    socket.on('disconnect', () => io.emit('status', io.engine.clientsCount));
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => console.log('🚀 Flourty Elite Engine Online'));
