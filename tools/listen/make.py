import sys
from sim import *; from spectrum import spectrum
import time
DUR=20; TR=['steinwayB','kawai','kawaiL','yamahaU','kw','splendid','salamander','gm1','gm2','gm3']; PW=np.array([3,3,2,3,3,3,4,.8,.8,.8]); PW/=PW.sum()
def load():
    b={k:Bank(k) for k in TR}
    b['kawai'].layers=b['kawai'].layers[1:]
    other=[Bank(k) for k in json.load(open(BK+'other.json'))]
    return b,Rooms('near_train'),Rooms('far_train'),Bank('sp_train'),Bank('sc_train'),Bank('noise_train'),Bank('knock_train'),other
def make(seed,L):
    b,near,far,sp,sc,no,kn,other=L; rng=np.random.default_rng(seed); n=DUR*SR; kind=rng.random(); lev=np.exp(rng.uniform(np.log(0.004),np.log(0.15))); notes=[]
    h=near.pick(rng) if rng.random()<0.75 else None
    if kind<0.13: x=np.zeros(n,'float32')
    else:
        notes=from_song(rng,DUR) if rng.random()<0.45 else from_random(rng,DUR)
        bank=b[TR[rng.choice(len(TR),p=PW)]]; det=rng.normal(0,rng.uniform(0,6),128); x=render(notes,bank,DUR,rng,rng.normal(0,9),rng.uniform(1,2),det)
        if h is not None: x=wet(x,h)
        x=colour(x,rng); x/=rms(x)
    y=x.copy(); quiet=not notes; k=rng.random(); 
    if quiet: k=k*0.95
    snr=(lambda lo,hi: 10**(-rng.uniform(lo,hi)/20)) 
    def add(z,lo,hi):
        z=colour(wet(z,far.pick(rng)) if rng.random()<0.85 else z,rng,0.8); r=rms(z)
        # comes and goes
        if r>1e-6: y[:]+=z/r*(snr(-3,3) if quiet else snr(lo,hi))
    if k<0.5: add(talk(sp if rng.random()<0.8 else sc,rng,n,(0.0,rng.uniform(0.2,3))),-8,16)
    if 0.3<k<0.62: add(noise(no,rng,n),-3,28)
    if 0.62<k<0.70:
        o=other[rng.integers(len(other))]; z=render([(a,c,p,v) for a,c,p,v in from_song(rng,DUR) if o.p.min()-3<=p<=o.p.max()+3],o,DUR,rng); add(z,4,25) if rms(z)>1e-6 else None
    if rng.random()<0.2:
        z=np.zeros(n,'float32')
        for _ in range(int(rng.integers(1,14))): q=kn.get(rng.integers(len(kn))); a=int(rng.integers(0,n-10)); m=min(len(q),n-a); z[a:a+m]+=q[:m]/(np.abs(q).max()+1e-6)*rng.uniform(0.1,1)
        add(z,-3,20)
    y+=hiss(rng,n)*10**(-rng.uniform(22,60)/20); y*=lev/ (1 if not quiet else 1)
    if rng.random()<0.05: y=np.clip(y,-lev*3,lev*3)
    y=np.round(np.clip(y,-1,1)*32767)/32767
    return np.log(spectrum(y)+1e-7).astype('float16'),np.array([(a,e,p,v) for a,e,p,v in notes],'float32').reshape(-1,4)
if __name__=='__main__':
    part,s0,count,out=int(sys.argv[1]),int(sys.argv[2]),int(sys.argv[3]),sys.argv[4]; L=load(); os.makedirs(out,exist_ok=True); t=time.time()
    for blk in range(count):
        F=[];N=[]
        for i in range(60):
            f,nn=make(s0+part*10**6+blk*60+i,L); F.append(f); N.append(np.concatenate([np.full((len(nn),1),i,'float32'),nn],1))
        np.save(f'{out}/f{part}_{blk:04d}.npy',np.array(F)); np.save(f'{out}/n{part}_{blk:04d}.npy',np.concatenate(N))
        if blk%10==0: print(blk,round((time.time()-t)/(blk+1),1),'s per 20 min',flush=True)
