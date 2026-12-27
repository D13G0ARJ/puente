package io.github.d13g0arj.puente;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.net.ConnectivityManager;
import android.net.Network;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;

import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.app.RemoteInput;
import androidx.core.app.ServiceCompat;

import org.json.JSONObject;

import java.util.concurrent.TimeUnit;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;

/**
 * Servicio en primer plano: mantiene una conexión con el PC aunque la app esté cerrada
 * y muestra los avisos de Claude (permisos, preguntas, "terminó") con botones para responder.
 */
public class PuenteService extends Service {

    static final String CANAL_FIJO = "puente_conexion";
    // La vibración de un canal no se puede cambiar una vez creado: por eso los ids llevan "2" (1.5.0).
    static final String CANAL_PERMISOS = "puente_permisos2";
    static final String CANAL_PREGUNTAS = "puente_preguntas";
    static final String CANAL_FIN = "puente_fin2";
    static final String CANAL_CONTEXTO = "puente_contexto";
    // Patrones distintos para saber qué es sin mirar el teléfono.
    static final long[] VIB_PERMISO = {0, 400, 150, 400};          // dos largas
    static final long[] VIB_PREGUNTA = {0, 150, 100, 150, 100, 150}; // tres cortas
    static final long[] VIB_FIN = {0, 120};                          // una corta
    static final long[] VIB_CONTEXTO = {0, 60, 90, 60};              // dos muy cortas
    static final int ID_FIJA = 1;
    static final String PREFS = "puente_servicio";
    static final String CLAVE_TEXTO = "texto";

    static volatile boolean activo = false;
    static volatile boolean appEnPantalla = false;

    private final Handler main = new Handler(Looper.getMainLooper());
    private OkHttpClient http;
    private WebSocket ws;
    private String host, dev, clave, pcName;
    private byte[][] claves; // de la conexión actual: [0] teléfono→PC, [1] PC→teléfono (ver Cifra)
    private int port;
    private boolean detenido = false;
    private boolean conectado = false;
    private int reintento = 0;
    private ConnectivityManager.NetworkCallback redCb;

    static void iniciar(Context ctx, String host, int port, String dev, String clave, String name) {
        ctx.getSharedPreferences(PREFS, MODE_PRIVATE).edit()
            .remove("token") // versiones anteriores al cifrado
            .putString("host", host).putInt("port", port).putString("dev", dev).putString("clave", clave).putString("name", name)
            .putBoolean("activo", true).apply();
        Intent i = new Intent(ctx, PuenteService.class);
        if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(i); else ctx.startService(i);
    }

    static void detener(Context ctx) {
        ctx.getSharedPreferences(PREFS, MODE_PRIVATE).edit().putBoolean("activo", false).apply();
        ctx.stopService(new Intent(ctx, PuenteService.class));
    }

    static int idNotif(String id) { return 1000 + (id.hashCode() & 0x3fffffff); }

