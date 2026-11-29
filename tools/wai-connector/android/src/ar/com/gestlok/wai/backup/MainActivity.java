package ar.com.gestlok.wai.backup;
import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.*;
import android.text.InputType;
import android.view.*;
import android.widget.*;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private TextView status,bootStatus;
    private EditText code,name;
    private Button pair,start,stop,verify;
    private boolean busy;
    private android.content.SharedPreferences prefs(){return getSharedPreferences(RuntimeBundle.PREFS,MODE_PRIVATE);}
    private int dp(int v){return Math.round(v*getResources().getDisplayMetrics().density);}
    private TextView text(String s,int size,int color){TextView t=new TextView(this);t.setText(s);t.setTextSize(size);t.setTextColor(color);t.setPadding(0,dp(5),0,dp(5));return t;}
    private Button button(String s,LinearLayout box){Button b=new Button(this);b.setText(s);b.setAllCaps(false);box.addView(b,new LinearLayout.LayoutParams(-1,dp(52)));return b;}
    @Override public void onCreate(Bundle b){
        super.onCreate(b);
        ScrollView scroll=new ScrollView(this);scroll.setFillViewport(true);LinearLayout panel=new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);panel.setPadding(dp(22),dp(24),dp(22),dp(24));panel.setBackgroundColor(0xfff4f7fb);scroll.addView(panel);
        panel.addView(text("GESTLOK WAI",26,0xff142d44));panel.addView(text("Respaldo Android · una sucursal",20,0xff142d44));
        panel.addView(text("Vinculá este celular desde Ajustes del local. La PC central, el teléfono central y la PC del comercio tienen prioridad. Este equipo solo atiende su propia sucursal.",15,0xff344e63));
        status=text("",16,0xff176049);status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);panel.addView(status);
        bootStatus=text("",14,0xff344e63);panel.addView(bootStatus);
        name=new EditText(this);name.setHint("Nombre del celular (opcional)");name.setSingleLine(true);panel.addView(name);
        code=new EditText(this);code.setHint("Código privado Android (AT- o AP-)");code.setSingleLine(true);code.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD|InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);code.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);panel.addView(code);
        pair=button("Vincular teléfono",panel);start=button("Iniciar respaldo",panel);stop=button("Detener respaldo",panel);
        verify=button("Verificar instalación",panel);Button open=button("Abrir panel WAI",panel);Button power=button("Permitir funcionar en segundo plano",panel);
        panel.addView(text("Después de vincularlo, el respaldo vuelve a iniciarse al encender y desbloquear el celular, y reintenta la conexión cuando vuelve internet. No hace falta volver a vincularlo. Dejá las notificaciones y el uso de batería en segundo plano habilitados. Si detenés el respaldo manualmente, queda detenido.",14,0xff344e63));
        setContentView(scroll);
        pair.setOnClickListener(v->pair());start.setOnClickListener(v->activate());stop.setOnClickListener(v->{prefs().edit().putBoolean("enabled",false).apply();stopService(new Intent(this,BackupService.class));paint("Respaldo detenido.");});
        verify.setOnClickListener(v->{
            if(busy)return;setBusy(true);status.setText("Comprobando runtime, cifrado y transporte incluidos…");
            new Thread(()->{boolean ok=false;try{ok=RuntimeBundle.run(this,"selftest.mjs",null,45).contains("GESTLOK_ANDROID_READY");}catch(Exception ignored){}
                final boolean ready=ok;runOnUiThread(()->{setBusy(false);paint(ready?"Instalación completa y verificada.":"No se pudo comprobar el runtime de este teléfono.");});},"wai-check").start();
        });
        power.setOnClickListener(v->{if(!unrestricted())requestUnrestricted();else startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+getPackageName())));});
        open.setOnClickListener(v->{String e=prefs().getString("entorno","");String url=RuntimeBundle.PRUEBA.equals(e)?"https://gestlok-prueba.vercel.app/chat/wai/prueba/":"https://gestlok.com.ar/wai/";startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(url)));});
        paint(null);
    }
    @Override public void onResume(){
        super.onResume();
        if(status!=null&&!busy){
            // Recover if Android restricted the boot start or killed the service.
            // Respect an explicit STOP and never open a non-vinculated account.
            String e=prefs().getString("entorno","");
            if(prefs().getBoolean("enabled",false)&&!BackupService.isActive()
                &&(RuntimeBundle.PRUEBA.equals(e)||RuntimeBundle.PRODUCCION.equals(e))
                &&RuntimeBundle.config(this,e).isFile()){
                try{BackupService.start(this);}catch(RuntimeException ignored){prefs().edit().putString("auto_start_state","blocked").apply();}
            }
            paint(null);
        }
    }
    // Without this exemption some manufacturers pause the service with the screen off.
    private boolean unrestricted(){PowerManager pm=getSystemService(PowerManager.class);return pm!=null&&pm.isIgnoringBatteryOptimizations(getPackageName());}
    private void requestUnrestricted(){
        if(unrestricted())return;
        try{startActivity(new Intent(android.provider.Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,Uri.parse("package:"+getPackageName())));}
        catch(RuntimeException e){try{startActivity(new Intent(android.provider.Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));}catch(RuntimeException ignored){}}
    }
    private void setBusy(boolean b){busy=b;pair.setEnabled(!b);verify.setEnabled(!b);start.setEnabled(!b);stop.setEnabled(!b);}
    private void paint(String detail){
        String e=prefs().getString("entorno","");
        boolean linked=(RuntimeBundle.PRUEBA.equals(e)||RuntimeBundle.PRODUCCION.equals(e))&&RuntimeBundle.config(this,e).isFile();
        if(!busy){pair.setEnabled(!linked);name.setEnabled(!linked);code.setEnabled(!linked);start.setEnabled(linked);stop.setEnabled(linked);}
        boolean enabled=prefs().getBoolean("enabled",false);
        status.setText(detail!=null?detail:linked?(enabled?(BackupService.isActive()?"Respaldo activo · consultá la señal en WAI":"Respaldo solicitado · iniciando o recuperando servicio"):"Teléfono vinculado · respaldo detenido"):"Todavía no está vinculado.");
        String auto=enabled?"Inicio automático habilitado":"Inicio automático: requiere vinculación y activación";
        if(linked&&!enabled)auto="Inicio automático desactivado";
        if(enabled&&"blocked".equals(prefs().getString("auto_start_state","")))auto+=" · Android restringió el inicio";
        if(prefs().getLong("last_boot_received",0)>0)auto+=" · reinicio detectado";
        if(linked)auto+=unrestricted()?" · batería sin restricciones":" · falta permitir segundo plano";
        bootStatus.setText(auto);
    }
    private void pair(){
        if(busy)return;String supplied=code.getText().toString().trim(),label=name.getText().toString().trim();
        if(!supplied.matches("A[PT]-[a-f0-9]{64}")){status.setText("Generá un código Android válido desde Ajustes del local.");return;}
        if(label.isEmpty())label="Android "+Build.MODEL;
        final String env=supplied.startsWith("AP-")?RuntimeBundle.PRODUCCION:RuntimeBundle.PRUEBA;
        if(RuntimeBundle.config(this,env).isFile()){prefs().edit().putString("entorno",env).apply();paint("El teléfono ya tiene una vinculación. No se reemplazó.");return;}
        code.setText("");setBusy(true);status.setText("Vinculando exclusivamente tu sucursal…");
        final String n=label;
        new Thread(()->{
            boolean ok=false;try{String input=new JSONObject().put("codigo",supplied).put("nombre",n).toString();ok=RuntimeBundle.run(this,"pair-android.mjs",input,45).contains("GESTLOK_PAIRED:"+env);}catch(Exception ignored){}
            final boolean success=ok;runOnUiThread(()->{setBusy(false);if(success&&RuntimeBundle.config(this,env).isFile()){prefs().edit().putString("entorno",env).apply();paint("Teléfono registrado. Pendiente de aprobación de la administración.");activate();}else paint("No se completó la vinculación. Generá un código nuevo y revisá internet.");});
        },"wai-pair").start();
    }
    private void activate(){
        String e=prefs().getString("entorno","");if(!RuntimeBundle.PRUEBA.equals(e)&&!RuntimeBundle.PRODUCCION.equals(e))return;
        if(!RuntimeBundle.config(this,e).isFile())return;
        if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED){requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},7);return;}
        beginBackup();
    }
    private void beginBackup(){
        prefs().edit().putBoolean("enabled",true).putString("auto_start_state","starting").apply();
        try{BackupService.start(this);paint("Respaldo iniciado. El turno real se comprueba en WAI.");requestUnrestricted();}catch(RuntimeException e){prefs().edit().putString("auto_start_state","blocked").apply();paint("Android no permitió iniciar el respaldo. Revisá los permisos de batería y notificaciones.");}
    }
    @Override public void onRequestPermissionsResult(int req,String[] p,int[] grants){
        super.onRequestPermissionsResult(req,p,grants);if(req==7){if(grants.length>0&&grants[0]==PackageManager.PERMISSION_GRANTED)beginBackup();else paint("Permití las notificaciones para mantener visible el servicio.");}
    }
}
