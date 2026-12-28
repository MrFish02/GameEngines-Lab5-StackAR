package org.stackar.game;

import android.Manifest;import android.app.Activity;import android.os.*;import android.content.*;import android.content.pm.*;import android.graphics.Color;import android.graphics.Typeface;import android.graphics.drawable.GradientDrawable;import android.net.Uri;import android.view.*;import android.widget.*;

/** Нативная оболочка: локальная мини-игра открывается именно в обычном Google Chrome. */
public final class MainActivity extends Activity {
  private static final String CHROME="com.android.chrome";
  private final int paper=0xffdeedf5, copper=0xff52e6bf, mute=0xffb7afa2, bg=0xff161b22;
  private LinearLayout box;private TextView status;private Button play;private boolean waiting,active;private String pendingUrl;
  int dp(float v){return Math.round(v*getResources().getDisplayMetrics().density);}
  private TextView text(String value,int sp,int color,boolean bold){
    TextView t=new TextView(this);t.setText(value);t.setTextSize(sp);t.setTextColor(color);if(bold)t.setTypeface(Typeface.DEFAULT,Typeface.BOLD);return t;
  }
  private void gap(int px){View v=new View(this);box.addView(v,new LinearLayout.LayoutParams(1,dp(px)));}
  private Button button(String title,boolean hot){Button b=new Button(this);b.setText(title);b.setAllCaps(false);b.setTransformationMethod(null);
    b.setTextSize(16);b.setTextColor(hot?bg:paper);b.setMinHeight(dp(48));b.setTypeface(Typeface.DEFAULT,Typeface.BOLD);
    GradientDrawable d=new GradientDrawable();d.setColor(hot?copper:0xff2a333c);d.setCornerRadius(dp(10));if(!hot)d.setStroke(dp(1),0xff485362);b.setBackground(d);
    LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2);box.addView(b,p);return b;}
  @Override public void onCreate(Bundle saved){
    super.onCreate(saved);getWindow().setStatusBarColor(bg);getWindow().setNavigationBarColor(bg);
    ScrollView sc=new ScrollView(this);sc.setFillViewport(true);sc.setBackgroundColor(bg);setContentView(sc);
    box=new LinearLayout(this);box.setOrientation(LinearLayout.VERTICAL);box.setGravity(Gravity.CENTER_VERTICAL);box.setPadding(dp(25),dp(28),dp(25),dp(24));sc.addView(box);
    sc.setOnApplyWindowInsetsListener((v,wi)->{box.setPadding(dp(25)+wi.getSystemWindowInsetLeft(),dp(24)+wi.getSystemWindowInsetTop(),dp(25)+wi.getSystemWindowInsetRight(),dp(22)+wi.getSystemWindowInsetBottom());return wi;});
    TextView tag=text("STACK  /  ARCADE     •     ЛР 05",12,copper,true);tag.setLetterSpacing(.15f);box.addView(tag);gap(15);
    box.addView(text("Stack AR",34,paper,true));box.addView(text("Башня • Marker AR",22,0xffc7d7cc,false));gap(12);
    box.addView(text("Игра находится внутри APK. Играй в приложении или используй Chrome, если встроенная камера не работает. Интернет не нужен.",16,mute,false));
    gap(17);Button nativePlay=button("Играть в приложении",true);nativePlay.setOnClickListener(v->startActivity(new Intent(this,StackWebActivity.class)));gap(9);play=button("Запасной режим: Google Chrome",false);play.setOnClickListener(v->launch());gap(9);
    Button stop=button("Остановить локальную игру",false);stop.setOnClickListener(v->{pendingUrl=null;waiting=false;play.setEnabled(true);stopService(new Intent(this,GameService.class));status.setText("Сервер остановлен. Для новой игры нажмите «Играть».");});
    if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED){
      gap(9);Button notif=button("Разрешить кнопку «Стоп» в шторке",false);notif.setOnClickListener(v->requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},45));
    }
    gap(20);status=text("Новый режим Marker AR работает с камерой Chrome и квадратной меткой, а не с ARCore. Откройте метку на другом экране или распечатайте её. Разрешите камеру в Android при первом использовании.",14,mute,false);status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);box.addView(status);
  }
  @Override protected void onResume(){super.onResume();active=true;if(pendingUrl!=null)openReady();}
  @Override protected void onPause(){active=false;super.onPause();}
  private boolean chromeAvailable(){try{return getPackageManager().getApplicationInfo(CHROME,0).enabled;}catch(PackageManager.NameNotFoundException e){return false;}}
  private void launch(){
    if(waiting)return;if(!chromeAvailable()){status.setText("Обычный Google Chrome (com.android.chrome) не найден или отключён. Включите либо установите его и снова нажмите «Играть».");return;}
    waiting=true;play.setEnabled(false);status.setText("Подготавливаю локальные файлы игры…");
    ResultReceiver answer=new ResultReceiver(new Handler(Looper.getMainLooper())) {
      @Override protected void onReceiveResult(int code,Bundle data){
        if(isFinishing()||isDestroyed()||!waiting)return;
        waiting=false;play.setEnabled(true);
        if(code!=1||data==null){status.setText("Не удалось открыть локальный сервер. Нажмите «Остановить» и попробуйте ещё раз.");return;}
        int port=data.getInt("port",0);if(port<18835||port>18840){status.setText("Не удалось получить локальный адрес.");return;}
        pendingUrl="http://127.0.0.1:"+port+"/?v=1";if(active)openReady();
      }
    };
    Intent service=new Intent(this,GameService.class).setAction(GameService.START).putExtra(GameService.REPLY,answer);
    try{startForegroundService(service);}catch(RuntimeException e){waiting=false;play.setEnabled(true);status.setText("Android не разрешил запустить локальный сервис. Оставьте лаунчер открытым и повторите.");}
  }
  private void openReady(){
    String url=pendingUrl;if(url==null)return;pendingUrl=null;Intent i=new Intent(Intent.ACTION_VIEW,Uri.parse(url));i.addCategory(Intent.CATEGORY_BROWSABLE);i.setPackage(CHROME);
    try{startActivity(i);status.setText("Открыто в Chrome: "+url+"\nИгра работает, пока включён локальный сервис. Остановить его можно здесь или через уведомление.");}
    catch(ActivityNotFoundException|SecurityException e){stopService(new Intent(this,GameService.class));status.setText("Не удалось открыть обычный Google Chrome. Проверьте, что он установлен и включён.");}
  }
}
