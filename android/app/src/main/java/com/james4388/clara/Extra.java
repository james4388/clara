package com.james4388.clara;

import android.content.Context;
import java.io.Closeable;
import org.json.JSONException;
import org.json.JSONObject;

/** A part of the app that a build can leave out. It answers messages of its own from the page. */
public interface Extra extends Closeable {
    interface Out { void send(JSONObject message); }
    void start(Context context, Out out);
    /** Words for what the page may ask of it, as in {@link MainActivity.Bridge#abilities}. */
    String abilities();
    /** Whether the message was for this part. */
    boolean take(JSONObject message) throws JSONException;
    @Override void close();
}
