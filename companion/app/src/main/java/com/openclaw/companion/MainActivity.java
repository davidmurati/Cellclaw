package com.openclaw.companion;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.provider.Settings;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

public class MainActivity extends Activity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setPadding(50, 50, 50, 50);

        TextView text = new TextView(this);
        text.setText("CellClaw Companion\n\nEsta aplicación proporciona un servicio de accesibilidad para la automatización desde Termux.\n\nEl servidor HTTP corre en el fondo en el puerto 8080 automáticamente cuando activas el servicio.");
        text.setTextSize(16);
        layout.addView(text);

        Button btn = new Button(this);
        btn.setText("ABRIR AJUSTES DE ACCESIBILIDAD");
        btn.setOnClickListener(v -> {
            Intent intent = new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS);
            startActivity(intent);
        });
        layout.addView(btn);

        setContentView(layout);
    }
}
