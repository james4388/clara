package com.james4388.clara.scan;

import ai.onnxruntime.OrtException;
import android.content.Context;
import android.util.Base64;
import com.james4388.clara.Extra;
import java.io.File;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Scanning on Android: keeps the sheet reader's files and runs them for the page. The app finds this class by its name. */
public final class ScanBox implements Extra {
    private File dir;
    private Out out;
    private SheetReader reader;
    private volatile Fetch fetch;
    /** Counts up whenever the page gives up, so that late answers are not sent. */
    private volatile int turn;
    private final ExecutorService work = Executors.newSingleThreadExecutor();

    @Override public void start(Context context, Out out) {
        dir = new File(context.getNoBackupFilesDir(), "scan");
        this.out = out;
        reader = new SheetReader(dir, Math.max(2, Math.min(4, Runtime.getRuntime().availableProcessors() / 2)));
    }
    @Override public String abilities() { return "scan"; }

    @Override public boolean take(final JSONObject m) throws JSONException {
        switch (m.optString("cmd")) {
            case "scan.state": send(new JSONObject().put("type", "scan").put("ready", Fetch.complete(dir))); return true;
            case "scan.get": {
                if (fetch != null) fetch.stop();
                final Fetch f = fetch = new Fetch(dir, m.getJSONArray("files"));
                new Thread(new Runnable() { @Override public void run() {
                    f.run(new Fetch.Out() {
                        @Override public void got(long bytes) { tell("got", bytes); }
                        @Override public void done() { tell("done", true); }
                        @Override public void failed(String why) { tell("error", why); }
                        private void tell(String key, Object v) { try { send(new JSONObject().put("type", "scanGet").put(key, v)); } catch (JSONException e) { throw new IllegalStateException(e); } }
                    });
                } }, "reader files").start();
                return true;
            }
            case "scan.stop": if (fetch != null) fetch.stop(); fetch = null; return true;
            case "scan.drop": work.execute(new Runnable() { @Override public void run() { reader.rest(); Fetch.clear(dir); } }); return true;
            case "scan.rest": turn++; work.execute(new Runnable() { @Override public void run() { reader.rest(); } }); return true;
            case "scan.segment": case "scan.read": {
                final int mine = turn, id = m.getInt("id");
                final boolean read = m.getString("cmd").endsWith("read");
                final byte[] data = Base64.decode(m.getString("data"), Base64.DEFAULT);
                work.execute(new Runnable() { @Override public void run() {
                    if (mine != turn) return;
                    JSONObject a = new JSONObject();
                    try {
                        a.put("type", "scanDone").put("id", id);
                        if (read) {
                            SheetReader.Tokens t = reader.read(data);
                            JSONArray n = new JSONArray(), at = new JSONArray();
                            for (int v : t.t) n.put(v);
                            for (float v : t.at) at.put(Float.isNaN(v) || Float.isInfinite(v) ? 0 : (double) v);
                            a.put("t", n).put("at", at);
                        } else a.put("data", Base64.encodeToString(reader.segment(data), Base64.NO_WRAP));
                    } catch (OrtException | RuntimeException e) { try { a.put("error", "The sheet reader stopped: " + e.getMessage()); } catch (JSONException x) { return; } }
                    catch (OutOfMemoryError | LinkageError e) { reader.rest(); try { a.put("error", e instanceof LinkageError ? "Scanning does not run on this device." : "This device has too little free memory for scanning right now."); } catch (JSONException x) { return; } }
                    catch (JSONException e) { return; }
                    if (mine == turn) send(a);
                } });
                return true;
            }
            default: return false;
        }
    }
    private void send(JSONObject m) { out.send(m); }
    @Override public void close() { turn++; if (fetch != null) fetch.stop(); work.execute(new Runnable() { @Override public void run() { reader.rest(); } }); work.shutdown(); }
}
