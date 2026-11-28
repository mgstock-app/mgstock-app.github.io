package ar.com.gestlok.wai.backup;
import android.content.*;
public final class BootReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c,Intent i){
        if(Intent.ACTION_BOOT_COMPLETED.equals(i.getAction())&&c.getSharedPreferences(RuntimeBundle.PREFS,Context.MODE_PRIVATE).getBoolean("enabled",false)){
            try{BackupService.start(c);}catch(RuntimeException ignored){/* OS may require user to open the app; lease expires safely. */}
        }
    }
}
