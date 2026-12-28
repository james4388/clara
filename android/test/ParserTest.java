package com.james4388.clara;

/** Plain checks, no test library: run by tools/build-android.sh. */
public final class ParserTest {
    static String run(final int... bytes) {
        final StringBuilder s = new StringBuilder();
        MidiParser p = new MidiParser(new MidiParser.Out() { @Override public void message(int a, int b, int c, long t) { s.append(Integer.toHexString(a)).append(' ').append(b).append(' ').append(c).append('|'); } });
        byte[] b = new byte[bytes.length];
        for (int i = 0; i < b.length; i++) b[i] = (byte) bytes[i];
        // In every way a link may cut it up.
        String whole = null;
        for (int cut = 1; cut <= b.length; cut++) { s.setLength(0); for (int i = 0; i < b.length; i += cut) p.feed(b, i, Math.min(cut, b.length - i), 1); if (whole == null) whole = s.toString(); else if (!whole.contentEquals(s)) throw new AssertionError("cut " + cut + ": " + s + " not " + whole); }
        return whole;
    }
    static void same(String want, String got) { if (!want.equals(got)) throw new AssertionError(got + " not " + want); }
    public static void main(String[] a) {
        same("90 60 80|80 60 0|", run(0x90, 60, 80, 0x80, 60, 0));
        same("90 60 80|90 64 70|90 60 0|", run(0x90, 60, 80, 64, 70, 60, 0));               // running status
        same("90 60 80|b0 64 127|", run(0x90, 60, 0xfe, 80, 0xb0, 0xf8, 64, 127));          // clock and sensing in between
        same("90 60 1|", run(0xf0, 0x43, 0x10, 0x4c, 0xf7, 0x90, 60, 1));                     // a long maker's message
        same("c0 5 0|90 61 9|", run(0xc0, 5, 0x90, 61, 9));                                   // one-byte messages
        same("", run(60, 80, 0xf3, 1, 60, 80));                                               // no channel message open
        byte[] p = MicBox.pack(new float[] { 0, 0.5f, -1, 2 }, 4, 1);
        same("0 16384 -32767 32767", sample(p, 0) + " " + sample(p, 1) + " " + sample(p, 2) + " " + sample(p, 3));
        System.out.println("android checks: ok");
    }
    static int sample(byte[] b, int i) { return (short) ((b[i * 2] & 0xff) | b[i * 2 + 1] << 8); }
}
