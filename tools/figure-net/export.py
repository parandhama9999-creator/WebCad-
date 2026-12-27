# whole numbers of one byte into figures.js; checks how much that costs
import numpy as np,base64,sys,re
n=np.load('net.npz'); o=['c1','b1','c2','b2','d1','e1','d2','e2']; B=b''; Z=[]; S=[]
for k in o: v=n[k].astype(np.float64).ravel(); z=np.abs(v).max()/127; q=np.clip(np.round(v/z),-127,127).astype(np.int8); B+=q.tobytes(); Z.append(repr(round(float(z),9))); S.append(str(v.size))
t=','.join(S)+'|'+','.join(Z)+'|'+base64.b64encode(B).decode(); f=sys.argv[1]; s=open(f,encoding='utf8').read(); s,c=re.subn(r"const NET = '[^']*'",lambda m:"const NET = '"+t+"'",s); assert c==1
if 'classes' in n:
    cls=''.join(str(x) for x in n['classes'].tolist())
    s,c2=re.subn(r"SIGNS = \[\.\.\.'[^']*'\]",lambda m:"SIGNS = [...'"+cls.replace("'","\\'")+"']",s)
    print('classes exported:',len(cls),'replaced:',c2)
open(f,'w',encoding='utf8').write(s); print(len(t),'signs')
