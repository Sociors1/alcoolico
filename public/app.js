const socket = io();

let roomCode = null;
let myId = null;
let isHost = false;
let player = null;
let players = {};

// Elementos do DOM
const lobbyScreen = document.getElementById('lobby-screen');
const mainScreen = document.getElementById('main-screen');
const playerNameInput = document.getElementById('player-name');
const playerWeightInput = document.getElementById('player-weight');
const createRoomBtn = document.getElementById('create-room-btn');
const joinRoomBtn = document.getElementById('join-room-btn');
const roomCodeInput = document.getElementById('room-code-input');
const roomCodeDisplay = document.getElementById('room-code-display');
const drinkBtn = document.getElementById('drink-btn');
const scoreboard = document.getElementById('scoreboard');
const myShotsEl = document.getElementById('my-shots');
const myBacEl = document.getElementById('my-bac');
const notificationsEl = document.getElementById('notifications');
const youtubeControls = document.getElementById('youtube-controls');
const youtubeUrlInput = document.getElementById('youtube-url');
const loadVideoBtn = document.getElementById('load-video-btn');
const noVideoMsg = document.getElementById('no-video-msg');

// YouTube Player
let ytPlayer = null;
let ytReady = false;

function onYouTubeIframeAPIReady() {
  ytReady = true;
}

// Criar sala
createRoomBtn.addEventListener('click', () => {
  const name = playerNameInput.value.trim();
  const weight = parseInt(playerWeightInput.value) || 75;
  
  if (!name) {
    alert('Digite seu nome!');
    return;
  }
  
  roomCode = generateRoomCode();
  joinRoom(roomCode, name, weight);
});

// Entrar em sala
joinRoomBtn.addEventListener('click', () => {
  const name = playerNameInput.value.trim();
  const weight = parseInt(playerWeightInput.value) || 75;
  const code = roomCodeInput.value.trim().toUpperCase();
  
  if (!name || !code) {
    alert('Digite seu nome e o código da sala!');
    return;
  }
  
  joinRoom(code, name, weight);
});

function joinRoom(code, name, weight) {
  socket.emit('join-room', { roomCode: code, playerName: name, weight });
}

function generateRoomCode() {
  return Math.random().toString(36).substring(2, 6).toUpperCase();
}

// Eventos do Socket
socket.on('room-joined', (data) => {
  roomCode = data.roomCode;
  isHost = data.isHost;
  myId = socket.id;
  players = data.players;
  
  lobbyScreen.classList.remove('active');
  mainScreen.classList.add('active');
  
  roomCodeDisplay.textContent = `Sala: #${roomCode}`;
  
  if (isHost) {
    youtubeControls.style.display = 'flex';
  }
  
  updateScoreboard();
  updateMyStats();
  
  // Carrega vídeo se já tiver um
  if (data.youtube.videoId) {
    loadYouTubeVideo(data.youtube.videoId);
  }
});

socket.on('players-update', (updatedPlayers) => {
  players = updatedPlayers;
  updateScoreboard();
  updateMyStats();
});

socket.on('shot-notification', (data) => {
  showNotification(`🍺 ${data.playerName} bebeu! (${data.totalShots} shots)`);
});

socket.on('youtube-sync', (ytData) => {
  if (!ytPlayer) return;
  
  if (ytData.videoId && ytData.videoId !== ytPlayer.getVideoData().video_id) {
    loadYouTubeVideo(ytData.videoId);
  }
  
  if (ytData.state === 1) {
    ytPlayer.playVideo();
    ytPlayer.seekTo(ytData.time, true);
  } else if (ytData.state === 2) {
    ytPlayer.pauseVideo();
    ytPlayer.seekTo(ytData.time, true);
  }
});

socket.on('room-closed', () => {
  alert('O host saiu da sala!');
  location.reload();
});

// Botão de beber
drinkBtn.addEventListener('click', () => {
  socket.emit('drink-shot', { roomCode });
  
  // Feedback visual
  drinkBtn.style.transform = 'scale(0.9)';
  setTimeout(() => {
    drinkBtn.style.transform = '';
  }, 200);
});

// Atualizar placar
function updateScoreboard() {
  const playerList = Object.values(players).sort((a, b) => b.shots - a.shots);
  
  scoreboard.innerHTML = playerList.map((p, index) => {
    const isMe = p.id === myId;
    return `
      <div class="player-card ${isMe ? 'me' : ''}">
        <div>
          <span class="player-rank">${index + 1}.</span>
          <span class="player-name">${p.name}</span>
        </div>
        <div class="player-stats">
          <span>${p.shots} 🍺</span>
          <span>${p.bac.toFixed(1)}%</span>
        </div>
      </div>
    `;
  }).join('');
}

// Atualizar stats pessoais
function updateMyStats() {
  const me = players[myId];
  if (!me) return;
  
  myShotsEl.textContent = me.shots;
  myBacEl.textContent = me.bac.toFixed(1) + '%';
}

// Notificações
function showNotification(message) {
  const notif = document.createElement('div');
  notif.className = 'notification';
  notif.textContent = message;
  notificationsEl.appendChild(notif);
  
  setTimeout(() => {
    notif.remove();
  }, 4000);
}

// YouTube Player
loadVideoBtn.addEventListener('click', () => {
  const url = youtubeUrlInput.value.trim();
  const videoId = extractYouTubeId(url);
  
  if (!videoId) {
    alert('Link inválido do YouTube!');
    return;
  }
  
  loadYouTubeVideo(videoId);
  socket.emit('youtube-control', { 
    roomCode, 
    action: 'load', 
    data: { videoId } 
  });
  
  youtubeUrlInput.value = '';
});

function loadYouTubeVideo(videoId) {
  noVideoMsg.style.display = 'none';
  
  if (!ytPlayer) {
    ytPlayer = new YT.Player('player', {
      height: '100%',
      width: '100%',
      videoId: videoId,
      playerVars: {
        autoplay: 1,
        controls: isHost ? 1 : 0,
        modestbranding: 1
      },
      events: {
        onStateChange: onPlayerStateChange
      }
    });
  } else {
    ytPlayer.loadVideoById(videoId);
  }
}

function onPlayerStateChange(event) {
  if (!isHost) return;
  
  const state = event.data;
  const time = ytPlayer.getCurrentTime();
  
  if (state === YT.PlayerState.PLAYING) {
    socket.emit('youtube-control', { 
      roomCode, 
      action: 'play', 
      data: { time } 
    });
  } else if (state === YT.PlayerState.PAUSED) {
    socket.emit('youtube-control', { 
      roomCode, 
      action: 'pause', 
      data: { time } 
    });
  }
}

function extractYouTubeId(url) {
  const regex = /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/;
  const match = url.match(regex);
  return match ? match[1] : null;
}
