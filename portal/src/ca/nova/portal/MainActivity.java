package ca.nova.portal;
import android.app.*;
import android.content.*;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.*;
import android.util.TypedValue;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.io.*;
import java.net.*;
import java.util.*;
/** Nova, full screen and sideways. Hold the top-left corner for 3 seconds for the menu. */
public class MainActivity extends Activity {
  private final Handler ui = new Handler(Looper.getMainLooper());
  private FrameLayout root; private WebView web; private SetupServer srv; private String js = ""; private boolean failed, asking; private View panel;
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
    return "(function(){if(window.__novaBoot)return;window.__novaBoot=1;window.__novaTok=" + org.json.JSONObject.quote(tok) + ";var done=0;function own(){if(done)return;done=1;(0,eval)(" + org.json.JSONObject.quote(js) + ")}"
      + "setTimeout(own,8000);fetch('portal/assets/portal.js?t='+Date.now(),{cache:'no-store'}).then(function(r){if(!r.ok)throw 0;return r.text()})"
      + ".then(function(t){if(done)return;if(t.indexOf('__novaPortal')<0)throw 0;new Function(t);done=1;window.__novaPortalSrc=t;(0,eval)(t)}).catch(own)})()";
  }
  private SharedPreferences prefs() { return getSharedPreferences("nova", MODE_PRIVATE); }
  private String link() { return Link.clean(prefs().getString("link", null)); }

  private final String tok = new java.math.BigInteger(130, new java.security.SecureRandom()).toString(32);
  private PermissionRequest micAsk; private long hopUntil; private boolean ducked;
  private final android.media.AudioManager.OnAudioFocusChangeListener ear = new android.media.AudioManager.OnAudioFocusChangeListener() { public void onAudioFocusChange(int f) { } };
  @Override public void onRequestPermissionsResult(int c, String[] p, int[] g) {
    PermissionRequest q = micAsk; micAsk = null; if (q == null) return;
    if (g.length > 0 && g[0] == android.content.pm.PackageManager.PERMISSION_GRANTED) q.grant(q.getResources()); else q.deny();
  }
  private android.media.AudioManager sound() { return (android.media.AudioManager) getSystemService(AUDIO_SERVICE); }
  private void key(int k) { sound().dispatchMediaKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, k)); sound().dispatchMediaKeyEvent(new KeyEvent(KeyEvent.ACTION_UP, k)); }
  private final Runnable comeBack = new Runnable() { public void run() { try { startActivity(new Intent(MainActivity.this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT | Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Exception e) { } } };
  private static final String AM = "com.apple.android.music";
  /** What the kitchen page can ask this app to do. Every call needs the token only Nova's own page is given. */
  private final class Hands {
    private boolean ok(String t) { return tok.equals(t); }
    @JavascriptInterface public boolean hasMusic(String t) { return ok(t) && getPackageManager().getLaunchIntentForPackage(AM) != null; }
    @JavascriptInterface public boolean playing(String t) { return ok(t) && sound().isMusicActive(); }
    /** Ask Apple Music for a song, artist or playlist, then bring the kitchen screen back. link: the song's music.apple.com page, if it was found. */
    @JavascriptInterface public String music(String t, final String q, final String link) {
      if (!ok(t) || q == null || q.length() > 120) return "no";
      if (!hasMusic(t)) return "missing";
      Intent s = new Intent("android.media.action.MEDIA_PLAY_FROM_SEARCH").setPackage(AM).putExtra(SearchManager.QUERY, q).putExtra("android.intent.extra.focus", "vnd.android.cursor.item/*");
      Intent l = link != null && link.startsWith("https://music.apple.com/") ? new Intent(Intent.ACTION_VIEW, Uri.parse(link)).setPackage(AM) : null;
      final Intent go = s.resolveActivity(getPackageManager()) != null ? s : l != null && l.resolveActivity(getPackageManager()) != null ? l : getPackageManager().getLaunchIntentForPackage(AM);
      final String how = go == s ? "search" : go == l ? "link" : "open";
      ui.post(new Runnable() { public void run() {
        hopUntil = System.currentTimeMillis() + 20000; ui.removeCallbacks(comeBack);
        try { startActivity(go.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Exception e) { return; }
        ui.postDelayed(new Runnable() { public void run() { if (!sound().isMusicActive()) key(KeyEvent.KEYCODE_MEDIA_PLAY); } }, 5000);
        ui.postDelayed(comeBack, 8500);
      } });
      return how;
    }
    /** Open Apple Music to browse; the kitchen screen comes back by itself after 4 minutes. */
    @JavascriptInterface public boolean openMusic(String t) {
      if (!hasMusic(t)) return false;
      ui.post(new Runnable() { public void run() { ui.removeCallbacks(comeBack); try { startActivity(getPackageManager().getLaunchIntentForPackage(AM)); ui.postDelayed(comeBack, 240000); } catch (Exception e) { } } });
      return true;
    }
    @JavascriptInterface public void media(String t, String k) { if (!ok(t)) return; key("play".equals(k) ? KeyEvent.KEYCODE_MEDIA_PLAY : "next".equals(k) ? KeyEvent.KEYCODE_MEDIA_NEXT : "previous".equals(k) ? KeyEvent.KEYCODE_MEDIA_PREVIOUS : KeyEvent.KEYCODE_MEDIA_PAUSE); }
    /** The Portal's own volume, 0 to 100. Pass -1 to only read it. */
    @JavascriptInterface public int volume(String t, int v) {
      if (!ok(t)) return -1; android.media.AudioManager a = sound(); int m = a.getStreamMaxVolume(android.media.AudioManager.STREAM_MUSIC);
      if (v >= 0) try { a.setStreamVolume(android.media.AudioManager.STREAM_MUSIC, Math.max(0, Math.min(m, Math.round(v * m / 100f))), 0); } catch (Exception e) { }
      return Math.round(a.getStreamVolume(android.media.AudioManager.STREAM_MUSIC) * 100f / m);
    }
    /** Turns Apple Music down while Nova listens and talks. */
    @JavascriptInterface public void duck(String t, final boolean on) {
      if (!ok(t)) return;
      ui.post(new Runnable() { public void run() { try {
        if (on && !ducked) sound().requestAudioFocus(ear, android.media.AudioManager.STREAM_MUSIC, android.media.AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK);
        else if (!on && ducked) sound().abandonAudioFocus(ear);
        ducked = on;
      } catch (Throwable e) { } } });
    }
  }
  private void hideBars() {
    getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
      | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
  }
  @Override public void onWindowFocusChanged(boolean f) { super.onWindowFocusChanged(f); if (f) hideBars(); }
  @Override protected void onResume() { super.onResume(); hideBars(); if (web != null) web.onResume(); }
  @Override protected void onPause() { if (web != null && System.currentTimeMillis() > hopUntil) web.onPause(); super.onPause(); }
  @Override protected void onDestroy() { ui.removeCallbacksAndMessages(null); stopServer(); dropWeb(); super.onDestroy(); }
  @Override public void onBackPressed() { if (panel != null) closeMenu(); else showMenu(); }

  private static void note(String t) { android.util.Log.e("NOVA", t.length() > 400 ? t.substring(0, 400) : t); }
  private void dropWeb() { if (web != null) { root.removeView(web); web.destroy(); web = null; } }
  private void stopServer() { if (srv != null) { srv.close(); srv = null; } }

  private void load() {
    asking = false; ui.removeCallbacks(retry); stopServer(); dropWeb(); root.removeAllViews(); panel = null; failed = false;
    String u = link(); if (u == null) { setup(); return; }
    web = new WebView(this); web.setBackgroundColor(Color.BLACK);
    WebSettings s = web.getSettings(); s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setUseWideViewPort(true); s.setLoadWithOverviewMode(true);
    s.setTextZoom(100); s.setAllowFileAccess(false); s.setSupportZoom(false);
    web.setOverScrollMode(View.OVER_SCROLL_NEVER); web.setVerticalScrollBarEnabled(false); web.setHorizontalScrollBarEnabled(false);
    web.setOnLongClickListener(new View.OnLongClickListener() { public boolean onLongClick(View v) { return true; } });
    s.setMediaPlaybackRequiresUserGesture(false);
    web.addJavascriptInterface(new Hands(), "NovaApp");
    web.setWebChromeClient(new WebChromeClient() {
      /* Nova's own notes and page crashes, readable with: adb logcat -s NOVA. Nothing with an address in it, so the private link can't show up. */
      @Override public boolean onConsoleMessage(ConsoleMessage m) { String t = String.valueOf(m.message()); if ((t.startsWith("NOVA") || t.startsWith("Uncaught")) && !t.contains("://")) note(t); return true; }
      /* the microphone, for Nova's own page only; never the camera */
      @Override public void onPermissionRequest(final PermissionRequest q) {
        final Uri o = q.getOrigin(); boolean mic = q.getResources().length == 1 && PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(q.getResources()[0]);
        note("mic asked for: " + Arrays.toString(q.getResources()) + ", ours: " + Link.HOST.equals(o.getHost()));
        if (!mic || !"https".equals(o.getScheme()) || !Link.HOST.equals(o.getHost())) { q.deny(); return; }
        if (checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) == android.content.pm.PackageManager.PERMISSION_GRANTED) q.grant(q.getResources());
        else { micAsk = q; requestPermissions(new String[]{android.Manifest.permission.RECORD_AUDIO}, 1); }
      }
    });
    web.setWebViewClient(new WebViewClient() {
      @Override public void onPageFinished(WebView v, String url) { note("page open: " + Uri.parse(url).getPath()); if (!failed && Link.HOST.equals(Uri.parse(url).getHost())) v.evaluateJavascript(boot(), null); }
      @Override public boolean shouldOverrideUrlLoading(WebView v, String url) { return !url.startsWith(Link.BASE); }
      @Override public void onReceivedError(WebView v, WebResourceRequest q, WebResourceError e) { if (q.isForMainFrame()) offline(); }
      @Override public void onReceivedHttpError(WebView v, WebResourceRequest q, WebResourceResponse r) { if (q.isForMainFrame()) offline(); }
      /* Android 8+: the web engine ran out of memory or crashed. Start it again instead of closing the app. */
      public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { if (v == web) { ui.post(new Runnable() { public void run() { dropWeb(); ui.postDelayed(retry, 2000); } }); } return true; }
    });
    root.addView(web, new FrameLayout.LayoutParams(-1, -1)); web.loadUrl(u.replace(Link.BASE + "#", Link.BASE + "portal/kitchen/index.html?v=" + System.currentTimeMillis() + "#")); hideBars();
  }
  private void offline() {
    if (failed) return; failed = true; note("can't reach the page");
    ui.post(new Runnable() { public void run() { dropWeb(); root.removeAllViews(); panel = null; root.addView(text("Can't reach Nova. Trying again in a few seconds…", 26)); ui.removeCallbacks(retry); ui.postDelayed(retry, 10000); } });
  }

  private TextView text(String t, int sp) { TextView v = new TextView(this); v.setText(t); v.setTextSize(sp); v.setTextColor(Color.WHITE); v.setGravity(Gravity.CENTER); v.setLayoutParams(new FrameLayout.LayoutParams(-1, -1)); return v; }
  private String ip() {
    try { for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) { if (!n.isUp() || n.isLoopback()) continue;
      for (InetAddress a : Collections.list(n.getInetAddresses())) if (a instanceof Inet4Address && a.isSiteLocalAddress()) return a.getHostAddress(); } } catch (Exception e) { }
    return null;
  }
  private void setup() {
    note("setup screen"); asking = true; ui.removeCallbacks(retry); stopServer(); dropWeb(); root.removeAllViews(); panel = null;
    String ip = ip();
    if (ip == null) { root.addView(text("Connect the Portal to your Wi-Fi first.\nThis screen will carry on by itself.", 28)); ui.postDelayed(new Runnable() { public void run() { if (asking) setup(); } }, 5000); return; }
    String code = String.format(Locale.US, "%04d", new java.security.SecureRandom().nextInt(10000));
    root.addView(text("Set up Nova\n\n1.  On your phone, open the Nova remote in your browser\n2.  Tap Copy link for the Portal\n3.  On your phone, go to   http://" + ip + ":" + SetupServer.PORT + "\n4.  Type the code   " + code + "   and paste the link" + (link() == null ? "" : "\n\nChanged your mind? Hold the top left corner, then tap Reload."), 26));
    srv = new SetupServer(code, new SetupServer.Got() { public void link(final String u) { ui.post(new Runnable() { public void run() { prefs().edit().putString("link", u).apply(); load(); } }); } });
    srv.start();
  }

  @Override public boolean dispatchTouchEvent(MotionEvent e) {
    int a = e.getActionMasked(); float edge = 90 * getResources().getDisplayMetrics().density;
    if (a == MotionEvent.ACTION_DOWN && e.getX() < edge && e.getY() < edge) ui.postDelayed(menu, 3000);
    else if (a == MotionEvent.ACTION_UP || a == MotionEvent.ACTION_CANCEL || (a == MotionEvent.ACTION_MOVE && (e.getX() > edge || e.getY() > edge))) ui.removeCallbacks(menu);
    return super.dispatchTouchEvent(e);
  }
  /* The Portal draws Android's own pop-ups white on white, so this menu brings its own colours for everything. */
  private int dp(int n) { return Math.round(n * getResources().getDisplayMetrics().density); }
  private final Runnable shut = new Runnable() { public void run() { closeMenu(); } };
  private void closeMenu() { ui.removeCallbacks(shut); if (panel != null) { root.removeView(panel); panel = null; } }
  private TextView choice(LinearLayout box, String t, int bg, int fg, View.OnClickListener go) {
    TextView v = new TextView(this); v.setText(t); v.setTextColor(fg); v.setTextSize(TypedValue.COMPLEX_UNIT_DIP, 26); v.setGravity(Gravity.CENTER); v.setPadding(dp(20), dp(18), dp(20), dp(18));
    GradientDrawable g = new GradientDrawable(); g.setColor(bg); g.setCornerRadius(dp(18)); v.setBackground(g);
    LinearLayout.LayoutParams l = new LinearLayout.LayoutParams(-1, -2); l.topMargin = dp(14); box.addView(v, l); if (go != null) v.setOnClickListener(go); return v;
  }
  private void showMenu() {
    if (isFinishing() || panel != null) return;
    final int white = Color.WHITE, navy = 0xFF17324D, blue = 0xFF2B5278, amber = 0xFFFFC98A;
    FrameLayout back = new FrameLayout(this); back.setBackgroundColor(0xB3000000); back.setClickable(true); back.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { closeMenu(); } });
    LinearLayout box = new LinearLayout(this); box.setOrientation(LinearLayout.VERTICAL); box.setPadding(dp(30), dp(16), dp(30), dp(30)); box.setClickable(true);
    GradientDrawable g = new GradientDrawable(); g.setColor(navy); g.setCornerRadius(dp(28)); box.setBackground(g);
    choice(box, "Reload", amber, navy, new View.OnClickListener() { public void onClick(View v) { closeMenu(); if (link() == null) setup(); else load(); } });
    choice(box, "Go back", blue, white, new View.OnClickListener() { public void onClick(View v) { closeMenu(); } });
    choice(box, "Close Nova", blue, white, new View.OnClickListener() { public void onClick(View v) { finish(); } });
    /* needs two taps, and the old link is kept until a new one is sent */
    choice(box, "Change the link", blue, white, new View.OnClickListener() { boolean sure; public void onClick(View v) { if (!sure) { sure = true; ((TextView) v).setText("Tap again to change the link"); } else { closeMenu(); setup(); } } });
    back.addView(box, new FrameLayout.LayoutParams(dp(520), -2, Gravity.CENTER)); root.addView(back, new FrameLayout.LayoutParams(-1, -1)); panel = back;
    ui.removeCallbacks(shut); ui.postDelayed(shut, 30000);
  }
}
