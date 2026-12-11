// Cifrado de la conexión con el PC (protocolo "puente-v2"), con WebCrypto.
// Es lo mismo que pc/src/cifra.js y que Cifra.java: si se cambia algo aquí, cambiarlo allí.

const V = 'puente-v2';
const sutil = globalThis.crypto?.subtle;
const utf8 = (s) => new TextEncoder().encode(s);

export const disponible = () => !!sutil;

export function b64(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function de64(s) {
  const t = String(s || '').replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(t + '==='.slice((t.length + 3) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
export const azar = (n) => crypto.getRandomValues(new Uint8Array(n));

async function hkdf(ikm, sal, info) {
  const base = await sutil.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await sutil.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: sal, info: utf8(info) }, base, 256));
}
async function hmac(k, txt) {
  const key = await sutil.importKey('raw', k, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await sutil.sign('HMAC', key, utf8(txt)));
}

// Emparejar: par de claves ECDH P-256 de este teléfono.
export async function nuevoPar() {
  const par = await sutil.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  const pub = new Uint8Array(await sutil.exportKey('raw', par.publicKey));
  return { privada: par.privateKey, pub: b64(pub) };
}

// Clave K compartida con el PC; el código de 6 cifras entra en ella (si alguien no lo sabe, no llega a la misma).
export async function clavePareo(privada, pubPc, codigo) {
  const pub = await sutil.importKey('raw', de64(pubPc), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const secreto = new Uint8Array(await sutil.deriveBits({ name: 'ECDH', public: pub }, privada, 256));
  return hkdf(secreto, utf8(String(codigo)), V + ' clave');
}

export async function prueba(k, quien) { return b64(await hmac(k, V + ' ' + quien)); }

async function claveAes(bytes) { return sutil.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']); }

export async function clavesSesion(k, cn, sn) {
  const sal = new Uint8Array(32); sal.set(cn, 0); sal.set(sn, 16);
  return {
    aPc: await claveAes(await hkdf(k, sal, V + ' telefono->pc')),
    dePc: await claveAes(await hkdf(k, sal, V + ' pc->telefono')),
  };
}

export async function claveHttp(k) { return claveAes(await hkdf(k, utf8(V), V + ' http')); }

export async function cifrar(clave, texto) {
  const iv = azar(12);
  const ct = new Uint8Array(await sutil.encrypt({ name: 'AES-GCM', iv }, clave, utf8(texto)));
  const out = new Uint8Array(12 + ct.length); out.set(iv, 0); out.set(ct, 12);
  return b64(out);
}

// null si no se puede descifrar.
export async function descifrar(clave, s) {
  try {
    const b = de64(s);
    if (b.length < 28) return null;
    const pt = await sutil.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12) }, clave, b.subarray(12));
    return new TextDecoder().decode(pt);
  } catch { return null; }
}
