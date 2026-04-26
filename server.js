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
    socket.on('auth_action', (data) => {
        const { type, identity, password, username, seed } = data;
        let user = db.get('users').find({ identity }).value();
        if (type === 'register') {
            if (user) return socket.emit('auth_error', 'Занято');
            const newUser = { identity, password, username, seed: seed.toLowerCase().trim() };
            db.get('users').push(newUser).write();
            socket.emit('auth_success', newUser);
        } else {
            if (!user || user.password !== password) return socket.emit('auth_error', 'Ошибка');
            socket.emit('auth_success', user);
        }
    });

    socket.on('manage_group', (data) => {
        const { name, creator } = data;
        let group = db.get('groups').find({ name }).value() || { name, admin: creator, members: [creator], pinned: null };
        if (!db.get('groups').find({ name }).value()) db.get('groups').push(group).write();
        socket.join(name);
        socket.emit('group_joined', group);
    });

    socket.on('chat message', (data) => socket.to(data.group).emit('chat message', data));
    socket.on('delete_msg', (data) => io.to(data.group).emit('msg_deleted', data.id));
    socket.on('call_signal', (data) => socket.to(data.to).emit('call_signal', data));
    socket.on('hangup', (group) => io.to(group).emit('call_ended'));
    socket.on('disconnect', () => io.emit('status', io.engine.clientsCount));
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => console.log('Flourty Master Online'));
