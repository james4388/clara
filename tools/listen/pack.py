"""Puts a trained network into engine/src/listen/weights.ts. Usage: python pack.py nets/<name>.pt ../../engine/src/listen/weights.ts"""
import sys, json, base64, struct, tempfile, numpy as np, torch
from net import *
def export(path,out):
    d=torch.load(path); n=Net(**d['cfg']); n.load_state_dict(d['w']); n.eval(); P=[]
    def conv(m):
        g=m.b.weight/torch.sqrt(m.b.running_var+m.b.eps); P.append((m.c.weight*g[:,None,None,None]).flatten()); P.append(m.b.bias-m.b.running_mean*g)
    [conv(m) for m in(n.c1,n.c2,n.c3)]; P+= [n.d.weight.flatten(),n.d.bias,n.pos.flatten()]; bl=[]
    for b in n.bl:
        g=b.b.weight/torch.sqrt(b.b.running_var+b.b.eps); P+=[b.w.flatten(),g,b.b.bias-b.b.running_mean*g,b.a.weight.flatten(),b.a.bias,b.z.weight.flatten(),b.z.bias]; bl.append(dict(ago=[int(a) for a in b.dt],key=[int(a) for a in b.dk]))
    P+=[n.o.weight.flatten(),n.o.bias]; c=d['cfg']; P=[p.detach().float() for p in P]
    torch.cat(P).numpy().tofile(out+'.f32'); json.dump(dict(shape=dict(h=c['h'],c=list(c['c']),ex=c['ex'],places=list(c['pl']),heads=c['heads'],blocks=bl),sizes=[p.numel() for p in P],delay=d['delay']),open(out+'.json','w'))
def pack(path,out,note=''):
    t=tempfile.mktemp(); export(path,t); m=json.load(open(t+'.json')); w=np.fromfile(t+'.f32','float32'); b=b''; o=0
    for n in m['sizes']:
        s=w[o:o+n]; o+=n; q=max(abs(s).max(),1e-9)/32767; b+=struct.pack('<If',n,q)+np.round(s/q).astype('<i2').tobytes()
    sh=dict(m['shape'],delay=m['delay']); open(out,'w').write(f"// Made by tools/listen/pack.py from a network trained by tools/listen/train.py. What it learned from: THIRD_PARTY.md. Do not edit.\nimport type {{ Shape }} from './net.ts';\n\nexport const SHAPE: Shape = {json.dumps(sh)};\nexport const WEIGHTS = '{base64.b64encode(b).decode()}';\n"); print(len(w),'weights',len(b)*4//3//1024,'KB')
if __name__=='__main__': pack(sys.argv[1],sys.argv[2])
