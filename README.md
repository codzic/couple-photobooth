# Two Hearts Photobooth 💜💙

A cute, girly-styled online photobooth for two people joining from **different devices**. Built for a birthday surprise — purple & blue theme with birthday decorations.

## How it works
- One person clicks **"Start a Booth"** → gets a 6-character room code + shareable link.
- The other person opens the link (or types the code) to **join** the same room.
- Once both cameras connect (via WebRTC, peer-to-peer, no video ever touches the server), both live feeds show side-by-side in decorated frames.
- Either person can hit the **capture button** — a synced 3-2-1 countdown runs on both screens, then each side captures a combined photo (both frames + birthday styling) onto a canvas.
- The photo can be **downloaded** as a PNG.

## Running it locally

```bash
npm install
npm start
```

Then open `http://localhost:3000` in two different browser windows/devices (or two different browsers) to test both sides of the connection.

**Important:** Camera access (`getUserMedia`) requires either `localhost` or **HTTPS** — browsers block camera access on plain HTTP for any non-localhost address. So for real cross-device use (two different phones/laptops), you'll need to deploy this somewhere with HTTPS.

## Deploying so you and her can actually use it

Easiest free options that give you HTTPS out of the box:
- **Render.com** (free web service tier) — connect a GitHub repo, it auto-detects Node and gives you an `https://` URL.
- **Railway.app** — similar one-click Node deploy.
- **Glitch.com** — good for quick free hosting of small Node apps.
- **Fly.io** — free tier, slightly more setup but very solid for WebSocket apps.

Steps (using Render as an example):
1. Push this folder to a GitHub repo.
2. On Render: New → Web Service → connect the repo.
3. Build command: `npm install`. Start command: `npm start`.
4. Once deployed, you'll get a URL like `https://your-app.onrender.com` — open that, click "Start a Booth", and send her the invite link it copies for you.

## Project structure
```
photobooth/
├── server.js              # Express + WebSocket signaling server
├── package.json
└── public/
    ├── index.html          # Landing page (create/join room)
    ├── booth.html          # The actual photobooth screen
    ├── css/style.css       # Purple/blue birthday theme
    └── js/
        ├── landing.js      # Room creation/joining logic
        └── booth.js        # WebRTC connection + photo capture logic
```

## Notes on the tech
- **WebRTC** handles the actual live video between the two devices directly (peer-to-peer) — the server only helps them "find" each other (this is called signaling).
- **STUN servers** (Google's public ones) help each device figure out its public network address so the peer-to-peer connection can be established even across different networks/routers.
- If you're both on strict corporate/school networks, a plain STUN setup can occasionally fail to connect — if that happens, a TURN server would be needed (relayed connection). Let me know if you hit that and I can add one.
