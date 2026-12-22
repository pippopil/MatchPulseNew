import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const OUT_DIR = path.join(ROOT_DIR, 'build-win');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.webmanifest': 'application/manifest+json; charset=utf-8'
};

function getDistFiles(dir, base = '') {
  let results = [];
  if (!fs.existsSync(dir)) return results;
  for (const item of fs.readdirSync(dir)) {
    const fullPath = path.join(dir, item);
    const relPath = base ? `${base}/${item}` : item;
    if (relPath === 'assets/aistudio' || relPath.startsWith('assets/aistudio/')) {
      continue;
    }
    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      results = results.concat(getDistFiles(fullPath, relPath));
    } else {
      results.push({ fullPath, relPath });
    }
  }
  return results;
}

/**
 * Wrap a PNG image into a valid single-entry Windows ICO container (PNG-in-ICO, Vista+).
 */
function buildPngIcoBuffer(pngBuf) {
  // Verify PNG signature and read IHDR width/height (big-endian uint32 at offsets 16 and 20)
  const isPng =
    pngBuf.length > 24 &&
    pngBuf[0] === 0x89 &&
    pngBuf[1] === 0x50 &&
    pngBuf[2] === 0x4e &&
    pngBuf[3] === 0x47;
  if (!isPng) {
    throw new Error('Icon source is not a valid PNG file.');
  }

  const width = pngBuf.readUInt32BE(16);
  const height = pngBuf.readUInt32BE(20);
  const wByte = width >= 256 ? 0 : width;
  const hByte = height >= 256 ? 0 : height;

  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: 1 = ICO
  header.writeUInt16LE(1, 4); // count: 1 image

  const entry = Buffer.alloc(16);
  entry.writeUInt8(wByte, 0);
  entry.writeUInt8(hByte, 1);
  entry.writeUInt8(0, 2); // color palette
  entry.writeUInt8(0, 3); // reserved
  entry.writeUInt16LE(1, 4); // planes
  entry.writeUInt16LE(32, 6); // bpp
  entry.writeUInt32LE(pngBuf.length, 8); // image byte size
  entry.writeUInt32LE(22, 12); // offset = 6 + 16

  return Buffer.concat([header, entry, pngBuf]);
}

console.log('Generating standalone Windows .exe build inputs (C# .NET Framework 4.x)...');

const distFiles = getDistFiles(DIST_DIR);
if (distFiles.length === 0) {
  throw new Error('dist/ directory is empty. Run npm run build:web first.');
}

fs.mkdirSync(OUT_DIR, { recursive: true });

