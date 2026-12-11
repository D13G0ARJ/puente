package io.github.d13g0arj.puente;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

/** Al encender el teléfono (o actualizar la app), vuelve a levantar el servicio de avisos si estaba activo. */
public class ArranqueReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent intent) {
        if (!ctx.getSharedPreferences(PuenteService.PREFS, Context.MODE_PRIVATE).getBoolean("activo", false)) return;
        try {
            Intent i = new Intent(ctx, PuenteService.class);
            if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(i); else ctx.startService(i);
        } catch (Exception ignored) {}
    }
}
