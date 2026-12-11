package io.github.d13g0arj.puente;

import android.content.Intent;
import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(PuentePlugin.class);
        super.onCreate(savedInstanceState);
        PuenteService.crearCanales(this);
        abrirDesdeNotificacion(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        abrirDesdeNotificacion(intent);
    }

    @Override
    public void onResume() {
        super.onResume();
        PuenteService.appEnPantalla = true;
    }

    @Override
    public void onPause() {
        PuenteService.appEnPantalla = false;
        super.onPause();
    }

    // Tocar una notificación abre la conversación de esa pestaña.
    private void abrirDesdeNotificacion(Intent intent) {
        if (intent == null) return;
        String sesion = intent.getStringExtra("sesion");
        if (sesion == null) return;
        intent.removeExtra("sesion");
        PuentePlugin.abrirSesion(sesion);
    }
}