// 1. Pack dist/ files into a gzipped TSV manifest embedded as a binary assembly resource
const manifestLines = [];
for (const f of distFiles) {
  const ext = path.extname(f.fullPath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const rawBase64 = fs.readFileSync(f.fullPath).toString('base64');
  manifestLines.push(`${f.relPath}\t${contentType}\t${rawBase64}`);
}
const manifestBuf = Buffer.from(manifestLines.join('\n'), 'utf-8');
const gzBuf = zlib.gzipSync(manifestBuf, { level: 9 });
const assetsPath = path.join(OUT_DIR, 'assets.gz');
fs.writeFileSync(assetsPath, gzBuf);

// 2. Build Windows .ico from pwa-192x192.png (fallback favicon-32x32.png)
const icoCandidates = [
  path.join(PUBLIC_DIR, 'pwa-192x192.png'),
  path.join(PUBLIC_DIR, 'favicon-32x32.png')
];
const iconSource = icoCandidates.find((p) => fs.existsSync(p));
let hasIcon = false;
if (iconSource) {
  const icoBuf = buildPngIcoBuffer(fs.readFileSync(iconSource));
  fs.writeFileSync(path.join(OUT_DIR, 'MatchPulse.ico'), icoBuf);
  hasIcon = true;
}

// Compute sanitized assembly & app version strings
const rawVersion = (process.env.VITE_APP_VERSION || '1.0.0').replace(/^v/i, '').trim() || '1.0.0';
const versionParts = rawVersion
  .split('.')
  .map((p) => parseInt(p.replace(/\D/g, ''), 10))
  .filter((n) => Number.isFinite(n) && n >= 0);
const asmMaj = versionParts[0] ?? 1;
const asmMin = versionParts[1] ?? 0;
const asmPatch = versionParts[2] ?? 0;
const appBuildNum = Math.max(0, parseInt(process.env.VITE_APP_BUILD || '0', 10) || 0);
const asmVersion = `${asmMaj}.${asmMin}.${asmPatch}.0`;
const githubRepo = (process.env.VITE_GITHUB_REPO || 'pippopil/MatchPulseNew').replace(/[^a-zA-Z0-9._/-]/g, '');

// 3. Emit standalone pure C# 5 source compiled by Windows built-in csc.exe
const csharpCode = `using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Text;
using System.Threading;

[assembly: AssemblyTitle("MatchPulse")]
[assembly: AssemblyDescription("MatchPulse — автономная футбольная аналитика (без Node.js)")]
[assembly: AssemblyProduct("MatchPulse Analytics")]
[assembly: AssemblyVersion("${asmVersion}")]
[assembly: AssemblyFileVersion("${asmVersion}")]

public class MatchPulseExeApp
{
    private const string AppVersion = "${rawVersion}";
    private const int AppBuild = ${appBuildNum};
    private const string GithubRepo = "${githubRepo}";
    private class AssetEntry
    {
        public string ContentType;
        public byte[] Data;
    }

    private static Dictionary<string, AssetEntry> _assets = new Dictionary<string, AssetEntry>(StringComparer.OrdinalIgnoreCase);
    private static string _selfExePath = "";
    private static readonly string[] AllowedHosts = new string[]
    {
        "global.flashscore.ninja",
        "prod-public-api.livescore.com",
        "site.api.espn.com",
        "sport.betboom.ru",
        "line52w.bk6bba-resources.com",
        "api.sofascore.com"
    };
    private static readonly string[] AllowedUpdateHosts = new string[]
    {
        "github.com",
        "objects.githubusercontent.com",
        "release-assets.githubusercontent.com"
    };

    [STAThread]
    public static int Main(string[] args)
    {
        try
        {
            Console.OutputEncoding = Encoding.UTF8;
            Console.Title = "MatchPulse — Локальный сервер Windows";
        }
        catch { }

        try
        {
            _selfExePath = Assembly.GetExecutingAssembly().Location;
            RunServer();
            return 0;
        }
        catch (Exception ex)
        {
            Console.WriteLine();
            Console.WriteLine("[ОШИБКА] " + ex.Message);
            Console.WriteLine("Нажмите любую клавишу для выхода...");
            try { Console.ReadKey(true); } catch { }
            return 1;
        }
    }

    private static void RunServer()
    {
        try
        {
            ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072 | (SecurityProtocolType)768 | SecurityProtocolType.Tls;
        }
        catch { }
        ServicePointManager.DefaultConnectionLimit = 32;

        LoadEmbeddedAssets();

        TcpListener listener = null;
        int port = 3000;
        for (int p = 3000; p <= 3030; p++)
        {
            try
            {
                TcpListener candidate = new TcpListener(IPAddress.Loopback, p);
                candidate.Start();
                listener = candidate;
                port = p;
                break;
            }
            catch { }
        }

        if (listener == null)
        {
            throw new Exception("Не удалось занять свободный порт в диапазоне 3000-3030.");
        }

        string url = "http://localhost:" + port.ToString();
        Console.WriteLine("======================================================================");
        Console.WriteLine("   MatchPulse.exe запущен без Node.js и без установки");
        Console.WriteLine("   Адрес в браузере: " + url);
        Console.WriteLine("   Для выхода просто закройте это окно.");
        Console.WriteLine("======================================================================");
        Console.WriteLine();

        try
        {
            ProcessStartInfo psi = new ProcessStartInfo(url);
            psi.UseShellExecute = true;
            Process.Start(psi);
        }
        catch { }

        while (true)
        {
            try
            {
                TcpClient client = listener.AcceptTcpClient();
                ThreadPool.QueueUserWorkItem(HandleClient, client);
            }
            catch
            {
                break;
            }
        }
    }

    private static void LoadEmbeddedAssets()
    {
        Assembly asm = Assembly.GetExecutingAssembly();
        using (Stream resStream = asm.GetManifestResourceStream("assets.gz"))
        {
            if (resStream == null)
            {
                throw new Exception("Встроенный архив ресурсов assets.gz не найден.");
            }

            string manifest;
            using (GZipStream gz = new GZipStream(resStream, CompressionMode.Decompress))
            using (StreamReader sr = new StreamReader(gz, Encoding.UTF8))
            {
                manifest = sr.ReadToEnd();
            }

            string[] lines = manifest.Split(new char[] { '\\n' }, StringSplitOptions.RemoveEmptyEntries);
            foreach (string line in lines)
            {
                string[] parts = line.Trim().Split('\\t');
                if (parts.Length >= 3)
                {
                    AssetEntry entry = new AssetEntry();
                    entry.ContentType = parts[1];
                    entry.Data = Convert.FromBase64String(parts[2]);
                    _assets[parts[0]] = entry;
                }
            }
        }
    }

    private static void HandleClient(object state)
    {
        TcpClient client = (TcpClient)state;
        try
        {
            client.ReceiveTimeout = 10000;
            client.SendTimeout = 15000;
            using (client)
            using (NetworkStream stream = client.GetStream())
            {
                string method;
                string rawTarget;
                string body;
                if (!ReadHttpRequest(stream, out method, out rawTarget, out body))
                {
                    return;
                }

                if (string.Equals(method, "OPTIONS", StringComparison.OrdinalIgnoreCase))
                {
                    SendResponse(stream, 204, "No Content", "text/plain", new byte[0], null);
                    return;
                }

                string pathPart = rawTarget;
                string queryPart = "";
                int qIdx = rawTarget.IndexOf('?');
                if (qIdx >= 0)
                {
                    pathPart = rawTarget.Substring(0, qIdx);
                    queryPart = rawTarget.Substring(qIdx + 1);
                }

                if (pathPart == "/api/ping")
                {
                    SendText(stream, 200, "OK", "text/plain; charset=utf-8", "pong");
                    return;
                }

                if (pathPart == "/api/matches")
                {
                    SendText(stream, 200, "OK", "application/json; charset=utf-8", "{\\"mode\\":\\"client-proxy\\"}");
                    return;
                }

                if (pathPart == "/api/proxy")
                {
                    HandleProxy(stream, queryPart);
                    return;
                }

                if (pathPart == "/api/telegram/send" && string.Equals(method, "POST", StringComparison.OrdinalIgnoreCase))
                {
                    HandleTelegram(stream, body);
                    return;
                }

                if (pathPart == "/api/app-info")
                {
                    string infoJson = "{\\"version\\":\\"" + EscapeJson(AppVersion) + "\\",\\"build\\":" + AppBuild.ToString() + ",\\"platform\\":\\"windows-exe\\",\\"repo\\":\\"" + EscapeJson(GithubRepo) + "\\",\\"canSelfUpdate\\":true}";
                    SendText(stream, 200, "OK", "application/json; charset=utf-8", infoJson);
                    return;
                }

                if (pathPart == "/api/self-update" && string.Equals(method, "POST", StringComparison.OrdinalIgnoreCase))
                {
                    HandleSelfUpdate(stream, body);
                    return;
                }

                if (pathPart == "/api/download-launcher")
                {
                    if (!string.IsNullOrEmpty(_selfExePath) && File.Exists(_selfExePath))
                    {
                        byte[] exeBytes = File.ReadAllBytes(_selfExePath);
                        SendResponse(stream, 200, "OK", "application/octet-stream", exeBytes, "Content-Disposition: attachment; filename=\\"MatchPulse.exe\\"");
                    }
                    else
                    {
                        SendText(stream, 404, "Not Found", "text/plain; charset=utf-8", "MatchPulse.exe not found");
                    }
                    return;
                }

                string key = Uri.UnescapeDataString(pathPart).TrimStart('/');
                if (string.IsNullOrEmpty(key))
                {
                    key = "index.html";
                }

                AssetEntry asset;
                if (_assets.TryGetValue(key, out asset))
                {
                    string cacheHdr = key.EndsWith(".html", StringComparison.OrdinalIgnoreCase)
                        ? "Cache-Control: no-cache"
                        : "Cache-Control: public, max-age=31536000, immutable";
                    SendResponse(stream, 200, "OK", asset.ContentType, asset.Data, cacheHdr);
                    return;
                }

                if (_assets.TryGetValue("index.html", out asset))
                {
                    SendResponse(stream, 200, "OK", "text/html; charset=utf-8", asset.Data, "Cache-Control: no-cache");
                    return;
                }

                SendText(stream, 404, "Not Found", "text/plain; charset=utf-8", "Not Found");
            }
        }
        catch { }
    }

    private static void HandleProxy(NetworkStream stream, string queryPart)
    {
        string targetUrl = GetQueryParam(queryPart, "url");
        if (string.IsNullOrEmpty(targetUrl))
        {
            SendText(stream, 400, "Bad Request", "application/json; charset=utf-8", "{\\"error\\":\\"Missing url\\"}");
            return;
        }

        Uri uri;
        if (!Uri.TryCreate(targetUrl, UriKind.Absolute, out uri) || (uri.Scheme != "https" && uri.Scheme != "http"))
        {
            SendText(stream, 400, "Bad Request", "application/json; charset=utf-8", "{\\"error\\":\\"Invalid url\\"}");
            return;
        }

        bool allowed = false;
        for (int i = 0; i < AllowedHosts.Length; i++)
        {
            if (string.Equals(uri.Host, AllowedHosts[i], StringComparison.OrdinalIgnoreCase))
            {
                allowed = true;
                break;
            }
        }
        if (!allowed)
        {
            SendText(stream, 403, "Forbidden", "application/json; charset=utf-8", "{\\"error\\":\\"Host not allowed\\"}");
            return;
        }

        try
        {
            HttpWebRequest req = (HttpWebRequest)WebRequest.Create(uri);
            req.Method = "GET";
            req.Timeout = 6000;
            req.ReadWriteTimeout = 6000;
            req.AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate;
            req.UserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36";
            if (string.Equals(uri.Host, "global.flashscore.ninja", StringComparison.OrdinalIgnoreCase))
            {
                req.Headers["x-fsign"] = "SW9D1eZo";
            }

            using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
            using (Stream respStream = resp.GetResponseStream())
            using (MemoryStream ms = new MemoryStream())
            {
                respStream.CopyTo(ms);
                string ct = string.IsNullOrEmpty(resp.ContentType) ? "text/plain; charset=utf-8" : resp.ContentType;
                SendResponse(stream, (int)resp.StatusCode, "OK", ct, ms.ToArray(), "Cache-Control: no-cache");
            }
        }
        catch (Exception ex)
        {
            SendText(stream, 502, "Bad Gateway", "application/json; charset=utf-8", "{\\"error\\":\\"" + EscapeJson(ex.Message) + "\\"}");
        }
    }

    private static void HandleTelegram(NetworkStream stream, string body)
    {
        try
        {
            string token = ExtractJsonString(body, "token");
            string chatId = ExtractJsonString(body, "chatId");
            string text = ExtractJsonString(body, "text");

            if (string.IsNullOrEmpty(token) || string.IsNullOrEmpty(chatId) || string.IsNullOrEmpty(text))
            {
                SendText(stream, 400, "Bad Request", "application/json; charset=utf-8", "{\\"ok\\":false,\\"description\\":\\"Missing fields\\"}");
                return;
            }

            string payload = "{\\"chat_id\\":\\"" + EscapeJson(chatId) + "\\",\\"text\\":\\"" + EscapeJson(text) + "\\",\\"parse_mode\\":\\"HTML\\",\\"disable_web_page_preview\\":true}";
            byte[] payloadBytes = Encoding.UTF8.GetBytes(payload);

            HttpWebRequest req = (HttpWebRequest)WebRequest.Create("https://api.telegram.org/bot" + token + "/sendMessage");
            req.Method = "POST";
            req.ContentType = "application/json; charset=utf-8";
            req.ContentLength = payloadBytes.Length;
            req.Timeout = 8000;
            using (Stream reqStream = req.GetRequestStream())
            {
                reqStream.Write(payloadBytes, 0, payloadBytes.Length);
            }

            using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
            using (Stream respStream = resp.GetResponseStream())
            using (MemoryStream ms = new MemoryStream())
            {
                respStream.CopyTo(ms);
                SendResponse(stream, 200, "OK", "application/json; charset=utf-8", ms.ToArray(), null);
            }
        }
        catch (Exception ex)
        {
            SendText(stream, 500, "Internal Server Error", "application/json; charset=utf-8", "{\\"ok\\":false,\\"description\\":\\"" + EscapeJson(ex.Message) + "\\"}");
        }
    }

    private static bool IsAllowedUpdateUri(Uri uri)
    {
        if (uri == null || !string.Equals(uri.Scheme, "https", StringComparison.OrdinalIgnoreCase))
        {
            return false;
        }
        for (int i = 0; i < AllowedUpdateHosts.Length; i++)
        {
            if (string.Equals(uri.Host, AllowedUpdateHosts[i], StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }
        }
        return false;
    }

    private static void HandleSelfUpdate(NetworkStream stream, string body)
    {
        string newExePath = "";
        try
        {
            string downloadUrl = ExtractJsonString(body, "downloadUrl");
            Uri uri;
            if (string.IsNullOrEmpty(downloadUrl) || !Uri.TryCreate(downloadUrl, UriKind.Absolute, out uri) || !IsAllowedUpdateUri(uri))
            {
                SendText(stream, 400, "Bad Request", "application/json; charset=utf-8", "{\\"ok\\":false,\\"error\\":\\"Недопустимый источник обновления\\"}");
                return;
            }

            if (string.IsNullOrEmpty(_selfExePath) || !File.Exists(_selfExePath))
            {
                SendText(stream, 500, "Internal Server Error", "application/json; charset=utf-8", "{\\"ok\\":false,\\"error\\":\\"Не удалось определить путь к MatchPulse.exe\\"}");
                return;
            }

            newExePath = _selfExePath + ".new";
            if (File.Exists(newExePath))
            {
                File.Delete(newExePath);
            }

            Uri currentUri = uri;
            int redirects = 0;
            HttpWebResponse resp = null;
            while (true)
            {
                if (!IsAllowedUpdateUri(currentUri))
                {
                    throw new Exception("Редирект на неразрешённый хост.");
                }
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create(currentUri);
                req.Method = "GET";
                req.AllowAutoRedirect = false;
                req.Timeout = 30000;
                req.ReadWriteTimeout = 30000;
                req.UserAgent = "MatchPulse-Windows-Updater";
                resp = (HttpWebResponse)req.GetResponse();
                int status = (int)resp.StatusCode;
                if (status == 301 || status == 302 || status == 303 || status == 307 || status == 308)
                {
                    if (++redirects > 6)
                    {
                        resp.Close();
                        throw new Exception("Слишком много перенаправлений.");
                    }
                    string loc = resp.Headers["Location"];
                    resp.Close();
                    if (string.IsNullOrEmpty(loc))
                    {
                        throw new Exception("Пустой адрес перенаправления.");
                    }
                    currentUri = new Uri(currentUri, loc);
                    continue;
                }
                break;
            }

            using (resp)
            using (Stream rs = resp.GetResponseStream())
            using (FileStream fs = new FileStream(newExePath, FileMode.Create, FileAccess.Write, FileShare.None))
            {
                byte[] buf = new byte[16384];
                int read;
                while ((read = rs.Read(buf, 0, buf.Length)) > 0)
                {
                    fs.Write(buf, 0, read);
                }
                fs.Flush();
            }

            FileInfo fi = new FileInfo(newExePath);
            if (!fi.Exists || fi.Length < 100 * 1024)
            {
                throw new Exception("Скачанный файл обновления слишком мал или повреждён.");
            }
            using (FileStream checkFs = File.OpenRead(newExePath))
            {
                int b0 = checkFs.ReadByte();
                int b1 = checkFs.ReadByte();
                if (b0 != 0x4D || b1 != 0x5A) // 'MZ'
                {
                    throw new Exception("Скачанный файл не является исполняемым файлом Windows (.exe).");
                }
            }

            int currentPid = Process.GetCurrentProcess().Id;
            string scriptPath = Path.Combine(Path.GetTempPath(), "matchpulse_update_" + currentPid.ToString() + ".cmd");
            string exeEsc = _selfExePath.Replace("%", "%%");
            string newEsc = newExePath.Replace("%", "%%");
            StringBuilder cmd = new StringBuilder();
            cmd.Append("@echo off\\r\\n");
            cmd.Append("set /a tries=0\\r\\n");
            cmd.Append(":waitloop\\r\\n");
            cmd.Append("tasklist /FI \\"PID eq ").Append(currentPid).Append("\\" 2>NUL | find /I \\"").Append(currentPid).Append("\\" >NUL\\r\\n");
            cmd.Append("if not errorlevel 1 (\\r\\n");
            cmd.Append("  set /a tries+=1\\r\\n");
            cmd.Append("  if %tries% GEQ 20 goto :swap\\r\\n");
            cmd.Append("  ping -n 2 127.0.0.1 >NUL\\r\\n");
            cmd.Append("  goto :waitloop\\r\\n");
            cmd.Append(")\\r\\n");
            cmd.Append(":swap\\r\\n");
            cmd.Append("set /a mv=0\\r\\n");
            cmd.Append(":mvloop\\r\\n");
            cmd.Append("move /Y \\"").Append(newEsc).Append("\\" \\"").Append(exeEsc).Append("\\" >NUL 2>&1\\r\\n");
            cmd.Append("if errorlevel 1 (\\r\\n");
            cmd.Append("  set /a mv+=1\\r\\n");
            cmd.Append("  if %mv% GEQ 12 goto :cleanup\\r\\n");
            cmd.Append("  ping -n 2 127.0.0.1 >NUL\\r\\n");
            cmd.Append("  goto :mvloop\\r\\n");
            cmd.Append(")\\r\\n");
            cmd.Append("start \\"\\" \\"").Append(exeEsc).Append("\\"\\r\\n");
            cmd.Append(":cleanup\\r\\n");
            cmd.Append("del /F /Q \\"%~f0\\" >NUL 2>&1\\r\\n");
            File.WriteAllText(scriptPath, cmd.ToString(), Encoding.Default);

            SendText(stream, 200, "OK", "application/json; charset=utf-8", "{\\"ok\\":true,\\"restarting\\":true}");

            ThreadPool.QueueUserWorkItem(delegate(object _)
            {
                Thread.Sleep(500);
                try
                {
                    ProcessStartInfo psi = new ProcessStartInfo("cmd.exe", "/c \\"" + scriptPath + "\\"");
                    psi.CreateNoWindow = true;
                    psi.UseShellExecute = false;
                    psi.WindowStyle = ProcessWindowStyle.Hidden;
                    Process.Start(psi);
                }
                catch { }
                Environment.Exit(0);
            });
        }
        catch (Exception ex)
        {
            try
            {
                if (!string.IsNullOrEmpty(newExePath) && File.Exists(newExePath))
                {
                    File.Delete(newExePath);
                }
            }
            catch { }
            SendText(stream, 500, "Internal Server Error", "application/json; charset=utf-8", "{\\"ok\\":false,\\"error\\":\\"" + EscapeJson(ex.Message) + "\\"}");
        }
    }

    private static bool ReadHttpRequest(NetworkStream stream, out string method, out string target, out string body)
    {
        method = "";
        target = "/";
        body = "";

        MemoryStream ms = new MemoryStream();
        byte[] buf = new byte[4096];
        int headerEnd = -1;
        while (ms.Length < 65536)
        {
            int n = stream.Read(buf, 0, buf.Length);
            if (n <= 0) break;
            ms.Write(buf, 0, n);
            byte[] arr = ms.ToArray();
            headerEnd = FindHeaderEnd(arr);
            if (headerEnd >= 0) break;
        }

        if (headerEnd < 0) return false;

        byte[] all = ms.ToArray();
        string headerText = Encoding.ASCII.GetString(all, 0, headerEnd);
        string[] lines = headerText.Split(new string[] { "\\r\\n" }, StringSplitOptions.None);
        if (lines.Length == 0) return false;

        string[] first = lines[0].Split(' ');
        if (first.Length < 2) return false;
        method = first[0];
        target = first[1];

        int contentLength = 0;
        for (int i = 1; i < lines.Length; i++)
        {
            if (lines[i].StartsWith("Content-Length:", StringComparison.OrdinalIgnoreCase))
            {
                int parsed;
                if (int.TryParse(lines[i].Substring(15).Trim(), out parsed) && parsed > 0)
                {
                    contentLength = parsed;
                }
            }
        }

        if (contentLength > 0 && contentLength <= 1048576)
        {
            int bodyStart = headerEnd + 4;
            int alreadyRead = all.Length - bodyStart;
            byte[] bodyBytes = new byte[contentLength];
            int copied = Math.Min(alreadyRead, contentLength);
            if (copied > 0)
            {
                Buffer.BlockCopy(all, bodyStart, bodyBytes, 0, copied);
            }
            while (copied < contentLength)
            {
                int n = stream.Read(bodyBytes, copied, contentLength - copied);
                if (n <= 0) break;
                copied += n;
            }
            body = Encoding.UTF8.GetString(bodyBytes, 0, copied);
        }

        return true;
    }

    private static int FindHeaderEnd(byte[] arr)
    {
        for (int i = 0; i <= arr.Length - 4; i++)
        {
            if (arr[i] == 13 && arr[i + 1] == 10 && arr[i + 2] == 13 && arr[i + 3] == 10)
            {
                return i;
            }
        }
        return -1;
    }

    private static string GetQueryParam(string query, string name)
    {
        if (string.IsNullOrEmpty(query)) return "";
        string[] pairs = query.Split('&');
        foreach (string pair in pairs)
        {
            int eq = pair.IndexOf('=');
            if (eq > 0)
            {
                string k = Uri.UnescapeDataString(pair.Substring(0, eq).Replace("+", " "));
                if (string.Equals(k, name, StringComparison.OrdinalIgnoreCase))
                {
                    return Uri.UnescapeDataString(pair.Substring(eq + 1).Replace("+", " "));
                }
            }
        }
        return "";
    }

    private static string ExtractJsonString(string json, string key)
    {
        if (string.IsNullOrEmpty(json)) return "";
        string pattern = "\\"" + key + "\\"";
        int idx = json.IndexOf(pattern, StringComparison.Ordinal);
        if (idx < 0) return "";
        int colon = json.IndexOf(':', idx + pattern.Length);
        if (colon < 0) return "";
        int startQuote = json.IndexOf('"', colon + 1);
        if (startQuote < 0) return "";

        StringBuilder sb = new StringBuilder();
        for (int i = startQuote + 1; i < json.Length; i++)
        {
            char c = json[i];
            if (c == '\\\\' && i + 1 < json.Length)
            {
                char next = json[++i];
                if (next == 'n') sb.Append('\\n');
                else if (next == 'r') sb.Append('\\r');
                else if (next == 't') sb.Append('\\t');
                else if (next == 'u' && i + 4 < json.Length)
                {
                    string hex = json.Substring(i + 1, 4);
                    int code;
                    if (int.TryParse(hex, System.Globalization.NumberStyles.HexNumber, null, out code))
                    {
                        sb.Append((char)code);
                        i += 4;
                    }
                }
                else sb.Append(next);
            }
            else if (c == '"')
            {
                break;
            }
            else
            {
                sb.Append(c);
            }
        }
        return sb.ToString();
    }

    private static string EscapeJson(string s)
    {
        if (string.IsNullOrEmpty(s)) return "";
        StringBuilder sb = new StringBuilder(s.Length + 16);
        for (int i = 0; i < s.Length; i++)
        {
            char c = s[i];
            if (c == '\\\\') sb.Append("\\\\\\\\");
            else if (c == '"') sb.Append("\\\\\\\"");
            else if (c == '\\n') sb.Append("\\\\n");
            else if (c == '\\r') sb.Append("\\\\r");
            else if (c == '\\t') sb.Append("\\\\t");
            else sb.Append(c);
        }
        return sb.ToString();
    }

    private static void SendText(NetworkStream stream, int code, string reason, string contentType, string text)
    {
        SendResponse(stream, code, reason, contentType, Encoding.UTF8.GetBytes(text), null);
    }

    private static void SendResponse(NetworkStream stream, int code, string reason, string contentType, byte[] data, string extraHeader)
    {
        StringBuilder sb = new StringBuilder();
        sb.Append("HTTP/1.1 ").Append(code).Append(' ').Append(reason).Append("\\r\\n");
        sb.Append("Content-Type: ").Append(contentType).Append("\\r\\n");
        sb.Append("Content-Length: ").Append(data.Length).Append("\\r\\n");
        sb.Append("Access-Control-Allow-Origin: *\\r\\n");
        sb.Append("Access-Control-Allow-Methods: GET, POST, OPTIONS\\r\\n");
        sb.Append("Access-Control-Allow-Headers: Content-Type\\r\\n");
        if (!string.IsNullOrEmpty(extraHeader))
        {
            sb.Append(extraHeader).Append("\\r\\n");
        }
        sb.Append("Connection: close\\r\\n\\r\\n");

        byte[] headerBytes = Encoding.ASCII.GetBytes(sb.ToString());
        stream.Write(headerBytes, 0, headerBytes.Length);
        if (data.Length > 0)
        {
            stream.Write(data, 0, data.Length);
        }
        stream.Flush();
    }
}
`;

const csPath = path.join(OUT_DIR, 'MatchPulseExe.cs');
fs.writeFileSync(csPath, csharpCode.replace(/\r?\n/g, '\r\n'), 'utf-8');

const gzKB = (gzBuf.length / 1024).toFixed(1);
console.log(
  `[✓] Windows .exe build inputs generated in build-win/: MatchPulseExe.cs, assets.gz (${gzKB} KB)${
    hasIcon ? ', MatchPulse.ico' : ''
  }`
);
