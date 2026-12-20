const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);

// Web siteniz farklı bir alan adındaysa bile bağlanabilmesi için CORS açık
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  },
  transports: ['websocket', 'polling']
});

// İsterseniz index.html ve .glb dosyalarını doğrudan bu sunucudan da sunabilirsiniz
app.use(express.static(path.join(__dirname)));

app.get('/health', (_req, res) => {
  res.json({ ok: true, online: players.size });
});

// Herkesin bağlandığı tek ortak sunucu (oda)
const GLOBAL_ROOM = 'ana-sunucu';
const players = new Map(); // socket.id -> player state

function cleanName(raw) {
  const s = String(raw || '').trim().slice(0, 18);
  return s || 'Sürücü-' + Math.floor(100 + Math.random() * 900);
}

io.on('connection', (socket) => {
  socket.join(GLOBAL_ROOM);

  const initial = {
    id: socket.id,
    name: cleanName(''),
    carId: 'sahin',
    color: 0xe9e6df,
    x: 0, y: 0, z: 2, h: 0,
    rx: 0, rz: 0,
    sp: 0,
    drift: false,
    nitro: false,
    ts: Date.now()
  };
  players.set(socket.id, initial);

  // Yeni girene mevcut tüm oyuncuları gönder
  socket.emit('init', {
    selfId: socket.id,
    online: players.size,
    players: Array.from(players.values())
  });

  // Diğer herkese yeni oyuncu bilgisini ve online sayısını duyur
  socket.to(GLOBAL_ROOM).emit('playerJoin', initial);
  io.to(GLOBAL_ROOM).emit('onlineCount', players.size);

  // İsim / araba / renk güncellemesi
  socket.on('profile', (data) => {
    const p = players.get(socket.id);
    if (!p || !data) return;
    if (typeof data.name === 'string') p.name = cleanName(data.name);
    if (typeof data.carId === 'string') p.carId = data.carId;
    if (typeof data.color === 'number') p.color = data.color;
    socket.to(GLOBAL_ROOM).emit('playerProfile', {
      id: p.id,
      name: p.name,
      carId: p.carId,
      color: p.color
    });
  });

  // Konum ve sürüş durumu (saniyede ~15-20 kez)
  socket.on('state', (s) => {
    const p = players.get(socket.id);
    if (!p || !s) return;
    p.x = Number(s.x) || 0;
    p.y = Number(s.y) || 0;
    p.z = Number(s.z) || 0;
    p.h = Number(s.h) || 0;
    p.rx = Number(s.rx) || 0;
    p.rz = Number(s.rz) || 0;
    p.sp = Number(s.sp) || 0;
    p.drift = !!s.drift;
    p.nitro = !!s.nitro;
    if (typeof s.carId === 'string') p.carId = s.carId;
    if (typeof s.color === 'number') p.color = s.color;
    p.ts = Date.now();

    socket.to(GLOBAL_ROOM).emit('playerState', {
      id: p.id,
      x: p.x, y: p.y, z: p.z, h: p.h,
      rx: p.rx, rz: p.rz,
      sp: p.sp,
      drift: p.drift,
      nitro: p.nitro,
      carId: p.carId,
      color: p.color
    });
  });

  socket.on('disconnect', () => {
    players.delete(socket.id);
    socket.to(GLOBAL_ROOM).emit('playerLeave', socket.id);
    io.to(GLOBAL_ROOM).emit('onlineCount', players.size);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Drift Online sunucusu çalışıyor: http://localhost:${PORT}`);
});