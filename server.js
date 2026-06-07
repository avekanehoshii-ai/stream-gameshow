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
    buzzedPlayer: null, // { id: socketId, name: string }
    players: {} // { socketId: { name, score } }
};

io.on('connection', (socket) => {
    // Send initial state to newly connected client
    socket.emit('state-update', gameState);

    // Register a new player
    socket.on('join-player', (name) => {
        gameState.players[socket.id] = { name: name, score: 0 };
        io.emit('state-update', gameState);
    });

    // Handle buzzer click
    socket.on('buzz', () => {
        const player = gameState.players[socket.id];
        if (player && !gameState.buzzerLocked) {
            gameState.buzzerLocked = true;
            gameState.buzzedPlayer = { id: socket.id, name: player.name };
            
            // Notify everyone immediately who buzzed first
            io.emit('buzzed', { id: socket.id, name: player.name });
            io.emit('state-update', gameState);
        }
    });

    // Host resets the buzzer
    socket.on('host-reset', () => {
        gameState.buzzerLocked = false;
        gameState.buzzedPlayer = null;
        io.emit('state-update', gameState);
    });

    // Host updates a player's score
    socket.on('host-adjust-score', ({ playerId, amount }) => {
        if (gameState.players[playerId]) {
            gameState.players[playerId].score += amount;
            io.emit('state-update', gameState);
        }
    });

    // Host removes a player from the game
    socket.on('host-remove-player', (playerId) => {
        delete gameState.players[playerId];
        if (gameState.buzzedPlayer && gameState.buzzedPlayer.id === playerId) {
            gameState.buzzerLocked = false;
            gameState.buzzedPlayer = null;
        }
        io.emit('state-update', gameState);
    });

    // Clean up when a player disconnects
    socket.on('disconnect', () => {
        if (gameState.players[socket.id]) {
            const name = gameState.players[socket.id].name;
            delete gameState.players[socket.id];
            
            if (gameState.buzzedPlayer && gameState.buzzedPlayer.id === socket.id) {
                gameState.buzzerLocked = false;
                gameState.buzzedPlayer = null;
            }
            io.emit('state-update', gameState);
        }
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Server is running at http://localhost:${PORT}`);
});