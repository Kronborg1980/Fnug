package dk.kronborg.fnug;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;

/**
 * 🎤 Talegenkendelse UDEN Googles store pop-up. Fnug viser selv en lille "lytter"-bjælke.
 * Sender løbende tekst ("partial") til appen og giver den endelige tekst til sidst.
 */
@CapacitorPlugin(name = "Speech")
public class Speech extends Plugin {
    private SpeechRecognizer sr;
    private PluginCall pending;
    private final Handler main = new Handler(Looper.getMainLooper());

    @PluginMethod
    public void available(PluginCall call) {
        JSObject r = new JSObject();
        r.put("ok", SpeechRecognizer.isRecognitionAvailable(getContext()));
        r.put("mic", getContext().checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED);
        call.resolve(r);
    }

    @PluginMethod
    public void listen(PluginCall call) {
        if (getContext().checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            if (getActivity() != null) getActivity().requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 44);
            call.reject("perm");
            return;
        }
        if (!SpeechRecognizer.isRecognitionAvailable(getContext())) { call.reject("none"); return; }
        main.post(() -> {
            finish("", false);
            pending = call;
            call.setKeepAlive(true);
            if (sr == null) {
                sr = SpeechRecognizer.createSpeechRecognizer(getContext());
                sr.setRecognitionListener(new Listener());
            }
            Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "da-DK")
                .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                .putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1500L);
            try { sr.startListening(i); } catch (Exception e) { finish("", true); }
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        main.post(() -> { if (sr != null) try { sr.stopListening(); } catch (Exception ignored) { } });
        call.resolve();
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        main.post(() -> { if (sr != null) try { sr.cancel(); } catch (Exception ignored) { } finish("", false); });
        call.resolve();
    }

    private void finish(String text, boolean error) {
        PluginCall c = pending;
        pending = null;
        if (c == null) return;
        JSObject r = new JSObject();
        r.put("text", text == null ? "" : text);
        r.put("error", error);
        c.resolve(r);
        c.setKeepAlive(false);
        getBridge().releaseCall(c);
    }

    @Override
    protected void handleOnDestroy() {
        main.post(() -> { if (sr != null) { sr.destroy(); sr = null; } });
    }

    private class Listener implements RecognitionListener {
        @Override public void onReadyForSpeech(Bundle b) { JSObject e = new JSObject(); e.put("state", "ready"); notifyListeners("speech", e); }
        @Override public void onBeginningOfSpeech() { }
        @Override public void onRmsChanged(float db) {
            JSObject e = new JSObject(); e.put("level", Math.max(0, Math.min(1, (db + 2) / 12f))); notifyListeners("speech", e);
        }
        @Override public void onBufferReceived(byte[] b) { }
        @Override public void onEndOfSpeech() { JSObject e = new JSObject(); e.put("state", "thinking"); notifyListeners("speech", e); }
        @Override public void onError(int code) { finish("", code != SpeechRecognizer.ERROR_NO_MATCH && code != SpeechRecognizer.ERROR_SPEECH_TIMEOUT); }
        @Override public void onResults(Bundle b) {
            ArrayList<String> r = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
            finish(r != null && !r.isEmpty() ? r.get(0) : "", false);
        }
        @Override public void onPartialResults(Bundle b) {
            ArrayList<String> r = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
            if (r != null && !r.isEmpty() && !r.get(0).isEmpty()) { JSObject e = new JSObject(); e.put("partial", r.get(0)); notifyListeners("speech", e); }
        }
        @Override public void onEvent(int t, Bundle b) { }
    }
}
