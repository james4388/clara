from paths import *
import sys
from sim import *
import glob, mido, soundfile as sf
from multiprocessing import Pool
OUT=ROOT+'/test/'; os.makedirs(OUT,exist_ok=True)
CONDS=['clean','room','talk10','talk0','noise10']
def midi(f):
    m=mido.MidiFile(f); t=0; on={}; o=[]; ped=[];pd=None
    for e in m:
        t+=e.time
        if e.type=='note_on' and e.velocity>0:
            on[e.note]=(t,e.velocity)
        elif e.type in('note_off','note_on') and e.note in on: a,v=on.pop(e.note); o.append((a,t,e.note,v/127))
        elif e.type=='control_change' and e.control==64:
            if e.value>=64 and pd is None: pd=t
            elif e.value<64 and pd is not None: ped.append((pd,t)); pd=None
    return sorted(o),ped
def cond(x,c,rng,R):
    near,far,sp,no=R; lev=np.exp(rng.uniform(np.log(0.012),np.log(0.08)))
    x=x/rms(x)
    if c=='clean': return x*lev
    x=wet(x,near.pick(rng)); x=colour(x,rng,0.8); x=x/rms(x); n=len(x)
    y=x+hiss(rng,n)*10**(-rng.uniform(38,48)/20)
    if c.startswith('talk') or c.startswith('noise'):
        b=talk(sp,rng,n) if c[0]=='t' else noise(no,rng,n)
        b=colour(wet(b,far.pick(rng)),rng,0.5); b=b/rms(b); y=y+b*10**(-float(c.lstrip('talknoise'))/20)
    return np.clip(y*lev,-1,1)
def clip(kind,rng,dur=60):
    out=[];t=0.5; base=rng.uniform(0.35,0.7)
    v=lambda: float(np.clip(base+rng.normal(0,0.12),0.12,1))
    if kind=='single':
        while t<dur-1: d=rng.uniform(0.25,0.9); out.append((t,t+d*rng.uniform(0.6,1.1),int(rng.integers(28,97)),v())); t+=d
    elif kind.startswith('chord'):
        lo,hi=(2,3) if kind=='chord3' else (4,6) if kind=='chord6' else (7,10)
        while t<dur-1:
            n=int(rng.integers(lo,hi+1)); root=int(rng.integers(36,66)); q=[[0,4,7],[0,3,7],[0,4,7,10],[0,3,6,9],[0,4,7,11],[0,3,7,10],[0,5,7]][rng.integers(7)]; S=set(); pool=[root+12*o+i for o in range(-1,3) for i in q]; pool=[p for p in pool if 28<=p<=96]; 
            S=set(int(a) for a in rng.choice(pool,min(n,len(pool)),replace=False)); d=rng.uniform(0.45,1.2)
            for p in S: out.append((t+abs(rng.normal(0,0.006)),t+d*rng.uniform(0.7,1.05),p,v()))
            t+=d
    elif kind=='fast':
        while t<dur-1:
            st=rng.uniform(0.065,0.13); p=int(rng.integers(45,90)); d=int(rng.choice([-1,1])); two=int(rng.choice([0,0,-12,-15,-24]))
            for i in range(int(rng.integers(8,28))):
                for q in ([p,p+two] if two else [p]):
                    if 24<=q<=104: out.append((t,t+st*1.1,q,v()))
                t+=st; p+=d*int(rng.integers(1,4)); 
                if p>98 or p<30 or rng.random()<0.1: d=-d
            t+=rng.uniform(0.1,0.5)
    else: 
        return from_song(rng,dur)
    return fix([n for n in out if n[0]<dur-0.6],barped(rng,dur) if kind!='single' and rng.random()<0.4 else [])
def job(a):
    kind,i=a; R=(Rooms('near_test'),Rooms('far_test'),Bank('sp_test'),Bank('noise_test'))
    if kind in('test','dev'):
        f=sorted(glob.glob(f'{ROOT}/data/maestro/{kind}*.wav'))[i]; x,_=sf.read(f,dtype='float32'); N,ped=midi(f[:-3]+'mid'); 
        s=max(0,N[0][0]-0.5); x=x[int(s*SR):int((s+60)*SR)]; N=[(a-s,b-s,p,v) for a,b,p,v in N if s<=a<s+59]; name=os.path.basename(f)[:-4]
    elif kind in('talk','noise'):
        for c,(rn) in enumerate([0]):
            rng=np.random.default_rng(9000+i+(500 if kind=='noise' else 0)); n=60*SR; b=talk(R[2],rng,n) if kind=='talk' else noise(R[3],rng,n); b=colour(wet(b,(R[0] if i%2 else R[1]).pick(rng)),rng,0.5); b=b/rms(b)*np.exp(rng.uniform(np.log(0.01),np.log(0.08)))+hiss(rng,n)*1e-4
            b.clip(-1,1).astype('float32').tofile(f'{OUT}{kind}{i:02d}.only.f32'); json.dump([],open(f'{OUT}{kind}{i:02d}.json','w'))
        return
    else:
        rng=np.random.default_rng(hash((kind,i))%1 + 7000+i*13+sum(map(ord,kind))); N=clip(kind,rng); bank=Bank('knightU'); det=rng.normal(0,3,128); x=render(N,bank,60,rng,rng.uniform(-8,8),1.4,det); name=f'k_{kind}{i:02d}'
    json.dump([[round(float(a),4),round(float(b),4),int(p),round(float(v),3)] for a,b,p,v in N],open(f'{OUT}{name}.json','w'))
    for ci,c in enumerate(CONDS):
        rng=np.random.default_rng(100*i+ci+sum(map(ord,kind))); cond(x,c,rng,R).astype('float32').tofile(f'{OUT}{name}.{c}.f32')
if __name__=='__main__':
    J=[('test',i) for i in range(16)]+[('dev',i) for i in range(8)]+[(k,i) for k in ['single','chord3','chord6','chord10','fast','song'] for i in range(3)]+[(k,i) for k in('talk','noise') for i in range(10)]
    with Pool(4) as p: p.map(job,J,chunksize=1)
    print(len(glob.glob(OUT+'*.f32')))
