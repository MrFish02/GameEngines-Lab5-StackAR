package org.stackar.game;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;

/** Статика из доверенного списка APK. Нет прокси, записи, интерфейса управления или доступа к файлам телефона. */
public final class LoopbackServer implements Closeable {
  public interface Content { InputStream open(String name) throws IOException; }
  public static final class Entry {
    public final long size; public final String mime;
    Entry(long s, String m){size=s;mime=m;}
  }
  public static Map<String,Entry> readIndex(InputStream index) throws IOException {
    HashMap<String,Entry> entries=new HashMap<>();
    try(BufferedReader r=new BufferedReader(new InputStreamReader(index,StandardCharsets.UTF_8))) {
      String s;while ((s=r.readLine())!=null) {
        String[] f=s.split("\\t",3);
        if(f.length!=3 || !f[0].matches("[A-Za-z0-9_./-]+") || f[0].contains("..") || f[0].startsWith("/") || !f[2].matches("[A-Za-z0-9/+.;= -]+"))throw new IOException("Invalid asset catalog");
        long size=Long.parseLong(f[1]);if(size<0||entries.put(f[0],new Entry(size,f[2]))!=null)throw new IOException("Invalid asset size or duplicate");
      }
    }
    if(!entries.containsKey("index.html"))throw new IOException("Index is missing");
    return Collections.unmodifiableMap(entries);
  }

