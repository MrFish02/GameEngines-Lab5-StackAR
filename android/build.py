"""Assemble the native launcher with original production marker AR from a verified local release, without Gradle network dependencies."""
from pathlib import Path, PurePosixPath
import argparse, os, re, sys, subprocess, zipfile, shutil, tempfile, hashlib, mimetypes, time, json
from html.parser import HTMLParser
base=Path(__file__).resolve().parent
def sha(data): return hashlib.sha256(data).hexdigest()
MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.json':'application/json','.webmanifest':'application/manifest+json','.glb':'model/gltf-binary','.gltf':'model/gltf+json','.bin':'application/octet-stream','.wasm':'application/wasm','.woff2':'font/woff2','.woff':'font/woff','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.jpeg':'image/jpeg','.ico':'image/x-icon','.ogg':'audio/ogg','.wav':'audio/wav','.mp3':'audio/mpeg','.ktx2':'image/ktx2','.basis':'application/octet-stream','.hdr':'application/octet-stream'}
def static_files(zpath):
  zpath=Path(zpath)
  with zipfile.ZipFile(zpath) as z:
    roots=[n[:-len('index.html')] for n in z.namelist() if n=='index.html' or n.endswith('/index.html')]
    roots=[r for r in roots if any(n.startswith(r+'assets/') and n.endswith('.js') for n in z.namelist())]
    if len(roots)!=1: raise ValueError('Select ZIP with one built index.html and assets/: '+str(roots))
    prefix=roots[0];files={};credits={}
    for info in z.infolist():
      if info.is_dir() or not info.filename.startswith(prefix):continue
      name=info.filename[len(prefix):];p=PurePosixPath(name);ll=name.lower()
      if p.is_absolute() or '..' in name or '\\' in name:raise ValueError('Invalid member name')
      if name=='index.html' or ('/' not in name and p.suffix.lower() in set(MIME)-{'.html','.js','.mjs'}) or (name.startswith(('assets/','textures/','models/','sounds/','fonts/','art/','audio/')) and p.suffix.lower() in MIME):
        if not re.fullmatch(r'[A-Za-z0-9_./-]+',name) or info.file_size>50_000_000 or name in files:raise ValueError('Invalid web asset: '+name)
        files[name]=z.read(info)
      elif '/' not in name and ('license' in ll or 'notice' in ll or 'credits' in ll) and p.suffix.lower() in ['.txt','.md']:
        credits[name]=z.read(info)
      else:raise ValueError('Unexpected release asset: '+name)
    if 'index.html' not in files or not any(f.endswith('.js') for f in files):raise ValueError('Missing production web bundle')
    if sum(map(len,files.values()))>100_000_000:raise ValueError('Unexpected packaged size')
    class Links(HTMLParser):
      def handle_starttag(self,tag,attrs):
        at=dict(attrs);candidate=at.get('src') if tag in ('script','img','source') else (at.get('href') if tag=='link' else None)
        if candidate and not candidate.startswith(('data:','#')):
          ref=candidate.split('?',1)[0].split('#',1)[0].removeprefix('./').lstrip('/')
          if ref not in files:raise ValueError('Production HTML resource not bundled: '+candidate)
    Links().feed(files['index.html'].decode('utf-8-sig'))
    if len(z.namelist())>1000:raise ValueError('Unexpected distribution')
    return files,credits
def toolchain():
  android=os.environ.get('ANDROID_SDK_ROOT') or os.environ.get('ANDROID_HOME')
  if android:
    d=Path(android); return d/'build-tools'/'35.0.1',d/'platforms'/'android-35'/'android.jar'
  raise RuntimeError('Set ANDROID_SDK_ROOT (SDK platform android-35, build-tools 35.0.1)')
