/**
 * 纯Node.js WebSocket实现（零依赖）
 * 支持 text frame 和 binary frame，满足信令需求
 */
const crypto = require('crypto');

function createWSServer(httpServer, onConnection) {
  httpServer.on('upgrade', (req, socket, head) => {
    if (req.headers['upgrade']?.toLowerCase() !== 'websocket') {
      socket.destroy();
      return;
    }
    const key = req.headers['sec-websocket-key'];
    const accept = crypto.createHash('sha1')
      .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
      .digest('base64');

    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
    );

    const ws = makeWS(socket);
    onConnection(ws);
  });
}

function makeWS(socket) {
  let buf = Buffer.alloc(0);
  let fragmentBuffers = [];
  let fragmentOpcode = 0;
  const handlers = { message: [], close: [], error: [] };

  const ws = {
    readyState: 1, // OPEN
    _code: null,
    _role: null,

    send(data) {
      if (ws.readyState !== 1) return;
      try {
        const payload = Buffer.from(typeof data === 'string' ? data : data, 'utf8');
        const isText = typeof data === 'string';
        const opcode = isText ? 0x01 : 0x02;
        let frame;
        const len = payload.length;
        if (len < 126) {
          frame = Buffer.alloc(2 + len);
          frame[0] = 0x80 | opcode;
          frame[1] = len;
          payload.copy(frame, 2);
        } else if (len < 65536) {
          frame = Buffer.alloc(4 + len);
          frame[0] = 0x80 | opcode;
          frame[1] = 126;
          frame.writeUInt16BE(len, 2);
          payload.copy(frame, 4);
        } else {
          frame = Buffer.alloc(10 + len);
          frame[0] = 0x80 | opcode;
          frame[1] = 127;
          frame.writeBigUInt64BE(BigInt(len), 2);
          payload.copy(frame, 10);
        }
        socket.write(frame);
      } catch(e) {}
    },

    close() {
      ws.readyState = 3;
      try {
        socket.write(Buffer.from([0x88, 0x00])); // close frame
        socket.destroy();
      } catch(e) {}
    },

    on(event, fn) { handlers[event]?.push(fn); return ws; }
  };

  socket.on('data', chunk => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 2) {
      const fin  = (buf[0] & 0x80) !== 0;
      const opcode = buf[0] & 0x0f;
      const masked = (buf[1] & 0x80) !== 0;
      let payloadLen = buf[1] & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (buf.length < 4) break;
        payloadLen = buf.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (buf.length < 10) break;
        payloadLen = Number(buf.readBigUInt64BE(2));
        offset = 10;
      }

      const maskLen = masked ? 4 : 0;
      if (buf.length < offset + maskLen + payloadLen) break;

      let payload = buf.slice(offset + maskLen, offset + maskLen + payloadLen);
      if (masked) {
        const mask = buf.slice(offset, offset + 4);
        payload = Buffer.from(payload);
        for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4];
      }

      buf = buf.slice(offset + maskLen + payloadLen);

      // Control frames (close, ping, pong) — handle immediately, never fragmented
      if (opcode === 0x08) { // close
        ws.readyState = 3;
        handlers.close.forEach(fn => fn());
        socket.destroy();
        return;
      } else if (opcode === 0x09) { // ping
        socket.write(Buffer.from([0x8a, 0x00]));
      } else if (opcode === 0x0a) { // pong — ignore
      } else if (opcode === 0x00) { // continuation frame
        fragmentBuffers.push(payload);
        if (fin) {
          const complete = Buffer.concat(fragmentBuffers);
          fragmentBuffers = [];
          const origOp = fragmentOpcode;
          fragmentOpcode = 0;
          if (origOp === 0x01) {
            handlers.message.forEach(fn => fn({ data: complete.toString('utf8') }));
          } else {
            handlers.message.forEach(fn => fn({ data: complete }));
          }
        }
      } else if (opcode === 0x01 || opcode === 0x02) {
        if (fin) {
          // Single-frame message (common case)
          if (opcode === 0x01) {
            handlers.message.forEach(fn => fn({ data: payload.toString('utf8') }));
          } else {
            handlers.message.forEach(fn => fn({ data: payload }));
          }
        } else {
          // Start of fragmented message
          fragmentOpcode = opcode;
          fragmentBuffers = [payload];
        }
      }
    }
  });

  socket.on('close', () => { ws.readyState = 3; handlers.close.forEach(fn => fn()); });
  socket.on('error', e => { ws.readyState = 3; handlers.error.forEach(fn => fn(e)); handlers.close.forEach(fn => fn()); });

  return ws;
}

module.exports = { createWSServer };
