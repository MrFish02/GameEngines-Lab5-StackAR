package org.stackar.game;
import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.*;
import android.view.*;
import android.graphics.Color;
import java.io.*;
import java.util.*;

public final class StackWebActivity extends Activity {
  private static final String HOST="appassets.androidplatform.net";
  private WebView view;
  private PermissionRequest pending;
  private Map<String,LoopbackServer.Entry> assets;
  private boolean trusted(Uri uri){return uri!=null&&"https".equals(uri.getScheme())&&HOST.equals(uri.getHost())&&uri.getPort()==-1;}
  @Override public void onCreate(Bundle b){
    super.onCreate(b);
    getWindow().setStatusBarColor(0xff161b22);getWindow().setNavigationBarColor(0xff161b22);
    try {assets=LoopbackServer.readIndex(getAssets().open("web-index.tsv"));} catch(IOException e){finish();return;}
    view=new WebView(this);view.setBackgroundColor(Color.BLACK);setContentView(view);
    WebSettings s=view.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);s.setMediaPlaybackRequiresUserGesture(true);s.setSupportMultipleWindows(false);
    view.setWebViewClient(new WebViewClient(){
      @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){return !trusted(r.getUrl());}
      @Override public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest r){
        Uri u=r.getUrl();
        if(!trusted(u)||!"GET".equals(r.getMethod()))return fail(403,"Forbidden");
        String path=u.getPath();String name=path==null||path.equals("/")?"index.html":path.substring(1);
        LoopbackServer.Entry e=assets.get(name);if(e==null)return fail(404,"Not Found");
        try{String[] mime=e.mime.split(";",2);Map<String,String> hdr=new HashMap<>();hdr.put("Cache-Control","no-store");hdr.put("X-Content-Type-Options","nosniff");hdr.put("Permissions-Policy","camera=(self), microphone=()");return new WebResourceResponse(mime[0],mime.length>1?"UTF-8":null,200,"OK",hdr,getAssets().open("www/"+name));}catch(IOException ex){return fail(404,"Not Found");}
      }
    });
    view.setWebChromeClient(new WebChromeClient(){
      @Override public void onPermissionRequest(PermissionRequest r){runOnUiThread(()->{
        if(!trusted(r.getOrigin())||!Arrays.asList(r.getResources()).contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)){r.deny();return;}
        if(pending!=null){pending.deny();pending=null;}
        if(checkSelfPermission(Manifest.permission.CAMERA)==PackageManager.PERMISSION_GRANTED)r.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
        else {pending=r;requestPermissions(new String[]{Manifest.permission.CAMERA},50);}
      });}
      @Override public void onPermissionRequestCanceled(PermissionRequest r){runOnUiThread(()->{if(pending==r)pending=null;});}
    });
    view.loadUrl("https://"+HOST+"/index.html");
  }
  private WebResourceResponse fail(int code,String reason){return new WebResourceResponse("text/plain","UTF-8",code,reason,Collections.emptyMap(),new ByteArrayInputStream(reason.getBytes(java.nio.charset.StandardCharsets.UTF_8)));}
  @Override public void onRequestPermissionsResult(int code,String[] p,int[] result){super.onRequestPermissionsResult(code,p,result);if(code==50&&pending!=null){PermissionRequest r=pending;pending=null;if(result.length>0&&result[0]==PackageManager.PERMISSION_GRANTED)r.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});else r.deny();}}
  @Override protected void onPause(){super.onPause();if(view!=null)view.onPause();}
  @Override protected void onResume(){super.onResume();if(view!=null)view.onResume();}
  @Override protected void onDestroy(){if(pending!=null){pending.deny();pending=null;}if(view!=null){view.stopLoading();view.destroy();view=null;}super.onDestroy();}
  @Override public void onBackPressed(){finish();}
}
