package com.james4388.clara;

import android.app.Activity;
import android.app.AlertDialog;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanFilter;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.DialogInterface;
import android.os.ParcelUuid;
import android.view.View;
import android.widget.AdapterView;
import android.widget.ArrayAdapter;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.TextView;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** The list of Bluetooth pianos nearby. iPadOS brings such a screen of its own, Android does not. */
final class PianoPicker {
    /** What every Bluetooth MIDI instrument announces itself with. */
    private static final ParcelUuid MIDI = ParcelUuid.fromString("03B80E5A-EDE8-4B33-A751-6CE34EC4C700");

    private final Activity activity;
    private final MidiPort midi;
    private final BluetoothLeScanner scanner;
    private final List<BluetoothDevice> found = new ArrayList<BluetoothDevice>();
    private final ArrayAdapter<String> names;
    private final TextView hint;
    private final AlertDialog dialog;
    private boolean busy;

    private final ScanCallback scan = new ScanCallback() {
        @Override public void onScanResult(int type, ScanResult result) {
            String name = result.getScanRecord() == null ? null : result.getScanRecord().getDeviceName();
            add(result.getDevice(), name);
        }
        @Override public void onScanFailed(int error) { hint.setText("Bluetooth could not search just now. Close this and try again in a minute."); }
    };

    PianoPicker(Activity activity, final MidiPort midi, BluetoothAdapter adapter) {
        this.activity = activity;
        this.midi = midi;
        names = new ArrayAdapter<String>(activity, android.R.layout.simple_list_item_1);
        int pad = Math.round(24 * activity.getResources().getDisplayMetrics().density);
        hint = new TextView(activity);
        hint.setPadding(pad, pad / 3, pad, pad / 3);
        hint.setTextSize(16);
        hint.setText("Looking for pianos. Switch on Bluetooth MIDI on yours.");
        ListView list = new ListView(activity);
        list.setAdapter(names);
        list.setPadding(pad / 3, 0, pad / 3, 0);
        list.setOnItemClickListener(new AdapterView.OnItemClickListener() {
            @Override public void onItemClick(AdapterView<?> parent, View view, int at, long id) { choose(found.get(at)); }
        });
        LinearLayout box = new LinearLayout(activity);
        box.setOrientation(LinearLayout.VERTICAL);
        box.addView(hint);
        box.addView(list);
        AlertDialog.Builder b = new AlertDialog.Builder(activity).setTitle("Bluetooth pianos").setView(box).setNegativeButton("Close", null);
        if (!midi.known().isEmpty()) b.setNeutralButton("Forget pianos", new DialogInterface.OnClickListener() { @Override public void onClick(DialogInterface d, int which) { midi.forget(); } });
        dialog = b.create();
        dialog.setOnDismissListener(new DialogInterface.OnDismissListener() { @Override public void onDismiss(DialogInterface d) { stop(); } });
        scanner = adapter.getBluetoothLeScanner();
        // A piano already paired with the phone may have stopped announcing itself.
        for (BluetoothDevice device : adapter.getBondedDevices()) {
            ParcelUuid[] services = device.getUuids();
            if (services != null) for (ParcelUuid s : services) if (MIDI.equals(s)) { add(device, null); break; }
        }
        if (scanner != null) scanner.startScan(Collections.singletonList(new ScanFilter.Builder().setServiceUuid(MIDI).build()), new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(), scan);
        dialog.show();
    }

    private void add(BluetoothDevice device, String name) {
        if (name == null || name.isEmpty()) name = MidiPort.nameOf(device);
        if (name == null || name.isEmpty()) name = "Piano without a name";
        int at = found.indexOf(device);
        if (at < 0) { found.add(device); names.add(name); if (!busy) hint.setText("Tap yours to connect."); }
    }

    private void choose(BluetoothDevice device) {
        if (busy) return;
        busy = true;
        stop();
        hint.setText("Connecting. This can take a few seconds.");
        midi.connect(device, new MidiPort.Done() {
            @Override public void done(boolean ok) {
                busy = false;
                if (activity.isDestroyed()) return;
                if (ok) dialog.dismiss();
                else hint.setText("That did not connect. Check that no other phone or tablet holds the piano, then tap it again.");
            }
        });
    }

    private void stop() { if (scanner != null) try { scanner.stopScan(scan); } catch (RuntimeException e) { /* Bluetooth was switched off meanwhile */ } }
    void close() { dialog.dismiss(); }
}
