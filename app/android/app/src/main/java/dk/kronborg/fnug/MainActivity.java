package dk.kronborg.fnug;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;
import java.util.ArrayList;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(WidgetBridge.class);
        registerPlugin(HealthBridge.class);
        registerPlugin(PhoneBridge.class);
        registerPlugin(StoreFence.class);
        registerPlugin(HomeFence.class);
        registerPlugin(TvRemote.class);
        registerPlugin(Speech.class);
        registerPlugin(WizLan.class);
        super.onCreate(savedInstanceState);
        // Placering (vejr i widgetten) og notifikationer
        ArrayList<String> ask = new ArrayList<>();
        if (Build.VERSION.SDK_INT >= 23 && checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            ask.add(Manifest.permission.ACCESS_COARSE_LOCATION);
            ask.add(Manifest.permission.ACCESS_FINE_LOCATION);
        }
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            ask.add(Manifest.permission.POST_NOTIFICATIONS);
        }
        if (!ask.isEmpty()) requestPermissions(ask.toArray(new String[0]), 42);
        FnugWorker.schedule(this);
        HomeBox.start(this); // kun hvis telefonen er gjort til hjemme-boks
        openHash(getIntent(), 2500);
        // Tilbage-swipe: gå et skridt tilbage i Fnug; luk først appen når der ikke er mere at gå tilbage til
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                android.webkit.WebView wv = getBridge() != null ? getBridge().getWebView() : null;
                if (wv != null && wv.canGoBack()) { wv.goBack(); return; }
                setEnabled(false);
                getOnBackPressedDispatcher().onBackPressed();
                setEnabled(true);
            }
        });
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        openHash(intent, 300);
    }

    /** Åbner den rigtige del af Fnug, når man trykker på en notifikation (fx "Svar"). */
    private void openHash(Intent intent, long delay) {
        if (intent == null) return;
        String hash = intent.getStringExtra("hash");
        String act = intent.getAction();
        if ((hash == null || hash.isEmpty()) && (Intent.ACTION_ASSIST.equals(act) || "android.intent.action.VOICE_COMMAND".equals(act))) {
            hash = "#lyt"; // åbnet som assistent → lyt med det samme
            intent.setAction(Intent.ACTION_MAIN);
        }
        if (hash == null || hash.isEmpty()) return;
        intent.removeExtra("hash");
        final String go = hash;
        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            try {
                getBridge().getWebView().evaluateJavascript("location.hash=" + JSONObject.quote(go) + ";", null);
            } catch (Exception ignored) { }
        }, delay);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        FnugWidget.refresh(this, null);
    }

    @Override
    public void onPause() {
        super.onPause();
        FnugWidget.refresh(this, null);
    }
}
