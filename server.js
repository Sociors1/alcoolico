const express = require('express');
const app = express();
const http = require('http').createServer(app);
const io = require('socket.io')(http);
const path = require('path');

app.use(express.static('public'));

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Armazena as salas ativas
const rooms = {};

io.on('connection', (socket) => {
  console.log('Novo cliente conectado:', socket.id);

  // Criar ou entrar em sala
  socket.on('join-room', ({ roomCode, playerName, weight }) => {
    socket.join(roomCode);
    
    if (!rooms[roomCode]) {
      rooms[roomCode] = {
        host: socket.id,
        players: {},
        youtube: { videoId: null, state: 0, time: 0 }
      };
    }

    rooms[roomCode].players[socket.id] = {
      id: socket.id,
      name: playerName,
      shots: 0,
      weight: weight || 75,
      bac: 0
    };

    socket.emit('room-joined', {
      roomCode,
      isHost: rooms[roomCode].host === socket.id,
      players: rooms[roomCode].players,
      youtube: rooms[roomCode].youtube
    });

    io.to(roomCode).emit('players-update', rooms[roomCode].players);
    console.log(`${playerName} entrou na sala ${roomCode}`);
  });

  // Registrar shot
  socket.on('drink-shot', ({ roomCode }) => {
    const room = rooms[roomCode];
    if (!room || !room.players[socket.id]) return;

    const player = room.players[socket.id];
    player.shots++;
    
    // Cálculo de BAC (mesma fórmula do mod)
    const abv = 0.35; // 35% alcohol
    const shotSizeML = 50;
    const r = 0.65;
    const ceiling = 4.0;
    
    const alcoholGrams = (player.shots * shotSizeML) * abv * 0.8;
    const bac = alcoholGrams / (player.weight * r);
    player.bac = (bac / ceiling) * 100;

    io.to(roomCode).emit('players-update', room.players);
    io.to(roomCode).emit('shot-notification', {
      playerName: player.name,
      totalShots: player.shots
    });
  });

  // Controle do YouTube (apenas host)
  socket.on('youtube-control', ({ roomCode, action, data }) => {
    const room = rooms[roomCode];
    if (!room || room.host !== socket.id) return; // Só host controla

    switch(action) {
      case 'load':
        room.youtube.videoId = data.videoId;
        room.youtube.state = 1; // playing
        room.youtube.time = 0;
        break;
      case 'play':
        room.youtube.state = 1;
        room.youtube.time = data.time;
        break;
      case 'pause':
        room.youtube.state = 2;
        room.youtube.time = data.time;
        break;
      case 'seek':
        room.youtube.time = data.time;
        break;
    }

    // Envia pra todos menos o host
    socket.to(roomCode).emit('youtube-sync', room.youtube);
  });

  // Desconexão
  socket.on('disconnect', () => {
    console.log('Cliente desconectado:', socket.id);
    
    for (const roomCode in rooms) {
      const room = rooms[roomCode];
      if (room.players[socket.id]) {
        delete room.players[socket.id];
        io.to(roomCode).emit('players-update', room.players);
        
        // Se era o host, deleta a sala
        if (room.host === socket.id) {
          delete rooms[roomCode];
          io.to(roomCode).emit('room-closed');
        }
        break;
      }
    }
  });
});

const PORT = process.env.PORT || 3000;
http.listen(PORT, () => {
  console.log(`🍺 Servidor rodando na porta ${PORT}`);
});
