package life.tv;

import android.app.Activity;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.drawable.Drawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.util.Base64;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;
import java.io.ByteArrayOutputStream;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/** The dashboard's television page, full screen, with the other apps on the stick one press away. The page itself is src/tv. */
public class Main extends Activity {
  private static final String PAGE = "https://hush3649.github.io/life-dashboard/tv";
  private static boolean listening;
  private final Handler later = new Handler();
  private FrameLayout room;
  private WebView web;
  private TextView note;
  private boolean failed;
  private volatile String apps = "[]";
  private final Runnable load = new Runnable() { @Override public void run() { failed = false; web.loadUrl(PAGE); } };

  /** What the page can ask for: which apps there are, to open one, and whether to open this one at start-up. */
  private class Box {
    @JavascriptInterface public String apps() { return apps; }
    @JavascriptInterface public void open(final String id) { later.post(new Runnable() { @Override public void run() { launch(id); } }); }
    @JavascriptInterface public String info() {
      int version = 0;
      try { version = getPackageManager().getPackageInfo(getPackageName(), 0).versionCode; } catch (PackageManager.NameNotFoundException e) { /* cannot be: it is this app */ }
      return "{\"version\":" + version + ",\"sdk\":" + Build.VERSION.SDK_INT + ",\"auto\":" + Wake.on(Main.this) + "}";
    }
    @JavascriptInterface public void autostart(boolean on) { Wake.saved(Main.this).edit().putBoolean("auto", on).commit(); }
  }

  @Override protected void onCreate(Bundle saved) {
    super.onCreate(saved);
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    room = new FrameLayout(this);
    room.setBackgroundColor(Color.rgb(10, 13, 24));
    setContentView(room);
    // Waking up is only told to an app that is already running. Starting up comes through the manifest.
    if (!listening) { getApplicationContext().registerReceiver(new Wake(), new IntentFilter(Intent.ACTION_SCREEN_ON)); listening = true; }
    start();
  }

  private void start() {
    room.removeAllViews();
    web = new WebView(this);
    web.setBackgroundColor(Color.rgb(10, 13, 24));
    web.getSettings().setJavaScriptEnabled(true);
    web.getSettings().setDomStorageEnabled(true);
    web.getSettings().setAllowFileAccess(false);
    web.getSettings().setAllowContentAccess(false);
    web.addJavascriptInterface(new Box(), "LifeBox");
    web.setWebViewClient(new WebViewClient() {
      // Nothing but the page itself is ever opened in here.
      @Override public boolean shouldOverrideUrlLoading(WebView v, String url) {
        Uri u = Uri.parse(url), own = Uri.parse(PAGE);
        return !("https".equals(u.getScheme()) && own.getHost().equals(u.getHost()) && own.getPath().equals(u.getPath()));
      }
      @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) { if (r.isForMainFrame()) again(); }
      @Override public void onReceivedError(WebView v, int code, String text, String url) { if (PAGE.equals(url)) again(); } // before Android 6
      @Override public void onPageFinished(WebView v, String url) { if (!failed) { note.setVisibility(View.GONE); web.setVisibility(View.VISIBLE); web.requestFocus(); } }
      /** The page ran out of memory: start it afresh instead of closing. */
      public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
        v.destroy();
        later.removeCallbacks(load);
        start();
        return true;
      }
    });
    note = new TextView(this);
    note.setTextColor(Color.WHITE);
    note.setTextSize(22);
    note.setGravity(Gravity.CENTER);
    note.setText("Opening your dashboard");
    room.addView(web);
    room.addView(note);
    load.run();
  }

  private void again() {
    failed = true;
    web.setVisibility(View.INVISIBLE);
    note.setText("No connection. Trying again shortly.");
    note.setVisibility(View.VISIBLE);
    later.removeCallbacks(load);
    later.postDelayed(load, 15000);
  }

  @Override protected void onResume() { super.onResume(); web.onResume(); readApps(); }
  @Override protected void onPause() { web.onPause(); super.onPause(); }
  @Override protected void onDestroy() { later.removeCallbacksAndMessages(null); web.destroy(); super.onDestroy(); }

  /** The round OK button counts as Enter, so that it presses what is highlighted. */
  @Override public boolean dispatchKeyEvent(KeyEvent e) {
    if (e.getKeyCode() != KeyEvent.KEYCODE_DPAD_CENTER) return super.dispatchKeyEvent(e);
    return super.dispatchKeyEvent(new KeyEvent(e.getDownTime(), e.getEventTime(), e.getAction(), KeyEvent.KEYCODE_ENTER, e.getRepeatCount()));
  }

  /** Back first closes what is open on the page, and otherwise leaves. */
  @Override public void onBackPressed() {
    web.evaluateJavascript("!!(window.lifeBack&&window.lifeBack())", new ValueCallback<String>() {
      @Override public void onReceiveValue(String closed) { if (!"true".equals(closed)) moveTaskToBack(true); }
    });
  }

  private void launch(String id) {
    PackageManager pm = getPackageManager();
    Intent i = pm.getLeanbackLaunchIntentForPackage(id);
    if (i == null) i = pm.getLaunchIntentForPackage(id);
    if (i != null) try { startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (RuntimeException e) { /* it was removed a moment ago */ }
  }

  /** Reads the list again each time this comes to the front, off the main thread because the pictures take a while. */
  private void readApps() {
    new Thread() { @Override public void run() {
      final PackageManager pm = getPackageManager();
      JSONArray list = new JSONArray();
      Set<String> seen = new HashSet<String>();
      seen.add(getPackageName());
      for (String category : new String[] { Intent.CATEGORY_LEANBACK_LAUNCHER, Intent.CATEGORY_LAUNCHER })
        for (ResolveInfo r : pm.queryIntentActivities(new Intent(Intent.ACTION_MAIN).addCategory(category), 0)) {
          if (!seen.add(r.activityInfo.packageName)) continue;
          try {
            Drawable banner = r.activityInfo.loadBanner(pm);
            list.put(new JSONObject().put("id", r.activityInfo.packageName).put("name", r.loadLabel(pm).toString()).put("wide", banner != null)
              .put("picture", banner != null ? draw(banner, 320, 180) : draw(r.loadIcon(pm), 96, 96)));
          } catch (Exception | OutOfMemoryError e) { /* leave out one that cannot be read */ }
        }
      apps = list.toString();
      later.post(new Runnable() { @Override public void run() { web.evaluateJavascript("window.lifeApps&&window.lifeApps()", null); } });
    } }.start();
  }

  private static String draw(Drawable d, int w, int h) {
    Bitmap b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
    d.setBounds(0, 0, w, h);
    d.draw(new Canvas(b));
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    b.compress(Bitmap.CompressFormat.PNG, 100, out);
    b.recycle();
    return "data:image/png;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
  }
}
