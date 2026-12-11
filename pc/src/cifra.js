'use strict';
// Cifrado de la conexión con el teléfono (protocolo "puente-v2"). Las mismas operaciones existen en
// movil/src/cripto.js (WebCrypto) y en Cifra.java (servicio de Android): si se cambia algo aquí, cambiarlo allí.
//
//  Emparejar: ECDH P-256 entre teléfono y PC. Clave K = HKDF(secreto ECDH, sal = código de 6 cifras).
//             Cada lado demuestra que tiene K con HMAC(K, "puente-v2 telefono" / "puente-v2 pc"):
//             el código nunca viaja por la red y K nunca sale de cada aparato.
//  Conexión:  el teléfono manda un número al azar (cn), el PC otro (sn). Claves de esa conexión =
//             HKDF(K, cn‖sn), una por sentido. Lo grabado de una conexión no sirve en otra.
//  Mensajes:  AES-256-GCM, base64url(iv[12] ‖ cifrado ‖ etiqueta[16]).
//  HTTP:      clave HKDF(K, "puente-v2", "puente-v2 http"); el contenido lleva hora y un número único.

const crypto = require('crypto');

const V = 'puente-v2';
const b64 = (b) => Buffer.from(b).toString('base64url');
const de64 = (s) => Buffer.from(String(s || ''), 'base64url');
const hkdf = (ikm, sal, info) => Buffer.from(crypto.hkdfSync('sha256', ikm, sal, Buffer.from(info, 'utf8'), 32));
const hmac = (k, txt) => crypto.createHmac('sha256', k).update(txt, 'utf8').digest();

function igual(a, b) {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function nuevoPar() {
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  return { ecdh, pub: ecdh.getPublicKey() }; // 65 bytes, sin comprimir (igual que WebCrypto "raw")
}

// null si la clave pública del otro no es válida.
function clavePareo(ecdh, pubOtro, codigo) {
  const pub = de64(pubOtro);
  if (pub.length !== 65 || pub[0] !== 4) return null;
  try { return hkdf(ecdh.computeSecret(pub), Buffer.from(String(codigo), 'utf8'), V + ' clave'); } catch { return null; }
}

const prueba = (k, quien) => b64(hmac(k, V + ' ' + quien));

function clavesSesion(k, cn, sn) {
  const sal = Buffer.concat([cn, sn]);
  return { deTelefono: hkdf(k, sal, V + ' telefono->pc'), aTelefono: hkdf(k, sal, V + ' pc->telefono') };
}

const claveHttp = (k) => hkdf(k, Buffer.from(V, 'utf8'), V + ' http');

function cifrar(k, texto) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', k, iv);
  const ct = Buffer.concat([c.update(String(texto), 'utf8'), c.final()]);
  return b64(Buffer.concat([iv, ct, c.getAuthTag()]));
}

// null si no se puede descifrar (otra clave, alterado, basura).
function descifrar(k, s) {
  try {
    const b = de64(s);
    if (b.length < 28) return null;
    const d = crypto.createDecipheriv('aes-256-gcm', k, b.subarray(0, 12));
    d.setAuthTag(b.subarray(b.length - 16));
    return Buffer.concat([d.update(b.subarray(12, b.length - 16)), d.final()]).toString('utf8');
  } catch { return null; }
}

module.exports = { V, b64, de64, igual, nuevoPar, clavePareo, prueba, clavesSesion, claveHttp, cifrar, descifrar };
