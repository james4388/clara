package com.james4388.clara.scan;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.DigestInputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Fetches the sheet reader's files from its author's releases, once, and checks each against its known fingerprint. */
final class Fetch {
    interface Out { void got(long bytes); void done(); void failed(String why); }
    static final String FROM = "https://github.com/liebharc/homr/releases/download/";
    static final String[] NAMES = { "seg", "enc", "dec" };
    private final File dir;
    private final JSONArray files;
    private volatile boolean stopped;
    private volatile HttpURLConnection link;

    Fetch(File dir, JSONArray files) { this.dir = dir; this.files = files; }

    static boolean complete(File dir) { for (String n : NAMES) if (!new File(dir, n + ".onnx").isFile()) return false; return true; }
    static void clear(File dir) { File[] all = dir.listFiles(); if (all != null) for (File f : all) f.delete(); }
    void stop() { stopped = true; HttpURLConnection c = link; if (c != null) c.disconnect(); }

    void run(Out out) {
        try {
            if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("no space");
            long before = 0;
            for (int i = 0; i < files.length() && !stopped; i++) {
                JSONObject f = files.getJSONObject(i);
                String name = f.getString("name"), url = f.getString("url");
                if (!java.util.Arrays.asList(NAMES).contains(name) || !url.startsWith(FROM)) throw new IOException("not one of the reader's files");
                File ready = new File(dir, name + ".onnx");
                if (!ready.isFile()) one(url, name, f.getString("sha256"), ready, before, out);
                before += f.getLong("bytes");
                if (!stopped) out.got(before);
            }
            if (!stopped) out.done();
        } catch (IOException | JSONException | NoSuchAlgorithmException | RuntimeException e) {
            if (stopped) return;
            boolean full = dir.getUsableSpace() < 250L << 20;
            out.failed(full ? "There is not enough free space. The sheet reader needs about 250 MB while it is set up." : "The download did not work. Check the internet connection and try again.");
        }
    }
    private void one(String url, String name, String want, File ready, long before, Out out) throws IOException, NoSuchAlgorithmException {
        File zip = new File(dir, name + ".zip"), part = new File(dir, name + ".part");
        MessageDigest sum = MessageDigest.getInstance("SHA-256");
        HttpURLConnection c = link = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(20000);
        c.setReadTimeout(30000);
        try {
            if (c.getResponseCode() != 200) throw new IOException("answer " + c.getResponseCode());
            try (InputStream in = new DigestInputStream(c.getInputStream(), sum); OutputStream to = new FileOutputStream(zip)) {
                byte[] b = new byte[65536];
                long got = 0, told = 0;
                for (int n; (n = in.read(b)) > 0; ) {
                    if (stopped) return;
                    to.write(b, 0, n);
                    got += n;
                    if (got - told > 400000) { told = got; out.got(before + got); }
                }
            }
            StringBuilder hex = new StringBuilder();
            for (byte v : sum.digest()) hex.append(String.format("%02x", v));
            if (!hex.toString().equals(want)) throw new IOException("not the expected file");
            try (ZipInputStream in = new ZipInputStream(new BufferedInputStream(new FileInputStream(zip))); OutputStream to = new FileOutputStream(part)) {
                ZipEntry e = in.getNextEntry();
                if (e == null) throw new IOException("empty");
                byte[] b = new byte[65536];
                for (int n; (n = in.read(b)) > 0; ) { if (stopped) return; to.write(b, 0, n); }
            }
            if (!part.renameTo(ready)) throw new IOException("could not keep the file");
        } finally { c.disconnect(); link = null; zip.delete(); part.delete(); }
    }
}
