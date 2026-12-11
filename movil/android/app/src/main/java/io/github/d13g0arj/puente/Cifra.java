package io.github.d13g0arj.puente;

import android.util.Base64;

import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;

import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * Cifrado de la conexión con el PC (protocolo "puente-v2"), para el servicio de notificaciones.
 * Es lo mismo que pc/src/cifra.js y movil/src/cripto.js: si se cambia algo aquí, cambiarlo allí.
 * El emparejamiento (ECDH) lo hace la app; aquí solo se usa la clave K ya acordada.
 */
final class Cifra {
    static final String V = "puente-v2";
    private static final SecureRandom AZAR = new SecureRandom();
    private static final int B64 = Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING;

    private Cifra() {}

    static String b64(byte[] b) { return Base64.encodeToString(b, B64); }
    static byte[] de64(String s) { return Base64.decode(s == null ? "" : s, B64); }
    static byte[] azar(int n) { byte[] b = new byte[n]; AZAR.nextBytes(b); return b; }

    private static byte[] hmac(byte[] clave, byte[] datos) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(clave, "HmacSHA256"));
        return mac.doFinal(datos);
    }

    /** HKDF-SHA256 (RFC 5869) de 32 bytes. La sal nunca va vacía en este protocolo. */
    static byte[] hkdf(byte[] ikm, byte[] sal, String info) throws Exception {
        byte[] prk = hmac(sal, ikm);
        byte[] inf = info.getBytes(StandardCharsets.UTF_8);
        byte[] t = new byte[inf.length + 1];
        System.arraycopy(inf, 0, t, 0, inf.length);
        t[inf.length] = 1;
        return hmac(prk, t); // 32 bytes = un solo bloque
    }

    /** Claves de una conexión: [0] teléfono→PC, [1] PC→teléfono. */
    static byte[][] clavesSesion(byte[] k, byte[] cn, byte[] sn) throws Exception {
        byte[] sal = new byte[cn.length + sn.length];
        System.arraycopy(cn, 0, sal, 0, cn.length);
        System.arraycopy(sn, 0, sal, cn.length, sn.length);
        return new byte[][] { hkdf(k, sal, V + " telefono->pc"), hkdf(k, sal, V + " pc->telefono") };
    }

    static byte[] claveHttp(byte[] k) throws Exception { return hkdf(k, V.getBytes(StandardCharsets.UTF_8), V + " http"); }

    static String cifrar(byte[] clave, String texto) throws Exception {
        byte[] iv = azar(12);
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(clave, "AES"), new GCMParameterSpec(128, iv));
        byte[] ct = c.doFinal(texto.getBytes(StandardCharsets.UTF_8));
        byte[] out = new byte[12 + ct.length];
        System.arraycopy(iv, 0, out, 0, 12);
        System.arraycopy(ct, 0, out, 12, ct.length);
        return b64(out);
    }

    /** null si no se puede descifrar. */
    static String descifrar(byte[] clave, String s) {
        try {
            byte[] b = de64(s);
            if (b.length < 28) return null;
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, new SecretKeySpec(clave, "AES"), new GCMParameterSpec(128, b, 0, 12));
            return new String(c.doFinal(b, 12, b.length - 12), StandardCharsets.UTF_8);
        } catch (Exception e) {
            return null;
        }
    }
}
