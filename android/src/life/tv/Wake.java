package life.tv;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

/** Opens the dashboard when the stick has started, or wakes from sleep while this app is still in memory.
 *  From Android 10 on (Fire OS 8), Android does not let an app open itself like this, and nothing happens. */
public class Wake extends BroadcastReceiver {
  static SharedPreferences saved(Context c) { return c.getSharedPreferences("life", Context.MODE_PRIVATE); }
  static boolean on(Context c) { return saved(c).getBoolean("auto", true); }
  @Override public void onReceive(Context c, Intent i) {
    if (on(c)) try { c.startActivity(new Intent(c, Main.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (RuntimeException e) { /* not allowed here */ }
  }
}
