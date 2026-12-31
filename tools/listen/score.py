from paths import *
import json,glob,sys,os,numpy as np
T=ROOT+'/test/'
def match(ref,ev,tol=0.08):
    """ref [t,end,p,v], ev [t,p,..]; returns matched flags."""
    by={}
    for i,r in enumerate(ref): by.setdefault(r[2],[]).append(i)
    R=[False]*len(ref);E=[False]*len(ev);D=[None]*len(ref)
    for j in sorted(range(len(ev)),key=lambda j:ev[j][0]):
        c=[i for i in by.get(ev[j][1],[]) if not R[i] and abs(ref[i][0]-ev[j][0])<=tol]
        if c: i=min(c,key=lambda i:abs(ref[i][0]-ev[j][0])); R[i]=E[j]=True; D[i]=ev[j][3]-ref[i][0] if len(ev[j])>3 else None
    return R,E,D
def table(d,only=None):
    G={}
    for f in sorted(glob.glob(d+'/*.json')):
        n,c=os.path.basename(f)[:-5].rsplit('.',1); ref=json.load(open(T+n+'.json')); ev=json.load(open(f)); g=n.rstrip('0123456789') if not n.startswith('k_') else 'k_'+n[2:-2]
        R,E,D=match(ref,ev); a=G.setdefault((g,c),[0,0,0,0,[]]); a[0]+=len(ref);a[1]+=sum(R);a[2]+=len(ev);a[3]+=1;a[4]+=[x for x in D if x is not None]
    print('%-10s'%'',*['%-22s'%c for c in['clean','room','talk10','talk0','noise10']]); print('            found% false%  F1')
    for g in ['test','dev','k_single','k_chord3','k_chord6','k_chord10','k_fast','k_song']:
        s='%-10s'%g
        for c in['clean','room','talk10','talk0','noise10']:
            a=G.get((g,c)); 
            if a: s+=' %5.1f %5.1f %5.1f     '%(100*a[1]/max(1,a[0]),100*(1-a[1]/max(1,a[2])),200*a[1]/max(1,a[0]+a[2]))
        print(s)
    for g in('talk','noise'):
        a=G.get((g,'only')); 
        if a: print(g,'alone: false notes a minute %.1f'%(a[2]/a[3]))
    D=sum((a[4] for k,a in G.items()),[]); print('delay ms median %.0f p90 %.0f'%(1000*np.median(D),1000*np.percentile(D,90)) if D else '')
if __name__=='__main__': table(sys.argv[1])
