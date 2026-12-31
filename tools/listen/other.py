from paths import *
import sys; from banks import *; import json
D=SOURCES+'/gleitz/midi-js-soundfonts/FluidR3_GM/'; ks=[]; P=Pool(4)
for i in sorted(os.listdir(D)):
    k=i[:-4]
    if 'grand' in k or 'acoustic_piano' in k or 'electric_piano' in k: continue
    fs=sorted(glob.glob(D+i+'/*.mp3')); X=P.map(load,fs,chunksize=8); p=np.array([name(os.path.basename(f)) for f in fs]); X=[x/(np.sqrt((x[:8820]**2).mean())+1e-6) for x in X]
    np.savez(ROOT+'/banks/o_'+k+'.npz',p=p,l=np.full(len(X),.5),n=np.array([len(x) for x in X]),x=np.concatenate(X).astype('float32')); ks.append('o_'+k)
json.dump(ks,open(ROOT+'/banks/other.json','w')); print(ks)
