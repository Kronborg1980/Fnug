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
import com.getcapacitor.annotation.ActivityCallback;
import android.content.Intent;
import android.provider.AlarmClock;
import android.speech.RecognizerIntent;
import androidx.activity.result.ActivityResult;
import java.util.ArrayList;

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
        // Vejr: "auto" (telefonens placering) eller "city" (fast by)
        if (call.hasOption("wxMode")) {
            e.putString("wxMode", "city".equals(call.getString("wxMode")) ? "city" : "auto");
            if (call.hasOption("cityLat")) e.putString("cityLat", String.valueOf(call.getDouble("cityLat")));
            if (call.hasOption("cityLon")) e.putString("cityLon", String.valueOf(call.getDouble("cityLon")));
            if (call.hasOption("cityName")) e.putString("cityName", call.getString("cityName", ""));
            e.putLong("wxAt", 0); // hent vejret igen med det samme
        }
        e.apply();
        SharedPreferences sp = getContext().getSharedPreferences(FnugWidget.PREFS, 0);
        String u = sp.getString("url", ""), tk = sp.getString("token", "");
        if (!u.isEmpty() && !tk.isEmpty()) WatchBridge.cfg(getContext(), u, tk); // uret får forbindelsen, hver gang appen åbnes
        FnugWidget.refresh(getContext(), null);
        FnugWorker.schedule(getContext());
        call.resolve();
    }

    /** Slår Android-notifikationer til og viser en test. */
    @PluginMethod
    public void enableNotifications(PluginCall call) {
        JSObject res = new JSObject();
        if (Build.VERSION.SDK_INT >= 33 && getContext().checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            if (getActivity() != null) getActivity().requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, 43);
            res.put("ok", false);
            res.put("asked", true);
            call.resolve(res);
            return;
        }
        FnugWorker.schedule(getContext());
        try {
            org.json.JSONObject m = new org.json.JSONObject();
            m.put("title", "Hej fra Fnug 🐹");
            m.put("body", "Notifikationer virker! Jeg kigger efter nyt hvert kvarter.");
            m.put("tag", "test");
            FnugWorker.show(getContext(), m);
        } catch (Exception ignored) { }
        res.put("ok", true);
        call.resolve(res);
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
    public void getWeatherConfig(PluginCall call) {
        SharedPreferences p = getContext().getSharedPreferences(FnugWidget.PREFS, 0);
        JSObject r = new JSObject();
        r.put("wxMode", p.getString("wxMode", "auto"));
        r.put("cityName", p.getString("cityName", ""));
        r.put("hasWeather", p.getString("wx", null) != null);
        call.resolve(r);
    }

    @PluginMethod
    public void hasWidget(PluginCall call) {
        int[] ids = AppWidgetManager.getInstance(getContext()).getAppWidgetIds(new ComponentName(getContext(), FnugWidget.class));
        JSObject res = new JSObject();
        res.put("count", ids.length);
        call.resolve(res);
    }

    /** Sæt en alarm i telefonens ur-app (uden at åbne den). days: 1=søn … 7=lør (Calendar-konstanter). */
    @PluginMethod
    public void setAlarm(PluginCall call) {
        Integer hour = call.getInt("hour"), minute = call.getInt("minute", 0);
        JSObject res = new JSObject();
        if (hour == null || hour < 0 || hour > 23 || minute < 0 || minute > 59) { call.reject("Ugyldigt tidspunkt"); return; }
        Intent i = new Intent(AlarmClock.ACTION_SET_ALARM)
            .putExtra(AlarmClock.EXTRA_HOUR, hour)
            .putExtra(AlarmClock.EXTRA_MINUTES, minute)
            .putExtra(AlarmClock.EXTRA_MESSAGE, call.getString("label", "Fnug 🐹"))
            .putExtra(AlarmClock.EXTRA_SKIP_UI, true)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            com.getcapacitor.JSArray d = call.getArray("days");
            if (d != null && d.length() > 0) {
                ArrayList<Integer> days = new ArrayList<>();
                for (int k = 0; k < d.length(); k++) days.add(d.getInt(k));
                i.putExtra(AlarmClock.EXTRA_DAYS, days);
            }
        } catch (Exception ignored) { }
        try { getContext().startActivity(i); }
        catch (Exception e) { call.reject("Telefonens ur-app kunne ikke sætte alarmen: " + e.getMessage()); return; }
        // Tjek efter lidt tid om ur-appen faktisk har sat den – nogle ur-apps ignorerer "stille" alarmer.
        final int h = hour, m = minute;
        new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(() -> {
            boolean ok = nextAlarmIs(h, m);
            if (!ok) {
                // Åbn ur-appen med alarmen udfyldt, så Lasse kan trykke Gem
                try { getContext().startActivity(new Intent(i).putExtra(AlarmClock.EXTRA_SKIP_UI, false)); } catch (Exception ignored) { }
            }
            res.put("ok", true);
            res.put("verified", ok);
            res.put("opened", !ok);
            call.resolve(res);
        }, 1800);
    }

    /** Er telefonens næste alarm på dette klokkeslæt (inden for 24 timer)? */
    private boolean nextAlarmIs(int hour, int minute) {
        try {
            android.app.AlarmManager am = (android.app.AlarmManager) getContext().getSystemService(android.content.Context.ALARM_SERVICE);
            android.app.AlarmManager.AlarmClockInfo next = am != null ? am.getNextAlarmClock() : null;
            if (next == null) return false;
            java.util.Calendar c = java.util.Calendar.getInstance();
            c.setTimeInMillis(next.getTriggerTime());
            return c.get(java.util.Calendar.HOUR_OF_DAY) == hour && c.get(java.util.Calendar.MINUTE) == minute;
        } catch (Exception e) { return false; }
    }

    /** Find placering mens appen er åben (så widgetten har en, selv hvis den ikke må spørge i baggrunden). */
    @PluginMethod
    public void saveLocation(PluginCall call) {
        new Thread(() -> {
            SharedPreferences p = getContext().getSharedPreferences(FnugWidget.PREFS, 0);
            double[] loc = FnugWidget.location(getContext(), p);
            JSObject r = new JSObject();
            r.put("ok", loc != null);
            if (loc != null) { r.put("lat", loc[0]); r.put("lon", loc[1]); }
            FnugWidget.refresh(getContext(), null);
            call.resolve(r);
        }).start();
    }

    /** Start en nedtælling (timer) i ur-appen. */
    @PluginMethod
    public void setTimer(PluginCall call) {
        int sec = call.getInt("seconds", 0);
        if (sec < 1 || sec > 86400) { call.reject("Ugyldig varighed"); return; }
        Intent i = new Intent(AlarmClock.ACTION_SET_TIMER)
            .putExtra(AlarmClock.EXTRA_LENGTH, sec)
            .putExtra(AlarmClock.EXTRA_MESSAGE, call.getString("label", "Fnug 🐹"))
            .putExtra(AlarmClock.EXTRA_SKIP_UI, true)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try { getContext().startActivity(i); JSObject r = new JSObject(); r.put("ok", true); call.resolve(r); }
        catch (Exception e) { call.reject("Kunne ikke starte timeren: " + e.getMessage()); }
    }

    /** Åbn ur-appens liste over alarmer (fx for at slette en). */
    @PluginMethod
    public void showAlarms(PluginCall call) {
        try { getContext().startActivity(new Intent(AlarmClock.ACTION_SHOW_ALARMS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); call.resolve(); }
        catch (Exception e) { call.reject(e.getMessage()); }
    }

    /** Telefonens egen talegenkendelse (dansk) – virker også hvor WebView ikke kan. */
    // Åbn en af Lasses andre apps (Gmail, Samsung Health, Growatt, telefon) – kun en fast liste
    @PluginMethod
    public void openPackage(PluginCall call) {
        String pkg = call.getString("pkg", "");
        JSObject r = new JSObject();
        try {
            android.content.Intent i;
            if ("dialer".equals(pkg)) i = new android.content.Intent(android.content.Intent.ACTION_DIAL);
            else if ("calllog".equals(pkg)) i = new android.content.Intent(android.content.Intent.ACTION_VIEW, android.provider.CallLog.Calls.CONTENT_URI);
            else {
                if (!java.util.Arrays.asList("com.google.android.gm", "com.sec.android.app.shealth", "com.growatt.shinephone", "com.teslamotors.tesla", "com.google.android.apps.healthdata", "com.google.android.calendar", "com.samsung.android.calendar", "com.oceanwing.battery.cam", "com.lumiunited.aqarahome.play").contains(pkg)) { call.reject("Ikke tilladt"); return; }
                i = getContext().getPackageManager().getLaunchIntentForPackage(pkg);
            }
            if (i == null) { r.put("ok", false); call.resolve(r); return; }
            getContext().startActivity(i.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK));
            r.put("ok", true);
        } catch (Exception e) { r.put("ok", false); }
        call.resolve(r);
    }

    // Åbn NeuroMatrix direkte i en runde (neuromatrix://quick)
    @PluginMethod
    public void openApp(PluginCall call) {
        String uri = call.getString("uri", "");
        if (!uri.startsWith("neuromatrix://")) { call.reject("Ikke tilladt"); return; }
        android.content.Intent v = new android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(uri))
            .setPackage("dk.kronborg.neuromatrix").addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
        JSObject r = new JSObject();
        if (v.resolveActivity(getContext().getPackageManager()) == null) { r.put("ok", false); call.resolve(r); return; }
        getContext().startActivity(v);
        r.put("ok", true); call.resolve(r);
    }

    @PluginMethod
    public void recognize(PluginCall call) {
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "da-DK")
            .putExtra(RecognizerIntent.EXTRA_PROMPT, call.getString("prompt", "Sig noget til Fnug 🐹"));
        try { startActivityForResult(call, i, "speechResult"); }
        catch (Exception e) { call.reject("Talegenkendelse findes ikke på telefonen"); }
    }

    @ActivityCallback
    private void speechResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject res = new JSObject();
        String text = "";
        if (result.getResultCode() == android.app.Activity.RESULT_OK && result.getData() != null) {
            ArrayList<String> m = result.getData().getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
            if (m != null && !m.isEmpty()) text = m.get(0);
        }
        res.put("text", text);
        call.resolve(res);
    }

    // 📷 Kamera-vagt
    @PluginMethod
    public void camStatus(PluginCall call) {
        JSObject r = new JSObject();
        android.content.SharedPreferences p = getContext().getSharedPreferences(CamWatch.PREFS, 0);
        r.put("key", CamWatch.key(getContext()));
        r.put("lastAny", p.getLong("lastAny", 0));
        r.put("enabled", p.getLong("lastAny", 0) > 0);
        r.put("mode", p.getString("mode", "always"));
        call.resolve(r);
    }
    @PluginMethod
    public void camMode(PluginCall call) {
        String m = call.getString("mode", "always");
        if (!"off".equals(m) && !"night".equals(m)) m = "always";
        getContext().getSharedPreferences(CamWatch.PREFS, 0).edit().putString("mode", m).apply();
        call.resolve();
    }
    @PluginMethod
    public void camTest(PluginCall call) {
        CamWatch.show(getContext(), "Eufy", "Test-kamera", "Bevægelse registreret (test)", null);
        call.resolve();
    }

    // ✍️ Åbn Messenger/WhatsApp/Beskeder med teksten klar – Lasse vælger chatten og trykker send selv
    // Åbner en opdatering i telefonens browser, så Android selv henter og installerer APK'en.
    // Kun Fnugs egne GitHub-udgivelser – alt andet afvises.
    @PluginMethod
    public void openUrl(PluginCall call) {
        String url = call.getString("url", "");
        if (!url.startsWith("https://github.com/Kronborg1980/Fnug/releases/")) { call.reject("Ukendt adresse"); return; }
        try {
            Intent i = new Intent(Intent.ACTION_VIEW, android.net.Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (Exception e) { call.reject("Kunne ikke åbne browseren"); }
    }

    // 🔓 Bekræft at det er Lasse (fingeraftryk, ansigt eller telefonens kode), før hoveddøren låses op.
    // Svarer {ok:true} kun ved godkendt bekræftelse. Ingen skærmlås på telefonen → {ok:false, reason:"nolock"}.
    @PluginMethod
    public void confirmUser(PluginCall call) {
        final String title = call.getString("title", "Bekræft at det er dig");
        final String sub = call.getString("subtitle", "");
        android.app.KeyguardManager km = (android.app.KeyguardManager) getContext().getSystemService(android.content.Context.KEYGUARD_SERVICE);
        if (km == null || !km.isDeviceSecure()) { JSObject r = new JSObject(); r.put("ok", false); r.put("reason", "nolock"); call.resolve(r); return; }
        if (Build.VERSION.SDK_INT >= 30) {
            getActivity().runOnUiThread(() -> {
                try {
                    android.hardware.biometrics.BiometricPrompt.Builder b = new android.hardware.biometrics.BiometricPrompt.Builder(getActivity())
                        .setTitle(title)
                        .setAllowedAuthenticators(android.hardware.biometrics.BiometricManager.Authenticators.BIOMETRIC_STRONG
                            | android.hardware.biometrics.BiometricManager.Authenticators.DEVICE_CREDENTIAL);
                    if (!sub.isEmpty()) b.setSubtitle(sub);
                    b.build().authenticate(new android.os.CancellationSignal(), getActivity().getMainExecutor(),
                        new android.hardware.biometrics.BiometricPrompt.AuthenticationCallback() {
                            @Override
                            public void onAuthenticationSucceeded(android.hardware.biometrics.BiometricPrompt.AuthenticationResult result) {
                                JSObject r = new JSObject(); r.put("ok", true); call.resolve(r);
                            }
                            @Override
                            public void onAuthenticationError(int code, CharSequence msg) {
                                JSObject r = new JSObject(); r.put("ok", false); r.put("reason", "cancel"); call.resolve(r);
                            }
                        });
                } catch (Exception e) { JSObject r = new JSObject(); r.put("ok", false); r.put("reason", "error"); call.resolve(r); }
            });
            return;
        }
        Intent i = km.createConfirmDeviceCredentialIntent(title, sub);
        if (i == null) { JSObject r = new JSObject(); r.put("ok", false); r.put("reason", "nolock"); call.resolve(r); return; }
        startActivityForResult(call, i, "confirmUserResult");
    }

    @ActivityCallback
    private void confirmUserResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject r = new JSObject();
        boolean ok = result.getResultCode() == android.app.Activity.RESULT_OK;
        r.put("ok", ok);
        if (!ok) r.put("reason", "cancel");
        call.resolve(r);
    }

    @PluginMethod
    public void shareText(PluginCall call) {
        String text = call.getString("text", "");
        String pkg = call.getString("pkg", "");
        if (!pkg.isEmpty() && !java.util.Arrays.asList("com.facebook.orca", "com.whatsapp").contains(pkg)) { call.reject("Ikke tilladt"); return; }
        Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        JSObject r = new JSObject();
        if (!pkg.isEmpty()) {
            i.setPackage(pkg);
            if (i.resolveActivity(getContext().getPackageManager()) == null) { r.put("ok", false); call.resolve(r); return; }
            getContext().startActivity(i);
        } else {
            getContext().startActivity(Intent.createChooser(i, "Send med").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        }
        r.put("ok", true);
        call.resolve(r);
    }
}
