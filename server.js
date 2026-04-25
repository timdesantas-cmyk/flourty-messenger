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
    socket.on('auth', (data) => {
        let user = db.get('users').find({ username: data.username }).value();
        if (!user) {
            user = { username: data.username, joined: new Date().toISOString() };
            db.get('users').push(user).write();
        }
        socket.emit('auth_success', user);
        io.emit('status', io.engine.clientsCount);
    });
    socket.on('chat message', (data) => socket.broadcast.emit('chat message', data));
    socket.on('typing', (data) => socket.broadcast.emit('display typing', data));
    socket.on('request clear', () => io.emit('clear chat'));
    socket.on('disconnect', () => io.emit('status', io.engine.clientsCount));
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => console.log(`Flourty Online on ${PORT}`));
