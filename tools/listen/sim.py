"""Shared simulation: piano playing, rooms, microphones, talk and noise. Everything at 22050 Hz."""
from paths import *
import numpy as np, json, os
from scipy.signal import oaconvolve
SR=22050; BK=ROOT+'/banks/'
class Bank:
    def __init__(s,name,keep=None):
        z=np.load(BK+name+'.npz'); s.name=name; s.p=z['p'] if 'p' in z else None; s.l=z['l'] if 'l' in z else None; s.n=z['n']; s.x=z['x']; s.o=np.concatenate([[0],np.cumsum(s.n)])
        if s.p is not None: s.layers=np.unique(s.l); s.idx={float(l):np.where(s.l==l)[0] for l in s.layers}
    def __len__(s): return len(s.n)
    def get(s,i): x=s.x[s.o[i]:s.o[i+1]]; return x.astype('float32')/32767 if x.dtype==np.int16 else x
    def note(s,pitch,vel):
        l=float(s.layers[np.argmin(np.abs(s.layers-vel))]); c=s.idx[l]; d=np.abs(s.p[c]-pitch)
        if d.min()>3: c=np.arange(len(s.p)); d=np.abs(s.p-pitch)+np.abs(s.l-vel)*0.5
        i=c[np.argmin(d)]; return s.get(i),int(s.p[i])
def render(notes,bank,dur,rng,cents=0.0,curve=1.4,det=None):
    """notes: (t,end,pitch,vel). Returns the dry sound."""
    out=np.zeros(int(dur*SR)+SR,'float32')
    for t,e,p,v in notes:
        x,q=bank.note(p,v); r=2**((p-q+(cents+(det[p] if det is not None else 0))/100)/12)
        s0=int(round(t*SR)); m=min(len(out)-s0,int(len(x)/r)-2)
        if m<=50: continue
        hold=int((e-t)*SR); damp=0.09 if p<88 else 3.0; damp*=1+max(0,(50-p))/25
        m=min(m,hold+int(damp*SR*5))
        if r==1: y=x[:m]*1.0
        else: pos=np.arange(m)*r; i=pos.astype('int32'); f=(pos-i).astype('float32'); y=x[i]*(1-f)+x[i+1]*f
        if m>hold: y[hold:]*=np.exp(-np.arange(m-hold)/(damp*SR)).astype('float32')
        out[s0:s0+m]+=y*(0.06+0.94*v**curve)
    return out[:int(dur*SR)]
SONGS=None
def songs():
    global SONGS
    if SONGS is None: SONGS=json.load(open(ROOT+'/scores/all.json'))
    return SONGS
def fix(notes,ped):
    """Pedal holds notes; the same key again ends the earlier one."""
    notes=sorted(notes); 
    if ped:
        P=np.array(ped)
        out=[]
        for t,e,p,v in notes:
            k=np.where((P[:,0]<=e)&(P[:,1]>e))[0]
            if len(k): e=P[k[0],1]
            out.append((t,e,p,v))
        notes=out
    last={}; res=[]
    for t,e,p,v in notes:
        if p in last:
            j=last[p]; o=res[j]
            if t-o[0]<0.06: continue
            res[j]=(o[0],min(o[1],t-0.008),o[2],o[3])
        last[p]=len(res); res.append((t,max(e,t+0.05),p,v))
    return res
def from_song(rng,dur):
    s=songs()[rng.integers(len(songs()))]; N=np.array(s['notes']); tf=np.exp(rng.uniform(np.log(0.65),np.log(1.7))); tr=int(rng.integers(-6,7)); T=N[:,0]*tf
    a=rng.uniform(0,max(0.01,T[-1]-dur*0.7)); k=(T>=a)&(T<a+dur-0.5); N=N[k]; T=T[k]-a+0.1
    if len(N)<4: return from_random(rng,dur)
    hand=rng.integers(0,12); 
    if hand<2: k=N[:,3]==hand; N=N[k];T=T[k]
    base=rng.uniform(0.3,0.75); bal=rng.uniform(-0.05,0.25); spread=rng.uniform(0,0.018); wander=np.interp(T,np.arange(0,dur+2,2),rng.normal(0,0.12,int(dur/2)+2)[:len(np.arange(0,dur+2,2))])
    out=[]; art=rng.uniform(0.6,1.05)
    for t,(st,d,p,h),w in zip(T,N,wander):
        p=int(p)+tr
        if not 21<=p<=108: continue
        v=float(np.clip(base+(bal if h==1 else 0)*0.6-0.05+w+rng.normal(0,0.07),0.05,1)); out.append((t+abs(rng.normal(0,spread)),t+max(0.06,d*tf*art),p,v))
    ped=[((x-0)*tf-a+0.1,(y)*tf-a+0.1) for x,y in s['ped']]; ped=[q for q in ped if q[1]>0 and q[0]<dur]
    if not ped and rng.random()<0.5: ped=barped(rng,dur)
    if rng.random()<0.15: ped=[]
    return fix(out,ped)
def barped(rng,dur):
    L=rng.uniform(0.7,3); t=0; o=[]
    while t<dur: o.append((t+0.08,t+L)); t+=L
    return o
