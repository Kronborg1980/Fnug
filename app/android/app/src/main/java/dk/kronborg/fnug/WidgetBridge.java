package dk.kronborg.fnug;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.SharedPreferences;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Bro fra web-appen til widgetten: gemmer worker-adresse, app-kode og position. */
@CapacitorPlugin(name = "WidgetBridge")
public class WidgetBridge extends Plugin {

    @PluginMethod
    public void setConfig(PluginCall call) {
        SharedPreferences.Editor e = getContext().getSharedPreferences(FnugWidget.PREFS, 0).edit();
        if (call.hasOption("url")) e.putString("url", call.getString("url", ""));
        if (call.hasOption("token")) e.putString("token", call.getString("token", ""));
        if (call.hasOption("lat")) e.putString("lat", String.valueOf(call.getDouble("lat")));
        if (call.hasOption("lon")) e.putString("lon", String.valueOf(call.getDouble("lon")));
        e.apply();
        FnugWidget.refresh(getContext(), null);
        call.resolve();
    }

    @PluginMethod
    public void pinWidget(PluginCall call) {
        AppWidgetManager m = AppWidgetManager.getInstance(getContext());
        JSObject res = new JSObject();
        boolean ok = false;
        if (Build.VERSION.SDK_INT >= 26 && m.isRequestPinAppWidgetSupported()) {
            ok = m.requestPinAppWidget(new ComponentName(getContext(), FnugWidget.class), null, null);
        }
        res.put("ok", ok);
        call.resolve(res);
    }

    @PluginMethod
    public void getVersion(PluginCall call) {
        JSObject res = new JSObject();
        try {
            android.content.pm.PackageInfo pi = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            res.put("code", Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : pi.versionCode);
            res.put("name", pi.versionName);
        } catch (Exception e) { res.put("code", 0); }
        call.resolve(res);
    }

    @PluginMethod
    public void hasWidget(PluginCall call) {
        int[] ids = AppWidgetManager.getInstance(getContext()).getAppWidgetIds(new ComponentName(getContext(), FnugWidget.class));
        JSObject res = new JSObject();
        res.put("count", ids.length);
        call.resolve(res);
    }
}
