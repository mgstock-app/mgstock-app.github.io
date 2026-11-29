package ar.com.gestlok.wai.backup;
import android.app.*;
import android.content.*;
import android.content.pm.ServiceInfo;
import android.os.*;
import java.io.*;
import java.lang.Process;
import java.util.concurrent.TimeUnit;

public final class BackupService extends Service {
    static final String STOP="ar.com.gestlok.wai.backup.STOP";
    static final String CHANNEL="wai_respaldo";
    private volatile boolean running;
    private static volatile boolean active;
    static boolean isActive(){return active;}
    private volatile Process connector;
    private Thread worker;
    private PowerManager.WakeLock awake;
    static void start(Context c){c.startForegroundService(new Intent(c,BackupService.class));}
    private String environment(){return getSharedPreferences(RuntimeBundle.PREFS,MODE_PRIVATE).getString("entorno","");}
    private void show(String message){
        NotificationManager nm=getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL,"Respaldo de tu sucursal",NotificationManager.IMPORTANCE_LOW));
        int flags=PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE;
        PendingIntent open=PendingIntent.getActivity(this,1,new Intent(this,MainActivity.class),flags);
        PendingIntent stop=PendingIntent.getService(this,2,new Intent(this,BackupService.class).setAction(STOP),flags);
        Notification n=new Notification.Builder(this,CHANNEL).setSmallIcon(android.R.drawable.stat_notify_sync)
            .setContentTitle("GESTLOK WAI · Respaldo de tu sucursal").setContentText(message)
            .setContentIntent(open).setOngoing(true).addAction(new Notification.Action.Builder(null,"Detener",stop).build()).build();
        if(Build.VERSION.SDK_INT>=34)startForeground(2301,n,ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);else startForeground(2301,n);
    }
    @Override public int onStartCommand(Intent intent,int flags,int id){
        if(intent!=null&&STOP.equals(intent.getAction())){stopByUser();return START_NOT_STICKY;}
        String env=environment();
        boolean enabled=getSharedPreferences(RuntimeBundle.PREFS,MODE_PRIVATE).getBoolean("enabled",false);
        if(!enabled||(!RuntimeBundle.PRUEBA.equals(env)&&!RuntimeBundle.PRODUCCION.equals(env))||!RuntimeBundle.config(this,env).isFile()){
            stopSelf();return START_NOT_STICKY;
        }
        show("Iniciando servicio de respaldo…");
        if(running)return START_STICKY;
        running=true;active=true;
        awake=getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,"gestlok:wai-respaldo");
        awake.setReferenceCounted(false);awake.acquire();
        getSharedPreferences(RuntimeBundle.PREFS,MODE_PRIVATE).edit().putBoolean("service_running",true).putString("auto_start_state","running").apply();
        worker=new Thread(()->{
            while(running){
                try{
                    Process p=RuntimeBundle.process(this,"connector.mjs","local:"+env).start();
                    connector=p;if(!running){p.destroy();break;}
                    new Handler(getMainLooper()).post(()->{if(running)show("Servicio en ejecución. Verificá el turno en WAI.");});
                    // Drain private process output; never send it to logcat or store chat data.
                    try(InputStream in=p.getInputStream()){byte[] bytes=new byte[8192];while(running&&in.read(bytes)!=-1){}}
                    p.waitFor();connector=null;
                }catch(Exception ignored){}
                if(running){new Handler(getMainLooper()).post(()->{if(running)show("Reconectando el respaldo…");});try{Thread.sleep(10000);}catch(InterruptedException ignored){}}
            }
        },"gestlok-wai-connector");worker.start();return START_STICKY;
    }
    private void stopByUser(){
        getSharedPreferences(RuntimeBundle.PREFS,MODE_PRIVATE).edit().putBoolean("enabled",false).apply();
        stopSelf();
    }
    @Override public void onDestroy(){
        running=false;active=false;
        if(awake!=null&&awake.isHeld())awake.release();
        getSharedPreferences(RuntimeBundle.PREFS,MODE_PRIVATE).edit().putBoolean("service_running",false).apply();
        Process p=connector;
        if(p!=null){
            p.destroy(); // SIGTERM lets the Node connector close sockets before releasing the lease.
            new Thread(()->{try{if(!p.waitFor(12,TimeUnit.SECONDS))p.destroyForcibly();}catch(InterruptedException ignored){p.destroyForcibly();}},"wai-stop").start();
        }
        stopForeground(STOP_FOREGROUND_REMOVE);super.onDestroy();
    }
    @Override public IBinder onBind(Intent i){return null;}
}
