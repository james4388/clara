package com.james4388.clara.scan;

import ai.onnxruntime.OnnxJavaType;
import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtException;
import ai.onnxruntime.OrtSession;
import ai.onnxruntime.platform.Fp16Conversions;
import java.io.File;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;
import java.nio.LongBuffer;
import java.nio.ShortBuffer;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Runs the three files of the sheet reader (homr's networks) on this device. The same work as ortNets in
 * scan/src/nets.ts, which reads the comments. Only the file in use is kept in memory. Call from one thread.
 */
public final class SheetReader {
    static final int TILE = 320, AREA = TILE * TILE, WIDE = 1280, HIGH = 256, STEPS = 608, CACHES = 32;
    public static final class Tokens { public int[] t; public float[] at; }

    private final File dir;
    private final int threads;
    private final Map<String, OrtSession> live = new HashMap<String, OrtSession>();
    /** Opened at the first use, so the app starts without it. */
    private OrtEnvironment env;

    public SheetReader(File dir, int threads) { this.dir = dir; this.threads = threads; }

    private OrtEnvironment env() { if (env == null) env = OrtEnvironment.getEnvironment(); return env; }
    private OrtSession get(String name) throws OrtException {
        OrtSession s = live.get(name);
        if (s == null) {
            OrtSession.SessionOptions o = new OrtSession.SessionOptions();
            o.setIntraOpNumThreads(threads);
            live.put(name, s = env().createSession(new File(dir, name + ".onnx").getPath(), o));
            o.close();
        }
        return s;
    }
    private void drop(String name) { OrtSession s = live.remove(name); if (s != null) try { s.close(); } catch (OrtException e) { /* gone either way */ } }
    /** Gives the memory back. */
    public void rest() { for (String n : new ArrayList<String>(live.keySet())) drop(n); }

    private static ShortBuffer halves(int n) { return ByteBuffer.allocateDirect(2 * n).order(ByteOrder.nativeOrder()).asShortBuffer(); }
    private OnnxTensor whole(long v, long... shape) throws OrtException {
        LongBuffer b = ByteBuffer.allocateDirect(8).order(ByteOrder.nativeOrder()).asLongBuffer();
        b.put(0, v);
        return OnnxTensor.createTensor(env(), b, shape);
    }

    public byte[] segment(byte[] tiles) throws OrtException {
        int n = tiles.length / AREA;
        byte[] out = new byte[tiles.length];
        short[] lut = new short[256];
        for (int i = 0; i < 256; i++) lut[i] = Fp16Conversions.floatToFp16(i);
        OrtSession s = get("seg");
        ShortBuffer x = halves(3 * AREA);
        for (int k = 0; k < n; k++) {
            for (int i = 0; i < AREA; i++) { short v = lut[tiles[k * AREA + i] & 255]; x.put(i, v); x.put(i + AREA, v); x.put(i + 2 * AREA, v); }
            x.rewind();
            try (OnnxTensor in = OnnxTensor.createTensor(env(), x, new long[] { 1, 3, TILE, TILE }, OnnxJavaType.FLOAT16);
                 OrtSession.Result r = s.run(Collections.singletonMap("input", in))) {
                FloatBuffer f = ((OnnxTensor) r.get(0)).getFloatBuffer();
                float[] top = new float[AREA], c = new float[AREA];
                f.get(top);
                for (int part = 1; part < 6; part++) { f.get(c); for (int i = 0; i < AREA; i++) if (c[i] > top[i]) { top[i] = c[i]; out[k * AREA + i] = (byte) part; } }
            }
        }
        return out;
    }

    public Tokens read(byte[] staff) throws OrtException {
        drop("seg");
        ShortBuffer x = halves(WIDE * HIGH);
        short[] lut = new short[256];
        for (int i = 0; i < 256; i++) lut[i] = Fp16Conversions.floatToFp16((i / 255f - 0.7931f) / 0.1738f);
        for (int i = 0; i < staff.length; i++) x.put(i, lut[staff[i] & 255]);
        float[] seen;
        try (OnnxTensor in = OnnxTensor.createTensor(env(), x, new long[] { 1, 1, HIGH, WIDE }, OnnxJavaType.FLOAT16);
             OrtSession.Result r = get("enc").run(Collections.singletonMap("input", in))) {
            FloatBuffer f = ((OnnxTensor) r.get(0)).getFloatBuffer();
            seen = new float[f.remaining()];
            f.get(seen);
        }
        OrtSession dec = get("dec");
        FloatBuffer all = ByteBuffer.allocateDirect(4 * seen.length).order(ByteOrder.nativeOrder()).asFloatBuffer();
        all.put(seen).rewind();
        FloatBuffer one = ByteBuffer.allocateDirect(4 * 512).order(ByteOrder.nativeOrder()).asFloatBuffer();
        one.put(seen, 0, 512).rewind();
        List<int[]> t = new ArrayList<int[]>();
        List<float[]> at = new ArrayList<float[]>();
        String[] heads = { "out_rhythms", "out_pitchs", "out_lifts", "out_articulations", "out_slurs", "out_positions" }, feeds = { "rhythms", "pitchs", "lifts", "articulations", "slurs" };
        int[] last = { 1, 0, 0, 0, 0, 0 };
        OrtSession.Result before = null;
        try (OnnxTensor full = OnnxTensor.createTensor(env(), all, new long[] { 1, 1280, 512 }); OnnxTensor first = OnnxTensor.createTensor(env(), one, new long[] { 1, 1, 512 });
             OnnxTensor none = OnnxTensor.createTensor(env(), empty(), new long[] { 1, 8, 0, 64 })) {
            for (int step = 0; step < STEPS; step++) {
                Map<String, OnnxTensor> in = new HashMap<String, OnnxTensor>();
                List<OnnxTensor> small = new ArrayList<OnnxTensor>();
                for (int i = 0; i < feeds.length; i++) { OnnxTensor v = whole(last[i], 1, 1); small.add(v); in.put(feeds[i], v); }
                OnnxTensor len = whole(step, 1);
                small.add(len);
                in.put("cache_len", len);
                in.put("context", step == 0 ? full : first);
                for (int i = 0; i < CACHES; i++) in.put("cache_in" + i, before == null ? none : (OnnxTensor) before.get("cache_out" + i).get());
                OrtSession.Result now = dec.run(in);
                if (before != null) before.close();
                before = now;
                for (OnnxTensor v : small) v.close();
                last = new int[6];
                for (int i = 0; i < 6; i++) last[i] = best(((OnnxTensor) now.get(heads[i]).get()).getFloatBuffer());
                if (last[0] == 2) break;
                t.add(last);
                FloatBuffer a = ((OnnxTensor) now.get("attention").get()).getFloatBuffer();
                at.add(new float[] { a.get(0), a.get(1) });
            }
        } finally { if (before != null) before.close(); }
        Tokens out = new Tokens();
        out.t = new int[6 * t.size()];
        out.at = new float[2 * t.size()];
        for (int i = 0; i < t.size(); i++) { System.arraycopy(t.get(i), 0, out.t, 6 * i, 6); System.arraycopy(at.get(i), 0, out.at, 2 * i, 2); }
        return out;
    }
    private static FloatBuffer empty() { return ByteBuffer.allocateDirect(0).order(ByteOrder.nativeOrder()).asFloatBuffer(); }
    private static int best(FloatBuffer f) { int b = 0; for (int i = 1; i < f.limit(); i++) if (f.get(i) > f.get(b)) b = i; return b; }
}
