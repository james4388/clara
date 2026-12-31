from paths import *
import sys,glob,os,json
import numpy as np,torch; from net import *; from spectrum import spectrum; from score import match
from collections import defaultdict
T=ROOT+'/test/'; C=ROOT+'/cache/'
def feats():
    os.makedirs(C,exist_ok=True)
    for f in sorted(glob.glob(T+'*.f32')):
        o=C+os.path.basename(f)[:-4]+'.npy'
        if not os.path.exists(o): np.save(o,np.log(spectrum(np.round(np.fromfile(f,'float32')*32767)/32767)+1e-7).astype('float16'))
def run(path,files):
    d=torch.load(path); n=Net(**d['cfg']); n.load_state_dict(d['w']); n.eval(); out={}
    with torch.no_grad():
        for i in range(0,len(files),6):
            x=torch.from_numpy(np.array([np.load(C+f+'.npy')[:3000] for f in files[i:i+6]]).astype('float32'))
            with torch.autocast('cpu',torch.bfloat16): y=n(x)
            y=torch.sigmoid(y.float()).numpy()
            for f,z in zip(files[i:i+6],y): out[f]=z.astype('float16')
    return out,d.get('delay',[.05,.11])
def peaks(p,th,delay,gap=3):
    """p: (T,88)"""
    a=p[1:-1]; k=(a>=th)&(a>=p[:-2])&(a>p[2:]); t,q=np.where(k); t=t+1; ev=[]; last={}
    for i,j in zip(t,q):
        if j in last and i-last[j]<gap: continue
        last[j]=i; d=(p[i+1,j]-p[i-1,j])/(2*max(1e-3,2*p[i,j]-p[i-1,j]-p[i+1,j])) if True else 0
        ev.append([round(float((i+1+np.clip(d,-.5,.5))*0.02-delay),3),int(j)+21,round(float(p[i,j]),3),round((i+2)*0.02,3)])
    return ev
def show(out,delay,h,ths=(0.2,0.3,0.4,0.5,0.6),groups=('dev',)):
    for th in ths:
        G=defaultdict(lambda:[0,0,0,0])
        for f,z in out.items():
            n,c=f.rsplit('.',1); g='k' if n.startswith('k_') else n.rstrip('0123456789'); ref=json.load(open(T+n+'.json')); ev=peaks(z[:,h].astype('float32'),th,delay[h]); R,E,_=match(ref,ev); a=G[(g,c)]; a[0]+=len(ref);a[1]+=sum(R);a[2]+=len(ev);a[3]+=1
        print(h,th,' '.join('%s.%s %.0f/%.0f/%.1f'%(g,c,100*a[1]/a[0],100-100*a[1]/max(1,a[2]),200*a[1]/(a[0]+a[2])) if a[0] else '%s %.1f/min'%(g,a[2]/a[3]) for (g,c),a in sorted(G.items())))
if __name__=='__main__':
    torch.set_num_threads(int(os.environ.get('TH','4'))); feats(); fs=[os.path.basename(f)[:-4] for f in sorted(glob.glob(C+'*.npy'))]; which=sys.argv[2] if len(sys.argv)>2 else 'dev'
    if which=='dev': fs=[f for f in fs if f.startswith('dev') or f.startswith('talk') or (f.startswith('noise') ) or (f.startswith('k_') and f[-1]!='x' and f.split('.')[0].endswith('0'))]
    out,delay=run(sys.argv[1],fs)
    for h in range(len(delay)): show(out,delay,h,(0.25,0.4,0.55))
    if len(sys.argv)>3:
        th=float(sys.argv[4]); h=int(sys.argv[5]); os.makedirs(sys.argv[3],exist_ok=True)
        for f,z in out.items(): json.dump(peaks(z[:,h].astype('float32'),th,delay[h]),open(sys.argv[3]+'/'+f+'.json','w'))
