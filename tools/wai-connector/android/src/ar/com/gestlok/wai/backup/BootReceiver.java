package ar.com.gestlok.wai.backup;
import android.content.*;
public final class BootReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c,Intent i){
        String action=i.getAction();
        boolean boot=Intent.ACTION_BOOT_COMPLETED.equals(action);
        if(!boot&&!Intent.ACTION_MY_PACKAGE_REPLACED.equals(action))return;
        SharedPreferences prefs=c.getSharedPreferences(RuntimeBundle.PREFS,Context.MODE_PRIVATE);
        SharedPreferences.Editor edit=prefs.edit().putBoolean("service_running",false);
        if(boot)edit.putLong("last_boot_received",System.currentTimeMillis());
        String env=prefs.getString("entorno","");
        boolean linked=(RuntimeBundle.PRUEBA.equals(env)||RuntimeBundle.PRODUCCION.equals(env))&&RuntimeBundle.config(c,env).isFile();
        if(!prefs.getBoolean("enabled",false)||!linked){
            edit.putString("auto_start_state","inactive").apply();
            return; // no configured team, or the user intentionally stopped it.
        }
        edit.putString("auto_start_state","starting").apply();
        try{BackupService.start(c);}
        catch(RuntimeException ignored){
            // No private error text; resume once Android allows it again.
            prefs.edit().putString("auto_start_state","blocked").apply();
        }
    }
}
