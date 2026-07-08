const params = new URLSearchParams(window.location.search);
const roomId = params.get('room');

if (!roomId) {
  window.location.href = '/index.html';
}

const localVideo = document.getElementById('local-video');
const remoteVideo = document.getElementById('remote-video');
const waitingOverlay = document.getElementById('waiting-overlay');
const statusBanner = document.getElementById('status-banner');
const roomCodeDisplay = document.getElementById('room-code-display');
const copyLinkBtn = document.getElementById('copy-link-btn');
const captureBtn = document.getElementById('capture-btn');
const controlsHint = document.getElementById('controls-hint');
const countdownEl = document.getElementById('countdown');

const resultModal = document.getElementById('result-modal');
const resultCanvas = document.getElementById('result-canvas');
const resultClose = document.getElementById('result-close');
const downloadBtn = document.getElementById('download-btn');
const retakeBtn = document.getElementById('retake-btn');
const captureCanvas = document.getElementById('capture-canvas');

roomCodeDisplay.textContent = roomId.toUpperCase();

copyLinkBtn.addEventListener('click', () => {
  const link = `${window.location.origin}/index.html?room=${roomId}`;
  navigator.clipboard.writeText(link).then(() => {
    statusBanner.textContent = 'Invite link copied! Send it to her 💌';
    setTimeout(() => { statusBanner.textContent = ''; }, 2500);
  });
});

let localStream = null;
let peerConnection = null;
let ws = null;
let isInitiator = false;
let remoteConnected = false;

let rtcConfig = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ]
};

async function fetchTurnCredentials() {
  try {
    const res = await fetch('/api/turn-credentials');
    const data = await res.json();
    if (data.iceServers && data.iceServers.length > 0) {
      // Merge TURN servers alongside the existing STUN servers.
      rtcConfig = {
        iceServers: [...rtcConfig.iceServers, ...data.iceServers]
      };
    }
  } catch (err) {
    // Fetch failed entirely — proceed with STUN-only config.
    console.warn('Could not fetch TURN credentials, continuing with STUN only.');
  }
}

async function init() {
  try {
    localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    localVideo.srcObject = localStream;
  } catch (err) {
    statusBanner.textContent = 'Camera access denied — allow camera permissions to continue.';
    return;
  }
  await fetchTurnCredentials();
  connectSignaling();
}

function connectSignaling() {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(`${protocol}//${window.location.host}`);

  ws.addEventListener('open', () => {
    ws.send(JSON.stringify({ type: 'join', roomId }));
  });

  ws.addEventListener('message', async (event) => {
    const data = JSON.parse(event.data);

    switch (data.type) {
      case 'joined':
        isInitiator = data.isInitiator;
        statusBanner.textContent = isInitiator
          ? 'Booth created — waiting for her to join…'
          : 'Connected to the booth!';
        break;

      case 'room-full':
        statusBanner.textContent = 'This room already has two people in it.';
        break;

      case 'peer-joined':
        statusBanner.textContent = 'She joined! Connecting cameras…';
        setupPeerConnection();
        if (isInitiator) {
          const offer = await peerConnection.createOffer();
          await peerConnection.setLocalDescription(offer);
          ws.send(JSON.stringify({ type: 'offer', offer }));
        }
        break;

      case 'offer':
        setupPeerConnection();
        await peerConnection.setRemoteDescription(new RTCSessionDescription(data.offer));
        const answer = await peerConnection.createAnswer();
        await peerConnection.setLocalDescription(answer);
        ws.send(JSON.stringify({ type: 'answer', answer }));
        break;

      case 'answer':
        await peerConnection.setRemoteDescription(new RTCSessionDescription(data.answer));
        break;

      case 'ice-candidate':
        if (peerConnection && data.candidate) {
          try {
            await peerConnection.addIceCandidate(new RTCIceCandidate(data.candidate));
          } catch (e) { /* ignore */ }
        }
        break;

      case 'peer-left':
        remoteConnected = false;
        remoteVideo.srcObject = null;
        waitingOverlay.classList.remove('hidden');
        waitingOverlay.querySelector('p').textContent = 'She left the booth.';
        captureBtn.disabled = true;
        controlsHint.textContent = 'Waiting for your partner to reconnect…';
        statusBanner.textContent = 'She disconnected.';
        break;

      case 'capture-request':
        // Peer wants to capture — mirror the countdown locally
        runCountdownLocal();
        break;
    }
  });

  ws.addEventListener('close', () => {
    statusBanner.textContent = 'Connection lost. Refresh to reconnect.';
  });
}

function setupPeerConnection() {
  if (peerConnection) return;
  peerConnection = new RTCPeerConnection(rtcConfig);

  localStream.getTracks().forEach((track) => {
    peerConnection.addTrack(track, localStream);
  });

  peerConnection.addEventListener('icecandidate', (event) => {
    if (event.candidate) {
      ws.send(JSON.stringify({ type: 'ice-candidate', candidate: event.candidate }));
    }
  });

  peerConnection.addEventListener('track', (event) => {
    remoteVideo.srcObject = event.streams[0];
    remoteConnected = true;
    waitingOverlay.classList.add('hidden');
    captureBtn.disabled = false;
    controlsHint.textContent = 'Both cameras ready — hit the button!';
    statusBanner.textContent = "You're both in the booth 💜💙";
  });

  peerConnection.addEventListener('connectionstatechange', () => {
    if (['disconnected', 'failed', 'closed'].includes(peerConnection.connectionState)) {
      remoteConnected = false;
      captureBtn.disabled = true;
    }
  });
}

