package org.stackar.game;
import android.app.*;import android.os.*;import android.content.*;import android.content.pm.ServiceInfo;import android.content.res.AssetManager;
import java.io.*;import java.util.*;import java.util.concurrent.*;

/** Сервис существует только после нажатия «Играть». Не запускается при загрузке, не восстанавливается после остановки. */
public final class GameService extends Service {
  static final String START="org.stackar.game.START", STOP="org.stackar.game.STOP",REPLY="reply";
  private static final String CHANNEL="stack_local_game";private static final int NOTICE=506;
  private final ExecutorService worker=Executors.newSingleThreadExecutor();
  private final Handler main=new Handler(Looper.getMainLooper());
  private final Runnable expire=()->stopSelf();private final Object guard=new Object();
  private volatile boolean destroying;private LoopbackServer local;
  @Override public void onCreate(){super.onCreate();
    NotificationChannel ch=new NotificationChannel(CHANNEL,"Локальная игра",NotificationManager.IMPORTANCE_LOW);
    ch.setDescription("Показывает, когда файлы игры доступны браузеру на этом устройстве.");ch.setShowBadge(false);
    getSystemService(NotificationManager.class).createNotificationChannel(ch);}
  private Notification notice(){
    PendingIntent home=PendingIntent.getActivity(this,0,new Intent(this,MainActivity.class),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
    PendingIntent stop=PendingIntent.getService(this,1,new Intent(this,GameService.class).setAction(STOP),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
    return new Notification.Builder(this,CHANNEL).setSmallIcon(R.drawable.ic_notification).setContentTitle("Stack AR открыт для Chrome")
      .setContentText("Локальная игра на этом телефоне · нажмите, чтобы открыть лаунчер").setCategory(Notification.CATEGORY_SERVICE)
      .setOnlyAlertOnce(true).setOngoing(true).setContentIntent(home)
      .addAction(new Notification.Action.Builder((android.graphics.drawable.Icon)null,"Остановить",stop).build()).build();
  }
  @Override public int onStartCommand(Intent intent,int flags,int id){
    if(intent==null||!START.equals(intent.getAction())){stopSelf();return START_NOT_STICKY;}
    final ResultReceiver cb=Build.VERSION.SDK_INT>=33?intent.getParcelableExtra(REPLY,ResultReceiver.class):intent.getParcelableExtra(REPLY);
    try{if(Build.VERSION.SDK_INT>=34)startForeground(NOTICE,notice(),ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);else startForeground(NOTICE,notice());}
    catch(RuntimeException e){if(cb!=null)cb.send(0,null);stopSelf();return START_NOT_STICKY;}
    main.removeCallbacks(expire);main.postDelayed(expire,60L*60L*1000L);
    worker.execute(()->{
      try{synchronized(guard){
        if(destroying)return;
        if(local==null){AssetManager assets=getAssets();Map<String,LoopbackServer.Entry> list=LoopbackServer.readIndex(assets.open("web-index.tsv"));local=new LoopbackServer(n->assets.open("www/"+n,AssetManager.ACCESS_STREAMING),list,18835);}
        if(cb!=null){Bundle b=new Bundle();b.putInt("port",local.port());cb.send(1,b);}
      }}catch(Exception e){if(cb!=null)cb.send(0,null);main.post(()->stopSelf(id));}
    });
    return START_NOT_STICKY;
  }
  @Override public void onTaskRemoved(Intent root){stopSelf();super.onTaskRemoved(root);}
  @Override public IBinder onBind(Intent intent){return null;}
  @Override public void onDestroy(){destroying=true;main.removeCallbacks(expire);synchronized(guard){if(local!=null){local.close();local=null;}}worker.shutdownNow();stopForeground(STOP_FOREGROUND_REMOVE);super.onDestroy();}
}
