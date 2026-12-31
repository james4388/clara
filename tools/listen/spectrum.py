"""The same front end as engine/src/listen/spectrum.ts, over whole clips."""
import numpy as np
RATE=22050;HOP=441;PER=3;LOW=20;BANDS=104*PER;LONG=4096;SHORT=2048;SPLIT=67
def win(n):
    pk=round(n*0.62); i=np.arange(n); w=np.where(i<pk,0.5-0.5*np.cos(np.pi*i/pk),0.5+0.5*np.cos(np.pi*(i-pk)/(n-pk))); return (w/w.sum()).astype('float32')
def mats():
    A=np.zeros((LONG//2+1,BANDS),'float32');B=np.zeros((SHORT//2+1,BANDS),'float32')
    for b in range(BANDS):
        m=LOW+b/PER; f=440*2**((m-69)/12); lg=m<SPLIT; n=LONG if lg else SHORT; c=f*n/RATE; w=max(0.75,c*(2**(0.62/PER/12)-1)*1.6)
        a=max(1,int(np.floor(c-w*2))); z=min(n//2-1,int(np.ceil(c+w*2))); k=np.arange(a,z+1); g=np.exp(-0.5*((k-c)/w)**2); (A if lg else B)[k,b]=g/ (np.sqrt(g.sum()))
    return A,B
WL,WS=win(LONG),win(SHORT);A,B=mats(); NL=(int((SPLIT-LOW)*PER))
def spectrum(x):
    T=len(x)//HOP; y=np.concatenate([np.zeros(LONG,'float32'),x.astype('float32')]); out=np.empty((T,BANDS),'float32')
    for s in range(0,T,256):
        t=np.arange(s,min(T,s+256)); e=LONG+(t+1)*HOP; I=e[:,None]-LONG+np.arange(LONG); f=y[I]
        P=np.abs(np.fft.rfft(f*WL))**2; Q=np.abs(np.fft.rfft(f[:,LONG-SHORT:]*WS))**2
        out[s:s+len(t),:NL]=(P.astype('float32')@A[:,:NL]); out[s:s+len(t),NL:]=(Q.astype('float32')@B[:,NL:])
    return np.sqrt(out)
