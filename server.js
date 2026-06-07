const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

let gameState = {
    buzzerLocked: false,
    buzzedPlayer: null, // { id: playerId, name: string }
    players: {} // { playerId: { id, name, score, color, online, socketId } }
};

io.on('connection', (socket) => {
    socket.emit('state-update', gameState);

    // Join a new player
    socket.on('join-player', ({ id, name, color }) => {
        gameState.players[id] = {
            id: id,
            name: name,
            score: 0,
            color: color || 'blue',
            online: true,
            socketId: socket.id
        };
        socket.emit('registered', id);
        io.emit('state-update', gameState);
    });

    // Rejoin existing player on refresh
    socket.on('rejoin-player', ({ id, color }) => {
        if (gameState.players[id]) {
            gameState.players[id].online = true;
            gameState.players[id].socketId = socket.id;
            if (color) gameState.players[id].color = color;
            socket.emit('registered', id);
        } else {
            socket.emit('rejoin-failed');
        }
        io.emit('state-update', gameState);
    });

    // Player presses buzzer
    socket.on('buzz', (playerId) => {
        const player = gameState.players[playerId];
        if (player && !gameState.buzzerLocked) {
            gameState.buzzerLocked = true;
            gameState.buzzedPlayer = { id: playerId, name: player.name };
            
            io.emit('buzzed', { id: playerId, name: player.name });
            io.emit('state-update', gameState);
        }
    });

    // Host manually highlights a player (silent override)
    socket.on('host-force-buzz', (playerId) => {
        const player = gameState.players[playerId];
        if (player) {
            gameState.buzzerLocked = true;
            gameState.buzzedPlayer = { id: playerId, name: player.name };
            io.emit('state-update', gameState);
        }
    });

    // Host evaluates player answer
    socket.on('host-evaluate-answer', ({ playerId, status }) => {
        const player = gameState.players[playerId];
        if (player) {
            if (status === 'correct') {
                player.score += 10;
            }
            // Unlock buzzer immediately upon evaluation
            gameState.buzzerLocked = false;
            gameState.buzzedPlayer = null;

            io.emit('state-update', gameState);
            io.emit('evaluation-result', { playerId, status, playerName: player.name });
        }
    });

    // Host resets buzzer
    socket.on('host-reset', () => {
        gameState.buzzerLocked = false;
        gameState.buzzedPlayer = null;
        io.emit('state-update', gameState);
    });

    // Host resets entire game
    socket.on('host-reset-game', () => {
        gameState.buzzerLocked = false;
        gameState.buzzedPlayer = null;
        gameState.players = {};
        io.emit('state-update', gameState);
        io.emit('game-reset-all');
    });

    // Host adjusts player scores manually
    socket.on('host-adjust-score', ({ playerId, amount }) => {
        if (gameState.players[playerId]) {
            gameState.players[playerId].score += amount;
            io.emit('state-update', gameState);
        }
    });

    // Host removes a player
    socket.on('host-remove-player', (playerId) => {
        delete gameState.players[playerId];
        if (gameState.buzzedPlayer && gameState.buzzedPlayer.id === playerId) {
            gameState.buzzerLocked = false;
            gameState.buzzedPlayer = null;
        }
        io.emit('state-update', gameState);
    });

    // Mark players as offline when disconnecting
    socket.on('disconnect', () => {
        const playerEntry = Object.values(gameState.players).find(p => p.socketId === socket.id);
        if (playerEntry) {
            playerEntry.online = false;
            io.emit('state-update', gameState);
        }
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
});