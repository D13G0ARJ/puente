package io.github.d13g0arj.puente;

import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;

import androidx.core.app.NotificationCompat;
import androidx.core.app.RemoteInput;

import org.json.JSONObject;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/** Botones de las notificaciones: aprobar/rechazar un permiso o responderle a Claude. */
public class AccionReceiver extends BroadcastReceiver {

    static final String DECIDIR = "io.github.d13g0arj.puente.DECIDIR";
    static final String RESPONDER = "io.github.d13g0arj.puente.RESPONDER";

    @Override
    public void onReceive(Context ctx, Intent intent) {
        final PendingResult pr = goAsync();
        final String accion = intent.getAction();
        final String id = intent.getStringExtra("id");
        final String sesion = intent.getStringExtra("sesion");
        final String decision = intent.getStringExtra("decision");
        final int nid = intent.getIntExtra("nid", 0);
        String texto = null;
        Bundle ri = RemoteInput.getResultsFromIntent(intent);
        if (ri != null && ri.getCharSequence(PuenteService.CLAVE_TEXTO) != null) texto = ri.getCharSequence(PuenteService.CLAVE_TEXTO).toString();
        final String mensaje = texto;

        new Thread(() -> {
            boolean ok = false;
            try {
                JSONObject cuerpo = new JSONObject();
                String ruta;
                if (DECIDIR.equals(accion)) {
                    ruta = "/api/decidir";
                    cuerpo.put("id", id).put("decision", decision);
                } else {
                    ruta = "/api/enviar";
                    cuerpo.put("sesion", sesion).put("texto", mensaje == null ? "" : mensaje);
                }
                ok = post(ctx, ruta, cuerpo);
            } catch (Exception ignored) {}
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (RESPONDER.equals(accion)) {
                // Android espera que se actualice la notificación tras una respuesta escrita.
                NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, PuenteService.CANAL_FIN)
                    .setSmallIcon(R.drawable.ic_stat_puente)
                    .setColor(0xFF2FB98C)
                    .setContentTitle(ok ? "Enviado a Claude" : "No se pudo enviar")
                    .setContentText(mensaje == null ? "" : mensaje)
                    .setSilent(true)
                    .setTimeoutAfter(ok ? 2500 : 8000);
                try { nm.notify(nid, b.build()); } catch (SecurityException ignored) {}
            } else if (ok) {
                nm.cancel(nid);
            } else {
                NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, PuenteService.CANAL_PERMISOS)
                    .setSmallIcon(R.drawable.ic_stat_puente)
                    .setContentTitle("No se pudo responder")
                    .setContentText("El permiso ya no está pendiente o el PC no responde.")
                    .setSilent(true)
                    .setTimeoutAfter(8000);
                try { nm.notify(nid, b.build()); } catch (SecurityException ignored) {}
            }
            pr.finish();
        }).start();
    }

    private static boolean post(Context ctx, String ruta, JSONObject cuerpo) throws Exception {
        SharedPreferences p = ctx.getSharedPreferences(PuenteService.PREFS, Context.MODE_PRIVATE);
        String host = p.getString("host", null);
        int port = p.getInt("port", 8795);
        String dev = p.getString("dev", null);
        String clave = p.getString("clave", null);
        if (host == null || dev == null || clave == null) return false;
        // Cifrado con la clave de este teléfono, con hora y un número único (no se puede repetir).
        cuerpo.put("ts", System.currentTimeMillis()).put("n", Cifra.b64(Cifra.azar(12)));
        JSONObject sobre = new JSONObject().put("c", Cifra.cifrar(Cifra.claveHttp(Cifra.de64(clave)), cuerpo.toString()));
        HttpURLConnection c = (HttpURLConnection) new URL("http://" + host + ":" + port + ruta).openConnection();
        c.setConnectTimeout(5000);
        c.setReadTimeout(8000);
        c.setRequestMethod("POST");
        c.setDoOutput(true);
        c.setRequestProperty("content-type", "application/json");
        c.setRequestProperty("x-dev", dev);
        try (OutputStream o = c.getOutputStream()) { o.write(sobre.toString().getBytes(StandardCharsets.UTF_8)); }
        int code = c.getResponseCode();
        if (code != 200) return false;
        java.io.ByteArrayOutputStream bos = new java.io.ByteArrayOutputStream();
        try (java.io.InputStream in = c.getInputStream()) {
            byte[] b = new byte[4096];
            int n;
            while ((n = in.read(b)) > 0) bos.write(b, 0, n);
        }
        JSONObject r = new JSONObject(new String(bos.toByteArray(), StandardCharsets.UTF_8));
        return r.optBoolean("ok", false);
    }
}
