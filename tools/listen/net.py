from paths import *
import torch,torch.nn as nn,torch.nn.functional as F,math
PL=[-12,0,12,19,24,28,31,34,36,38,40,43]
C=-math.log(0.996)
def norm(x):
    """x: (B,T,312) log magnitudes. Relative to how loud it has been, and to each band's own recent past."""
    m=x.amax(2).clamp(min=math.log(2e-5)); t=torch.arange(x.shape[1],dtype=torch.float64); l=(m.double()+t*C).cummax(1)[0]-t*C
    a=(x-l.float()[...,None]).clamp(min=-10)
    return a
def ema(a,k=0.02):
    # slow average of every band, seen up to the frame before
    B,T,D=a.shape; o=torch.empty_like(a); s=a[:,0].clone()
    for t in range(T): o[:,t]=s; s=s+(a[:,t]-s)*k
    return o
class Causal(nn.Module):
    def __init__(s,i,o,kt,kf,stride=1,fd=1,groups=1):
        super().__init__(); s.p=(kf//2*fd,kf//2*fd,kt-1,0); s.c=nn.Conv2d(i,o,(kt,kf),stride=(1,stride),dilation=(1,fd),groups=groups,bias=False); s.b=nn.BatchNorm2d(o)
    def forward(s,x): return s.b(s.c(F.pad(x,s.p)))
import ctypes,os
_L=ctypes.CDLL(HERE+'/dw.so'); _p=lambda t: ctypes.c_void_p(t.data_ptr()); _l=ctypes.c_long
class _DW(torch.autograd.Function):
    @staticmethod
    def forward(c,x,w,dt,dk):
        x=x.contiguous(); y=torch.empty_like(x); c.save_for_backward(x,w); c.a=(dt,dk); B,T,K,H=x.shape
        _L.fwd(_p(x),_p(w),_p(y),_l(B),_l(T),_l(K),_l(H),_l(len(dt)),_p(dt),_p(dk)); return y
    @staticmethod
    def backward(c,g):
        x,w=c.saved_tensors; dt,dk=c.a; g=g.contiguous(); gx=torch.empty_like(x); gw=torch.empty_like(w); B,T,K,H=x.shape
        _L.bwd(_p(x),_p(w),_p(g),_p(gx),_p(gw),_l(B),_l(T),_l(K),_l(H),_l(len(dt)),_p(dt),_p(dk)); return gx,gw,None,None
class _Gat(torch.autograd.Function):
    @staticmethod
    def forward(c,x,idx):
        x=x.contiguous(); B,T,S,C=x.shape; y=torch.empty(B,T,len(idx),C); c.a=(idx,x.shape); _L.gat(_p(x),_p(y),_l(B*T),_l(S),_l(C),_l(len(idx)),_p(idx)); return y
    @staticmethod
    def backward(c,g):
        idx,(B,T,S,C)=c.a; g=g.contiguous(); gx=torch.empty(B,T,S,C); _L.gatb(_p(g),_p(gx),_l(B*T),_l(S),_l(C),_l(len(idx)),_p(idx)); return gx,None
class Block(nn.Module):
    """Looks a little back in time and to related keys, each feature for itself, then mixes the features."""
    def __init__(s,h,dil,ks,ex):
        super().__init__(); s.pt=[(a*dil,0) for a in range(3)]+[(0,k) for k in ks if k]; dt=torch.tensor([a for a,_ in s.pt]); dk=torch.tensor([b for _,b in s.pt]); s.register_buffer('dt',dt,persistent=False); s.register_buffer('dk',dk,persistent=False)
        s.w=nn.Parameter(torch.randn(len(s.pt),h)*0.3); s.b=nn.BatchNorm1d(h); s.a=nn.Linear(h,h*ex); s.z=nn.Linear(h*ex,h)
    def forward(s,x):
        with torch.autocast('cpu',enabled=False): y=_DW.apply(x,s.w,s.dt,s.dk); y=s.b(y.reshape(-1,y.shape[-1])).view_as(y)
        return x+s.z(F.relu(s.a(y))).float()
class Net(nn.Module):
    def __init__(s,h=32,c=(8,16,24),dil=(1,2,4,8,16,1),kk=((-2,-1,1,2),(-24,-12,12,24),(-19,-7,7,19,-1,1),(-5,-4,-3,3,4,5),(-24,-12,-2,-1,1,2,12,24),(-12,-1,1,12)),ex=2,heads=3,pl=PL):
        super().__init__(); s.cfg=dict(h=h,c=c,dil=dil,kk=kk,ex=ex,heads=heads,pl=pl); s.pl=pl
        s.c1=Causal(2,c[0],3,5); s.c2=Causal(c[0],c[1],3,3); s.c3=Causal(c[1],c[2],1,5,stride=3)
        s.d=nn.Linear(c[2]*len(pl),h); s.pos=nn.Parameter(torch.zeros(88,h)); s.bl=nn.ModuleList(Block(h,d,k,ex) for d,k in zip(dil,kk)); s.o=nn.Linear(h,heads)
        with torch.no_grad(): s.o.bias.fill_(-4.5)
        idx=torch.tensor([[k+1+p for p in pl] for k in range(88)]); idx[(idx<0)|(idx>103)]=104; s.register_buffer('idx',idx.flatten(),persistent=False)
    def feats(s,x):
        a=norm(x); return torch.stack([a/4+1.2,(a-ema(a))/2],1)
    def forward(s,x,pre=False):
        x=x if pre else s.feats(x); x=x.to(memory_format=torch.channels_last)
        x=F.relu(s.c1(x)); x=F.relu(s.c2(x)); x=F.relu(s.c3(x)); B,Ch,T,_=x.shape
        x=_Gat.apply(x.float().permute(0,2,3,1),s.idx).view(B,T,88,Ch*len(s.pl))
        x=F.relu(s.d(x)+s.pos).float()
        for b in s.bl: x=b(x)
        return s.o(x).permute(0,1,3,2) # B,T,heads,88
def macs(c):
    h=c['h'];a,b,d=c['c']; return 312*15*2*a+312*9*a*b+104*5*b*d+88*(d*len(c['pl'])*h+sum(3*h+len(k)*h+2*h*h*c['ex'] for k in c['kk'])+h*c['heads'])
