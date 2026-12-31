"""Adds up what practice.ts prints. Usage: python practice_table.py <file with all its lines>"""
import json,sys
R={}
for l in open(sys.argv[1]):
    if l.startswith('{'):
        for k,v in json.loads(l).items(): R[k]=[a+b for a,b in zip(R.get(k,[0]*len(v)),v)]
C=['clean','room','talk10','talk0','noise10']
print('PERFORM: right notes counted % / wrong notes marked per 100 / in place %'); 
for g in ['test','dev','k_song','k_fast']: print('%-9s'%g,' '.join('%-9s%3.0f/%3.0f/%3.0f '%(c,100*r[1]/r[0],100*r[2]/r[0],100*r[4]/r[3]) for c in C if (r:=R.get(f'perform {g} {c}'))))
print('WAIT: notes found % / whole chords % / missing key accepted % / wrong keys per chord / ms')
for g in ['k_single','k_chord3','k_chord6','k_chord10']: print('%-9s'%g,' '.join('%-8s%3.0f/%3.0f/%3.0f/%.1f/%3.0f '%(c,100*r[1]/r[0],100*r[3]/max(1,r[2]),100*r[5]/max(1,r[4]),r[7]/(r[2]+r[4]),r[8]/(r[2]+r[4])) for c in C if (r:=R.get(f'wait {g} {c}'))))
for g in('talk','noise'):
    r=R.get('alone '+g)
    if r: print(g,'alone, chord due: wrong notes a minute %.1f, chords passed a minute %.1f'%(r[1]/r[0],r[2]/r[0]))
