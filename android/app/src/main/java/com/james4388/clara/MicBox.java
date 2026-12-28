package com.james4388.clara;

import android.content.Context;
import android.media.AudioDeviceInfo;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.os.Process;
import android.util.Base64;

/** The microphone, without the voice clean-up that would mangle a piano. */
final class MicBox {
    interface Out { void sound(int rate, String pcm); void failed(String why); }

    private static final int RATE = 48000, BLOCK = 1024;
    private final AudioManager audio;
    private final Out out;
    private Worker worker;

    MicBox(Context context, Out out) { audio = context.getSystemService(AudioManager.class); this.out = out; }

    boolean running() { return worker != null; }

    void start() { if (worker == null) { worker = new Worker(); worker.start(); } }
    void stop() { if (worker != null) { worker.going = false; worker = null; } }

    /** With headphones on, the microphone does not hear the app's own playing. */
    boolean headphones() {
        for (AudioDeviceInfo d : audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) switch (d.getType()) {
            case AudioDeviceInfo.TYPE_WIRED_HEADPHONES: case AudioDeviceInfo.TYPE_WIRED_HEADSET: case AudioDeviceInfo.TYPE_USB_HEADSET:
            case AudioDeviceInfo.TYPE_BLUETOOTH_A2DP: case AudioDeviceInfo.TYPE_BLE_HEADSET: case AudioDeviceInfo.TYPE_HEARING_AID: return true;
            default:
        }
        return false;
    }

    /** One block as 16-bit sound, louder by `gain`. */
    static byte[] pack(float[] x, int n, float gain) {
        byte[] b = new byte[n * 2];
        for (int i = 0; i < n; i++) {
            float y = x[i] * gain;
            int v = Math.round(Math.max(-1f, Math.min(1f, y)) * 32767);
            b[i * 2] = (byte) v;
            b[i * 2 + 1] = (byte) (v >> 8);
        }
        return b;
    }

    private final class Worker extends Thread {
        volatile boolean going = true;
        Worker() { super("microphone"); }

        @Override public void run() {
            Process.setThreadPriority(Process.THREAD_PRIORITY_AUDIO);
            // The raw source is the cleanest, but by Android's own rules about eight times quieter than the usual ones.
            boolean raw = "true".equals(audio.getProperty(AudioManager.PROPERTY_SUPPORT_AUDIO_SOURCE_UNPROCESSED));
            AudioRecord rec = null;
            try {
                int least = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_FLOAT);
                rec = new AudioRecord.Builder()
                    .setAudioSource(raw ? MediaRecorder.AudioSource.UNPROCESSED : MediaRecorder.AudioSource.VOICE_RECOGNITION)
                    .setAudioFormat(new AudioFormat.Builder().setSampleRate(RATE).setChannelMask(AudioFormat.CHANNEL_IN_MONO).setEncoding(AudioFormat.ENCODING_PCM_FLOAT).build())
                    .setBufferSizeInBytes(Math.max(least, BLOCK * 4 * 4)).build();
                rec.startRecording();
                float[] x = new float[BLOCK];
                while (going) {
                    int n = rec.read(x, 0, BLOCK, AudioRecord.READ_BLOCKING);
                    if (n < 0) throw new IllegalStateException("The microphone stopped (" + n + ")");
                    if (n > 0 && going) out.sound(RATE, Base64.encodeToString(pack(x, n, raw ? 6f : 1f), Base64.NO_WRAP));
                }
            } catch (RuntimeException e) {
                if (going) out.failed(String.valueOf(e.getMessage()));
            } finally {
                if (rec != null) { try { rec.stop(); } catch (IllegalStateException e) { /* never started */ } rec.release(); }
            }
        }
    }
}
