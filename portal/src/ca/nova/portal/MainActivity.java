package ca.nova.portal;
import android.app.*;
import android.content.*;
import android.graphics.Color;
import android.net.Uri;
import android.os.*;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.io.*;
import java.net.*;
import java.util.*;
/** Nova, full screen and sideways. Hold the top-left corner for 3 seconds for the menu. */
public class MainActivity extends Activity {
  private final Handler ui = new Handler(Looper.getMainLooper());
  private FrameLayout root; private WebView web; private SetupServer srv; private String js = ""; private boolean failed;
  private final Runnable menu = new Runnable() { public void run() { showMenu(); } };
  private final Runnable retry = new Runnable() { public void run() { load(); } };

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    root = new FrameLayout(this); root.setBackgroundColor(Color.BLACK); setContentView(root);
    try (InputStream in = getAssets().open("portal.js")) { ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] x = new byte[8192]; int n; while ((n = in.read(x)) > 0) o.write(x, 0, n); js = o.toString("UTF-8"); } catch (IOException e) { }
    if (link() == null) setup(); else load();
  }
  /** The newest portal.js from Nathan's own Nova page; the copy inside the app if that can't be loaded in 8 seconds. */
  private String boot() {
    return "(function(){if(window.__novaBoot)return;window.__novaBoot=1;var done=0;function own(){if(done)return;done=1;(0,eval)(" + org.json.JSONObject.quote(js) + ")}"
      + "setTimeout(own,8000);fetch('portal/assets/portal.js?t='+Date.now(),{cache:'no-store'}).then(function(r){if(!r.ok)throw 0;return r.text()})"
      + ".then(function(t){if(done)return;if(t.indexOf('__novaPortal')<0)throw 0;new Function(t);done=1;window.__novaPortalSrc=t;(0,eval)(t)}).catch(own)})()";
  }
  private SharedPreferences prefs() { return getSharedPreferences("nova", MODE_PRIVATE); }
  private String link() { return Link.clean(prefs().getString("link", null)); }

  private void hideBars() {
    getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
      | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
  }
  @Override public void onWindowFocusChanged(boolean f) { super.onWindowFocusChanged(f); if (f) hideBars(); }
  @Override protected void onResume() { super.onResume(); hideBars(); if (web != null) web.onResume(); }
  @Override protected void onPause() { if (web != null) web.onPause(); super.onPause(); }
  @Override protected void onDestroy() { ui.removeCallbacksAndMessages(null); stopServer(); dropWeb(); super.onDestroy(); }
  @Override public void onBackPressed() { showMenu(); }

  private void dropWeb() { if (web != null) { root.removeView(web); web.destroy(); web = null; } }
  private void stopServer() { if (srv != null) { srv.close(); srv = null; } }

  private void load() {
    ui.removeCallbacks(retry); stopServer(); dropWeb(); root.removeAllViews(); failed = false;
    String u = link(); if (u == null) { setup(); return; }
    web = new WebView(this); web.setBackgroundColor(Color.BLACK);
    WebSettings s = web.getSettings(); s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setUseWideViewPort(true); s.setLoadWithOverviewMode(true);
    s.setTextZoom(100); s.setAllowFileAccess(false); s.setSupportZoom(false);
    web.setOverScrollMode(View.OVER_SCROLL_NEVER); web.setVerticalScrollBarEnabled(false); web.setHorizontalScrollBarEnabled(false);
    web.setOnLongClickListener(new View.OnLongClickListener() { public boolean onLongClick(View v) { return true; } });
    web.setWebChromeClient(new WebChromeClient());
    web.setWebViewClient(new WebViewClient() {
      @Override public void onPageFinished(WebView v, String url) { if (!failed && Link.HOST.equals(Uri.parse(url).getHost())) v.evaluateJavascript(boot(), null); }
      @Override public boolean shouldOverrideUrlLoading(WebView v, String url) { return !url.startsWith(Link.BASE); }
      @Override public void onReceivedError(WebView v, WebResourceRequest q, WebResourceError e) { if (q.isForMainFrame()) offline(); }
      @Override public void onReceivedHttpError(WebView v, WebResourceRequest q, WebResourceResponse r) { if (q.isForMainFrame()) offline(); }
      /* Android 8+: the web engine ran out of memory or crashed. Start it again instead of closing the app. */
      public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { if (v == web) { ui.post(new Runnable() { public void run() { dropWeb(); ui.postDelayed(retry, 2000); } }); } return true; }
    });
    root.addView(web, new FrameLayout.LayoutParams(-1, -1)); web.loadUrl(u); hideBars();
  }
  private void offline() {
    if (failed) return; failed = true;
    ui.post(new Runnable() { public void run() { dropWeb(); root.removeAllViews(); root.addView(text("Can't reach Nova. Trying again in a few seconds…", 26)); ui.removeCallbacks(retry); ui.postDelayed(retry, 10000); } });
  }

  private TextView text(String t, int sp) { TextView v = new TextView(this); v.setText(t); v.setTextSize(sp); v.setTextColor(Color.WHITE); v.setGravity(Gravity.CENTER); v.setLayoutParams(new FrameLayout.LayoutParams(-1, -1)); return v; }
  private String ip() {
    try { for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) { if (!n.isUp() || n.isLoopback()) continue;
      for (InetAddress a : Collections.list(n.getInetAddresses())) if (a instanceof Inet4Address && a.isSiteLocalAddress()) return a.getHostAddress(); } } catch (Exception e) { }
    return null;
  }
  private void setup() {
    ui.removeCallbacks(retry); stopServer(); dropWeb(); root.removeAllViews();
    String ip = ip();
    if (ip == null) { root.addView(text("Connect the Portal to your Wi-Fi first.\nThis screen will carry on by itself.", 28)); ui.postDelayed(new Runnable() { public void run() { if (link() == null) setup(); } }, 5000); return; }
    String code = String.format(Locale.US, "%04d", new java.security.SecureRandom().nextInt(10000));
    root.addView(text("Set up Nova\n\n1.  On your phone, open the Nova remote in your browser and tap View dashboard\n2.  Copy that page's whole address\n3.  On your phone, go to   http://" + ip + ":" + SetupServer.PORT + "\n4.  Type the code   " + code + "   and paste the address", 26));
    srv = new SetupServer(code, new SetupServer.Got() { public void link(final String u) { ui.post(new Runnable() { public void run() { prefs().edit().putString("link", u).apply(); load(); } }); } });
    srv.start();
  }

  @Override public boolean dispatchTouchEvent(MotionEvent e) {
    int a = e.getActionMasked(); float edge = 90 * getResources().getDisplayMetrics().density;
    if (a == MotionEvent.ACTION_DOWN && e.getX() < edge && e.getY() < edge) ui.postDelayed(menu, 3000);
    else if (a == MotionEvent.ACTION_UP || a == MotionEvent.ACTION_CANCEL || (a == MotionEvent.ACTION_MOVE && (e.getX() > edge || e.getY() > edge))) ui.removeCallbacks(menu);
    return super.dispatchTouchEvent(e);
  }
  private void showMenu() {
    if (isFinishing()) return;
    new AlertDialog.Builder(this).setTitle("Nova").setItems(new String[]{"Reload", "Change the Nova link", "Close Nova"}, new DialogInterface.OnClickListener() {
      public void onClick(DialogInterface d, int w) { if (w == 0) { if (link() == null) setup(); else load(); } else if (w == 1) { prefs().edit().remove("link").apply(); setup(); } else finish(); }
    }).show();
  }
}
