package ca.nova.portal;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
/** A tiny page on the home Wi-Fi, up only during setup, so the Nova link can be pasted from a phone. */
final class SetupServer extends Thread {
  interface Got { void link(String url); }
  static final int PORT = 8080;
  private final String code; private final Got got; private volatile ServerSocket ss; private volatile boolean stop; private int bad;
  SetupServer(String code, Got got) { this.code = code; this.got = got; setDaemon(true); }
  void close() { stop = true; try { if (ss != null) ss.close(); } catch (IOException e) { } }
  @Override public void run() {
    try { ServerSocket x = new ServerSocket(); x.setReuseAddress(true); x.bind(new InetSocketAddress(PORT)); ss = x; if (stop) { x.close(); return; }
      while (!stop) { try (Socket s = x.accept()) { s.setSoTimeout(5000); handle(s); } catch (IOException e) { } catch (RuntimeException e) { } }
    } catch (IOException e) { }
  }
  private void handle(Socket s) throws IOException {
    InputStream in = new BufferedInputStream(s.getInputStream());
    String first = line(in); int len = 0; String h;
    while ((h = line(in)).length() > 0) if (h.toLowerCase().startsWith("content-length:")) len = Integer.parseInt(h.substring(15).trim());
    String msg = "", ok = null;
    if (first.startsWith("POST")) {
      if (len < 0 || len > 8000) return;
      byte[] b = new byte[len]; int n = 0, r; while (n < len && (r = in.read(b, n, len - n)) > 0) n += r;
      String c = "", l = "";
      for (String kv : new String(b, 0, n, StandardCharsets.UTF_8).split("&")) { int e = kv.indexOf('='); if (e < 0) continue;
        String v = URLDecoder.decode(kv.substring(e + 1), "UTF-8"); if (kv.startsWith("code=")) c = v.trim(); else if (kv.startsWith("link=")) l = v; }
      if (bad >= 20) msg = "Too many tries. Close and reopen Nova on the Portal.";
      else if (!c.equals(code)) { bad++; msg = "That code doesn't match the one on the Portal."; }
      else if ((ok = Link.clean(l)) == null) msg = "That isn't the Nova link. Copy the whole address of the view page and try again.";
      else msg = "Done! Look at the Portal.";
    }
    String form = ok != null ? "" : "<form method=post><p>Code on the Portal<br><input name=code inputmode=numeric autocomplete=off maxlength=4></p><p>Nova link<br><textarea name=link rows=5></textarea></p><button>Send to Portal</button></form>";
    byte[] out = ("<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'><title>Nova setup</title><style>body{font:18px system-ui;background:#1f354d;color:#fff;padding:24px;max-width:520px;margin:auto}input,textarea,button{font:inherit;width:100%;box-sizing:border-box;padding:12px;border-radius:10px;border:0;margin-top:6px}button{background:#e8a45c;color:#222;font-weight:700}</style><h1>Nova on the Portal</h1><p><b>" + msg + "</b></p>" + form).getBytes(StandardCharsets.UTF_8);
    OutputStream o = s.getOutputStream();
    o.write(("HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\nContent-Length: " + out.length + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.UTF_8)); o.write(out); o.flush();
    if (ok != null) { stop = true; got.link(ok); }
  }
  private static String line(InputStream in) throws IOException {
    StringBuilder b = new StringBuilder(); int c; while ((c = in.read()) >= 0 && c != '\n') { if (c != '\r') b.append((char) c); if (b.length() > 8000) throw new IOException("long"); } return b.toString();
  }
}