def main():
  ap=argparse.ArgumentParser();ap.add_argument('--web-zip',required=True);ap.add_argument('--sha256',required=True);ap.add_argument('--out',required=True);ap.add_argument('--fixture',action='store_true');ap.add_argument('--keystore');args=ap.parse_args()
  web=Path(args.web_zip).resolve(); expected=args.sha256.lower(); real=sha(web.read_bytes())
  if not re.fullmatch('[a-f0-9]{64}',expected) or real!=expected:raise ValueError('Unverified web build')
  out=Path(args.out).resolve();out.mkdir(parents=True,exist_ok=True)
  stage=Path(tempfile.mkdtemp(prefix='stage-',dir=out));files,credits=static_files(web)
  bt,platform=toolchain(); os.environ['LC_ALL']='C.UTF-8';
  java=shutil.which('java'); keytool=shutil.which('keytool');assert java and keytool and platform.is_file()
  def run(*cmd):subprocess.run(list(map(str,cmd)),check=True)
  def get(*cmd):return subprocess.check_output(list(map(str,cmd)),stderr=subprocess.STDOUT,text=True)
  av=stage/'assets';(av/'www').mkdir(parents=True);(av/'credits').mkdir()
  for name,data in files.items():
    p=av/'www'/name;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(data)
  for n,b in credits.items():(av/'credits'/n).write_bytes(b)
  index=''.join(f"{n}\t{len(d)}\t{MIME[Path(n).suffix.lower()]}\n" for n,d in sorted(files.items()))
  (av/'web-index.tsv').write_text(index,encoding='utf-8')
  provenance={'bundle_sha256':real,'fixture_only':args.fixture,'assets':{n:{'bytes':len(d),'sha256':sha(d)} for n,d in sorted(files.items())},'launcher':'Stack AR (embedded WebView and optional Chrome/loopback)'}
  (av/'bundle.json').write_text(json.dumps(provenance,indent=2),encoding='utf-8'); (out/'WEB_CONTENTS.json').write_text(json.dumps(provenance,indent=2),encoding='utf-8')
  gen=stage/'gen';cls=stage/'classes';dex=stage/'dex';gen.mkdir();cls.mkdir();dex.mkdir()
  run(bt/'aapt2','compile','--dir',base/'res','-o',stage/'res.zip')
  run(bt/'aapt2','link','-I',platform,'--manifest',base/'AndroidManifest.xml','-A',av,'--java',gen,'--min-sdk-version','26','--target-sdk-version','35','-o',stage/'res.apk',stage/'res.zip')
  javac=[shutil.which('javac')] if shutil.which('javac') else [java,'-m','jdk.compiler/com.sun.tools.javac.Main']
  run(*javac,'-encoding','UTF-8','-source','8','-target','8','-Xlint:-options','-bootclasspath',str(bt/'core-lambda-stubs.jar')+os.pathsep+str(platform),'-d',cls,*sorted((base/'java').rglob('*.java')),*sorted(gen.rglob('*.java')))
  with zipfile.ZipFile(stage/'compiled.jar','w') as z:
    for f in sorted(cls.rglob('*.class')):z.write(f,f.relative_to(cls).as_posix())
  run(bt/'d8','--min-api','26','--lib',platform,'--output',dex,stage/'compiled.jar')
  with zipfile.ZipFile(stage/'res.apk','a') as z:z.write(dex/'classes.dex','classes.dex',compress_type=zipfile.ZIP_DEFLATED)
  run(bt/'zipalign','-f','-p','4',stage/'res.apk',stage/'aligned.apk')
  # The development private key is deliberately not included in any deliverable.
  keys=Path(args.keystore).resolve() if args.keystore else base.parent/'.signing'/'stack-lab-debug.p12'
  keys.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
  if not keys.exists():
    run(keytool,'-genkeypair','-noprompt','-storetype','PKCS12','-keystore',keys,'-storepass','android','-keypass','android','-alias','stackdebug','-keyalg','RSA','-keysize','2048','-validity','3650','-dname','CN=Stack AR Lab Debug, O=Stack Coursework')
    keys.chmod(0o600)
  apk=out/('TEST_ONLY_STACK_FIXTURE.apk' if args.fixture else 'Stack_AR.apk')
  run(bt/'apksigner','sign','--ks',keys,'--ks-key-alias','stackdebug','--ks-pass','pass:android','--key-pass','pass:android','--v4-signing-enabled','false','--out',apk,stage/'aligned.apk')
  sig=get(bt/'apksigner','verify','--verbose','--print-certs',apk)
  alignment=get(bt/'zipalign','-c','-v','4',apk).strip().splitlines()[-1]
  dump=get(bt/'aapt','dump','badging',apk); manifest=get(bt/'aapt','dump','xmltree',apk,'AndroidManifest.xml');
  asserts=['org.stackar.game','targetSdkVersion:\'35\'','org.stackar.game.MainActivity']
  assert all(f in dump for f in asserts) and "versionCode='10001'" in dump and "android.permission.CAMERA" in dump
  assert 'Verified using v2 scheme (APK Signature Scheme v2): true' in sig and 'Verified using v3 scheme (APK Signature Scheme v3): true' in sig, sig
  with zipfile.ZipFile(apk) as z:
    assert z.testzip() is None
    listed=sorted(n[11:] for n in z.namelist() if n.startswith('assets/www/'));assert listed==sorted(files)
    for n,d in files.items():assert z.read('assets/www/'+n)==d
  (out/'APK_VERIFICATION.txt').write_text(sig+'\n'+alignment+'\n\n'+dump+'\n\n'+manifest,encoding='utf-8')
  print(json.dumps({'apk':str(apk),'sha256':sha(apk.read_bytes()),'bytes':apk.stat().st_size,'web_assets':len(files),'fixture_only':args.fixture,'alignment':alignment}),flush=True)
if __name__=='__main__':main()
