package com.james4388.clara;

/** Turns the raw bytes of a MIDI cable or Bluetooth link into whole messages. Knows nothing of Android. */
final class MidiParser {
    interface Out { void message(int status, int d1, int d2, long nanos); }

    private final Out out;
    private int status, have, first;
    private boolean sysex;

    MidiParser(Out out) { this.out = out; }

    void feed(byte[] data, int from, int count, long nanos) {
        for (int i = from; i < from + count; i++) {
            int b = data[i] & 0xff;
            if (b >= 0xf8) continue; // clock and active sensing may sit anywhere, even inside another message
            if (b >= 0x80) {
                sysex = b == 0xf0;
                // System messages end running status, channel messages start it.
                status = b < 0xf0 ? b : 0;
                have = 0;
                continue;
            }
            if (sysex || status == 0) continue;
            int kind = status & 0xf0;
            if (kind == 0xc0 || kind == 0xd0) { out.message(status, b, 0, nanos); continue; }
            if (have == 0) { first = b; have = 1; } else { have = 0; out.message(status, first, b, nanos); }
        }
    }
}
