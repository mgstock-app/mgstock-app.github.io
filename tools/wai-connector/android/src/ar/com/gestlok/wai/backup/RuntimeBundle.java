package ar.com.gestlok.wai.backup;

import android.content.Context;
import java.io.*;
import java.util.*;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

final class RuntimeBundle {
    static final String PRUEBA = "prueba", PRODUCCION = "produccion";
    static final String PREFS = "wai_backup";
    private RuntimeBundle(){}
    static File home(Context c) { return c.getNoBackupFilesDir(); }
    static File config(Context c, String e) {
        if(!PRUEBA.equals(e)&&!PRODUCCION.equals(e)) throw new IllegalArgumentException("Entorno");
        return new File(new File(home(c), ".gestlok-wai-local-"+e),"equipo.private.json");
    }
    static synchronized File prepare(Context c) throws IOException {
        File root=new File(home(c),"connector");
        // Fresh private assets on each version. No configuration is included.
        String version=String.valueOf(c.getApplicationInfo().sourceDir.hashCode())+"-"+new File(c.getApplicationInfo().sourceDir).lastModified();
        File marker=new File(root,".bundle-version");
        if(marker.isFile() && version.equals(readSmall(marker))) return root;
        File tmp=new File(home(c),"connector-installing");
        remove(tmp);
        if(!tmp.mkdirs()) throw new IOException("No se pudo preparar la app");
        long total=0;
        try(ZipInputStream zin=new ZipInputStream(c.getAssets().open("connector.zip"))) {
            ZipEntry entry; byte[] buf=new byte[16384];
            String prefix=tmp.getCanonicalPath()+File.separator;
            while((entry=zin.getNextEntry())!=null){
                File out=new File(tmp,entry.getName());
                if(!out.getCanonicalPath().startsWith(prefix)) throw new IOException("Archivo inválido");
                if(entry.isDirectory()){if(!out.isDirectory()&&!out.mkdirs())throw new IOException("Carpeta");continue;}
                File parent=out.getParentFile();if(!parent.isDirectory()&&!parent.mkdirs())throw new IOException("Carpeta");
                try(OutputStream os=new FileOutputStream(out)){
                    int n;while((n=zin.read(buf))!=-1){total+=n;if(total>400L*1024L*1024L)throw new IOException("Instalación demasiado grande");os.write(buf,0,n);}
                }
            }
            try(Writer w=new OutputStreamWriter(new FileOutputStream(new File(tmp,".bundle-version")),"UTF-8")){w.write(version);}
            if(!new File(tmp,"connector.mjs").isFile()||!new File(tmp,"node_modules/@whiskeysockets/baileys/package.json").isFile())throw new IOException("Instalación incompleta");
            remove(root);if(!tmp.renameTo(root))throw new IOException("No se pudo completar instalación");
            return root;
        } catch(IOException e){remove(tmp);throw e;}
    }
    private static String readSmall(File file) throws IOException {
        try(InputStream in=new FileInputStream(file)){byte[] b=new byte[256];int n=in.read(b);return n>0?new String(b,0,n,"UTF-8"):"";}
    }
    private static void remove(File f) throws IOException {
        if(f.isDirectory()){File[] files=f.listFiles();if(files!=null)for(File s:files)remove(s);}
        if(f.exists()&&!f.delete())throw new IOException("No se pudo actualizar la app");
    }
    static ProcessBuilder process(Context c, String script, String... args) throws IOException {
        File assets=prepare(c);
        File executable=new File(c.getApplicationInfo().nativeLibraryDir,"libnode_exec.so");
        if(!executable.isFile()||!executable.canExecute())throw new IOException("Runtime no disponible en este Android");
        ArrayList<String> cmd=new ArrayList<>();cmd.add(executable.getAbsolutePath());cmd.add(new File(assets,script).getAbsolutePath());Collections.addAll(cmd,args);
        ProcessBuilder pb=new ProcessBuilder(cmd).directory(assets).redirectErrorStream(true);
        Map<String,String> env=pb.environment();env.remove("NODE_PATH");env.remove("NODE_OPTIONS");env.remove("LD_PRELOAD");
        env.put("HOME",home(c).getAbsolutePath());env.put("TMPDIR",c.getCacheDir().getAbsolutePath());
        env.put("LD_LIBRARY_PATH",c.getApplicationInfo().nativeLibraryDir);
        File ca=new File(assets,"ca-certificates.pem");
        if(ca.isFile()){env.put("SSL_CERT_FILE",ca.getAbsolutePath());env.put("NODE_EXTRA_CA_CERTS",ca.getAbsolutePath());}
        return pb;
    }
    static String run(Context c,String script,String input,int seconds) throws Exception {
        Process p=process(c,script).start();
        try {
            try(OutputStream out=p.getOutputStream()){if(input!=null)out.write(input.getBytes("UTF-8"));}
            // Bounded output and timeout; only trusted fixed self-test/enrollment markers are surfaced.
            final ByteArrayOutputStream buffer=new ByteArrayOutputStream();
            Thread drain=new Thread(()->{try(InputStream in=p.getInputStream()){
                byte[] b=new byte[2048];int n;while((n=in.read(b))!=-1){if(buffer.size()<32768)buffer.write(b,0,Math.min(n,32768-buffer.size()));}
            }catch(IOException ignored){}});drain.start();
            if(!p.waitFor(seconds,java.util.concurrent.TimeUnit.SECONDS)){p.destroyForcibly();throw new IOException("Tiempo de espera agotado");}
            drain.join(1000);
            return p.exitValue()==0?buffer.toString("UTF-8"):"";
        }finally{if(p.isAlive())p.destroyForcibly();}
    }
}
