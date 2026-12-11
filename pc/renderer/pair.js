const q = new URLSearchParams(location.search);
const id = q.get('id');
const expires = Number(q.get('expires'));
document.getElementById('title').textContent = `${q.get('device') || 'Un teléfono'} quiere conectarse`;
const code = document.getElementById('code');
for (const d of (q.get('code') || '').replace(/\D/g, '')) { const s = document.createElement('span'); s.textContent = d; code.appendChild(s); }

function tick() {
  const s = Math.max(0, Math.round((expires - Date.now()) / 1000));
  document.getElementById('left').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  if (s <= 0) window.puente.closePair();
}
tick();
setInterval(tick, 1000);

document.getElementById('cancel').addEventListener('click', () => window.puente.cancelPair(id));
window.puente.onPaired(() => {
  const t = document.getElementById('title');
  t.textContent = '¡Conectado!'; t.className = 'ok';
  document.getElementById('hint').textContent = 'Ya puedes leer tus pestañas de Claude desde el teléfono.';
  document.getElementById('cancel').remove();
  setTimeout(() => window.puente.closePair(), 1800);
});
