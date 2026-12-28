package com.james4388.clara;

import android.Manifest;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.media.midi.MidiDevice;
import android.media.midi.MidiDeviceInfo;
import android.media.midi.MidiInputPort;
import android.media.midi.MidiManager;
import android.media.midi.MidiOutputPort;
import android.media.midi.MidiReceiver;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import java.io.IOException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Every connected piano, by cable or Bluetooth. Cables are picked up as they are plugged in, and pianos
 * once chosen from the Bluetooth list are looked for again whenever the app starts or loses them.
 * All methods run on the main thread. Key presses arrive on the MIDI thread.
 */
final class MidiPort {
    interface Out {
        void event(int status, int d1, int d2, double agoMs);
        /** `outs`: how many of them can be played by the app. */
        void sources(List<String> names, int outs);
    }
    /** Pedal up, all notes off. */
    private static final byte[] QUIET = { (byte) 0xb0, 64, 0, (byte) 0xb0, 123, 0 };
    interface Done { void done(boolean ok); }

    private static final class Link {
        String name = "Piano";
        MidiDevice device;
        final List<MidiOutputPort> from = new ArrayList<MidiOutputPort>();
        MidiInputPort to;
        /** Set for Bluetooth pianos, so a lost one can be found again. */
        String address;
    }

    private final Context context;
    private final Out out;
    private final MidiManager manager;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final SharedPreferences saved;
    private final Map<Integer, Link> links = new HashMap<Integer, Link>();
    private final Set<String> connecting = new HashSet<String>();
    private boolean started, closed;

    MidiPort(Context context, Out out) {
        this.context = context;
        this.out = out;
        manager = context.getPackageManager().hasSystemFeature(PackageManager.FEATURE_MIDI) ? context.getSystemService(MidiManager.class) : null;
        saved = context.getSharedPreferences("pianos", Context.MODE_PRIVATE);
    }

    private final MidiManager.DeviceCallback watcher = new MidiManager.DeviceCallback() {
        @Override public void onDeviceAdded(MidiDeviceInfo info) { open(info); }
        @Override public void onDeviceRemoved(MidiDeviceInfo info) {
            Link link = links.remove(info.getId());
            if (link == null) return;
            shut(link);
            publish();
            if (link.address != null) retry(link.address, 1);
        }
    };

    @SuppressWarnings("deprecation") // The newer calls need Android 13 and give the same devices.
    void start() {
        if (manager == null || started) { publish(); return; }
        started = true;
        manager.registerDeviceCallback(watcher, main);
        for (MidiDeviceInfo info : manager.getDevices()) open(info);
        publish();
        reconnect();
    }

    /** Looks for the Bluetooth pianos chosen before. */
    void reconnect() { if (started) for (String address : known()) if (!linked(address)) retry(address, 0); }

    private void open(final MidiDeviceInfo info) {
        if (closed || info.getOutputPortCount() == 0 || links.containsKey(info.getId())) return;
        // A Bluetooth piano this app is connecting to is handled where that finishes. Opening it twice would double every note.
        if (info.getType() == MidiDeviceInfo.TYPE_BLUETOOTH && !connecting.isEmpty()) return;
        links.put(info.getId(), new Link());
        manager.openDevice(info, new MidiManager.OnDeviceOpenedListener() {
            @Override public void onDeviceOpened(MidiDevice device) {
                Link link = links.get(info.getId());
                if (device == null) { if (link != null && link.device == null) links.remove(info.getId()); return; }
                // Unplugged meanwhile, or already open another way.
                if (link == null || link.device != null || closed) { close(device); return; }
                attach(link, device, null);
            }
        }, main);
    }

    private void attach(Link link, MidiDevice device, BluetoothDevice bluetooth) {
        MidiDeviceInfo info = device.getInfo();
        link.device = device;
        Bundle about = info.getProperties();
        String name = about.getString(MidiDeviceInfo.PROPERTY_NAME);
        if (name == null || name.isEmpty()) name = about.getString(MidiDeviceInfo.PROPERTY_PRODUCT);
        if (bluetooth != null) {
            link.address = bluetooth.getAddress();
            String own = nameOf(bluetooth);
            if (own != null) name = own;
        }
        if (name != null && !name.isEmpty()) link.name = name;
        for (int i = 0; i < info.getOutputPortCount(); i++) {
            MidiOutputPort port = device.openOutputPort(i);
            if (port == null) continue;
            port.connect(new Receiver());
            link.from.add(port);
        }
        // Another app may hold the way in; the piano can still be heard then.
        if (info.getInputPortCount() > 0) link.to = device.openInputPort(0);
        publish();
    }

