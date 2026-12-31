from paths import *
# speech and noise banks at 22050, int16, split for training and testing
import glob,random,re,numpy as np,soundfile as sf
from scipy.signal import resample_poly
from math import gcd
from multiprocessing import Pool
SR=22050
def ld(f):
    x,sr=sf.read(f,dtype='float32',always_2d=True); x=x.mean(1)
    if sr!=SR: g=gcd(sr,SR); x=resample_poly(x,SR//g,sr//g)
    return x.astype('float32')
def trim(x):
    b=220; e=np.sqrt((x[:len(x)//b*b].reshape(-1,b)**2).mean(1)+1e-12); on=np.where(e>e.max()*0.03)[0]
    return x[max(0,on[0]-5)*b:(on[-1]+8)*b]
def sp(f):
    x=trim(ld(f)); return (x/ (np.sqrt((x**2).mean())+1e-9)*0.05).clip(-1,1)
def save(name,X):
    np.savez(ROOT+'/banks/'+name+'.npz',n=np.array([len(x) for x in X]),x=(np.concatenate(X)*32767).astype('int16')); print(name,len(X),round(sum(len(x) for x in X)/SR/60,1),'min')
if __name__=='__main__':
    P=Pool(4); random.seed(1); M=SOURCES+'/microsoft/ms-snsd/'
    tr=sorted(glob.glob(M+'clean_train/p*.wav')); sp_=sorted(set(re.search(r'/(p\d+)_',f)[1] for f in tr)); print(len(sp_),'speakers')
    random.shuffle(tr); save('sp_train',P.map(sp,tr[:7000],chunksize=32))
    te=sorted(glob.glob(M+'clean_test/*.wav')); random.shuffle(te); save('sp_test',P.map(sp,te[:400],chunksize=8))
    sc=[f for f in glob.glob(ROOT+'/raw/sc/*/*.wav') if '_background' not in f]; random.shuffle(sc); save('sc_train',P.map(sp,sc[:6000],chunksize=32))
    free=[f for f in sorted(glob.glob(M+'noise_train/*.wav')) if re.match(r'(NeighborSpeaking|Babble|SqueakyChair|Typing|ShuttingDoor|AirportAnnouncements|AirConditioner|VacuumCleaner|Munching|CopyMachine|WasherDryer)_\d+',f.split('/')[-1])]
    bg=sorted(glob.glob(ROOT+'/raw/sc/_background_noise_/*.wav'))
    save('noise_train',P.map(ld,free+bg))
    import csv
    keep={'clapping','laughing','crying_baby','coughing','footsteps','door_wood_knock','mouse_click','keyboard_typing','washing_machine','vacuum_cleaner','clock_tick','clock_alarm','engine','dog','cat','rain','pouring_water','drinking_sipping','sneezing','church_bells','breathing','can_opening','toilet_flush','brushing_teeth','wind','siren','car_horn'}
    es=[ SOURCES+'/karolpiczak/esc-50/audio/'+r['filename'] for r in csv.DictReader(open(SOURCES+'/karolpiczak/esc-50/meta/esc50.csv')) if r['category'] in keep]
    random.shuffle(es)
    import os; es=[f for f in es if os.path.exists(f)]
    save('noise_test',P.map(ld,sorted(glob.glob(M+'noise_test/*.wav'))[:40]+es[:260]))
    # knocks and bumps for training: short percussion, CC0
    kn=[]; 
    for d in ['Membranophones','Idiophones']: kn+=glob.glob(SOURCES+'/sgossner/vcsl/'+d+'/**/*.wav',recursive=True)
    random.shuffle(kn); save('knock_train',[x[:SR*2] for x in P.map(ld,kn[:900],chunksize=8)])
