from paths import *
# Build piano banks: npz per piano with notes at 22050 Hz
import glob,re,os,sys,subprocess,numpy as np,soundfile as sf
from scipy.signal import resample_poly
from multiprocessing import Pool
SR=22050
N={'C':0,'D':2,'E':4,'F':5,'G':7,'A':9,'B':11}
H=SOURCES+'/'
Z=H+'sgossner/vcsl/Chordophones/Zithers/'
def name(p): 
    m=re.search(r'([A-G])(#|b)?(-?\d)',p); return 12*(int(m[3])+1)+N[m[1]]+(1 if m[2]=='#' else -1 if m[2]=='b' else 0)
B={
 'steinwayB':(Z+'Grand Piano, Steinway B/Sus/*.wav',lambda f:(re.search(r'Close_([^_]+)_vl(\d)',f).groups())),
 'kawai':(Z+'Grand Piano, Kawai/Sustains/*.wav',lambda f:(re.search(r'sus_([^_]+)_v(\d)',f).groups())),
 'kawaiL':(Z+'Grand Piano, Kawai - Legacy/Sustains/*.wav',lambda f:(re.search(r'Sus_([^_]+)_v(\d)',f).groups())),
 'yamahaU':(Z+'Upright Piano, Yamaha/Sustains/*.wav',lambda f:(re.search(r'Sus_([^_]+)_vl(\d)',f).groups())),
 'knightU':(Z+'Upright Piano, Knight/Sustains/*.wav',lambda f:(re.search(r'vl(\d)_rr\d_([^.]+)\.',f).groups()[::-1])),
 'kw':(H+'freepats/upright-piano-kw/samples/*.flac',lambda f:(re.search(r'/([^/]+)v([HL])\.flac',f).groups())),
 'splendid':(H+'sfzinstruments/splendidgrandpiano/Samples/*.flac',lambda f:(re.search(r'/(\w\w) ([^.]+)\.flac',f).groups()[::-1])),
 'salamander':(ROOT+'/raw/sal/*.ogg',lambda f:(re.search(r'/([^/]+)v(\d+)\.ogg',f).groups())),
 'gm1':(H+'gleitz/midi-js-soundfonts/FluidR3_GM/acoustic_grand_piano-mp3/*.mp3',lambda f:(os.path.basename(f)[:-4],'1')),
 'gm2':(H+'gleitz/midi-js-soundfonts/FluidR3_GM/bright_acoustic_piano-mp3/*.mp3',lambda f:(os.path.basename(f)[:-4],'1')),
 'gm3':(H+'gleitz/midi-js-soundfonts/FluidR3_GM/electric_grand_piano-mp3/*.mp3',lambda f:(os.path.basename(f)[:-4],'1')),
}
RANK={'PP':0,'MP':1,'MF':2,'FF':3,'L':0,'H':1}
def load(f):
    x,sr=sf.read(f,dtype='float32',always_2d=True); x=x.mean(1)
    if sr!=SR:
        from math import gcd; g=gcd(sr,SR); x=resample_poly(x,SR//g,sr//g)
    x=x-x.mean(); pk=np.abs(x).max()+1e-9
    # onset: first 1 ms block above 5% of the peak in the first second
    b=22; e=np.abs(x[:len(x)//b*b]).reshape(-1,b).max(1); pk1=e[:1500].max()
    on=int(np.argmax(e>pk1*0.05))*b; on=max(0,on-22)
    x=x[on:on+SR*7]; n=min(len(x),2205); x=x.copy(); x[-n:]*=np.linspace(1,0,n)
    return x.astype('float32')
def f0off(x,p):
    s=x[1000:1000+32768]; S=np.abs(np.fft.rfft(s*np.hanning(len(s)),131072)); df=SR/131072
    def sc(q):
        f=440*2**((q-69)/12); t=0
        for h in range(1,7):
            c=f*h/df
            if c*1.03>=len(S)-1: break
            t+=S[int(c*0.985):int(c*1.015)+1].max()*0.8**h
        for h in (0.5,1.5):  # punish missing sub
            c=f*h/df
            if c*1.03<len(S)-1: t-=0.6*S[int(c*0.985):int(c*1.015)+1].max()
        return t
    return [sc(p+o) for o in (-12,0,12,24)]
if __name__=='__main__':
    os.makedirs(ROOT+'/banks',exist_ok=True)
    pool=Pool(4)
    for k,(g,fn) in B.items():
        fs=sorted(glob.glob(g)); 
        if not fs: print('none',k); continue
        X=pool.map(load,fs,chunksize=4); P=[];L=[]
        for f in fs:
            a,l=fn(f); l=l.upper(); P.append(name(a)); L.append(RANK[l] if l in RANK else int(l))
        P=np.array(P);L=np.array(L); V=np.zeros(4)
        for x,p in zip(X,P):
            if 45<=p<=80: s=np.array(f0off(x,p)); V[np.argmax(s)]+=1
        off=(-12,0,12,24)[int(np.argmax(V))]; P=P+off
        lv=np.array([np.sqrt((x[:4410]**2).mean()) for x in X]); 
        ls=sorted(set(L)); med={l:np.median(lv[L==l]) for l in ls}
        X=[x/med[l] for x,l in zip(X,L)]
        L=np.array([ls.index(l)/max(1,len(ls)-1) if len(ls)>1 else .5 for l in L])
        np.savez(ROOT+'/banks/'+k+'.npz',p=P,l=L,n=np.array([len(x) for x in X]),x=np.concatenate(X).astype('float32'))
        print(k,len(X),'off',off,V,P.min(),P.max(),'layers',{int(l):round(float(20*np.log10(m)),1) for l,m in med.items()},flush=True)
