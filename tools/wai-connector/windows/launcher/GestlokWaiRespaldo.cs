// GESTLOK WAI · Respaldo local para Windows.
// Lanzador gráfico sin consola: inicia el supervisor oculto al entrar a Windows,
// vincula la PC con una ventana propia y muestra el estado. Compatible con el
// compilador C# 5 incluido en .NET Framework 4 (sin dependencias externas).
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

[assembly: System.Reflection.AssemblyTitle("GESTLOK WAI Respaldo")]
[assembly: System.Reflection.AssemblyProduct("GESTLOK WAI")]
[assembly: System.Reflection.AssemblyCompany("GESTLOK")]
[assembly: System.Reflection.AssemblyVersion("1.0.0.0")]

static class Respaldo
{
    internal static readonly string Dir = AppDomain.CurrentDomain.BaseDirectory;
    internal static readonly string[] Entornos = { "produccion", "prueba" };

    internal static string Root(string env)
    {
        return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".gestlok-wai-local-" + env);
    }

    internal static bool Vinculado(string env)
    {
        return File.Exists(Path.Combine(Root(env), "equipo.private.json"));
    }

    internal static string Nombre(string env)
    {
        return env == "produccion" ? "Producción" : "Prueba";
    }

    internal static string Panel(string env)
    {
        return env == "prueba" ? "https://gestlok-prueba.vercel.app/chat/wai/prueba/" : "https://gestlok.com.ar/wai/";
    }

    static string Node()
    {
        return Path.Combine(Dir, "node.exe");
    }

    internal static ProcessStartInfo Info(string script, string args)
    {
        ProcessStartInfo p = new ProcessStartInfo(Node(), "\"" + Path.Combine(Dir, script) + "\"" + (args.Length > 0 ? " " + args : ""));
        p.UseShellExecute = false;
        p.CreateNoWindow = true;
        p.WorkingDirectory = Dir;
        return p;
    }

    // The supervisor exits by itself when another one already holds the lock,
    // so starting it again is always safe.
    internal static int IniciarTodo()
    {
        int n = 0;
        foreach (string env in Entornos)
        {
            if (!Vinculado(env)) continue;
            try { Process.Start(Info("local-service.mjs", env)).Dispose(); n++; }
            catch (Exception) { }
        }
        return n;
    }

    // Same pipe name as process-lock.mjs: sha256 of the lower-case absolute root.
    internal static bool Activo(string env)
    {
        string root = Path.GetFullPath(Root(env)).ToLowerInvariant();
        StringBuilder hash = new StringBuilder();
        using (SHA256 sha = SHA256.Create())
        {
            foreach (byte b in sha.ComputeHash(Encoding.UTF8.GetBytes(root))) hash.Append(b.ToString("x2"));
        }
        string name = "gestlok-wai-local-supervisor-" + hash;
        try
        {
            foreach (string pipe in Directory.GetFiles(@"\\.\pipe\"))
                if (pipe.EndsWith(name, StringComparison.OrdinalIgnoreCase)) return true;
        }
        catch (Exception) { }
        return false;
    }

    // Only the Node runtime installed with this program; never other Node processes.
    internal static int Detener()
    {
        int n = 0;
        string own = Path.GetFullPath(Node());
        foreach (Process p in Process.GetProcessesByName("node"))
        {
            try
            {
                if (string.Equals(Path.GetFullPath(p.MainModule.FileName), own, StringComparison.OrdinalIgnoreCase))
                {
                    p.Kill();
                    p.WaitForExit(5000);
                    n++;
                }
            }
            catch (Exception) { }
            finally { p.Dispose(); }
        }
        return n;
    }

    [STAThread]
    static int Main(string[] args)
    {
        string modo = args.Length > 0 ? args[0] : "";
        if (modo == "--detener") { Detener(); return 0; }
        if (modo == "--abrir-wai")
        {
            try { Process.Start(Info("pair-http.mjs", "")).Dispose(); } catch (Exception) { }
            IniciarTodo();
            try { Process.Start(Panel(args.Length > 1 && args[1] == "prueba" ? "prueba" : "produccion")); } catch (Exception) { }
            return 0;
        }
        if (modo == "--vincular" || modo == "--estado")
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new Ventana(modo == "--vincular"));
            return 0;
        }
        try { Process.Start(Info("pair-http.mjs", "")).Dispose(); }
        catch (Exception) { }
        IniciarTodo();
        return 0;
    }
}

sealed class Ventana : Form
{
    readonly FlowLayoutPanel panel = new FlowLayoutPanel();
    readonly TextBox codigo = new TextBox();
    readonly TextBox nombre = new TextBox();
    readonly Button accion = new Button();
    readonly Label estado = new Label();
    bool listo;
    const int Ancho = 460;

