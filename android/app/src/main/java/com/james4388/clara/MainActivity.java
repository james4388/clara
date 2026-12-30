package com.james4388.clara;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.bluetooth.BluetoothAdapter;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Color;
import android.graphics.Insets;
import android.media.AudioDeviceCallback;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.util.Base64;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Shows the app's page and carries messages between it and the phone. The messages are listed in
 * docs/shell.md and are the same ones the iPad shell speaks.
 */
public final class MainActivity extends Activity {
    // A secure address that never leaves the phone: every request to it is answered from the app's own files.
    private static final String HOST = "appassets.androidplatform.net", HOME = "https://" + HOST + "/index.html";
    private static final int ASK_MIC = 1, ASK_BLUETOOTH = 2, PICK = 3, SAVE = 4, TURN_ON = 5, PHOTO = 6;
    private static final int BIGGEST_FILE = 30 << 20;

    private final Handler main = new Handler(Looper.getMainLooper());
    private FrameLayout frame;
    private WebView web;
    private MidiPort midi;
    private MicBox mic;
    private PianoPicker picker;
    /** Scanning, in builds that have it. */
    private Extra scan;
    private boolean ready, micPaused;
    private ValueCallback<Uri[]> picking;
    private byte[] saving;
    private Uri photo;
    private final List<JSONObject> waiting = new ArrayList<JSONObject>();
    private final ExecutorService reading = Executors.newSingleThreadExecutor();

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        frame = new FrameLayout(this);
        web = new WebView(this);
        frame.addView(web, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        setContentView(frame);
        getWindow().setDecorFitsSystemWindows(false);
        frame.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                Insets i = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(i.left, i.top, i.right, i.bottom);
                return WindowInsets.CONSUMED;
            }
        });
        look(true);
        fill();

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setBlockNetworkLoads(true); // the page lives on what the app gives it
        s.setTextZoom(100);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        web.setHapticFeedbackEnabled(false);
        web.addJavascriptInterface(new Bridge(), "claraShell");
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Chooser());

        midi = new MidiPort(this, new MidiPort.Out() {
            @Override public void event(int status, int d1, int d2, double ago) {
                send(put(put(message("midi"), "d", new JSONArray().put(status).put(d1).put(d2)), "ago", ago));
            }
            @Override public void sources(List<String> names, int outs) { send(put(put(message("devices"), "inputs", new JSONArray(names)), "outs", outs)); }
        });
        mic = new MicBox(this, new MicBox.Out() {
            @Override public void sound(int rate, String pcm) { send(put(put(message("mic"), "rate", rate), "pcm", pcm)); }
            @Override public void failed(final String why) { main.post(new Runnable() { @Override public void run() { mic.stop(); micState("failed", why); } }); }
        });
        getSystemService(AudioManager.class).registerAudioDeviceCallback(new AudioDeviceCallback() {
            @Override public void onAudioDevicesAdded(AudioDeviceInfo[] d) { if (mic.running()) micState("on", ""); }
            @Override public void onAudioDevicesRemoved(AudioDeviceInfo[] d) { if (mic.running()) micState("on", ""); }
        }, main);

        try { scan = (Extra) Class.forName("com.james4388.clara.scan.ScanBox").getDeclaredConstructor().newInstance(); } catch (ReflectiveOperationException e) { /* built without it */ }
        if (scan != null) scan.start(getApplicationContext(), new Extra.Out() { @Override public void send(JSONObject m) { MainActivity.this.send(m); } });

        web.loadUrl(HOME);
        if (state == null) open(getIntent());
    }

    @Override protected void onNewIntent(Intent intent) { super.onNewIntent(intent); open(intent); }
    @Override protected void onStart() { super.onStart(); web.onResume(); if (micPaused) { micPaused = false; mic.start(); } midi.reconnect(); }
    @Override protected void onStop() { if (mic.running()) { micPaused = true; mic.stop(); } web.onPause(); super.onStop(); }
    @Override protected void onDestroy() { if (picker != null) picker.close(); mic.stop(); midi.close(); if (scan != null) scan.close(); reading.shutdown(); frame.removeAllViews(); web.destroy(); web = null; super.onDestroy(); }
    @Override public void onWindowFocusChanged(boolean has) { super.onWindowFocusChanged(has); if (has) fill(); }
    @SuppressWarnings("deprecation") @Override public void onBackPressed() { if (ready) send(message("back")); else super.onBackPressed(); }

    /** The whole screen for the music. A swipe from the edge brings the bars back for a moment. */
    private void fill() {
        WindowInsetsController c = getWindow().getInsetsController();
        if (c == null) return;
        c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        c.hide(WindowInsets.Type.systemBars());
    }
    private void look(boolean dark) {
        int color = Color.parseColor(dark ? "#1d1722" : "#fbf8f1");
        frame.setBackgroundColor(color);
        web.setBackgroundColor(color);
        WindowInsetsController c = getWindow().getInsetsController();
        int light = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
        if (c != null) c.setSystemBarsAppearance(dark ? 0 : light, light);
    }

    // ---- page to phone

    private final class Bridge {
        /** What this shell does itself. The page makes the sound on Android. */
        @JavascriptInterface public String abilities() { return "midi mic save" + (scan == null ? "" : " " + scan.abilities()); }
        @JavascriptInterface public void post(final String json) {
            main.post(new Runnable() { @Override public void run() { if (web != null) try { take(new JSONObject(json)); } catch (JSONException e) { /* not one of ours */ } } });
        }
    }

    void take(JSONObject m) throws JSONException {
        switch (m.optString("cmd")) {
            case "hello":
                ready = true;
                send(put(put(message("hello"), "version", "0.1"), "device", android.os.Build.MODEL));
                midi.start();
                for (JSONObject w : waiting) send(w);
                waiting.clear();
                break;
            case "bluetooth": bluetooth(); break;
            case "midi.out": {
                JSONArray a = m.getJSONArray("bytes");
                byte[] b = new byte[a.length()];
                for (int i = 0; i < b.length; i++) b[i] = (byte) a.getInt(i);
                midi.send(b);
                break;
            }
            case "mic.start":
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) listen();
                else requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, ASK_MIC);
                break;
            case "mic.stop": micPaused = false; mic.stop(); micState("off", ""); break;
            case "share": save(m.getString("name"), Base64.decode(m.getString("data"), Base64.DEFAULT)); break;
            case "awake":
                if (m.optBoolean("on")) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                break;
            case "look": look(m.optBoolean("dark")); break;
            case "leave": moveTaskToBack(true); break;
            default: if (scan != null) scan.take(m); // a newer page may ask for things this shell does not know
        }
    }

    private void listen() { mic.start(); micState("on", ""); }
    private void micState(String state, String why) { send(put(put(put(message("micState"), "state", state), "headphones", mic.headphones()), "error", why)); }

    private void bluetooth() {
        String[] needs = { Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT };
        for (String p : needs) if (checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) { requestPermissions(needs, ASK_BLUETOOTH); return; }
        BluetoothAdapter adapter = MidiPort.adapter(this);
        if (adapter == null) { Toast.makeText(this, "This device has no Bluetooth.", Toast.LENGTH_LONG).show(); return; }
        if (!adapter.isEnabled()) { startActivityForResult(new Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE), TURN_ON); return; }
        if (picker != null) picker.close();
        picker = new PianoPicker(this, midi, adapter);
    }

    @Override public void onRequestPermissionsResult(int code, String[] names, int[] answers) {
        boolean yes = answers.length > 0;
        for (int a : answers) yes &= a == PackageManager.PERMISSION_GRANTED;
        if (code == ASK_MIC) { if (yes) listen(); else if (answers.length > 0) micState("denied", ""); else micState("off", ""); }
        if (code == ASK_BLUETOOTH && answers.length > 0) {
            if (yes) bluetooth();
            else new AlertDialog.Builder(this).setTitle("Nearby devices").setMessage("Clara needs this permission to find a Bluetooth piano. A cable works without it.")
                .setNegativeButton("Not now", null)
                .setPositiveButton("Open settings", new DialogInterface.OnClickListener() { @Override public void onClick(DialogInterface d, int which) { startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getPackageName(), null))); } }).show();
        }
    }

    // ---- phone to page, from any thread

    private static JSONObject message(String type) { return put(new JSONObject(), "type", type); }
    private static JSONObject put(JSONObject o, String key, Object value) { try { return o.put(key, value); } catch (JSONException e) { throw new IllegalArgumentException(e); } }
    void send(final JSONObject m) {
        main.post(new Runnable() { @Override public void run() { if (web != null && ready) web.evaluateJavascript("window.claraNative&&claraNative(" + m + ")", null); } });
    }

    // ---- files

    /** Song files from another app: opened with Clara, or shared to it. The page is told how many of the same lot are still to come. */
    private void open(Intent intent) {
        // Coming back through the list of recent apps brings the old request along. That one was answered.
        if (intent == null || (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        final List<Uri> files = songs(intent);
        if (files.isEmpty()) return;
        reading.execute(new Runnable() {
            @Override public void run() {
                for (int i = 0; i < files.size(); i++) {
                    final JSONObject m = put(put(message("open"), "name", nameOf(files.get(i))), "left", files.size() - 1 - i);
                    try { put(m, "data", Base64.encodeToString(read(files.get(i)), Base64.NO_WRAP)); } catch (IOException | RuntimeException e) { /* without data the page says that it could not be opened */ }
                    main.post(new Runnable() { @Override public void run() { if (ready) send(m); else waiting.add(m); } });
                }
            }
        });
    }
    @SuppressWarnings("deprecation") private static List<Uri> songs(Intent intent) {
        List<Uri> all = new ArrayList<Uri>();
        try {
            if (Intent.ACTION_VIEW.equals(intent.getAction())) all.add(intent.getData());
            else if (Intent.ACTION_SEND.equals(intent.getAction())) all.add((Uri) intent.getParcelableExtra(Intent.EXTRA_STREAM));
            else if (Intent.ACTION_SEND_MULTIPLE.equals(intent.getAction())) { List<Uri> many = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM); if (many != null) all.addAll(many); }
            for (int i = all.size() - 1; i >= 0; i--) if (all.get(i) == null || !"content".equals(all.get(i).getScheme())) all.remove(i);
        } catch (RuntimeException e) { all.clear(); /* another app may put anything in there */ }
        return all;
    }
    private byte[] read(Uri uri) throws IOException {
        try (InputStream in = getContentResolver().openInputStream(uri)) {
            if (in == null) throw new IOException("nothing there");
            ByteArrayOutputStream all = new ByteArrayOutputStream();
            byte[] b = new byte[16384];
            for (int n; (n = in.read(b)) > 0; ) { all.write(b, 0, n); if (all.size() > BIGGEST_FILE) throw new IOException("too big"); }
            return all.toByteArray();
        }
    }
    private String nameOf(Uri uri) {
        try (Cursor c = getContentResolver().query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst() && c.getString(0) != null) return c.getString(0);
        } catch (RuntimeException e) { /* some apps do not say */ }
        return "Song.mid";
    }

    private void save(String name, byte[] data) {
        saving = data;
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("audio/midi").putExtra(Intent.EXTRA_TITLE, name);
        try { startActivityForResult(i, SAVE); } catch (ActivityNotFoundException e) { saving = null; Toast.makeText(this, "This device has no place to save files.", Toast.LENGTH_LONG).show(); }
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        if (code == PHOTO && picking != null) {
            picking.onReceiveValue(result == RESULT_OK && PhotoSpot.file(this).length() > 0 ? new Uri[] { photo } : null);
            picking = null;
        } else if (code == PICK && picking != null) {
            Uri[] got = null;
            if (result == RESULT_OK && data != null) {
                ClipData many = data.getClipData();
                if (many != null) { got = new Uri[many.getItemCount()]; for (int i = 0; i < got.length; i++) got[i] = many.getItemAt(i).getUri(); }
                else if (data.getData() != null) got = new Uri[] { data.getData() };
            }
            picking.onReceiveValue(got);
            picking = null;
        } else if (code == SAVE) {
            byte[] b = saving;
            saving = null;
            if (result != RESULT_OK || data == null || data.getData() == null || b == null) return;
            String said = "Saved.";
            try (OutputStream out = getContentResolver().openOutputStream(data.getData(), "wt")) { if (out == null) throw new IOException(); out.write(b); } catch (IOException | RuntimeException e) { said = "Saving did not work."; }
            Toast.makeText(this, said, Toast.LENGTH_SHORT).show();
        } else if (code == TURN_ON && result == RESULT_OK) bluetooth();
    }

    // ---- the page itself

    private final class Pages extends WebViewClient {
        @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            String path = r.getUrl().getPath();
            if (HOST.equals(r.getUrl().getHost()) && "/index.html".equals(path)) try { return new WebResourceResponse("text/html", "utf-8", getAssets().open("clara.html")); } catch (IOException e) { /* answered below */ }
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not here", Collections.<String, String>emptyMap(), new ByteArrayInputStream(new byte[0]));
        }
        @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            if (HOME.equals(r.getUrl().toString())) return false;
            // A link in the credits opens in the browser.
            if (r.hasGesture() && "https".equals(r.getUrl().getScheme())) try { startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl())); } catch (ActivityNotFoundException e) { /* no browser */ }
            return true;
        }
        /** Android may take the page's memory back while the app is away. Starting over beats a blank screen. */
        @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { ready = false; recreate(); return true; }
    }
    private final class Chooser extends WebChromeClient {
        @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> answer, FileChooserParams p) {
            if (picking != null) picking.onReceiveValue(null);
            picking = answer;
            boolean picture = p.getAcceptTypes().length > 0 && p.getAcceptTypes()[0].startsWith("image/");
            if (picture && p.isCaptureEnabled()) {
                PhotoSpot.file(MainActivity.this).delete();
                photo = PhotoSpot.uri(MainActivity.this);
                Intent take = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, photo).addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                take.setClipData(ClipData.newRawUri("", photo));
                try { startActivityForResult(take, PHOTO); return true; } catch (ActivityNotFoundException e) { /* no camera app: choose a picture instead */ }
            }
            // Many apps give MIDI files no proper type, so everything is shown and the page checks what it gets.
            Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(picture ? "image/*" : "*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
            try { startActivityForResult(i, PICK); } catch (ActivityNotFoundException e) { picking = null; return false; }
            return true;
        }
    }
}
