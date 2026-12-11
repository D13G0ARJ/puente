package io.github.d13g0arj.puente;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.net.LinkAddress;
import android.net.LinkProperties;
import android.net.Network;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.speech.RecognizerIntent;
import android.view.WindowManager;

import androidx.activity.result.ActivityResult;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.Set;

@CapacitorPlugin(name = "Puente")
public class PuentePlugin extends Plugin {

    static final int PUERTO_DESCUBRIR = 8796;
    private static PuentePlugin instancia;
    private static String sesionPendiente = null;

    @Override
    public void load() { instancia = this; }

    /** Llamado desde MainActivity cuando se toca una notificación. */
    static void abrirSesion(String sesion) {
        if (sesion == null) return;
        PuentePlugin p = instancia;
        if (p != null && p.getBridge() != null) {
            JSObject d = new JSObject();
            d.put("sesion", sesion);
            p.notifyListeners("abrirSesion", d, true);
        } else {
            sesionPendiente = sesion;
        }
    }

    @PluginMethod
    public void getPendingOpen(PluginCall call) {
        JSObject r = new JSObject();
        if (sesionPendiente != null) r.put("sesion", sesionPendiente);
        sesionPendiente = null;
        call.resolve(r);
    }

    // ---------- Servicio de avisos ----------
    @PluginMethod
    public void startService(PluginCall call) {
        Activity a = getActivity();
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(a, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(a, new String[]{Manifest.permission.POST_NOTIFICATIONS}, 801);
        }
        try {
            PuenteService.iniciar(getContext(), call.getString("host"), call.getInt("port", 8795), call.getString("dev"), call.getString("clave"), call.getString("name", "PC"));
            call.resolve();
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
        }
    }

    @PluginMethod
    public void stopService(PluginCall call) {
        PuenteService.detener(getContext());
        call.resolve();
    }

    @PluginMethod
    public void serviceState(PluginCall call) {
        JSObject r = new JSObject();
        r.put("active", PuenteService.activo);
        call.resolve(r);
    }

    @PluginMethod
    public void setForeground(PluginCall call) {
        PuenteService.appEnPantalla = call.getBoolean("on", false);
        call.resolve();
    }

    @PluginMethod
    public void cancelNotification(PluginCall call) {
        String id = call.getString("id");
        if (id != null) {
            NotificationManager nm = (NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);
            nm.cancel(PuenteService.idNotif(id));
        }
        call.resolve();
    }

    // ---------- Batería: que Android no cierre el servicio ----------
    @PluginMethod
    public void batteryState(PluginCall call) {
        JSObject r = new JSObject();
        PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
        r.put("unrestricted", Build.VERSION.SDK_INT < 23 || pm.isIgnoringBatteryOptimizations(getContext().getPackageName()));
        call.resolve(r);
    }

