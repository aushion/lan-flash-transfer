# LAN Drop 🚀

> 局域网点对点文件传输工具 · WebRTC · 零云端 · 加密直连

## 快速开始

```bash
# 安装依赖
npm install

# 启动网页版（局域网访问）
npm start
# 或指定端口
node server.js 8080

# 启动桌面版（Electron）
npm run desktop
```

启动后终端会显示局域网访问地址，例如：
```
🚀 LAN Drop 信令服务器已启动

   本机访问: http://localhost:3000
   局域网访问: http://192.168.1.100:3000
```

## 使用方法

1. 在局域网内任意一台机器上运行服务器
2. 发送方和接收方都用浏览器打开局域网地址
3. 双方输入**相同的6位数字**（自己约定）
4. 配对成功后：
   - 发送方选择文件点击 SEND
   - 接收方等待，文件传输完成后自动触发下载

## 工作原理

```
发送方                信令服务器              接收方
  │                      │                      │
  │──── join(123456) ─────►│                      │
  │◄─── waiting ─────────│                      │
  │                      │◄──── join(123456) ─────│
  │◄─── matched ─────────│──── matched ─────────►│
  │                      │                      │
  │──── SDP Offer ───────►│──── SDP Offer ───────►│
  │◄─── SDP Answer ───────│◄─── SDP Answer ───────│
  │──── ICE ─────────────►│──── ICE ─────────────►│
  │                      │                      │
  │◄══════ WebRTC DataChannel P2P 直连 ══════════►│
  │                                              │
  │══════════════ 文件数据（不经服务器）═══════════►│
```

信令服务器仅用于配对握手，文件数据完全点对点传输，服务器不触碰任何文件内容。

## 技术细节

- **传输协议**: WebRTC DataChannel（DTLS加密）
- **分块大小**: 64KB
- **信令**: WebSocket（仅用于SDP/ICE交换）
- **降级**: 如果P2P建连失败，可扩展为WebSocket中转
- **浏览器支持**: Chrome 80+, Firefox 75+, Safari 15+, Edge 80+

## 文件结构

```
lan-drop/
├── server.js   # 信令服务器（Node.js + ws）
├── ws-server.js
├── index.html  # 前端（纯原生JS，无框架）
├── electron/
│   └── main.js # Electron 主进程
├── package.json
└── README.md
```
