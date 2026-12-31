from paths import *
import numpy as np, pyroomacoustics as pra, sys
from multiprocessing import Pool
SR=22050
def one(a):
    seed,kind=a; r=np.random.default_rng(seed)
    d=np.array([r.uniform(2.5,8),r.uniform(2.5,7),r.uniform(2.2,3.6)]); t=float(np.exp(r.uniform(np.log(0.15),np.log(1.1))))
    try: ab,o=pra.inverse_sabine(t,d)
    except ValueError: ab,o=0.6,8
    o=min(o,14)
    mic=np.array([r.uniform(0.5,d[0]-0.5),r.uniform(0.5,d[1]-0.5),r.uniform(0.7,1.4)])
    dist=r.uniform(0.25,1.6) if kind=='near' else r.uniform(0.5,5)
    for _ in range(200):
        a=r.uniform(0,2*np.pi); s=mic+dist*np.array([np.cos(a),np.sin(a),0])+[0,0,r.uniform(-0.4,0.6)]
        if (s>0.15).all() and (s<d-0.15).all(): break
        dist*=0.97
    m=pra.ShoeBox(d,fs=SR,materials=pra.Material(ab,r.uniform(0.02,0.4)),max_order=o); m.add_source(s); m.add_microphone(mic); m.compute_rir(); h=np.array(m.rir[0][0],dtype='float32')[:int(SR*1.0)]
    n=len(h); # diffuse tail beyond the images
    tt=np.arange(SR)/SR; tail=r.standard_normal(SR)*np.exp(-6.9*tt/t); k=int(np.argmax(np.abs(h))); q=int(k+0.05*SR); lv=np.sqrt((h[q:q+400]**2).mean()) if q+400<n else 0
    y=np.zeros(SR,'float32'); y[:n]=h; tail=tail*lv/np.exp(-6.9*(q/SR)/t)*np.clip((np.arange(SR)-q)/(0.05*SR),0,1)*0.7; y+=tail.astype('float32')
    return y/np.abs(y).max(),t
if __name__=='__main__':
    P=Pool(4)
    for name,n,off in [('near_train',500,0),('far_train',500,10**6),('near_test',60,2*10**6),('far_test',60,3*10**6)]:
        R=P.map(one,[(off+i,name.split('_')[0]) for i in range(n)],chunksize=4); np.savez(ROOT+'/banks/'+name+'.npz',h=np.array([a for a,_ in R],dtype='float32'),t60=np.array([b for _,b in R])); print(name,len(R),flush=True)