    private final class Receiver extends MidiReceiver {
        private final MidiParser parser = new MidiParser(new MidiParser.Out() {
            @Override public void message(int status, int d1, int d2, long nanos) {
                double ago = nanos <= 0 ? 0 : (System.nanoTime() - nanos) / 1e6;
                out.event(status, d1, d2, ago > 0 && ago < 1000 ? ago : 0);
            }
        });
        @Override public void onSend(byte[] data, int offset, int count, long timestamp) { parser.feed(data, offset, count, timestamp); }
    }

    void send(byte[] bytes) {
        for (Link link : links.values()) if (link.to != null) try { link.to.send(bytes, 0, bytes.length); } catch (IOException e) { /* unplugged this moment; the watcher tidies up */ }
    }

    // ---- Bluetooth

    boolean allowed() { return context.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED; }

    static BluetoothAdapter adapter(Context context) {
        BluetoothManager m = context.getSystemService(BluetoothManager.class);
        return m == null ? null : m.getAdapter();
    }

    static String nameOf(BluetoothDevice device) { try { return device.getName(); } catch (SecurityException e) { return null; } }

    void connect(final BluetoothDevice device, final Done done) {
        final String address = device.getAddress();
        if (manager == null || closed || !connecting.add(address)) { done.done(false); return; }
        try {
            manager.openBluetoothDevice(device, new MidiManager.OnDeviceOpenedListener() {
                @Override public void onDeviceOpened(MidiDevice opened) {
                    connecting.remove(address);
                    if (opened == null) { done.done(false); return; }
                    if (closed) { close(opened); return; }
                    int id = opened.getInfo().getId();
                    Link link = links.get(id);
                    if (link != null && link.device != null) { link.address = address; close(opened); } // already open through the device list
                    else { link = new Link(); links.put(id, link); attach(link, opened, device); }
                    remember(device);
                    done.done(true);
                }
            }, main);
        } catch (RuntimeException e) { connecting.remove(address); done.done(false); }
    }

    private boolean linked(String address) { for (Link link : links.values()) if (address.equals(link.address)) return true; return false; }

    private void retry(final String address, final int turn) {
        if (turn > 8) return;
        main.postDelayed(new Runnable() {
            @Override public void run() {
                BluetoothAdapter adapter = adapter(context);
                if (closed || linked(address) || !known().contains(address) || adapter == null || !allowed() || !adapter.isEnabled()) return;
                connect(remote(adapter, address), new Done() { @Override public void done(boolean ok) { if (!ok) retry(address, turn + 1); } });
            }
        }, turn == 0 ? 0 : 2000L * turn);
    }

    /** Pianos speak Bluetooth LE. Saying so matters for those that also have Bluetooth audio under the same address. */
    private BluetoothDevice remote(BluetoothAdapter adapter, String address) {
        if (Build.VERSION.SDK_INT >= 33) return adapter.getRemoteLeDevice(address, saved.getInt("type " + address, BluetoothDevice.ADDRESS_TYPE_PUBLIC));
        return adapter.getRemoteDevice(address);
    }

    Set<String> known() { return new HashSet<String>(saved.getStringSet("addresses", new HashSet<String>())); }
    private void remember(BluetoothDevice device) {
        Set<String> all = known();
        all.add(device.getAddress());
        SharedPreferences.Editor edit = saved.edit().putStringSet("addresses", all);
        if (Build.VERSION.SDK_INT >= 35) { int type = device.getAddressType(); if (type == BluetoothDevice.ADDRESS_TYPE_RANDOM) edit.putInt("type " + device.getAddress(), type); }
        edit.apply();
    }
    void forget() {
        saved.edit().clear().apply();
        for (Integer id : new ArrayList<Integer>(links.keySet())) { Link link = links.get(id); if (link.address != null) { links.remove(id); shut(link); } }
        publish();
    }

    // ---- tidying

    private void publish() {
        List<String> names = new ArrayList<String>();
        int outs = 0;
        for (Link link : links.values()) if (link.device != null) { names.add(link.name); if (link.to != null) outs++; }
        out.sources(names, outs);
    }
    private void shut(Link link) {
        for (MidiOutputPort port : link.from) try { port.close(); } catch (IOException e) { /* gone already */ }
        if (link.to != null) try { link.to.send(QUIET, 0, QUIET.length); } catch (IOException e) { /* gone already */ }
        if (link.to != null) try { link.to.close(); } catch (IOException e) { /* gone already */ }
        if (link.device != null) close(link.device);
    }
    private static void close(MidiDevice device) { try { device.close(); } catch (IOException e) { /* gone already */ } }
    void close() {
        closed = true;
        main.removeCallbacksAndMessages(null);
        if (manager != null && started) manager.unregisterDeviceCallback(watcher);
        for (Link link : links.values()) shut(link);
        links.clear();
    }
}
