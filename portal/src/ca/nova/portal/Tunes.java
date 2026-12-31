package ca.nova.portal;
import android.app.Activity;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.*;
import android.util.TypedValue;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import org.json.*;
/** Apple Music's own website, kept behind the kitchen screen. The Apple Music app can't be used: playing it crashes the Portal's Control Center over and over. */
final class Tunes {
  private static final String HOME = "https://music.apple.com/ca/new", HOST = "music.apple.com";
  private final Activity a; private final FrameLayout root; private String js; private final Handler ui = new Handler(Looper.getMainLooper());
  private WebView w, pop; private View bar; private volatile boolean shown; private boolean loaded; private String waiting; private long waitTill, used; private int bad;
  volatile boolean playing; volatile boolean auth; volatile String song = "", err = "";
  Tunes(Activity a, FrameLayout root, String js) { this.a = a; this.root = root; this.js = js; auth = prefs().getBoolean("tunes", false); fresh(); }
  /** The newest tunes.js from Nathan's own page, so music fixes don't need the cable. The copy inside the app is used until then. */
  private void fresh() { new Thread() { @Override public void run() { try {
    java.net.HttpURLConnection c = (java.net.HttpURLConnection) new java.net.URL(Link.BASE + "portal/assets/tunes.js?t=" + System.currentTimeMillis()).openConnection(); c.setConnectTimeout(8000); c.setReadTimeout(8000); c.setInstanceFollowRedirects(false);
    if (c.getResponseCode() != 200) return; java.io.InputStream in = c.getInputStream(); java.io.ByteArrayOutputStream o = new java.io.ByteArrayOutputStream(); byte[] b = new byte[8192]; int n; while ((n = in.read(b)) > 0 && o.size() < 200000) o.write(b, 0, n); in.close(); final String t = o.toString("UTF-8");
    if (t.contains("window.__nt") && t.trim().endsWith("})();")) ui.post(new Runnable() { public void run() { js = t; } });
  } catch (Exception e) { } } }.start(); }
  private android.content.SharedPreferences prefs() { return a.getSharedPreferences("nova", 0); }
  private int dp(int n) { return Math.round(n * a.getResources().getDisplayMetrics().density); }
  private static boolean apple(String u) { Uri x = Uri.parse(u); String h = x.getHost(); return "about:blank".equals(u) || ("https".equals(x.getScheme()) && h != null && (h.equals("apple.com") || h.endsWith(".apple.com"))); }
  private WebView make(boolean popup) {
    WebView v = new WebView(a); v.setBackgroundColor(popup ? Color.WHITE : Color.BLACK); WebSettings s = v.getSettings(); s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setUseWideViewPort(true); s.setLoadWithOverviewMode(true);
    s.setAllowFileAccess(false); s.setSupportMultipleWindows(true); s.setJavaScriptCanOpenWindowsAutomatically(true); s.setMediaPlaybackRequiresUserGesture(false);
    /* the plain desktop site: the phone one keeps asking to open the app */
    java.util.regex.Matcher m = java.util.regex.Pattern.compile("Chrome/(\\d+)").matcher(s.getUserAgentString()); String c = m.find() ? m.group(1) : "131";
    s.setUserAgentString("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/" + c + ".0.0.0 Safari/537.36");
    CookieManager.getInstance().setAcceptCookie(true); CookieManager.getInstance().setAcceptThirdPartyCookies(v, true);
    v.setWebChromeClient(new WebChromeClient() {
      /* only permission to play protected songs, only for Apple Music */
      @Override public void onPermissionRequest(PermissionRequest q) {
        boolean ok = HOST.equals(q.getOrigin().getHost()) && "https".equals(q.getOrigin().getScheme()) && q.getResources().length == 1 && PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID.equals(q.getResources()[0]);
        MainActivity.note("tunes asked for protected songs: " + ok); if (ok) q.grant(q.getResources()); else q.deny();
      }
      @Override public boolean onCreateWindow(WebView v, boolean d, boolean g, Message r) { closePop(); pop = make(true); root.addView(pop, below()); if (bar != null) bar.bringToFront(); ((WebView.WebViewTransport) r.obj).setWebView(pop); r.sendToTarget(); if (!shown) show(); return true; }
      @Override public void onCloseWindow(WebView v) { if (v == pop) closePop(); }
      @Override public boolean onConsoleMessage(ConsoleMessage m) { return true; }
    });
    v.setWebViewClient(new WebViewClient() {
      @Override public boolean shouldOverrideUrlLoading(WebView v, String u) { return !apple(u); }
      @Override public void onPageFinished(WebView v, String u) { if (v == w && HOST.equals(Uri.parse(u).getHost())) { loaded = true; v.evaluateJavascript(js, null); send(shown ? "show(1)" : "show(0)"); MainActivity.note("tunes page open"); } }
      @Override public void onReceivedError(WebView v, WebResourceRequest q, WebResourceError e) { if (v == w && q.isForMainFrame()) { MainActivity.note("tunes can't load"); err = "I can't reach Apple Music."; end(); } }
      public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { MainActivity.note("tunes stopped by Android"); ui.post(new Runnable() { public void run() { end(); } }); return true; }
    });
    return v;
  }
  private void closePop() { if (pop != null) { root.removeView(pop); pop.destroy(); pop = null; } }
  private void open() { used = System.currentTimeMillis(); if (w != null) return; fresh(); loaded = false; bad = 0; w = make(false); root.addView(w, new FrameLayout.LayoutParams(-1, -1)); tuck(); w.loadUrl(HOME); ui.removeCallbacks(tick); ui.postDelayed(tick, 1000); }
  /** Slid down so only its top two dots of height show along the bottom edge. Android won't start songs on a page that isn't really on the screen, and covered doesn't count. */
  private void tuck() { int h = root.getHeight(); if (h < 1) h = a.getResources().getDisplayMetrics().heightPixels; w.setTranslationY(h - 2); w.setFocusable(false); w.setFocusableInTouchMode(false); w.clearFocus(); }
  /** Load it ahead of time, so the first song starts quickly. */
  void warm() { if (auth) open(); }
  private final Runnable tick = new Runnable() { public void run() {
    if (w == null) return; ui.postDelayed(this, 1000); final WebView v = w; if (!loaded) return;
    v.evaluateJavascript("window.__nt?__nt.state():''", new ValueCallback<String>() { public void onReceiveValue(String r) {
      if (v != w || r == null) return;
      try { Object x = new JSONTokener(r).nextValue(); if (!(x instanceof String) || ((String) x).length() == 0) { if (++bad % 5 == 0) v.evaluateJavascript(js, null); return; }
        JSONObject s = new JSONObject((String) x); if (!s.optBoolean("ready")) return; JSONArray g = s.optJSONArray("log"); for (int i = 0; g != null && i < g.length(); i++) MainActivity.note("tunes: " + g.optString(i)); boolean in = s.optBoolean("auth"); String e = s.optString("err");
        if (!e.equals(err) && e.length() > 0) MainActivity.note("tunes: " + e); err = e;
        if (in != auth) { if (in || ++bad > 20) { auth = in; bad = 0; prefs().edit().putBoolean("tunes", in).apply(); MainActivity.note("tunes signed in: " + in); } } else bad = 0;
        playing = s.optBoolean("playing"); song = playing ? s.optString("song") : "";
        if (playing) used = System.currentTimeMillis();
        if (waiting != null) { if (in) { String q = waiting; waiting = null; send(q); } else if (System.currentTimeMillis() > waitTill) { waiting = null; err = "Sign in to Apple Music first."; } }
      } catch (JSONException e) { }
    } });
    /* an hour without music: let the page go, it's a heavy one */
    if (!shown && !playing && System.currentTimeMillis() - used > 3600000) end();
  } };
  private void send(String code) { if (w != null) w.evaluateJavascript("window.__nt&&(__nt." + code + ",0)", null); }
  void play(String q) { open(); err = ""; String c = "play(" + JSONObject.quote(q) + ")"; if (loaded) send(c); else { waiting = c; waitTill = System.currentTimeMillis() + 40000; } }
  void media(String k) { if (w == null) { if ("play".equals(k)) { err = "Nothing is lined up yet. Ask for a song or an artist."; open(); } return; } if (!"play".equals(k) && !"next".equals(k)) waiting = "next".equals(k) ? waiting : null; send("media(" + JSONObject.quote(k) + ")"); }
  void duck(boolean on) { send("setDuck(" + (on ? 1 : 0) + ")"); }
  boolean shown() { return shown; }
  private static final int STRIP = 72;
  private FrameLayout.LayoutParams below() { FrameLayout.LayoutParams l = new FrameLayout.LayoutParams(-1, -1); l.topMargin = dp(STRIP); return l; }
  void touched() { ui.removeCallbacks(home); if (shown && auth) ui.postDelayed(home, 240000); }
  private final Runnable home = new Runnable() { public void run() { hide(); } };
  void show() {
    open(); if (shown) return; shown = true; send("show(1)"); w.setTranslationY(0); w.bringToFront(); if (pop != null) pop.bringToFront(); w.setFocusable(true); w.setFocusableInTouchMode(true); w.requestFocus();
    TextView b = new TextView(a); b.setText("Back to the kitchen"); b.setTextColor(0xFF17324D); b.setTextSize(TypedValue.COMPLEX_UNIT_DIP, 22); b.setGravity(Gravity.CENTER); b.setPadding(dp(26), dp(10), dp(26), dp(10));
    GradientDrawable g = new GradientDrawable(); g.setColor(0xFFFFC98A); g.setCornerRadius(dp(30)); b.setBackground(g); b.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { hide(); } });
    /* its own strip along the top, the website starts below it: it must never cover Apple's buttons */
    FrameLayout strip = new FrameLayout(a); strip.setBackgroundColor(0xFF17324D); strip.setClickable(true); strip.addView(b, new FrameLayout.LayoutParams(-2, -2, Gravity.CENTER)); root.addView(strip, new FrameLayout.LayoutParams(-1, dp(STRIP), Gravity.TOP)); bar = strip; w.setLayoutParams(below()); touched();
  }
  void hide() {
    ui.removeCallbacks(home); if (!shown) return; shown = false; closePop(); if (bar != null) { root.removeView(bar); bar = null; }
    ((android.view.inputmethod.InputMethodManager) a.getSystemService("input_method")).hideSoftInputFromWindow(root.getWindowToken(), 0);
    if (w != null) { send("show(0)"); w.setLayoutParams(new FrameLayout.LayoutParams(-1, -1)); tuck(); CookieManager.getInstance().flush(); }
  }
  boolean back() { if (!shown) return false; if (pop != null) closePop(); else if (w != null && w.canGoBack()) w.goBack(); else hide(); return true; }
  void end() { hide(); ui.removeCallbacks(tick); waiting = null; playing = false; song = ""; loaded = false; if (w != null) { root.removeView(w); w.destroy(); w = null; } }
}
