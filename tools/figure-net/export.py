# whole numbers of one byte into figures.js; one network or several, separated by ; there
import numpy as np,base64,sys,re
def one(name):
    n=np.load(name); o=['c1','b1','c2','b2','d1','e1','d2','e2']; B=b''; Z=[]; S=[]
    for k in o: v=n[k].astype(np.float64).ravel(); z=np.abs(v).max()/127; q=np.clip(np.round(v/z),-127,127).astype(np.int8); B+=q.tobytes(); Z.append(repr(round(float(z),9))); S.append(str(v.size))
    return ','.join(S)+'|'+','.join(Z)+'|'+base64.b64encode(B).decode()
t=';'.join(one(k) for k in (sys.argv[2:] or ['net.npz'])); f=sys.argv[1]; s=open(f,encoding='utf8').read(); s,c=re.subn(r"const NET = '[^']*'",lambda m:"const NET = '"+t+"'",s); assert c==1; open(f,'w',encoding='utf8').write(s); print(len(t),'signs')
