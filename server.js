const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

app.use(express.static(path.join(__dirname, 'public')));

const players = {};
const MAP_WIDTH = 1600;
const MAP_HEIGHT = 1200;

const STAND_COLORS = {
  'Star Platinum': '#9b59b6',
  'The World': '#f1c40f',
  'King Crimson': '#e74c3c'
};

io.on('connection', (socket) => {
  console.log('Игрок подключился:', socket.id);

  socket.on('join', ({ name, stand }) => {
    players[socket.id] = {
      id: socket.id,
      name: (name || 'Боец').slice(0, 14),
      stand: STAND_COLORS[stand] ? stand : 'Star Platinum',
      color: STAND_COLORS[stand] || '#9b59b6',
      x: 300 + Math.random() * (MAP_WIDTH - 600),
      y: 300 + Math.random() * (MAP_HEIGHT - 600),
      angle: 0,
      hp: 100,
      maxHp: 100,
      standActive: true,
      action: 'idle',
      actionTimer: 0,
      stunTimer: 0,
      kills: 0
    };
    socket.emit('init', { id: socket.id, map: { width: MAP_WIDTH, height: MAP_HEIGHT } });
  });

  socket.on('input', (data) => {
    const p = players[socket.id];
    if (!p || p.hp <= 0) return;

    if (p.stunTimer > 0) return;

    const speed = p.action === 'dash' ? 11 : (p.action === 'barrage' ? 2.5 : 5);
    const len = Math.hypot(data.dx, data.dy);
    if (len > 0) {
      p.x += (data.dx / len) * speed;
      p.y += (data.dy / len) * speed;
      p.x = Math.max(30, Math.min(MAP_WIDTH - 30, p.x));
      p.y = Math.max(30, Math.min(MAP_HEIGHT - 30, p.y));
    }

    if (typeof data.angle === 'number') {
      p.angle = data.angle;
    }

    if (data.ability && p.action === 'idle') {
      if (data.ability === 'm1') {
        p.action = 'm1';
        p.actionTimer = 12;
        checkHit(p, 75, 10, 10, 15);
      } else if (data.ability === 'barrage') {
        p.action = 'barrage';
        p.actionTimer = 50;
      } else if (data.ability === 'heavy') {
        p.action = 'heavy';
        p.actionTimer = 25;
        checkHit(p, 95, 24, 35, 35);
      } else if (data.ability === 'dash') {
        p.action = 'dash';
        p.actionTimer = 10;
      }
    }
  });

  socket.on('disconnect', () => {
    delete players[socket.id];
  });
});

function checkHit(attacker, range, damage, knockback, stun) {
  const hitX = attacker.x + Math.cos(attacker.angle) * (range * 0.65);
  const hitY = attacker.y + Math.sin(attacker.angle) * (range * 0.65);

  for (const id in players) {
    if (id === attacker.id) continue;
    const target = players[id];
    if (target.hp <= 0) continue;

    const dist = Math.hypot(target.x - hitX, target.y - hitY);
    if (dist <= range * 0.65) {
      target.hp -= damage;
      target.stunTimer = stun;
      target.x += Math.cos(attacker.angle) * knockback;
      target.y += Math.sin(attacker.angle) * knockback;
      target.x = Math.max(30, Math.min(MAP_WIDTH - 30, target.x));
      target.y = Math.max(30, Math.min(MAP_HEIGHT - 30, target.y));

      io.emit('hitEffect', { x: target.x, y: target.y, color: attacker.color, dmg: damage });

      if (target.hp <= 0) {
        attacker.kills += 1;
        setTimeout(() => {
          if (players[id]) {
            players[id].hp = 100;
            players[id].x = 200 + Math.random() * (MAP_WIDTH - 400);
            players[id].y = 200 + Math.random() * (MAP_HEIGHT - 400);
            players[id].action = 'idle';
          }
        }, 2500);
      }
    }
  }
}

setInterval(() => {
  for (const id in players) {
    const p = players[id];
    if (p.stunTimer > 0) p.stunTimer--;
    if (p.actionTimer > 0) {
      p.actionTimer--;
      if (p.action === 'barrage' && p.actionTimer % 5 === 0) {
        checkHit(p, 85, 3, 2, 6);
      }
      if (p.actionTimer <= 0) {
        p.action = 'idle';
      }
    }
  }
  io.emit('state', players);
}, 1000 / 30);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Сервер запущен на порту ${PORT}`));
