'use strict';
// ¿Está la persona en el PC? Milisegundos desde el último uso del teclado o el ratón (GetLastInputInfo).

let inactivoMs = () => 0;
try {
  const koffi = require('koffi');
  const user32 = koffi.load('user32.dll');
  const kernel32 = koffi.load('kernel32.dll');
  const LASTINPUTINFO = koffi.struct('LASTINPUTINFO', { cbSize: 'uint32', dwTime: 'uint32' });
  const GetLastInputInfo = user32.func('int __stdcall GetLastInputInfo(_Inout_ LASTINPUTINFO *plii)');
  const GetTickCount = kernel32.func('uint32 __stdcall GetTickCount()');
  inactivoMs = () => {
    const s = { cbSize: 8, dwTime: 0 };
    if (!GetLastInputInfo(s)) return 0;
    return (GetTickCount() - s.dwTime) >>> 0;
  };
} catch (e) {
  console.error('presencia: sin koffi', e.message);
}

module.exports = { inactivoMs };
