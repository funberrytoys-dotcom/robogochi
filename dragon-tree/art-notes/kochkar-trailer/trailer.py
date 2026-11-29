"""Trailer of the dragon game in the blog's paper style (reels-pipeline/STYLE.md §4): game takes on the whole frame,
torn strips slam in, cut-out letters, Codex's dragons in polaroids on kraft rays, the end card with confetti.
    python record.cjs (node)  -> takes/*.mp4   (the game filmed by itself)
    python trailer.py         -> trailer.mp4 + qa/trailer_sheet.jpg  (open with a stormy night told like a fairy tale)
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
# 0-14.4 the mystery (a stormy night, the Heart Tree keeps the egg safe, dawn); then the paper-style trailer.
INTRO=14.4
CUTS=[(0.0,3.6,'i-wide',0.1),(3.6,7.2,'i-tree',0.1),(7.2,10.8,'i-egg',0.1),(10.8,14.4,'i-dawn',0.1),
      (14.4,17.8,'hatch',0.0),(17.8,20.2,'baby',0.3),(20.2,22.4,'feed',0.6),(22.4,25.0,'play',0.1),(25.0,27.2,'sleep',1.2),
      (27.2,29.4,'teen',0.0),(29.4,33.2,'elder',0.0),(33.2,36.2,'fly',1.2),(36.2,40.6,'visit',0.1),
      (40.6,43.6,'tree',0.1),(43.6,46.6,'island',0.1),
      (46.6,47.5,'w-day',0.1),(47.5,48.4,'w-sunset',0.1),(48.4,49.3,'w-night',0.1),(49.3,50.2,'w-rain',0.1),(50.2,51.1,'w-storm',0.1)]
COLLECT=(51.1,55.7);END=(55.7,59.9);TOTAL=END[1]
# the story told softly over the night, letter-press italic, no paper
LORE=[(0.7,3.45,'Высоко над облаками…'),(4.0,7.05,'…растёт Древо драконов.'),
      (7.55,10.65,'В самую страшную бурю\nоно сберегло яйцо…'),(11.2,14.25,'…и ждало тебя.')]
LIGHTNING=[0.9,8.1,50.38]
# strips: (time, until, text, bg, fg, y, size, rot)
STRIPS=[(14.55,15.95,'ТУК-ТУК…',INK,PAPER,470,112,-1.5),(16.05,17.8,'ВЫЛУПИЛСЯ!',PINK,PAPER,470,152,2),
        (18.25,20.2,'МАЛЫШ',TEAL,PAPER,650,112,-2),
        (20.3,22.4,'КОРМИ',RED,PAPER,470,150,-2),
        (22.5,25.0,'ИГРАЙ',YEL,INK,470,150,2),
        (25.1,27.2,'УКЛАДЫВАЙ',BLUE,PAPER,420,128,1.5),(25.35,27.2,'СПАТЬ',PAPER,INK,590,128,-1.5),
        (27.3,29.4,'РАСТЁТ…',YEL,INK,440,140,-2),
        (29.45,33.2,'…И СТАНЕТ',INK,PAPER,400,110,1.5),(29.75,33.2,'ВЫСШИМ!',RED,PAPER,575,168,-2),
        (33.3,36.2,'ПОКОРЯЙ НЕБО',TEAL,PAPER,440,128,2),
        (36.3,40.6,'ЛЕТАЙ В ГОСТИ',PINK,PAPER,400,124,-2),(36.6,40.6,'К ДРУЗЬЯМ',PAPER,INK,565,124,1.5),
        (40.7,43.6,'УЛУЧШАЙ',YEL,INK,410,132,-2),(40.95,43.6,'ДРЕВО',PAPER,INK,575,132,1.5),
        (43.7,46.6,'РАСШИРЯЙ',GREEN,PAPER,410,132,2),(43.95,46.6,'ОСТРОВ',PAPER,INK,575,132,-1.5),
        (46.65,49.3,'ДЕНЬ И НОЧЬ',ORANGE,PAPER,430,128,-2),(49.35,51.1,'ДОЖДЬ И ГРОЗА',BLUE,PAPER,430,124,1.5),
        (51.2,55.7,'СОБЕРИ',PINK,PAPER,360,132,-2),(51.45,55.7,'ВСЮ СТАЮ',YEL,INK,530,140,1.5)]
RANSOM=[(17.9,20.2,'КОЧКАРЬ',430,150,11)]

# ---------- pictures ----------
from PIL import ImageFont
SERIF=r'C:\Windows\Fonts\georgiai.ttf'
sm=lambda x:0.0 if x<=0 else 1.0 if x>=1 else x*x*(3-2*x)
@functools.lru_cache(None)
def lore_img(text):
    f=ImageFont.truetype(SERIF,70);lines=text.split('\n');lh=96
    w=int(max(f.getlength(l) for l in lines))+120;h=lh*len(lines)+90
    im=Image.new('RGBA',(w,h));d=ImageDraw.Draw(im)
    for k,l in enumerate(lines):d.text((w/2,60+lh*k+lh/2),l,font=f,fill=(255,246,222,255),anchor='mm')
    glow=Image.new('RGBA',(w,h),(255,196,110,0));glow.putalpha(im.split()[3].filter(ImageFilter.GaussianBlur(14)).point(lambda v:min(255,v*2)))
    return im,glow
def lore(base,text,dt,dur):
    a=sm(dt/0.8)*(1-sm((dt-dur+0.6)/0.6))
    if a<=0:return
    im,glow=lore_img(text);y=int(1470-im.height/2+18*(1-sm(dt/1.1)))
    for layer,k in ((glow,.75),(im,1.0)):
        l2=layer.copy();l2.putalpha(layer.split()[3].point(lambda v:int(v*a*k)));base.alpha_composite(l2,(W//2-layer.width//2,y))
def flash(t):
    f=0.0
    for t0 in LIGHTNING:
        if t>=t0:f+=math.exp(-(t-t0)*13)
        if t>=t0+.15:f+=.7*math.exp(-(t-t0-.15)*15)
    return f
def night(img,t):
    """A darker, colder, glowing night for the mystery; it lifts as the sun comes up."""
    n=1.0 if t<10.8 else 1-sm((t-10.8)/3.0)
    a=np.asarray(img,np.float32)/255
    lum=a@np.array([.3,.59,.11],np.float32)
    small=Image.fromarray((np.clip(lum-.55,0,1)*2*255).astype(np.uint8)).resize((W//4,H//4),Image.BILINEAR).filter(ImageFilter.GaussianBlur(10)).resize((W,H),Image.BILINEAR)
    bloom=(np.asarray(small,np.float32)/255)[...,None]*np.array([1.0,.72,.38],np.float32)
    a=a*(1-.42*n)*np.array([1-.2*n,1-.1*n,1+.06*n],np.float32)+bloom*(.30+.35*n)
    if t<1.4:a*=sm(t/1.4)            # out of the dark; the first lightning shows the island
    f=flash(t);a=a*(1+1.5*f)+f*np.array([.30,.34,.45],np.float32)
    return Image.fromarray((np.clip(a,0,1)*255).astype(np.uint8))
def storm_flash(img,t):
    f=flash(t)
    if f<1e-3:return img
    a=np.asarray(img,np.float32)/255;a=a*(1+1.3*f)+f*np.array([.28,.32,.42],np.float32)
    return Image.fromarray((np.clip(a,0,1)*255).astype(np.uint8))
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
    st=strip_img('ИГРА-ТАМАГОЧИ',78,INK,PAPER,4,1.5);base.alpha_composite(st,(W//2-st.width//2,250))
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
            fr=takes[name].next()
            if t<INTRO:fr=night(fr,t)
            elif name=='w-storm':fr=storm_flash(fr,t)
            elif name=='w-night':fr=Image.fromarray(np.clip(np.asarray(fr,np.float32)*np.array([.66,.72,.9],np.float32),0,255).astype(np.uint8))
            base=fr.convert('RGBA');base.alpha_composite(shade());break
    else:
        if COLLECT[0]<=t<COLLECT[1]:
            base=kraft_rays(77).copy()
            for i,(im,(cx,cy)) in enumerate(collect_cards()):
                st=COLLECT[0]+0.22+i*0.24
                if t>=st:slam(base,im,cx,cy,t-st)
        else:
            base=end_base().copy();e=t-END[0]
            ti=end_title();slam(base,ti,W/2,820,e-0.1)
            if e>1.0:slam(base,stamp(),W/2,1300,e-1.0)
            r=random.Random(9);d=ImageDraw.Draw(base)
            for i in range(110):
                x=r.uniform(0,W);y=-60+(r.uniform(0,1)+e*0.42)*(H*0.95);c=[YEL,RED,TEAL,BLUE,PINK,ORANGE][i%6]
                if 0<y<H:d.rectangle((x,y,x+r.randint(10,22),y+r.randint(6,14)),fill=c)
    for (t0,t1,text) in LORE:
        if t0<=t<t1:lore(base,text,t-t0,t1-t0)
    for (t0,t1,text,bg,fg,y,size,rot) in STRIPS:
        if t0<=t<t1:slam(base,strip_img(text,size,bg,fg,sum(map(ord,text))%97,rot),W/2,y,t-t0)
    for (t0,t1,text,y,size,seed) in RANSOM:
        if t0<=t<t1:slam(base,ransom_img(text,size,seed),W/2,y,t-t0)
    base.alpha_composite(vignette())
    return base

def render(sheet_only=False):
    n=int(TOTAL*FPS);takes={}
    marks=sorted({a+0.2 for a,_,_,_ in CUTS}|{COLLECT[0]+2,END[0]+1.5}|{s[0]+0.3 for s in STRIPS}|{l[0]+1.2 for l in LORE}|{TOTAL-0.5})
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
AUD=HERE/'audio'   # made for this trailer in ElevenLabs: intro music, rain, thunder, dawn birds
def audio():
    n=int(TOTAL*SR);mix=np.zeros((n,2),np.float32)
    s=lambda name:SFX/name;bv=lambda name:VOICE/'baby-voice'/name
    # --- the mystery ---
    place(mix,fade(pcm(AUD/'intro-music.mp3',0,15.0),.3,1.1),0.0,9)
    rain=np.concatenate([pcm(AUD/'rain.mp3')]*3)[:int(12.2*SR)];place(mix,fade(rain,1.0,2.2),0.0,-6)
    for t0,g in zip(LIGHTNING[:2],(-2,-4)):place(mix,pcm(AUD/'thunder.mp3'),t0-.04,g)
    place(mix,fade(pcm(AUD/'dawn-birds.mp3'),.8,1.0),10.9,-10)
    place(mix,pcm(s('magic_sparkle.mp3')),7.6,-13)
    # --- the trailer ---
    place(mix,fade(pcm(LEAVES,0,13.5),.15,1.0),14.4,-5)               # the game's own theme: hatching, baby, care
    place(mix,fade(pcm(EPIC,12.9,TOTAL-28.2),.25,1.4),28.2,-6)          # 19A: the lull, then the drop on the elder's flash (29.75)
    for t in (14.65,15.2,15.7):place(mix,pcm(s('pop.mp3')),t,-14)       # three taps on the egg
    place(mix,pcm(s('magic_sparkle.mp3')),16.02,-10);place(mix,pcm(bv('baby-hatch.mp3')),16.15,-4)
    place(mix,pcm(bv('baby-purr.mp3')),18.3,-5)
    place(mix,pcm(s('game_eat_sound.wav')),21.1,-10);place(mix,pcm(s('game_eat_sound.wav')),21.7,-11)
    for t in (22.5,23.3,24.1):place(mix,fade(pcm(s('fire.mp3'),0,.7),0,.2),t,-13);place(mix,pcm(s('pop.mp3')),t+.5,-13)
    place(mix,pcm(s('game_combo_nice.wav')),24.25,-15)
    place(mix,pcm(bv('baby-yawn.mp3')),25.5,-6);place(mix,pcm(s('pillow.mp3')),26.3,-14)
    place(mix,pcm(s('power_up.mp3')),27.25,-9);place(mix,pcm(bv('baby-roar.mp3')),27.8,-7)
    place(mix,pcm(s('riser.mp3')),28.2,-13)
    place(mix,pcm(s('boom.wav')),29.72,-6);place(mix,pcm(VOICE/'kochkar-roar.mp3'),30.0,-5)
    place(mix,pcm(s('whoosh_big.mp3')),33.15,-10)
    for t in (33.7,34.7,35.7):place(mix,pcm(s('flap.wav')),t,-12)
    place(mix,pcm(s('whoosh.mp3')),36.25,-12)
    for t in (36.6,37.2):place(mix,pcm(s('flap.wav')),t,-13)
    place(mix,pcm(s('boom2.wav')),37.97,-15)
    place(mix,pcm(VOICE/'kochkar-roar.mp3',rate=1.12),38.25,-9);place(mix,pcm(bv('baby-purr.mp3')),38.45,-9)
    place(mix,pcm(VOICE/'kochkar-purr.mp3'),39.0,-6)
    for t in (40.8,41.7,42.6):place(mix,pcm(s('levelup.mp3')),t,-12);place(mix,pcm(s('magic_sparkle.mp3')),t+.05,-14)
    for t in (43.8,44.7,45.6):place(mix,pcm(s('power_up.mp3')),t,-13);place(mix,pcm(s('magic_sparkle.mp3')),t+.05,-15)
    place(mix,pcm(s('whoosh.mp3')),46.55,-14);place(mix,pcm(AUD/'dawn-birds.mp3',0,.9),46.6,-17)
    place(mix,fade(pcm(AUD/'rain.mp3',0,.9),.05,.2),49.3,-12);place(mix,pcm(AUD/'thunder.mp3',0,2.0),LIGHTNING[2]-.04,-8)
    for st in STRIPS:place(mix,pcm(s('slap.mp3')),st[0],-17)
    for i in range(len(pick_dragons())):place(mix,pcm(s('pop.mp3')),COLLECT[0]+0.22+i*0.24,-15 if i%2 else -17)
    place(mix,pcm(s('choir_sting.mp3')),END[0]+.05,-6);place(mix,pcm(s('confetti.mp3')),END[0]+.1,-10);place(mix,pcm(s('stamp.mp3')),END[0]+1.0,-8)
    raw=HERE/'_mix.f32';mix.astype(np.float32).tofile(raw)
    subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(SR),'-ac','2','-i',str(raw),
        '-af','loudnorm=I=-14:TP=-1.2:LRA=11,aresample=48000,alimiter=limit=0.79:level=false:latency=1','-c:a','pcm_s16le',str(HERE/'_mix.wav')],check=True)
    raw.unlink()

if __name__=='__main__':
    if sys.argv[1:]==['sheet']:render(True);sys.exit()
    if sys.argv[1:]==['sound']:   # new mix on the finished picture
        final=HERE/'Древо драконов — трейлер.mp4';audio();tmp=HERE/'_remux.mp4'
        subprocess.run(['ffmpeg','-v','error','-y','-i',str(final),'-i',str(HERE/'_mix.wav'),'-map','0:v','-map','1:a','-c:v','copy','-c:a','aac','-b:a','192k',
                        '-shortest','-movflags','+faststart',str(tmp)],check=True)
        tmp.replace(final);(HERE/'_mix.wav').unlink();sys.exit()
    render();audio()
    subprocess.run(['ffmpeg','-v','error','-y','-i',str(HERE/'_video.mp4'),'-i',str(HERE/'_mix.wav'),'-c:v','copy','-c:a','aac','-b:a','192k','-shortest',
                    str(HERE/'trailer.mp4')],check=True)
    (HERE/'_video.mp4').unlink();(HERE/'_mix.wav').unlink()
    print('trailer.mp4',round((HERE/'trailer.mp4').stat().st_size/1e6,1),'MB')