def from_random(rng,dur):
    """Chords, runs, repeats and leaps from no style at all, so no harmony is taken for granted."""
    out=[]; t=0.2; key=int(rng.integers(12)); base=rng.uniform(0.25,0.8); scale=[[0,2,4,5,7,9,11],[0,2,3,5,7,8,11],list(range(12)),[0,1,3,4,6,7,9,10]][rng.integers(4)]
    beat=rng.uniform(0.2,1.1)
    while t<dur-0.5:
        kind=rng.integers(8); c=int(rng.integers(30,96))
        if kind<3: # chord, close or wide
            for _ in range(int(rng.integers(1,5))):
                n=int(rng.integers(2,7)) if rng.random()<0.7 else int(rng.integers(6,11)); S=set()
                if rng.random()<0.6:
                    r=int(rng.integers(30,86)); st=0
                    for i in range(n): S.add(r+st); st+=int([3,4,3,4,5,7,2,1,12][rng.integers(9)])
                else: S={int(x) for x in rng.integers(max(21,c-24),min(108,c+24),n)}
                roll=rng.uniform(0,0.05) if rng.random()<0.25 else rng.uniform(0,0.012); d=beat*rng.uniform(0.5,1.3)
                for i,p in enumerate(sorted(S)):
                    if 21<=p<=108: out.append((t+i*roll+abs(rng.normal(0,0.004)),t+d,p,float(np.clip(base+rng.normal(0,0.12),0.05,1))))
                t+=beat
        elif kind<6: # run in one or two voices
            st=rng.uniform(0.055,0.22); n=int(rng.integers(5,24)); d=int(rng.choice([-1,1])); deg=int(rng.integers(0,40)); two=int(rng.choice([0,0,3,8,12,4]))
            for i in range(n):
                p=24+key+12*(deg//len(scale))+scale[deg%len(scale)]
                for q in ([p,p+two] if two else [p]):
                    if 21<=q<=108: out.append((t+abs(rng.normal(0,0.004)),t+st*rng.uniform(0.8,2),q,float(np.clip(base+rng.normal(0,0.08),0.05,1))))
                t+=st; deg=max(0,deg+(d if rng.random()<0.75 else int(rng.integers(-4,5))))
            t+=rng.uniform(0,beat)
        elif kind==6: # the same key or two keys again and again
            p=c; q=p+int(rng.choice([0,0,1,2,12,-12,7])); st=rng.uniform(0.09,0.35)
            for i in range(int(rng.integers(3,14))):
                r=p if i%2==0 else q
                if 21<=r<=108: out.append((t,t+st*0.8,r,float(np.clip(base+rng.normal(0,0.08),0.05,1))))
                t+=st
        else: # single notes with room
            for _ in range(int(rng.integers(1,5))):
                p=int(rng.integers(21,109)); d=beat*rng.uniform(0.4,2); out.append((t,t+d,p,float(np.clip(rng.uniform(0.1,1),0.05,1)))); t+=d
    out=[n for n in out if n[0]<dur-0.1]
    return fix(out,barped(rng,dur) if rng.random()<0.35 else [])
class Rooms:
    def __init__(s,name): z=np.load(BK+name+'.npz'); s.h=z['h']; s.t60=z['t60']
    def pick(s,rng): return s.h[rng.integers(len(s.h))]
def wet(x,h):
    k=int(np.argmax(np.abs(h))); y=oaconvolve(x,h)[k:k+len(x)].astype('float32'); return y
def colour(x,rng,amount=1.0,small=True):
    """A tablet's microphone and the piano's own voice: a smooth curve over the frequencies."""
    n=len(x); f=np.fft.rfftfreq(n,1/SR); u=np.log2(np.maximum(f,20)/20); pts=rng.normal(0,3.2*amount,12); pts=np.convolve(np.pad(pts,1,'edge'),[.25,.5,.25],'valid')
    g=np.interp(u,np.linspace(0,9.2,12),pts)
    if small: c=rng.uniform(40,170); o=rng.choice([1,2]); g-=10*o*np.log10(1+(c/np.maximum(f,1))**2)
    if rng.random()<0.4: c=rng.uniform(4000,10000); g-=10*np.log10(1+(f/c)**4)
    return np.fft.irfft(np.fft.rfft(x)*10**(g/20),n).astype('float32')
def rms(x,active=True):
    b=2205; e=(x[:len(x)//b*b].reshape(-1,b)**2).mean(1)
    if active: e=e[e>e.max()*1e-3] if len(e) and e.max()>0 else e
    return float(np.sqrt(e.mean()+1e-12))
def talk(bank,rng,n,gap=(0.05,1.2)):
    y=np.zeros(n,'float32'); t=int(rng.uniform(0,1.5)*SR); f=2**rng.uniform(-0.12,0.12)
    while t<n:
        x=bank.get(rng.integers(len(bank))); 
        if len(x)>12*SR: a=rng.integers(0,len(x)-10*SR); x=x[a:a+10*SR]
        i=np.arange(int(len(x)/f)-1)*f; x=np.interp(i,np.arange(len(x)),x).astype('float32')*10**(rng.normal(0,3)/20); m=min(len(x),n-t); y[t:t+m]+=x[:m]; t+=len(x)+int(rng.uniform(*gap)*SR)
    return y
def noise(bank,rng,n):
    y=np.zeros(n,'float32'); t=0
    while t<n:
        x=bank.get(rng.integers(len(bank))); a=int(rng.integers(0,max(1,len(x)-n))) if len(x)>n else 0; x=x[a:a+n]; x=x/(rms(x)+1e-9)*0.05; m=min(len(x),n-t); y[t:t+m]+=x[:m]; t+=len(x)
        if rng.random()<0.3: t+=int(rng.uniform(0,2)*SR)
    return y.clip(-1,1)
def hiss(rng,n):
    w=rng.standard_normal(n).astype('float32'); f=np.fft.rfftfreq(n,1/SR); return np.fft.irfft(np.fft.rfft(w)*np.maximum(f,30)**(-rng.uniform(0,1.1)),n).astype('float32')
