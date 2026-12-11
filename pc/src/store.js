'use strict';
// Configuración persistente: identificador del PC, teléfonos emparejados y ajustes.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

class Store {
  constructor(dir) {
    this.dir = dir;
    this.file = path.join(dir, 'puente.json');
    try { this.data = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { this.data = {}; }
    if (!this.data.pcId) this.data.pcId = crypto.randomUUID();
    if (!Array.isArray(this.data.devices)) this.data.devices = [];
    // Teléfonos emparejados antes del cifrado (solo token, sin clave): tienen que volver a emparejarse.
    this.data.devices = this.data.devices.filter((d) => d.clave);
    if (!this.data.settings) this.data.settings = {};
    this.save();
  }
  save() {
    fs.mkdirSync(this.dir, { recursive: true });
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file);
  }
  get pcId() { return this.data.pcId; }
  get devices() { return this.data.devices; }
  // clave: Buffer de 32 bytes acordado al emparejar (ver cifra.js). Se guarda en el perfil del usuario.
  addDevice(name, deviceId, clave) {
    this.data.devices = this.data.devices.filter((d) => d.deviceId !== deviceId);
    const dev = { id: crypto.randomUUID(), name, deviceId, clave: Buffer.from(clave).toString('base64'), paired: Date.now(), lastSeen: Date.now() };
    this.data.devices.push(dev);
    this.save();
    return dev;
  }
  byId(id) { return id ? this.data.devices.find((d) => d.id === String(id)) || null : null; }
  clave(dev) { return Buffer.from(dev.clave, 'base64'); }
  removeDevice(id) {
    this.data.devices = this.data.devices.filter((d) => d.id !== id);
    this.save();
  }
  touch(dev) { dev.lastSeen = Date.now(); this.save(); }
  setting(key, val) {
    if (val === undefined) return this.data.settings[key];
    this.data.settings[key] = val; this.save(); return val;
  }
}

module.exports = Store;
