package com.james4388.clara;
import static org.junit.Assert.*; import static org.robolectric.Shadows.shadowOf;
import android.Manifest; import android.content.*; import android.net.Uri; import android.os.Looper; import android.webkit.*; import org.junit.*; import org.junit.runner.RunWith; import org.robolectric.*; import org.robolectric.annotation.*; import org.robolectric.android.controller.ActivityController; import org.robolectric.shadows.*;
import java.lang.reflect.Method; import java.util.*;
/** Goes through the shell the way the page and the phone would, in Robolectric. */
@RunWith(RobolectricTestRunner.class) @Config(sdk=34) @LooperMode(LooperMode.Mode.PAUSED)
public class StartTest {
  static WebView web(MainActivity a){ return (WebView)((android.view.ViewGroup)((android.view.ViewGroup)a.findViewById(android.R.id.content)).getChildAt(0)).getChildAt(0); }
  static void post(MainActivity a,String j){ Object b=shadowOf(web(a)).getJavascriptInterface("claraShell"); try{ Method m=b.getClass().getMethod("post",String.class); m.setAccessible(true); m.invoke(b,j);}catch(Exception e){throw new RuntimeException(e);} shadowOf(Looper.getMainLooper()).idle(); }
  static String said(MainActivity a){ return shadowOf(web(a)).getLastEvaluatedJavascript(); }
  @Test(timeout=60000) public void starts() throws Exception {
    ShadowAudioRecord.setSource(new ShadowAudioRecord.AudioRecordSource(){ @Override public int readInFloatArray(float[] x,int at,int n,boolean b){ try{Thread.sleep(21);}catch(InterruptedException e){} for(int i=0;i<n;i++)x[at+i]=.1f; return n; } });
    shadowOf(RuntimeEnvironment.getApplication().getPackageManager()).setSystemFeature("android.software.midi", true);
    ActivityController<MainActivity> c=Robolectric.buildActivity(MainActivity.class).create().start().resume().visible().windowFocusChanged(true); MainActivity a=c.get();
    shadowOf(Looper.getMainLooper()).idle();
    assertEquals("https://appassets.androidplatform.net/index.html", shadowOf(web(a)).getLastLoadedUrl());
    WebViewClient w=shadowOf(web(a)).getWebViewClient();
    WebResourceResponse r=w.shouldInterceptRequest(web(a), req("https://appassets.androidplatform.net/index.html")); assertEquals("text/html", r.getMimeType()); assertTrue(new String(r.getData().readNBytes(400)).contains("Clara"));
    assertEquals(404, w.shouldInterceptRequest(web(a), req("https://example.com/x")).getStatusCode()); assertTrue(w.shouldOverrideUrlLoading(web(a), req("https://example.com/")));
    post(a,"{\"cmd\":\"hello\"}"); System.out.println("hello: "+said(a));
    post(a,"{\"cmd\":\"look\",\"dark\":false}"); post(a,"{\"cmd\":\"awake\",\"on\":true}"); assertTrue((a.getWindow().getAttributes().flags & 128)!=0);
    post(a,"{\"cmd\":\"mic.start\"}"); System.out.println("asks: "+Arrays.toString(shadowOf(a).getLastRequestedPermission().requestedPermissions));
    a.onRequestPermissionsResult(1,new String[]{Manifest.permission.RECORD_AUDIO},new int[]{-1}); shadowOf(Looper.getMainLooper()).idle(); System.out.println("refused: "+said(a));
    shadowOf(RuntimeEnvironment.getApplication()).grantPermissions(Manifest.permission.RECORD_AUDIO); post(a,"{\"cmd\":\"mic.start\"}"); Thread.sleep(150); shadowOf(Looper.getMainLooper()).idle(); String s=said(a); System.out.println("mic: "+s.substring(0,Math.min(120,s.length())));
    c.pause().stop(); c.start().resume(); post(a,"{\"cmd\":\"mic.stop\"}"); System.out.println("off: "+said(a));
    post(a,"{\"cmd\":\"bluetooth\"}"); shadowOf(RuntimeEnvironment.getApplication()).grantPermissions(Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT);
    shadowOf(android.bluetooth.BluetoothAdapter.getDefaultAdapter()).setEnabled(true); post(a,"{\"cmd\":\"bluetooth\"}"); android.app.AlertDialog d=ShadowAlertDialog.getLatestAlertDialog(); System.out.println("bluetooth: "+shadowOf(d).getTitle()+" showing "+d.isShowing());
    post(a,"{\"cmd\":\"midi.out\",\"bytes\":[144,60,80]}");
    a.onBackPressed(); shadowOf(Looper.getMainLooper()).idle(); System.out.println("back: "+said(a)); post(a,"{\"cmd\":\"leave\"}");
    post(a,"{\"cmd\":\"share\",\"name\":\"Ode.mid\",\"data\":\"TVRoZA==\"}"); Intent i=shadowOf(a).getNextStartedActivityForResult().intent; System.out.println("save: "+i);
    java.io.ByteArrayOutputStream o=new java.io.ByteArrayOutputStream(); Uri u=Uri.parse("content://t/1"); shadowOf(a.getContentResolver()).registerOutputStream(u,o); a.onActivityResult(4,-1,new Intent().setData(u)); System.out.println("saved: "+o+" / "+ShadowToast.getTextOfLatestToast());
    Uri f=Uri.parse("content://t/2"); shadowOf(a.getContentResolver()).registerInputStream(f,new java.io.ByteArrayInputStream("MThd".getBytes())); c.newIntent(new Intent(Intent.ACTION_VIEW).setData(f)); Thread.sleep(300); shadowOf(Looper.getMainLooper()).idle(); System.out.println("open: "+said(a));
    final Uri[][] got=new Uri[1][]; shadowOf(web(a)).getWebChromeClient().onShowFileChooser(web(a), v->got[0]=v, new P()); a.onActivityResult(3,-1,new Intent().setData(f)); System.out.println("picked: "+Arrays.toString(got[0]));
    // a photo: the camera app gets one place to write to, and the page gets that address back
    shadowOf(web(a)).getWebChromeClient().onShowFileChooser(web(a), v->got[0]=v, new P(){ @Override public String[] getAcceptTypes(){return new String[]{"image/*"};} @Override public boolean isCaptureEnabled(){return true;} });
    Intent cam=shadowOf(a).getNextStartedActivityForResult().intent; while(!"android.media.action.IMAGE_CAPTURE".equals(cam.getAction())) cam=shadowOf(a).getNextStartedActivityForResult().intent; Uri spot=cam.getParcelableExtra("output"); System.out.println("camera: "+spot+" flags "+cam.getFlags());
    PhotoSpot sp=Robolectric.setupContentProvider(PhotoSpot.class,"com.james4388.clara.photo"); try(java.io.OutputStream w1=new android.os.ParcelFileDescriptor.AutoCloseOutputStream(sp.openFile(spot,"w"))){ w1.write("JPEG".getBytes()); } a.onActivityResult(6,-1,null); assertEquals(spot,got[0][0]);
    try(java.io.InputStream r1=new android.os.ParcelFileDescriptor.AutoCloseInputStream(sp.openFile(spot,"r"))){ assertEquals("JPEG",new String(r1.readAllBytes())); }
    shadowOf(web(a)).getWebChromeClient().onShowFileChooser(web(a), v->got[0]=v, new P(){ @Override public String[] getAcceptTypes(){return new String[]{"image/*"};} @Override public boolean isCaptureEnabled(){return true;} }); a.onActivityResult(6,0,null); assertNull(got[0]);
    post(a,"{\"cmd\":\"scan.state\"}"); Thread.sleep(100); shadowOf(Looper.getMainLooper()).idle(); System.out.println("scan: "+said(a));
    c.pause().stop().destroy();
  }
  static class P extends WebChromeClient.FileChooserParams { public int getMode(){return 1;} public String[] getAcceptTypes(){return new String[0];} public boolean isCaptureEnabled(){return false;} public CharSequence getTitle(){return "";} public String getFilenameHint(){return null;} public Intent createIntent(){return new Intent();} }
  static WebResourceRequest req(String u){ return new WebResourceRequest(){ public Uri getUrl(){return Uri.parse(u);} public boolean isForMainFrame(){return true;} public boolean isRedirect(){return false;} public boolean hasGesture(){return false;} public String getMethod(){return "GET";} public Map<String,String> getRequestHeaders(){return new HashMap<>();} }; }
}
