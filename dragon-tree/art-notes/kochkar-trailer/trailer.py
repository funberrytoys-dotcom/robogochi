"""Trailer of the dragon game in the blog's paper style (reels-pipeline/STYLE.md §4): game takes on the whole frame,
torn strips slam in, cut-out letters, Codex's dragons in polaroids on kraft rays, the end card with confetti.
    python record.cjs (node)  -> takes/*.mp4   (the game filmed by itself)
    python trailer.py         -> trailer.mp4 + qa/trailer_sheet.jpg
    python trailer.py sheet   -> only the contact sheet (a frame at every change)"""
import importlib.util,sys,subprocess,math,random,functools
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw,ImageFilter

HERE=Path(__file__).resolve().parent;TAKES=HERE/'takes'
GAME=HERE.parents[1]
INST=Path(r'C:\Users\serge\Documents\CC PROJECTS\AI бизнес INST')
spec=importlib.util.spec_from_file_location('mc',INST/'СОЦСЕТИ'/'карусели'/'make_carousel.py')
mc=importlib.util.module_from_spec(spec);spec.loader.exec_module(mc)
W,H,FPS,SR=1080,1920,30,48000
mc.W,mc.H=W,H
INK,RED,PAPER,YEL,TEAL,PINK,BLUE,ORANGE,GREEN=mc.INK,mc.RED,mc.PAPER,mc.YEL,mc.TEAL,mc.PINK,mc.BLUE,mc.ORANGE,mc.GREEN
SFX=INST/'reel-how02-idei'/'audio'/'sfx'
LIB=INST/'reels-pipeline'/'assets'/'music'/'library'
LEAVES=GAME/'музыка'/'Dragon in the Leaves.mp3'
EPIC=LIB/'19A Epic For No Reason.mp3'
VOICE=GAME/'art-notes'/'kochkar-island'
MASTERS=GAME/'art-notes'/'tripo-atlas-2026-11-28'/'masters'

# ---------- the cut: (start, end, take, offset in the take) ----------
CUTS=[(0.0,3.0,'egg',0.2),(3.0,6.4,'hatch',0.0),(6.4,8.8,'baby',0.3),(8.8,11.2,'feed',0.6),(11.2,13.4,'sleep',1.2),
      (13.4,15.8,'teen',0.0),(15.8,19.6,'elder',0.0),(19.6,23.6,'fly',1.2),(23.6,26.8,'upgrade',0.25)]
COLLECT=(26.8,31.6);END=(31.6,35.8);TOTAL=END[1]
# strips: (time, until, text, bg, fg, y, size, rot)
STRIPS=[(0.35,3.0,'В ЭТОМ ЯЙЦЕ',PAPER,INK,420,118,-2),(1.2,3.0,'ТВОЙ ДРАКОН',YEL,INK,590,142,1.5),
        (3.15,4.65,'ТУК-ТУК…',INK,PAPER,470,112,-1.5),(4.7,6.4,'ВЫЛУПИЛСЯ!',PINK,PAPER,470,152,2),
        (6.85,8.8,'МАЛЫШ',TEAL,PAPER,650,112,-2),
        (8.9,11.2,'КОРМИ',RED,PAPER,470,150,-2),
        (11.3,13.4,'УКЛАДЫВАЙ',BLUE,PAPER,420,128,1.5),(11.55,13.4,'СПАТЬ',PAPER,INK,590,128,-1.5),
        (13.5,15.8,'РАСТЁТ…',YEL,INK,440,140,-2),
        (15.85,19.6,'…И СТАНЕТ',INK,PAPER,400,110,1.5),(16.15,19.6,'ВЫСШИМ!',RED,PAPER,575,168,-2),
        (19.7,23.6,'ПОКОРЯЕТ НЕБО',TEAL,PAPER,440,128,2),
        (23.7,26.8,'ПРОКАЧИВАЙ',YEL,INK,410,132,-2),(23.95,26.8,'ОСТРОВ И ДРЕВО',PAPER,INK,580,118,1.5),
        (26.9,31.6,'СОБЕРИ',PINK,PAPER,360,132,-2),(27.15,31.6,'ВСЮ СТАЮ',YEL,INK,530,140,1.5)]
RANSOM=[(6.5,8.8,'КОЧКАРЬ',430,150,11)]

