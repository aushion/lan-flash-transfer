/**
 * LAN Drop - 信令服务器（零依赖，纯 Node.js 内置）
 * Usage: node server.js [port]
 */
const http = require('http');
const fs   = require('fs');
const path = require('path');
const { createWSServer } = require('./ws-server');

const rooms = new Map();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js':   'application/javascript',
  '.css':  'text/css',
  '.ico':  'image/x-icon',
};

function send(ws, obj) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
}

function createHttpServer() {
  return http.createServer((req, res) => {
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    } catch {
      res.writeHead(400);
      res.end('Bad request');
      return;
    }

    const requestPath = pathname === '/' ? '/index.html' : pathname;
    const rootDir = path.resolve(__dirname);
    const filePath = path.resolve(rootDir, `.${requestPath}`);

    // Block path traversal: requested file must stay inside project directory.
    if (!filePath.startsWith(rootDir + path.sep)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    fs.readFile(filePath, (err, data) => {
      if (err) { res.writeHead(404); res.end('Not found'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'text/plain' });
      res.end(data);
    });
  });
}

function attachSignaling(server, logger) {
  createWSServer(server, ws => {
    ws.on('message', e => {
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }

      switch (msg.type) {
        case 'join': {
          const code = String(msg.code || '').trim();
          const role = msg.role;
          if (!/^\d{6}$/.test(code)) { send(ws, { type:'error', message:'配对码必须是6位数字' }); return; }
          if (role !== 'sender' && role !== 'receiver') { send(ws, { type:'error', message:'角色无效' }); return; }
          ws._code = code; ws._role = role;
          const room = rooms.get(code) || {};
          if (role === 'sender') {
            if (room.sender) { send(ws, { type:'error', message:'该码已有发送方，请换一个' }); return; }
            room.sender = ws; rooms.set(code, room);
            if (room.receiver) {
              logger(`[${code}] 配对成功`);
              send(room.sender,   { type:'matched', role:'sender' });
              send(room.receiver, { type:'matched', role:'receiver' });
            } else {
              send(ws, { type:'waiting' });
              logger(`[${code}] 发送方等待中...`);
            }
          } else {
            if (room.receiver) { send(ws, { type:'error', message:'该码已有接收方，请换一个' }); return; }
            room.receiver = ws; rooms.set(code, room);
            if (room.sender) {
              logger(`[${code}] 配对成功`);
              send(room.sender,   { type:'matched', role:'sender' });
              send(room.receiver, { type:'matched', role:'receiver' });
            } else {
              send(ws, { type:'waiting' });
              logger(`[${code}] 接收方等待中...`);
            }
          }
          break;
        }
        case 'offer': case 'answer': case 'candidate':
        case 'relay_request': case 'relay_accept':
        case 'relay_meta': case 'relay_chunk': case 'relay_done': {
          const room = rooms.get(ws._code);
          if (!room) return;
          send(ws._role==='sender' ? room.receiver : room.sender, msg);
          break;
        }
        case 'done': {
          rooms.delete(ws._code);
          logger(`[${ws._code}] 完成，房间已关闭`);
          break;
        }
      }
    });

    ws.on('close', () => {
      const room = rooms.get(ws._code);
      if (!room) return;
      send(ws._role==='sender' ? room.receiver : room.sender, { type:'peer_disconnected' });
      rooms.delete(ws._code);
      logger(`[${ws._code}] 断开，房间已清理`);
    });
  });
}

function startServer(options = {}) {
  const port = Number(options.port ?? process.argv[2] ?? 3000);
  const host = options.host || '0.0.0.0';
  const logEnabled = options.log !== false;
  const logger = logEnabled ? (...args) => console.log(...args) : () => {};

  const server = createHttpServer();
  attachSignaling(server, logger);

  return new Promise(resolve => {
    server.listen(port, host, () => {
      const actualPort = server.address().port;
      if (logEnabled) {
        const ifaces = require('os').networkInterfaces();
        console.log('\n🚀 LAN Drop 已启动（零依赖）\n');
        console.log(`   本机: http://localhost:${actualPort}`);
        Object.values(ifaces).flat().filter(i => i.family === 'IPv4' && !i.internal)
          .forEach(i => console.log(`   局域网: http://${i.address}:${actualPort}`));
        console.log('');
      }
      resolve({ server, port: actualPort });
    });
  });
}

if (require.main === module) {
  startServer();
}

module.exports = { startServer };