    @PluginMethod
    public void batterySettings(PluginCall call) {
        try {
            Intent i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getContext().getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
        } catch (Exception e) {
            try {
                Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName()));
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(i);
            } catch (Exception ignored) {}
        }
        call.resolve();
    }

    // ---------- Dictado por voz ----------
    @PluginMethod
    public void voice(PluginCall call) {
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "es-419");
        i.putExtra(RecognizerIntent.EXTRA_PROMPT, call.getString("prompt", "Dile algo a Claude"));
        i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        try { startActivityForResult(call, i, "vozResultado"); }
        catch (Exception e) { call.reject("novoice"); }
    }

    @ActivityCallback
    private void vozResultado(PluginCall call, ActivityResult result) {
        JSObject r = new JSObject();
        if (result.getResultCode() == Activity.RESULT_OK && result.getData() != null) {
            ArrayList<String> l = result.getData().getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
            if (l != null && !l.isEmpty()) r.put("text", l.get(0));
        }
        call.resolve(r);
    }

    @PluginMethod
    public void keepAwake(PluginCall call) {
        boolean on = call.getBoolean("on", false);
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            call.resolve();
        });
    }

    @PluginMethod
    public void deviceName(PluginCall call) {
        String nombre = null;
        try { nombre = Settings.Global.getString(getContext().getContentResolver(), "device_name"); } catch (Exception ignored) {}
        if (nombre == null || nombre.trim().isEmpty()) {
            String fab = Build.MANUFACTURER == null ? "" : Build.MANUFACTURER;
            String mod = Build.MODEL == null ? "" : Build.MODEL;
            nombre = mod.toLowerCase().startsWith(fab.toLowerCase()) ? mod : (capitalizar(fab) + " " + mod).trim();
        }
        JSObject r = new JSObject();
        r.put("name", nombre);
        call.resolve(r);
    }

    private static String capitalizar(String s) {
        if (s.isEmpty()) return s;
        return Character.toUpperCase(s.charAt(0)) + s.substring(1);
    }

    /** Envía "PUENTE?" por difusión UDP y junta las respuestas de los PCs. */
    @PluginMethod
    public void discover(PluginCall call) {
        final int timeout = call.getInt("timeout", 1500);
        new Thread(() -> {
            JSArray pcs = descubrirPcs(getContext(), timeout);
            JSObject r = new JSObject();
            r.put("pcs", pcs);
            call.resolve(r);
        }).start();
    }

    static JSArray descubrirPcs(Context ctx, int timeout) {
        JSArray pcs = new JSArray();
        Set<String> vistos = new HashSet<>();
        try (DatagramSocket s = new DatagramSocket()) {
            s.setBroadcast(true);
            byte[] msg = "PUENTE?".getBytes(StandardCharsets.US_ASCII);
            for (InetAddress destino : destinos(ctx)) {
                try { s.send(new DatagramPacket(msg, msg.length, destino, PUERTO_DESCUBRIR)); } catch (Exception ignored) {}
            }
            long fin = System.currentTimeMillis() + timeout;
            byte[] buf = new byte[2048];
            while (true) {
                int resta = (int) (fin - System.currentTimeMillis());
                if (resta <= 0) break;
                s.setSoTimeout(resta);
                DatagramPacket p = new DatagramPacket(buf, buf.length);
                try { s.receive(p); } catch (SocketTimeoutException e) { break; }
                try {
                    JSONObject o = new JSONObject(new String(p.getData(), 0, p.getLength(), StandardCharsets.UTF_8));
                    if (!o.has("puente")) continue;
                    String id = o.optString("id");
                    if (!vistos.add(id)) continue;
                    JSObject pc = new JSObject();
                    pc.put("id", id);
                    pc.put("name", o.optString("name", "PC"));
                    pc.put("port", o.optInt("port", 8795));
                    pc.put("host", p.getAddress().getHostAddress());
                    pcs.put(pc);
                } catch (Exception ignored) {}
            }
        } catch (Exception ignored) {}
        return pcs;
    }

    /** Difusión general + la dirección de difusión de la red WiFi actual. */
    private static Set<InetAddress> destinos(Context ctx) {
        Set<InetAddress> out = new LinkedHashSet<>();
        try {
            ConnectivityManager cm = (ConnectivityManager) ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
            Network red = cm.getActiveNetwork();
            LinkProperties lp = red == null ? null : cm.getLinkProperties(red);
            if (lp != null) {
                for (LinkAddress la : lp.getLinkAddresses()) {
                    if (!(la.getAddress() instanceof Inet4Address)) continue;
                    byte[] ip = la.getAddress().getAddress();
                    int pref = la.getPrefixLength();
                    int mask = pref == 0 ? 0 : 0xFFFFFFFF << (32 - pref);
                    int v = ((ip[0] & 0xFF) << 24) | ((ip[1] & 0xFF) << 16) | ((ip[2] & 0xFF) << 8) | (ip[3] & 0xFF);
                    int b = v | ~mask;
                    out.add(InetAddress.getByAddress(new byte[]{(byte) (b >>> 24), (byte) (b >>> 16), (byte) (b >>> 8), (byte) b}));
                }
            }
        } catch (Exception ignored) {}
        try { out.add(InetAddress.getByName("255.255.255.255")); } catch (Exception ignored) {}
        return out;
    }
}