# ---------- pictures ----------
@functools.lru_cache(None)
def strip_img(text,size,bg,fg,seed,rot):
    f=mc.HEAD(size)
    while f.getlength(text)+size*0.56>880 and size>40:size-=4;f=mc.HEAD(size)
    w,h=int(f.getlength(text)+size*0.56),int(size*1.16)
    im=mc.torn(w,h,bg,seed);ImageDraw.Draw(im).text((20+w/2,20+h/2+size*0.03),text,font=f,fill=fg,anchor='mm')
    im=im.rotate(rot,resample=Image.BICUBIC,expand=True)
    sh=Image.new('RGBA',(im.width+40,im.height+40));a=im.split()[3].point(lambda v:v*90//255)
    sh.paste((20,12,4,255),(25,29),a);sh=sh.filter(ImageFilter.GaussianBlur(10));sh.alpha_composite(im,(20,20));return sh
@functools.lru_cache(None)
def ransom_img(text,size,seed):
    im=mc.ransom(text,size,seed)
    while im.width>940 and size>40:size-=8;im=mc.ransom(text,size,seed)
    out=Image.new('RGBA',(im.width+60,im.height+60));mc.shadowed(out,im,30,24,blur=10,off=(5,9),alpha=80);return out
def slam(base,im,cx,cy,dt):
    """STYLE §4: the strip flies in from a bigger size («шлепок»): 1.38 -> 0.95 -> 1.0 in 0.16 s."""
    if dt<0:return
    k=1.0 if dt>=0.16 else (1.38-0.43*(dt/0.1) if dt<0.1 else 0.95+0.05*((dt-0.1)/0.06))
    a=min(1.0,dt/0.05)
    if abs(k-1)>1e-3:im=im.resize((max(1,int(im.width*k)),max(1,int(im.height*k))),Image.BICUBIC)
    if a<1:im=im.copy();im.putalpha(im.split()[3].point(lambda v:int(v*a)))
    base.alpha_composite(im,(int(cx-im.width/2),int(cy-im.height/2)))
@functools.lru_cache(None)
def vignette():
    vg=Image.new('L',(W,H),0);ImageDraw.Draw(vg).ellipse((-240,-200,W+240,H+200),fill=255);vg=vg.filter(ImageFilter.GaussianBlur(170))
    im=Image.new('RGBA',(W,H),(30,18,8,0));im.putalpha(vg.point(lambda v:95-v*95//255));return im
@functools.lru_cache(None)
def shade():
    a=np.zeros(H,np.float32);a[:300]=np.linspace(.32,0,300);a[H-420:]=np.linspace(0,.42,420)
    im=np.zeros((H,W,4),np.uint8);im[...,3]=(a[:,None]*255).astype(np.uint8);return Image.fromarray(im,'RGBA')
GRAIN=[]
def grain(i):
    if not GRAIN:
        r=np.random.default_rng(7)
        for _ in range(4):
            n=r.normal(0,1,(H//2,W//2)).astype(np.float32);g=np.clip(128+n*22,0,255).astype(np.uint8)
            im=Image.fromarray(g,'L').resize((W,H),Image.BILINEAR).convert('RGBA');im.putalpha(14);GRAIN.append(im)
    return GRAIN[i%4]
@functools.lru_cache(None)
def kraft_rays(seed=77):return mc.background(seed,rays=True)
def polaroid_img(path,box,rot,seed):
    layer=Image.new('RGBA',(box+260,box+330));mc.polaroid(layer,path,layer.width/2,60,(box,box),rot,None,seed,fy=0.5)
    bb=layer.getbbox();return layer.crop(bb)
ATLAS=GAME/'art-notes'/'tripo-atlas-2026-11-28'
def pick_dragons():
    """Codex's dragons, one big dragon per card (side views), many lines and ages."""
    want=[('v','moss-0'),('d','ember/2'),('d','coral/1'),('d','moon/3'),('d','sun/0'),('d','storm/2'),('d','hydra/3'),('v','nectar'),
          ('d','dew/1'),('d','silk/2'),('d','leaf/3'),('v','puddle'),('d','coral/3'),('d','wyvern/2'),('v','berry'),('d','moon/1'),('d','sun/3'),('v','moss-2')]
    out=[]
    for kind,k in want:
        p=(ATLAS/'variants'/'winged-11-29'/k/'02-left.png') if kind=='v' else (ATLAS/'dragons'/k/'02-left.png')
        if p.exists():out.append(p)
    return out
@functools.lru_cache(None)
def collect_cards():
    r=random.Random(21);cards=[]
    spots=[(250,820),(800,860),(530,1000),(230,1200),(820,1230),(520,1380),(300,940),(760,1050),(540,800),(220,1420),(850,1440),(560,1180),
           (360,1080),(700,1320),(470,900),(260,1320),(820,980),(540,1500)]
    for i,p in enumerate(pick_dragons()):
        im=polaroid_img(p,300,r.uniform(-11,11),i);cards.append((im,spots[i%len(spots)]))
    return cards
@functools.lru_cache(None)
def end_base():
    base=kraft_rays(91).copy()
    st=strip_img('ИГРА-ТАМАГОЧИ ОТ TOYSBERRY',64,INK,PAPER,4,1.5);base.alpha_composite(st,(W//2-st.width//2,250))
    return base
@functools.lru_cache(None)
def end_title():
    layer=Image.new('RGBA',(W,700));
    old=mc.H;mc.H=700;mc.ransom_block(layer,'ДРЕВО\nДРАКОНОВ',350,seed=7,size=172);mc.H=old;return layer.crop(layer.getbbox())
@functools.lru_cache(None)
def stamp():
    f=mc.HEAD(150);t='СКОРО';w=int(f.getlength(t))+90;h=210
    im=Image.new('RGBA',(w,h));d=ImageDraw.Draw(im)
    d.rounded_rectangle((8,8,w-8,h-8),18,outline=RED+(255,),width=12);d.text((w/2,h/2+6),t,font=f,fill=RED+(255,),anchor='mm')
    a=np.array(im);rng=np.random.default_rng(3);holes=rng.random(a.shape[:2])<0.10;a[...,3]=np.where(holes,a[...,3]//3,a[...,3])   # worn ink
    return Image.fromarray(a).rotate(-8,resample=Image.BICUBIC,expand=True)
@functools.lru_cache(None)
def logo():
    lg=Image.open(mc.LOGO).convert('RGBA');return lg.resize((300,int(lg.height*300/lg.width)),Image.LANCZOS)

class Take:
    def __init__(s,name,t0):
        s.p=subprocess.Popen(['ffmpeg','-v','error','-ss',f'{t0:.3f}','-i',str(TAKES/f'{name}.mp4'),'-f','rawvideo','-pix_fmt','rgb24','-'],stdout=subprocess.PIPE)
        s.last=None
    def next(s):
        raw=s.p.stdout.read(W*H*3)
        if len(raw)==W*H*3:s.last=Image.frombuffer('RGB',(W,H),raw,'raw','RGB',0,1)
        return s.last
    def close(s):s.p.stdout.close();s.p.kill()

def frame_at(t,takes):
    for a,b,name,off in CUTS:
        if a<=t<b:
            if name not in takes:takes[name]=Take(name,off)
            base=takes[name].next().convert('RGBA');base.alpha_composite(shade());break
    else:
        if COLLECT[0]<=t<COLLECT[1]:
            base=kraft_rays(77).copy()
            for i,(im,(cx,cy)) in enumerate(collect_cards()):
                st=COLLECT[0]+0.22+i*0.24
                if t>=st:slam(base,im,cx,cy,t-st)
        else:
            base=end_base().copy();e=t-END[0]
            ti=end_title();slam(base,ti,W/2,820,e-0.1)
            if e>1.0:slam(base,stamp(),W/2+200,1290,e-1.0)
            if e>1.4:
                lg=logo();a=min(1,(e-1.4)/0.3);l2=lg.copy();l2.putalpha(l2.split()[3].point(lambda v:int(v*a)))
                base.alpha_composite(l2,(W//2-lg.width//2-190,1150))
            r=random.Random(9);d=ImageDraw.Draw(base)
            for i in range(110):
                x=r.uniform(0,W);y=-60+(r.uniform(0,1)+e*0.42)*(H*0.95);c=[YEL,RED,TEAL,BLUE,PINK,ORANGE][i%6]
                if 0<y<H:d.rectangle((x,y,x+r.randint(10,22),y+r.randint(6,14)),fill=c)
    for (t0,t1,text,bg,fg,y,size,rot) in STRIPS:
        if t0<=t<t1:slam(base,strip_img(text,size,bg,fg,sum(map(ord,text))%97,rot),W/2,y,t-t0)
    for (t0,t1,text,y,size,seed) in RANSOM:
        if t0<=t<t1:slam(base,ransom_img(text,size,seed),W/2,y,t-t0)
    base.alpha_composite(vignette())
    return base

def render(sheet_only=False):
    n=int(TOTAL*FPS);takes={}
    marks=sorted({a for a,_,_,_ in CUTS}|{COLLECT[0],END[0]}|{s[0]+0.3 for s in STRIPS}|{TOTAL-0.5})
    want={int(m*FPS) for m in marks};thumbs=[]
    enc=None if sheet_only else subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',str(FPS),'-i','-',
        '-c:v','libx264','-preset','medium','-crf','17','-pix_fmt','yuv420p',str(HERE/'_video.mp4')],stdin=subprocess.PIPE)
    for i in range(n):
        t=i/FPS;im=frame_at(t,takes);im.alpha_composite(grain(i))
        rgb=im.convert('RGB')
        if enc:enc.stdin.write(rgb.tobytes())
        if i in want:thumbs.append(rgb.resize((216,384)))
    for tk in takes.values():tk.close()
    if enc:enc.stdin.close();enc.wait()
    cols=8;rows=math.ceil(len(thumbs)/cols);sheet=Image.new('RGB',(cols*216,rows*384),'black')
    for k,th in enumerate(thumbs):sheet.paste(th,((k%cols)*216,(k//cols)*384))
    (HERE/'qa').mkdir(exist_ok=True);sheet.save(HERE/'qa'/'trailer_sheet.jpg',quality=85)

# ---------- sound ----------
def pcm(path,ss=0,t=None,rate=1.0):
    a=['ffmpeg','-v','error','-ss',f'{ss:.3f}']+(['-t',f'{t:.3f}'] if t else [])+['-i',str(path),'-ac','2','-ar',str(SR)]+(['-af',f'atempo={rate}'] if rate!=1 else [])+['-f','f32le','-']
    return np.frombuffer(subprocess.run(a,capture_output=True).stdout,np.float32).reshape(-1,2).copy()
def place(mix,x,t,gain_db):
    a=int(t*SR);g=10**(gain_db/20);m=min(len(x),len(mix)-a)
    if m>0:mix[a:a+m]+=x[:m]*g
def fade(x,fin,fout):
    n=len(x);e=np.ones(n,np.float32)
    if fin:k=int(fin*SR);e[:k]=np.linspace(0,1,k)
    if fout:k=int(fout*SR);e[n-k:]=np.minimum(e[n-k:],np.linspace(1,0,k))
    return x*e[:,None]
def audio():
    n=int(TOTAL*SR);mix=np.zeros((n,2),np.float32)
    place(mix,fade(pcm(LEAVES,0,14.8),.4,1.2),0,-11)                   # the game's own theme: egg, baby, care
    place(mix,fade(pcm(EPIC,12.9,TOTAL-14.6),.25,1.4),14.6,-6)          # 19A: the lull, then the drop on the elder's flash (16.15)
    s=lambda name:SFX/name
    for t in (3.25,3.8,4.3):place(mix,pcm(s('pop.mp3')),t,-14)          # three taps on the egg
    place(mix,pcm(s('magic_sparkle.mp3')),4.62,-10);place(mix,pcm(VOICE/'baby-voice'/'baby-hatch.mp3'),4.75,-4)
    place(mix,pcm(VOICE/'baby-voice'/'baby-purr.mp3'),6.7,-5)
    place(mix,pcm(s('game_eat_sound.wav')),9.7,-10);place(mix,pcm(s('game_eat_sound.wav')),10.3,-11)
    place(mix,pcm(VOICE/'baby-voice'/'baby-yawn.mp3'),11.35,-6);place(mix,pcm(s('pillow.mp3')),12.2,-14)
    place(mix,pcm(s('power_up.mp3')),13.6,-9);place(mix,pcm(VOICE/'baby-voice'/'baby-roar.mp3'),14.2,-7)
    place(mix,pcm(s('riser.mp3')),14.6,-13)
    place(mix,pcm(s('boom.wav')),16.12,-6);place(mix,pcm(VOICE/'kochkar-roar.mp3'),16.4,-5)
    place(mix,pcm(s('whoosh_big.mp3')),19.55,-10)
    for t in (20.1,21.1,22.1):place(mix,pcm(s('flap.wav')),t,-12)
    for t in (23.75,24.95,26.15):place(mix,pcm(s('levelup.mp3')),t,-12);place(mix,pcm(s('magic_sparkle.mp3')),t+.05,-14)
    for st in STRIPS:place(mix,pcm(s('slap.mp3')),st[0],-17)
    for i in range(len(pick_dragons())):place(mix,pcm(s('pop.mp3'),rate=1.0),COLLECT[0]+0.22+i*0.24,-15 if i%2 else -17)
    place(mix,pcm(s('choir_sting.mp3')),END[0]+.05,-6);place(mix,pcm(s('confetti.mp3')),END[0]+.1,-10);place(mix,pcm(s('stamp.mp3')),END[0]+1.0,-8)
    raw=HERE/'_mix.f32';mix.astype(np.float32).tofile(raw)
    subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(SR),'-ac','2','-i',str(raw),
        '-af','loudnorm=I=-14:TP=-1.2:LRA=9,aresample=48000,alimiter=limit=0.79:level=false:latency=1','-c:a','pcm_s16le',str(HERE/'_mix.wav')],check=True)
    raw.unlink()

if __name__=='__main__':
    if sys.argv[1:]==['sheet']:render(True);sys.exit()
    render();audio()
    subprocess.run(['ffmpeg','-v','error','-y','-i',str(HERE/'_video.mp4'),'-i',str(HERE/'_mix.wav'),'-c:v','copy','-c:a','aac','-b:a','192k','-shortest',
                    str(HERE/'trailer.mp4')],check=True)
    (HERE/'_video.mp4').unlink();(HERE/'_mix.wav').unlink()
    print('trailer.mp4',round((HERE/'trailer.mp4').stat().st_size/1e6,1),'MB')
