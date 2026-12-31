from paths import *
import sys,time,glob,os,json,threading,queue
import numpy as np,torch,torch.nn.functional as F; from net import *
torch.set_num_threads(1); import torch.distributed as dist; RK=int(os.environ.get('RANK',0)); WS=int(os.environ.get('WORLD_SIZE',1))
if WS>1: dist.init_process_group('gloo',init_method='tcp://127.0.0.1:'+os.environ.get('PORT','29511'),rank=RK,world_size=WS)
name=sys.argv[1]; A=json.loads(sys.argv[2]); hours=float(A.pop('hours',1)); lr=A.pop('lr',3e-3); bs=A.pop('bs',2); L=A.pop('len',360); init=A.pop('init',None); D=A.pop('delay',[0.05,0.11]); pat=A.pop('feat','feat')
SKIP=70
def target(n,B,T,off):
    """n: rows (clip,t,end,p,v) already shifted to the crop. Frame t is heard at (t+1)*20 ms."""
    y=np.zeros((B,T,len(D)+1,88),'float32'); tau=(np.arange(T)+1)*0.02
    for c,a,e,p,v in n:
        c=int(c);p=int(p)-21
        for h,d in enumerate(D):
            k=int((a+d)/0.02)-3
            for i in range(max(0,k),min(T,k+6)):
                g=1-abs(tau[i]-a-d)/0.045
                if g>y[c,i,h,p]: y[c,i,h,p]=g
        i0=max(0,int((a+0.04)/0.02)); i1=min(T,int(min(e,a+4)/0.02))
        if i1>i0: y[c,i0:i1,len(D),p]=1
    return y
def loader(q,seed):
    r=np.random.default_rng(seed)
    while True:
        fs=sorted(glob.glob(f'{ROOT}/{pat}/f*.npy')); fs=[f for f in fs if os.path.getsize(f)>7e7/2]
        r.shuffle(fs)
        for f in fs[:200]:
            try: x=np.load(f,mmap_mode='r'); n=np.load(os.path.join(os.path.dirname(f),'n'+os.path.basename(f)[1:]))
            except Exception: continue
            x=np.array(x); o=r.permutation(len(x))
            for i in range(0,len(o)-bs+1,bs):
                I=o[i:i+bs]; xs=[];ns=[]
                for j,c in enumerate(I):
                    s=int(r.integers(0,1000-L+1)) if r.random()>0.2 else 0; z=x[c,s:s+L].astype('float32')
                    if r.random()<0.7: # voice of instrument and microphone, once more
                        pts=r.normal(0,0.35,9); z=z+np.interp(np.arange(312)/39,np.arange(9),pts).astype('float32')
                    z=z+r.uniform(-2,1.5); xs.append(z); m=n[n[:,0]==c].copy(); m[:,0]=j; m[:,1:3]-=s*0.02; ns.append(m[(m[:,2]>0)&(m[:,1]<L*0.02)])
                q.put((torch.from_numpy(np.array(xs)),torch.from_numpy(target(np.concatenate(ns),bs,L,0))))
if __name__=='__main__':
    net=Net(**A,heads=len(D)+1); print(name,macs(net.cfg)/1e6,'M MAC',sum(p.numel() for p in net.parameters()),'weights',flush=True)
    if init: net.load_state_dict(torch.load(init)['w'])
    net=net.to(memory_format=torch.channels_last)
    if WS>1: [dist.broadcast(p.data,0) for p in net.parameters()]
    opt=torch.optim.AdamW(net.parameters(),lr=lr,weight_decay=1e-3,betas=(0.9,0.98)); ema_={k:v.clone() for k,v in net.state_dict().items()}
    q=queue.Queue(12); [threading.Thread(target=loader,args=(q,int(time.time())+i*17+RK*1000),daemon=True).start() for i in range(1)]
    t0=time.time(); i=0; av=None; end=hours*3600
    while True:
        u=(time.time()-t0)/end
        if WS>1: z=torch.tensor(u); dist.broadcast(z,0); u=float(z)
        if u>=1: break
        for g in opt.param_groups: g['lr']=lr*min(1,(i+1)/200)*(0.02+0.98*0.5*(1+np.cos(np.pi*u)))
        x,y=q.get()
        with torch.no_grad(): x=net.feats(x).to(memory_format=torch.channels_last)
        with torch.autocast('cpu',torch.bfloat16): o=net(x,True)
        o=o.float()[:,SKIP:]; y=y[:,SKIP:]; l=F.binary_cross_entropy_with_logits(o,y,reduction='none').mean((0,1,3))*88; loss=l[:-1].sum()+0.15*l[-1]
        opt.zero_grad(set_to_none=True); loss.backward()
        if WS>1:
            v=torch.cat([p.grad.flatten() for p in net.parameters()]); dist.all_reduce(v); v/=WS; k=0
            for p in net.parameters(): p.grad.copy_(v[k:k+p.numel()].view_as(p)); k+=p.numel()
        torch.nn.utils.clip_grad_norm_(net.parameters(),1.0); opt.step(); i+=1
        with torch.no_grad():
            d=min(0.999,i/(i+20))
            for k,v in net.state_dict().items(): 
                if v.is_floating_point(): ema_[k].mul_(d).add_(v,alpha=1-d)
                else: ema_[k].copy_(v)
        av=l.detach() if av is None else av*0.99+0.01*l.detach()
        if i%200==0 and RK==0: print(i,round(u,3),[round(float(a),3) for a in av],round(i*WS*bs*L*.02/(time.time()-t0),1),'x rt',flush=True); torch.save(dict(cfg=net.cfg,w=ema_,delay=D),f'{ROOT}/nets/{name}.pt')
    if RK==0: torch.save(dict(cfg=net.cfg,w=ema_,delay=D),f'{ROOT}/nets/{name}.pt'); print('done')