// ---------- Capture flow ----------

let countdownActive = false;

captureBtn.addEventListener('click', () => {
  if (countdownActive || captureBtn.disabled) return;
  ws.send(JSON.stringify({ type: 'capture-request' }));
  runCountdownLocal();
});

function runCountdownLocal() {
  if (countdownActive) return;
  countdownActive = true;
  let count = 3;
  countdownEl.textContent = count;
  const interval = setInterval(() => {
    count -= 1;
    if (count > 0) {
      countdownEl.textContent = count;
    } else {
      clearInterval(interval);
      countdownEl.textContent = '📸';
      setTimeout(() => {
        countdownEl.textContent = '';
        countdownActive = false;
        capturePhoto();
      }, 300);
    }
  }, 800);
}

function capturePhoto() {
  const ctx = captureCanvas.getContext('2d');

  const frameW = 640;
  const frameH = 560; // taller now that label space is reclaimed
  const gap = 40;
  const padding = 30;
  const headerHeight = 90;
  const bottomPadding = 30;

  captureCanvas.width = frameW * 2 + gap + padding * 2;
  captureCanvas.height = headerHeight + frameH + bottomPadding;

  // Background gradient
  const grad = ctx.createLinearGradient(0, 0, captureCanvas.width, captureCanvas.height);
  grad.addColorStop(0, '#F3E8FF');
  grad.addColorStop(1, '#DCE4FF');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, captureCanvas.width, captureCanvas.height);

  // Header title
  ctx.fillStyle = '#7C3AED';
  ctx.font = 'bold 40px Fredoka, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('🎂 Happy Birthday 🎂', captureCanvas.width / 2, 55);

  const drawFrame = (video, x, borderColor) => {
    const y = headerHeight;
    // white card behind
    ctx.fillStyle = '#FFFFFF';
    roundRect(ctx, x - 10, y - 10, frameW + 20, frameH + 20, 18);
    ctx.fill();

    ctx.save();
    roundRect(ctx, x, y, frameW, frameH, 12);
    ctx.clip();
    // mirror to match on-screen preview
    ctx.translate(x + frameW, y);
    ctx.scale(-1, 1);

    // Crop-to-fill (like CSS object-fit: cover) instead of stretching,
    // so the video keeps its real aspect ratio and just fills the frame.
    const vw = video.videoWidth || frameW;
    const vh = video.videoHeight || frameH;
    const targetRatio = frameW / frameH;
    const sourceRatio = vw / vh;

    let sx, sy, sWidth, sHeight;
    if (sourceRatio > targetRatio) {
      // source is wider than target -> crop left/right
      sHeight = vh;
      sWidth = vh * targetRatio;
      sx = (vw - sWidth) / 2;
      sy = 0;
    } else {
      // source is taller than target -> crop top/bottom
      sWidth = vw;
      sHeight = vw / targetRatio;
      sx = 0;
      sy = (vh - sHeight) / 2;
    }

    ctx.drawImage(video, sx, sy, sWidth, sHeight, 0, 0, frameW, frameH);
    ctx.restore();

    // border
    ctx.lineWidth = 6;
    ctx.strokeStyle = borderColor;
    roundRect(ctx, x, y, frameW, frameH, 12);
    ctx.stroke();
  };

  const leftX = padding;
  const rightX = padding + frameW + gap;

  drawFrame(localVideo, leftX, '#818CF8');
  drawFrame(remoteVideo, rightX, '#C084FC');

  // Heart stitch in the middle
  ctx.font = '48px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('💗', captureCanvas.width / 2, headerHeight + frameH / 2 + 16);

  // Footer confetti sprinkles
  drawConfetti(ctx, captureCanvas.width, captureCanvas.height);

  resultCanvas.width = captureCanvas.width;
  resultCanvas.height = captureCanvas.height;
  resultCanvas.getContext('2d').drawImage(captureCanvas, 0, 0);

  resultModal.classList.remove('hidden');
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawConfetti(ctx, w, h) {
  const emojis = ['🎈', '✨', '🎉', '💜', '💙'];
  const positions = [
    [40, h - 20], [w - 50, h - 25], [w / 2 - 200, 35], [w / 2 + 200, 35],
  ];
  ctx.font = '22px sans-serif';
  positions.forEach(([x, y], i) => {
    ctx.fillText(emojis[i % emojis.length], x, y);
  });
}

resultClose.addEventListener('click', () => resultModal.classList.add('hidden'));
retakeBtn.addEventListener('click', () => resultModal.classList.add('hidden'));

downloadBtn.addEventListener('click', () => {
  const link = document.createElement('a');
  link.download = `two-hearts-photobooth-${Date.now()}.png`;
  link.href = resultCanvas.toDataURL('image/png');
  link.click();
});

init();