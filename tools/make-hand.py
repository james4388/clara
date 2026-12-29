"""Turns the generic hand of the WebXR input profiles (MIT licence, npm @webxr-input-profiles/assets,
dist/profiles/generic-hand/right.glb) into app/src/handdata.ts. Run once: python3 tools/make-hand.py right.glb"""
import base64, json, struct, sys
import numpy as np
b = open(sys.argv[1], 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); bin_ = b[28 + n:]
def acc(i):
    a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; t = {5126: '<f4', 5121: 'u1', 5123: '<u2'}[a['componentType']]; k = {'VEC3': 3, 'VEC2': 2, 'VEC4': 4, 'SCALAR': 1, 'MAT4': 16}[a['type']]
    return np.frombuffer(bin_, t, a['count'] * k, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, k)
pr = j['meshes'][0]['primitives'][0]; A = pr['attributes']
P, N, J, W, I = (acc(A[k]) for k in ('POSITION', 'NORMAL', 'JOINTS_0', 'WEIGHTS_0')) if False else (acc(A['POSITION']), acc(A['NORMAL']), acc(A['JOINTS_0']), acc(A['WEIGHTS_0']), acc(pr['indices']))
order = j['skins'][0]['joints']; J = np.array(order)[J]           # joint numbers as in WebXR: 0 wrist, 1-4 thumb, 5-9 index ...
turn = lambda v: v[..., [2, 0, 1]]                                 # to our axes: x along the keys, y up, z to the player
w = np.round(W * 255).astype(int); w[:, 0] += 255 - w.sum(1)
ibm = acc(j['skins'][0]['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1)
rest = []
for k, i in enumerate(order):
    d = j['nodes'][i]; x, y, z, q = d['rotation']; R = np.array([[1-2*(y*y+z*z), 2*(x*y-z*q), 2*(x*z+y*q)], [2*(x*y+z*q), 1-2*(x*x+z*z), 2*(y*z-x*q)], [2*(x*z-y*q), 2*(y*z+x*q), 1-2*(x*x+y*y)]])
    B = np.linalg.inv(ibm[k]); assert np.allclose(B[:3, 3], d['translation'], atol=2e-3), (d['name'], B[:3, 3], d['translation']); R = B[:3, :3] / np.linalg.norm(B[:3, :3], axis=0)
    rest.append((i, turn(B[:3, 3]), turn(R.T).T))
rest.sort(key=lambda r: r[0])
e = lambda a: base64.b64encode(a.tobytes()).decode()
out = f"""/** A right hand with bones. Made by tools/make-hand.py from the generic hand of the WebXR input profiles, copyright Amazon and contributors, MIT licence (see THIRD_PARTY.md). */
export const HAND = {{
  scale: {0.15 / 32767!r},
  at: '{e(np.round(turn(P) / 0.15 * 32767).astype('<i2'))}',
  normal: '{e(np.round(turn(N) * 127).astype('i1'))}',
  joint: '{e(J.astype('u1'))}',
  weight: '{e(w.astype('u1'))}',
  index: '{e(I.astype('<u2'))}',
  /** For each joint its place, then its sideways, upward and backward directions. */
  rest: {json.dumps([[round(float(v), 5) for v in [*p, *R[:, 0], *R[:, 1], *R[:, 2]]] for _, p, R in rest])},
}};
"""
open('app/src/handdata.ts', 'w').write(out); print(len(out), len(P), len(I) // 3)
for (i,p,R),nm in zip(rest,[x['name'] for x in j['nodes']]): 
    if i%5==0 or i in (1,2,3): print(nm,p.round(3),'x',R[:,0].round(2),'y',R[:,1].round(2),'z',R[:,2].round(2))
