const createBtn = document.getElementById('create-btn');
const joinForm = document.getElementById('join-form');
const roomInput = document.getElementById('room-input');
const msg = document.getElementById('landing-msg');

createBtn.addEventListener('click', async () => {
  createBtn.disabled = true;
  createBtn.textContent = 'Creating…';
  try {
    const res = await fetch('/api/create-room');
    const data = await res.json();
    window.location.href = `/booth.html?room=${data.roomId}&host=1`;
  } catch (err) {
    msg.textContent = "Couldn't create a room — check your connection and try again.";
    createBtn.disabled = false;
    createBtn.innerHTML = '<span class="btn-icon">✨</span> Start a Booth';
  }
});

joinForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const code = roomInput.value.trim().toLowerCase();
  if (!code) {
    msg.textContent = 'Enter a room code first 💜';
    return;
  }
  window.location.href = `/booth.html?room=${code}`;
});

// Auto-fill from URL if someone was sent a link like /index.html?room=abc123
const params = new URLSearchParams(window.location.search);
if (params.get('room')) {
  roomInput.value = params.get('room');
}