  private final Content content; private final Map<String,Entry> entries;
  private final ServerSocket http;private final String authority;private final Thread acceptor;
  private final AtomicBoolean closed=new AtomicBoolean(false);
  private final Set<Socket> clients=Collections.newSetFromMap(new ConcurrentHashMap<Socket,Boolean>());
  private final ThreadPoolExecutor workers=new ThreadPoolExecutor(1,4,20L,TimeUnit.SECONDS,new ArrayBlockingQueue<Runnable>(24),r->{Thread t=new Thread(r,"PocketHttp");t.setDaemon(true);return t;});
  public LoopbackServer(Content source,Map<String,Entry> entries,int preferredPort)throws IOException{
    content=source;this.entries=entries;
    ServerSocket listener=null;IOException last=null;
    for(int i=0;i<(preferredPort==0?1:6);i++) {
      ServerSocket candidate=new ServerSocket();try{
        candidate.setReuseAddress(false);
        candidate.bind(new InetSocketAddress(InetAddress.getByAddress(new byte[]{127,0,0,1}),preferredPort==0?0:preferredPort+i),16);
        listener=candidate;break;
      }catch(IOException e){last=e;candidate.close();}
    }
    if(listener==null)throw new IOException("No free local port",last);
    http=listener;authority="127.0.0.1:"+http.getLocalPort();
    acceptor=new Thread(this::accept,"PocketAccept");acceptor.setDaemon(true);acceptor.start();
  }
  public String url(){return "http://"+authority+"/";}
  public int port(){return http.getLocalPort();}
  private void accept(){
    try{while(!closed.get()){
      Socket s=http.accept();s.setSoTimeout(3500);
      if(!s.getInetAddress().isLoopbackAddress()){s.close();continue;}clients.add(s);
      try{workers.execute(()->{try(Socket current=s){serve(current);}catch(IOException ignored){}finally{clients.remove(s);}});}
      catch(RejectedExecutionException full){clients.remove(s);s.close();}
    }}catch(IOException ignored){/* stop() закрывает accept. */}
  }
  private static String line(InputStream in,int max)throws IOException {
    ByteArrayOutputStream a=new ByteArrayOutputStream();int ch;
    while((ch=in.read())!=-1){if(ch=='\n')break;if(ch!='\r')a.write(ch);if(a.size()>max)throw new IOException("Long request");}
    if(ch==-1 && a.size()==0)return null;return a.toString("US-ASCII");
  }
  private static void headers(OutputStream out,String status,String mime,long len,String extra)throws IOException{
    String h="HTTP/1.1 "+status+"\r\nContent-Type: "+mime+"\r\nContent-Length: "+len+"\r\nConnection: close\r\nCache-Control: no-cache\r\nX-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\nCross-Origin-Resource-Policy: same-origin\r\nPermissions-Policy: camera=(self), microphone=(), xr-spatial-tracking=(self)\r\n"+extra+"\r\n";
    out.write(h.getBytes(StandardCharsets.US_ASCII));
  }
  private void serve(Socket s)throws IOException{
    BufferedInputStream in=new BufferedInputStream(s.getInputStream()); OutputStream out=s.getOutputStream();
    String first=line(in,2048);if(first==null)return;String[] r=first.split(" ",-1);
    if(r.length!=3 || !("HTTP/1.1".equals(r[2])||"HTTP/1.0".equals(r[2]))){headers(out,"400 Bad Request","text/plain",0,"");return;}
    boolean head="HEAD".equals(r[0]);if(!head&&!"GET".equals(r[0])){headers(out,"405 Method Not Allowed","text/plain",0,"Allow: GET, HEAD\r\n");return;}
    String host=null,range=null;int n=0,total=0;
    for(;;){String f=line(in,4096);if(f==null)return;if(f.isEmpty())break;if(++n>50||(total+=f.length())>14000){headers(out,"431 Request Header Fields Too Large","text/plain",0,"");return;}
      int pos=f.indexOf(':');if(pos<1){headers(out,"400 Bad Request","text/plain",0,"");return;}
      String k=f.substring(0,pos),v=f.substring(pos+1).trim();if("host".equalsIgnoreCase(k)){if(host!=null){headers(out,"400 Bad Request","text/plain",0,"");return;}host=v;}else if("range".equalsIgnoreCase(k))range=v;
    }
    if(!authority.equals(host)){headers(out,"400 Bad Request","text/plain",0,"");return;}
    int q=r[1].indexOf('?');String path=q<0?r[1]:r[1].substring(0,q);
    if("/".equals(path))path="/index.html";
    if(path.length()<2||!path.startsWith("/")){headers(out,"404 Not Found","text/plain",0,"");return;}
    String name=path.substring(1);Entry ent=entries.get(name);
    if(ent==null){headers(out,"404 Not Found","text/plain",0,"");return;}
    long start=0,end=ent.size-1;boolean subset=false;
    if(range!=null&&range.startsWith("bytes=")&&range.indexOf(',')<0){
      String spec=range.substring(6);int dash=spec.indexOf('-');
      try{if(dash<0)throw new NumberFormatException();
        if(dash==0){long suffix=Long.parseLong(spec.substring(1));if(suffix<=0)throw new NumberFormatException();start=Math.max(0,ent.size-suffix);}
        else{start=Long.parseLong(spec.substring(0,dash));if(dash<spec.length()-1)end=Math.min(end,Long.parseLong(spec.substring(dash+1)));}
        if(start<0||end<start||start>=ent.size)throw new NumberFormatException();subset=true;
      }catch(NumberFormatException e){headers(out,"416 Range Not Satisfiable","text/plain",0,"Content-Range: bytes */"+ent.size+"\r\n");return;}
    }
    long length=end-start+1;String rangeHdr="Accept-Ranges: bytes\r\n"+(subset?"Content-Range: bytes "+start+"-"+end+"/"+ent.size+"\r\n":"");
    if(head){headers(out,subset?"206 Partial Content":"200 OK",ent.mime,length,rangeHdr);return;}
    try(InputStream f=content.open(name)){
      for(long left=start;left>0;){long skip=f.skip(left);if(skip>0)left-=skip;else if(f.read()!=-1)left--;else throw new EOFException();}
      headers(out,subset?"206 Partial Content":"200 OK",ent.mime,length,rangeHdr);
      byte[] buf=new byte[16384];long remaining=length;while(remaining>0){int read=f.read(buf,0,(int)Math.min(buf.length,remaining));if(read<0)break;out.write(buf,0,read);remaining-=read;}
    }
  }
  @Override public void close(){
    if(!closed.compareAndSet(false,true))return;
    try{http.close();}catch(IOException ignored){}
    for(Socket s:clients)try{s.close();}catch(IOException ignored){}
    workers.shutdownNow();
  }
}