    public Ventana(bool vincular)
    {
        Text = "GESTLOK WAI · Respaldo de tu sucursal";
        Font = new Font("Segoe UI", 10f);
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        MinimizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        AutoScaleMode = AutoScaleMode.Font;
        BackColor = Color.White;
        AutoSize = true;
        AutoSizeMode = AutoSizeMode.GrowAndShrink;
        panel.FlowDirection = FlowDirection.TopDown;
        panel.WrapContents = false;
        panel.AutoSize = true;
        panel.AutoSizeMode = AutoSizeMode.GrowAndShrink;
        panel.Padding = new Padding(20);
        Controls.Add(panel);
        Texto("GESTLOK WAI · Respaldo local", 15f, true, Color.FromArgb(20, 45, 68));
        bool alguno = false;
        foreach (string env in Respaldo.Entornos) if (Respaldo.Vinculado(env)) alguno = true;
        if (vincular && !alguno) ArmarVinculacion();
        else ArmarEstado();
    }

    Label Texto(string s, float size, bool bold, Color color)
    {
        Label l = new Label();
        l.Text = s;
        l.AutoSize = true;
        l.MaximumSize = new Size(Ancho, 0);
        l.Font = new Font("Segoe UI", size, bold ? FontStyle.Bold : FontStyle.Regular);
        l.ForeColor = color;
        l.Margin = new Padding(0, 4, 0, 6);
        panel.Controls.Add(l);
        return l;
    }

    Button Boton(string s, EventHandler click)
    {
        Button b = new Button();
        b.Text = s;
        b.Width = Ancho;
        b.Height = 38;
        b.Margin = new Padding(0, 6, 0, 0);
        b.Click += click;
        panel.Controls.Add(b);
        return b;
    }

    void ArmarVinculacion()
    {
        Texto("Pegá el código que generaste en WAI → Ajustes → Sincronización y descarga → «Código para PC Windows». Sirve una sola vez y vence a los 10 minutos. Esta PC va a atender solo esa sucursal.", 10f, false, Color.FromArgb(52, 78, 99));
        Texto("Código de vinculación", 10f, true, Color.FromArgb(20, 45, 68));
        codigo.Width = Ancho;
        codigo.UseSystemPasswordChar = true;
        panel.Controls.Add(codigo);
        Texto("Nombre de esta PC", 10f, true, Color.FromArgb(20, 45, 68));
        nombre.Width = Ancho;
        nombre.MaxLength = 80;
        nombre.Text = Environment.MachineName;
        panel.Controls.Add(nombre);
        accion.Text = "Vincular esta PC";
        accion.Width = Ancho;
        accion.Height = 40;
        accion.Margin = new Padding(0, 12, 0, 0);
        accion.Click += (s, e) => { if (listo) Close(); else Vincular(); };
        panel.Controls.Add(accion);
        AcceptButton = accion;
        estado.AutoSize = true;
        estado.MaximumSize = new Size(Ancho, 0);
        estado.Margin = new Padding(0, 10, 0, 0);
        estado.ForeColor = Color.FromArgb(23, 96, 73);
        panel.Controls.Add(estado);
    }

    void ArmarEstado()
    {
        bool alguno = false;
        foreach (string env in Respaldo.Entornos)
        {
            if (!Respaldo.Vinculado(env)) continue;
            alguno = true;
            Texto(Respaldo.Nombre(env) + ": PC vinculada · " + (Respaldo.Activo(env) ? "respaldo en ejecución" : "respaldo detenido"), 11f, true, Respaldo.Activo(env) ? Color.FromArgb(23, 96, 73) : Color.FromArgb(150, 80, 20));
        }
        if (!alguno)
        {
            Texto("Esta PC todavía no está vinculada a ninguna sucursal.", 11f, true, Color.FromArgb(150, 80, 20));
            Boton("Vincular esta PC", (s, e) => { Hide(); new Ventana(true).ShowDialog(); Close(); });
        }
        else
        {
            Texto("El respaldo se inicia solo cada vez que entrás a Windows y se reconecta cuando vuelve internet. El turno real (atendiendo o en espera) se ve en WAI → Ajustes → Sincronización y descarga.", 10f, false, Color.FromArgb(52, 78, 99));
            Boton("Iniciar ahora", (s, e) => { Respaldo.IniciarTodo(); Thread.Sleep(2500); Recargar(); });
            Boton("Abrir panel WAI", (s, e) =>
            {
                foreach (string env in Respaldo.Entornos)
                    if (Respaldo.Vinculado(env)) { try { Process.Start(Respaldo.Panel(env)); } catch (Exception) { } break; }
            });
            Boton("Desvincular esta PC", (s, e) => Desvincular());
        }
        Boton("Cerrar", (s, e) => Close());
    }

    void Recargar()
    {
        panel.Controls.Clear();
        Texto("GESTLOK WAI · Respaldo local", 15f, true, Color.FromArgb(20, 45, 68));
        ArmarEstado();
    }

