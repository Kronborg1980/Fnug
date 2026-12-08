package dk.kronborg.fnug;

import android.Manifest;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/** Opkald og SMS til Fnug (kun læsning). */
@CapacitorPlugin(name = "PhoneBridge", permissions = {
    @Permission(alias = "phone", strings = { Manifest.permission.READ_CALL_LOG, Manifest.permission.READ_SMS, Manifest.permission.READ_CONTACTS })
})
public class PhoneBridge extends Plugin {
    private JSObject state() {
        JSObject r = new JSObject();
        r.put("calls", PhoneData.has(getContext(), Manifest.permission.READ_CALL_LOG));
        r.put("sms", PhoneData.has(getContext(), Manifest.permission.READ_SMS));
        r.put("contacts", PhoneData.has(getContext(), Manifest.permission.READ_CONTACTS));
        return r;
    }

    @PluginMethod
    public void status(PluginCall call) { call.resolve(state()); }

    @PluginMethod
    public void request(PluginCall call) {
        if (getPermissionState("phone") == PermissionState.GRANTED) { call.resolve(state()); return; }
        requestPermissionForAlias("phone", call, "permCb");
    }

    @PermissionCallback
    private void permCb(PluginCall call) {
        JSObject r = state();
        // Afvist uden dialog = Androids "begrænsede indstillinger" (sideloadet app) eller "spørg ikke igen"
        r.put("blocked", !r.getBool("calls") && !r.getBool("sms"));
        call.resolve(r);
    }

    @PluginMethod
    public void snapshot(PluginCall call) {
        try { call.resolve(JSObject.fromJSONObject(PhoneData.snapshot(getContext()))); }
        catch (Exception e) { call.reject(e.getMessage()); }
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName())).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        call.resolve();
    }
}
