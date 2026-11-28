"""Mix the 17-second trailer from local recordings and designed Foley."""
from pathlib import Path
import subprocess
import sys
import wave

import numpy as np
from scipy.signal import butter, sosfilt

samples = 48_000
duration = 17
count = duration*samples
clock = np.arange(count)/samples
rng = np.random.default_rng(42527)
download, output = map(Path, sys.argv[1:])


def recording(name, seconds, start=0):
    raw = subprocess.check_output([
        'ffmpeg','-v','error','-ss',str(start),'-i',str(download/name),
        '-t',str(seconds),'-ar',str(samples),'-ac','2','-f','f32le','-',
    ])
    return np.frombuffer(raw, dtype='<f4').reshape(-1,2).copy()


def envelope(t, attack, release, length):
    def transition(x):
        x = np.clip(x, 0, 1)
        return x*x*(3-2*x)
    return transition(t/attack)*transition((length-t)/release)


def rms(sound):
    return max(.0001, np.sqrt(np.mean(sound**2)))


mix = np.zeros((count,2), dtype=np.float32)


def add(sound, at, level, pan=0, attack=.06, release=.18):
    start = round(at*samples)
    sound = sound[:count-start]
    if not len(sound):
        return
    t = np.arange(len(sound))/samples
    fade = envelope(t,attack,release,len(sound)/samples)
    if sound.ndim == 1:
        sound = np.column_stack((sound,sound))
    pan = np.clip(pan,-1,1)
    stereo = np.array([np.sqrt(1-pan),np.sqrt(1+pan)])
    mix[start:start+len(sound)] += sound*fade[:,None]*stereo*(10**(level/20)/rms(sound))


def noise(seconds,low,high):
    raw = rng.standard_normal(int(seconds*samples))
    section = butter(2,[low,high],btype='bandpass',fs=samples,output='sos')
    return sosfilt(section,raw)


def sweep(frequency):
    return 2*np.pi*np.cumsum(frequency)/samples


# Natural forest bed. Separate sounds sit at different apparent distances.
add(recording('forest-ambience-296528.mp3',17,20),0,-33,attack=.36,release=.65)
add(recording('forest-night-2.mp3',17,13),0,-42,attack=.8,release=.75)
add(recording('wind-solitary-close-soft.mp3',4.05,.06),5.64,-31,.21,.65,.92)
add(recording('single-gust-of-wind.mp3',4.9,.14),9.76,-32,-.15,.45,.98)

# Cicadas from three patches of forest. Carrier frequencies and rhythms differ.
for i,(start,span,pan) in enumerate([(0,6.3,-.56),(5.1,6.0,.55),(11.2,5.8,-.32)]):
    t=np.arange(int(span*samples))/samples
    rattle=(.36+.64*np.maximum(0,np.sin(t*2*np.pi*(13+i*3.7)))**4)
    phrasing=.20+.80*np.maximum(0,np.sin(t*(2.5+i*.39)+i))**.7
    buzz=noise(span,2600+i*221,5200+i*240)
    carrier=.11*np.sin(sweep(3380+i*351+32*np.sin(7*t)))
    add((.37*buzz+carrier)*rattle*phrasing,start,-42,pan,.7,1.1)

# Dry leaves at the nest and again as the camera clears the canopy.
for start,span,pan,level in [(.34,.54,.18,-38),(2.44,.55,-.18,-36),
                            (4.45,1.48,.16,-34),(7.78,1.14,-.27,-36)]:
    t=np.arange(int(span*samples))/samples
    grains=np.zeros_like(t)
    for center in rng.uniform(.04,span-.04,19):
        grains+=rng.uniform(.10,1.)*np.exp(-((t-center)/rng.uniform(.009,.044))**2)
    leaves=noise(span,410,6100)*grains+noise(span,145,720)*.17
    add(leaves,start,level,pan,.051,.12)

# Mixkit SFX 2268: Cartoon vocal yawn. The local copy is gently pitched up.
yawn=recording(Path(__file__).resolve().parent/'sfx'/'cartoon-vocal-yawn.wav',1.72)
add(yawn,.83,-22,.17,.035,.11)
for start,base,span,pan in [(3.24,460,.31,.23),(4.04,493,.32,.25)]:
    t=np.arange(round(span*samples))/samples
    phase=sweep(base+140*np.sin(np.pi*t/span)-148*t/span+23*np.sin(t*2*np.pi*18))
    squeak=np.sin(phase)+.37*np.sin(phase*2)+.15*np.sin(phase*3)
    add(squeak+.11*noise(span,450,3900),start,-31,pan,.049,.14)

# The main downstroke is followed by soft air under the glide.
wings=recording('dragon-flapping-wings-364476.mp3',1.18,.54)
add(wings,10.82,-27,.19,.14,.56)
call=recording('dragon-growl-7-364612.mp3',1.05,0)
call=sosfilt(butter(2,1200,btype='lowpass',fs=samples,output='sos'),call,axis=0)
add(call,11.17,-37,-.16,.09,.4)

# Firefly glints and a restrained flourish as the leaves form the name.
for at,notes,pan,level in [(2.44,[1759,2349],-.28,-40),(6.29,[1396,2093],.34,-41),
                         (12.59,[1047,1568,2093],-.22,-39),(13.63,[1319,1976,2637],.27,-38)]:
    for i,frequency in enumerate(notes):
        t=np.arange(round(.48*samples))/samples
        bell=(np.sin(t*2*np.pi*frequency)+.21*np.sin(t*2*np.pi*frequency*2.46))*np.exp(-t*(11+2*i))
        add(bell,at+i*.081,level,pan,.012,.092)

music=recording('Welcome Home.mp3',duration)
duck=np.ones(len(music))
for time,width,depth in [(1.74,.66,.35),(3.66,.74,.19),(10.81,1.03,.18)]:
    duck-=depth*np.exp(-((clock[:len(music)]-time)/width)**2)
add(music*duck[:,None],0,-18,attack=.24,release=.87)

# Leave true-peak headroom, with soft saturation only on isolated peaks.
mix=.86*np.tanh(mix/.86)
peak=np.max(np.abs(mix))
if peak>.88:
    mix*=.88/peak
with wave.open(str(output),'wb') as file:
    file.setnchannels(2)
    file.setsampwidth(2)
    file.setframerate(samples)
    file.writeframes(np.round(np.clip(mix,-1,1)*32767).astype('<i2').tobytes())
