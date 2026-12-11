// Hook de Claude Code para Puente: manda el evento a la app del PC y devuelve su respuesta.
// Si Puente no está abierto, no hace nada (Claude Code sigue como siempre).
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const evento = process.argv[2] || 'desconocido';
let entrada = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => { entrada += d; });
process.stdin.on('end', enviar);
process.stdin.on('error', () => process.exit(0));

function enviar() {
  let secreto = '';
  try { secreto = fs.readFileSync(path.join(__dirname, 'secreto'), 'utf8').trim(); } catch { process.exit(0); }
  const req = http.request({
    host: '127.0.0.1', port: Number(process.env.PUENTE_PORT) || 8795, path: '/hook/' + encodeURIComponent(evento), method: 'POST',
    headers: { 'content-type': 'application/json', 'x-puente': secreto, 'x-pid': String(process.ppid) },
  }, (res) => {
    let cuerpo = '';
    res.setEncoding('utf8');
    res.on('data', (d) => { cuerpo += d; });
    res.on('end', () => {
      if (res.statusCode === 200 && cuerpo.trim()) process.stdout.write(cuerpo);
      process.exit(0);
    });
    res.on('error', () => process.exit(0));
  });
  req.on('error', () => process.exit(0));
  req.end(entrada);
}