    @Override
    public void onCreate() {
        super.onCreate();
        activo = true;
        http = new OkHttpClient.Builder().pingInterval(25, TimeUnit.SECONDS).connectTimeout(6, TimeUnit.SECONDS).readTimeout(0, TimeUnit.MILLISECONDS).build();
        crearCanales(this);
        // Al volver la red (WiFi), reconectar enseguida.
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
            redCb = new ConnectivityManager.NetworkCallback() {
                @Override public void onAvailable(Network n) { main.postDelayed(() -> { if (!conectado) { reintento = 0; conectar(); } }, 1500); }
            };
            cm.registerDefaultNetworkCallback(redCb);
        } catch (Exception ignored) {}
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        SharedPreferences p = getSharedPreferences(PREFS, MODE_PRIVATE);
        if (!p.getBoolean("activo", false) || p.getString("clave", null) == null) { stopSelf(); return START_NOT_STICKY; }
        host = p.getString("host", null); port = p.getInt("port", 8795); dev = p.getString("dev", null); clave = p.getString("clave", null); pcName = p.getString("name", "PC");
        int tipo = Build.VERSION.SDK_INT >= 34 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING : 0;
        ServiceCompat.startForeground(this, ID_FIJA, notifFija(), tipo);
        detenido = false;
        if (ws != null) { try { ws.cancel(); } catch (Exception ignored) {} ws = null; }
        reintento = 0;
        conectar();
        return START_STICKY;
    }

    private Notification notifFija() {
        Intent abrir = new Intent(this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 0, abrir, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new NotificationCompat.Builder(this, CANAL_FIJO)
            .setSmallIcon(R.drawable.ic_stat_puente)
            .setContentTitle(conectado ? "Conectado con " + pcName : "Buscando a " + pcName + "…")
            .setContentText(conectado ? "Te avisa cuando Claude te necesite" : "Se conecta solo cuando el PC esté en la red")
            .setContentIntent(pi)
            .setOngoing(true)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .build();
    }

    private void actualizarFija() {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        try { nm.notify(ID_FIJA, notifFija()); } catch (Exception ignored) {}
    }

    private void conectar() {
        if (detenido || host == null) return;
        final byte[] cn = Cifra.azar(16);
        String url = "ws://" + host + ":" + port + "/ws/phone?kind=service&dev=" + android.net.Uri.encode(dev) + "&cn=" + Cifra.b64(cn);
        claves = null;
        ws = http.newWebSocket(new Request.Builder().url(url).build(), new WebSocketListener() {
            @Override public void onMessage(WebSocket s, String texto) {
                main.post(() -> {
                    if (s != ws) return;
                    if (claves == null) { saludo(s, texto, cn); return; }
                    String claro = Cifra.descifrar(claves[1], texto);
                    if (claro == null) { s.close(1000, null); return; }
                    recibir(claro);
                });
            }
            @Override public void onClosing(WebSocket s, int code, String reason) { s.close(1000, null); }
            @Override public void onClosed(WebSocket s, int code, String reason) {
                main.post(() -> {
                    if (s != ws) return;
                    if (code == 4001 || code == 4002) { detener(PuenteService.this); return; } // el PC quitó este teléfono o hay que volver a emparejar
                    caida();
                });
            }
            @Override public void onFailure(WebSocket s, Throwable t, Response r) {
                main.post(() -> { if (s == ws) caida(); });
            }
        });
    }

    // El PC manda su número al azar; con él salen las claves de esta conexión y se responde cifrado.
    private void saludo(WebSocket s, String texto, byte[] cn) {
        try {
            JSONObject m = new JSONObject(texto);
            if (!"reto".equals(m.optString("t"))) return;
            claves = Cifra.clavesSesion(Cifra.de64(clave), cn, Cifra.de64(m.optString("sn")));
            s.send(Cifra.cifrar(claves[0], "{\"t\":\"hola\"}"));
            conectado = true; reintento = 0; actualizarFija();
        } catch (Exception e) {
            s.close(1000, null);
        }
    }

    private void caida() {
        boolean estaba = conectado;
        conectado = false;
        ws = null;
        claves = null;
        if (estaba) actualizarFija();
        if (detenido) return;
        reintento++;
        // Cada pocos intentos busca el PC por si cambió de IP.
        if (reintento % 4 == 0) {
            new Thread(() -> {
                try {
                    com.getcapacitor.JSArray pcs = PuentePlugin.descubrirPcs(this, 1500);
                    for (int i = 0; i < pcs.length(); i++) {
                        JSONObject pc = pcs.getJSONObject(i);
                        if (pc.optString("name").equals(pcName) && !pc.optString("host").equals(host)) {
                            host = pc.optString("host");
                            getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString("host", host).apply();
                        }
                    }
                } catch (Exception ignored) {}
            }).start();
        }
        long espera = Math.min(2000L * reintento, 30000L);
        main.postDelayed(() -> { if (!conectado && ws == null) conectar(); }, espera);
    }

    private void recibir(String texto) {
        JSONObject m;
        try { m = new JSONObject(texto); } catch (Exception e) { return; }
        String t = m.optString("t");
        if ("aviso".equals(t)) aviso(m);
        else if ("resuelto".equals(t)) {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            nm.cancel(idNotif(m.optString("id")));
        } else if ("hello".equals(t)) {
            String n = m.optString("name", pcName);
            if (!n.equals(pcName)) { pcName = n; getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString("name", n).apply(); actualizarFija(); }
        }
    }

    private void aviso(JSONObject m) {
        String tipo = m.optString("tipo");
        String id = m.optString("id");
        String sesion = m.optString("sesion");
        String titulo = m.optString("titulo", "Claude");
        String texto = m.optString("texto", "");
        // Con la app en pantalla, los avisos ya se ven dentro de ella.
        if (appEnPantalla) return;

        int nid = idNotif(id);
        Intent abrir = new Intent(this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_NEW_TASK).putExtra("sesion", sesion);
        PendingIntent piAbrir = PendingIntent.getActivity(this, nid, abrir, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);

        NotificationCompat.Builder b;
        if ("permiso".equals(tipo)) {
            b = new NotificationCompat.Builder(this, CANAL_PERMISOS)
                .setContentTitle("Permiso · " + titulo)
                .setContentText(texto)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(texto))
                .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .addAction(0, "Rechazar", accion(AccionReceiver.DECIDIR, id, sesion, "deny", nid))
                .addAction(0, "Aprobar", accion(AccionReceiver.DECIDIR, id, sesion, "allow", nid));
            if (m.optBoolean("siempre")) b.addAction(0, "Siempre", accion(AccionReceiver.DECIDIR, id, sesion, "always", nid));
        } else if ("pregunta".equals(tipo)) {
            b = new NotificationCompat.Builder(this, CANAL_PREGUNTAS)
                .setContentTitle("Pregunta · " + titulo)
                .setContentText(texto)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(texto + "\n\nToca para responder."))
                .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                .setPriority(NotificationCompat.PRIORITY_HIGH);
        } else if ("fin".equals(tipo)) {
            RemoteInput ri = new RemoteInput.Builder(CLAVE_TEXTO).setLabel("Escríbele a Claude…").build();
            NotificationCompat.Action responder = new NotificationCompat.Action.Builder(0, "Responder", accion(AccionReceiver.RESPONDER, id, sesion, null, nid))
                .addRemoteInput(ri).setAllowGeneratedReplies(false).build();
            b = new NotificationCompat.Builder(this, CANAL_FIN)
                .setContentTitle("Terminó · " + titulo)
                .setContentText(texto)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(texto))
                .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                .addAction(responder);
        } else if ("contexto".equals(tipo)) {
            b = new NotificationCompat.Builder(this, CANAL_CONTEXTO)
                .setContentTitle("Contexto casi lleno · " + titulo)
                .setContentText(texto)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(texto))
                .setPriority(NotificationCompat.PRIORITY_DEFAULT);
        } else {
            b = new NotificationCompat.Builder(this, CANAL_FIN)
                .setContentTitle(titulo)
                .setContentText(texto)
                .setPriority(NotificationCompat.PRIORITY_DEFAULT);
        }
        b.setSmallIcon(R.drawable.ic_stat_puente)
            .setColor(0xFF2FB98C)
            .setContentIntent(piAbrir)
            .setAutoCancel(true)
            .setOnlyAlertOnce(false)
            .setSubText(pcName);
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        try { nm.notify(nid, b.build()); } catch (SecurityException ignored) {}
    }

    private PendingIntent accion(String accion, String id, String sesion, String decision, int nid) {
        Intent i = new Intent(this, AccionReceiver.class).setAction(accion)
            .putExtra("id", id).putExtra("sesion", sesion).putExtra("nid", nid);
        if (decision != null) i.putExtra("decision", decision);
        int req = (nid * 7 + (decision == null ? 0 : decision.hashCode())) & 0x7fffffff;
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | (AccionReceiver.RESPONDER.equals(accion) && Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : PendingIntent.FLAG_IMMUTABLE);
        return PendingIntent.getBroadcast(this, req, i, flags);
    }

    static void crearCanales(Context ctx) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) ctx.getSystemService(NOTIFICATION_SERVICE);
        NotificationChannel fijo = new NotificationChannel(CANAL_FIJO, "Conexión con el PC", NotificationManager.IMPORTANCE_MIN);
        fijo.setShowBadge(false);
        NotificationChannel perm = canal(CANAL_PERMISOS, "Permisos", NotificationManager.IMPORTANCE_HIGH, "Claude necesita que apruebes algo (vibra dos veces largo)", VIB_PERMISO);
        NotificationChannel preg = canal(CANAL_PREGUNTAS, "Preguntas", NotificationManager.IMPORTANCE_HIGH, "Claude te hace una pregunta (vibra tres veces corto)", VIB_PREGUNTA);
        NotificationChannel fin = canal(CANAL_FIN, "Claude terminó", NotificationManager.IMPORTANCE_DEFAULT, "Una pestaña terminó y espera tu siguiente mensaje (vibra una vez)", VIB_FIN);
        NotificationChannel ctx2 = canal(CANAL_CONTEXTO, "Contexto casi lleno", NotificationManager.IMPORTANCE_DEFAULT, "Una conversación está a punto de resumirse sola", VIB_CONTEXTO);
        nm.createNotificationChannel(fijo);
        nm.createNotificationChannel(perm);
        nm.createNotificationChannel(preg);
        nm.createNotificationChannel(fin);
        nm.createNotificationChannel(ctx2);
        // Canales de versiones anteriores (sin vibración propia).
        nm.deleteNotificationChannel("puente_permisos");
        nm.deleteNotificationChannel("puente_fin");
    }

    private static NotificationChannel canal(String id, String nombre, int importancia, String desc, long[] vibracion) {
        NotificationChannel c = new NotificationChannel(id, nombre, importancia);
        c.setDescription(desc);
        c.enableVibration(true);
        c.setVibrationPattern(vibracion);
        return c;
    }

    @Override
    public void onDestroy() {
        detenido = true;
        activo = false;
        if (ws != null) { try { ws.close(1000, null); } catch (Exception ignored) {} }
        try { ((ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE)).unregisterNetworkCallback(redCb); } catch (Exception ignored) {}
        main.removeCallbacksAndMessages(null);
        super.onDestroy();
    }

    @Nullable @Override
    public IBinder onBind(Intent intent) { return null; }
}