    void Desvincular()
    {
        if (MessageBox.Show(this, "¿Desvincular esta PC? Deja de atender la sucursal y borra su identidad local. Pedile a la administración que revoque el equipo en WAI. Los mensajes y pedidos no se borran.", Text, MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
        Respaldo.Detener();
        foreach (string env in Respaldo.Entornos)
        {
            try { if (Directory.Exists(Respaldo.Root(env))) Directory.Delete(Respaldo.Root(env), true); }
            catch (Exception) { }
        }
        Recargar();
    }

    static string Json(string s)
    {
        // ASCII-only JSON: the child's stdin encoding cannot change non-ASCII text.
        StringBuilder b = new StringBuilder();
        foreach (char c in s)
        {
            if (c == '"') b.Append("\\\"");
            else if (c == '\\') b.Append("\\\\");
            else if (c < 0x20 || c > 0x7e) b.Append("\\u" + ((int)c).ToString("x4"));
            else b.Append(c);
        }
        return b.ToString();
    }

    void Mostrar(string s, bool error)
    {
        estado.ForeColor = error ? Color.FromArgb(170, 40, 40) : Color.FromArgb(23, 96, 73);
        estado.Text = s;
    }

    void Vincular()
    {
        string c = codigo.Text.Trim();
        if (Regex.IsMatch(c, "^[Aa][PpTt]-")) { Mostrar("Ese código es para Android. En WAI elegí «Código para PC Windows».", true); return; }
        if (!Regex.IsMatch(c, "^[PpTt]-[A-Fa-f0-9]{64}$")) { Mostrar("El código no es válido. Copialo completo desde WAI (empieza con P- o T-).", true); return; }
        c = c.Substring(0, 1).ToUpperInvariant() + "-" + c.Substring(2).ToLowerInvariant();
        string n = nombre.Text.Trim();
        string json = "{\"codigo\":\"" + c + "\",\"nombre\":\"" + Json(n) + "\"}";
        accion.Enabled = false; codigo.Enabled = false; nombre.Enabled = false;
        Mostrar("Vinculando exclusivamente tu sucursal…", false);
        Thread t = new Thread(() =>
        {
            string salida = "";
            try
            {
                ProcessStartInfo i = Respaldo.Info("local-setup.mjs", "--stdin");
                i.RedirectStandardInput = true;
                i.RedirectStandardOutput = true;
                using (Process p = Process.Start(i))
                {
                    p.StandardInput.Write(json);
                    p.StandardInput.Close();
                    salida = p.StandardOutput.ReadToEnd();
                    if (!p.WaitForExit(40000)) { try { p.Kill(); } catch (Exception) { } }
                }
            }
            catch (Exception) { salida = ""; }
            BeginInvoke((MethodInvoker)(() => Resultado(salida)));
        });
        t.IsBackground = true;
        t.Start();
    }

    void Resultado(string salida)
    {
        Match ok = Regex.Match(salida, "GESTLOK_PAIRED:(produccion|prueba)");
        if (ok.Success)
        {
            Respaldo.IniciarTodo();
            listo = true;
            codigo.Text = "";
            accion.Text = "Cerrar";
            accion.Enabled = true;
            Mostrar("Listo. Esta PC quedó vinculada (" + Respaldo.Nombre(ok.Groups[1].Value) + ") y autorizada automáticamente. No requiere aprobación adicional. Se inicia sola al entrar a Windows. Para atender mensajes, WhatsApp debe estar vinculado.", false);
            return;
        }
        Match m = Regex.Match(salida, "GESTLOK_PAIR_FAILED:([a-z]+)");
        string motivo = m.Success ? m.Groups[1].Value : "";
        string texto =
            motivo == "codigo" ? "El código no es válido. Copialo completo desde WAI." :
            motivo == "entorno" ? "Este instalador es de ENSAYO: solo acepta códigos de Prueba (T-)." :
            motivo == "vinculado" ? "Esta PC ya está vinculada en ese entorno. Abrí «Estado del respaldo» para desvincularla." :
            motivo == "vencido" ? "El código venció, ya se usó o la sucursal no tiene el respaldo habilitado. Generá otro desde WAI." :
            motivo == "ocupado" ? "Ya existe una PC autorizada para este local. Revocá la anterior desde WAI primero." :
            motivo == "noautorizado" ? "No se confirmó la autorización automática. Revisá el equipo en WAI antes de generar otro código." :
            motivo == "red" ? "Sin conexión con GESTLOK. Revisá internet y probá de nuevo." :
            "No se pudo completar la vinculación. Probá de nuevo con un código nuevo.";
        Mostrar(texto, true);
        accion.Enabled = true; codigo.Enabled = true; nombre.Enabled = true;
        codigo.Focus();
    }
}
