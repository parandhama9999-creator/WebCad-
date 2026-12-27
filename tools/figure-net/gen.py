# pictures of single letters the way a tracer sees them: any font, size, blur, slant, pale or thick, with bits of neighbours
import json,sys,os,glob,math,numpy as np
from multiprocessing import Pool
from PIL import Image,ImageDraw,ImageFont
W,H=16,20
FULL=os.environ.get('FULL')=='1'
if FULL:
    _raw=list('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyzØ±+-. /:°%()=')
    CLS=[]
    for _c in _raw:
        if _c!=' ' and _c not in CLS: CLS.append(_c)
    CLS.append('*')                                           # * : any other letter
    OTHER='БДЖИЛПФЦШЯ&?'
else:
    CLS=list('0123456789')+['Ø','R','M','x','±','+','*']      # * : any other letter
    OTHER='ABCDEFGHJKLNPQTUVWYZabcdefghkmnpqrtuvwyzБДЖИЛПФЦШЯ&%?='
S=json.load(open('strokes.json'))
def fonts():
    l=[]
    for d,pat,wt in (('/usr/share/fonts','LiberationSans*',6),('/usr/share/fonts','LiberationSerif-*',1),('/usr/share/fonts','LiberationMono-*',2),('/usr/share/fonts','DejaVuSans*',2),('/usr/share/fonts','Carlito-*',2),('/usr/share/fonts','Inter-Regular*',3),('/usr/share/fonts','Inter-Light*',1),('/usr/share/fonts','Inter-Italic*',2),('/usr/share/fonts','JetBrainsMono-Regular*',1),('/usr/share/fonts','JetBrainsMono-Light*',1),('/usr/share/fonts','Caladea-Regular*',1)):
        for f in glob.glob(d+'/**/'+pat,recursive=True): l+= [f]*wt
    return l
FONTS=fonts(); CACHE={}
def font(f,z):
    k=(f,z)
    if k not in CACHE: CACHE[k]=ImageFont.truetype(f,z)
    return CACHE[k]
# figures as they are lettered on technical drawings, drawn here with lines and arcs of our own: the open 4, the small crossed ring, a square
def bow(cx,cy,rx,ry,a,b,n=14): return [(cx+rx*math.cos(math.radians(a+(b-a)*i/n)),cy+ry*math.sin(math.radians(a+(b-a)*i/n))) for i in range(n+1)]
def tech(ch,r):
    w=r.uniform(0.44,0.6); h=w/2
    if ch=='0': return [bow(h,1-h,h,h,0,180)+bow(h,h,h,h,180,360)+[(w,1-h)]]
    if ch=='1': d=r.uniform(0.14,0.3); return [[(0,1-r.uniform(0.18,0.34)),(d,1),(d,0)]]
    if ch=='2': k=r.uniform(0.24,0.3); return [bow(h,1-k,h,k,170,-25)+[(0,0),(w,0)]]
    if ch=='3':
        m=r.uniform(0.52,0.58)
        if r.random()<0.35: return [[(0.02,1),(w,1),(h*0.8,m)]+bow(h,m/2,h,m/2,80,-140)]
        return [bow(h,(1+m)/2,h*0.92,(1-m)/2,r.uniform(125,155),-85)+bow(h,m/2,h,m/2,85,-r.uniform(125,155))]
    if ch=='4': x=w*r.uniform(0.55,0.8); y=r.uniform(0.2,0.33); t=x*r.uniform(0.75,1.05); return [[(t,1),(0,y),(w,y)],[(x,y+r.uniform(0.12,0.4)),(x,0)]]
    if ch=='5': m=r.uniform(0.56,0.62); return [[(w*0.94,1),(w*0.1,1),(w*0.04,m-0.04)]+bow(h,m/2,h,m/2,125,-155)]
    if ch=='6': m=r.uniform(0.54,0.62); return [[(w*r.uniform(0.6,0.9),1)]+bow(h,m/2,h,m/2,165,525)] if r.random()<0.5 else [bow(h,0.7,h,0.3,50,180)+bow(h,m/2,h,m/2,180,540)]
    if ch=='9': return [[(w-x,1-y) for x,y in l] for l in tech('6',r)]
    if ch=='7': return [[(0,1),(w,1),(w*r.uniform(0.25,0.45),0)]]
    if ch=='8': m=r.uniform(0.52,0.57); return [bow(h,(1+m)/2,h*0.9,(1-m)/2,-90,270),bow(h,m/2,h,m/2,90,450)]
    if ch=='Ø': k=r.uniform(0.26,0.36); d=r.uniform(0.12,0.3); return [bow(0.4,0.5,k,k*r.uniform(0.95,1.15),0,360,24),[(0.4-d,0),(0.4+d,1)]]
    if ch=='R': return [[(0,0),(0,1),(w*0.55,1)]+bow(w*0.6,0.76,w*0.4,0.24,90,-90)+[(0,0.52)],[(w*0.55,0.52),(w,0)]]
    if ch=='x': return [[(0,0.05),(w,0.62)],[(0,0.62),(w,0.05)]]
    if ch=='±': return [[(0,0.5),(w,0.5)],[(h,0.75),(h,0.25)],[(0,0.05),(w,0.05)]]
    if ch=='□': return [[(0,0),(0.85,0),(0.85,0.9),(0,0.9),(0,0)]]
    return None
TECH=float(os.environ.get('TECH','0'))
BIG=96; HARD=os.environ.get('HARD')=='1'
def stroke_letter(ch,r):
    l=tech(ch,r) if r.random()<TECH else None
    p={ch:l} if l else S[r.choice(['isocp','romans','simplex','txt'])]
    if ch not in p: return None
    w=r.uniform(0.06,0.17); wf=r.uniform(0.7,1.25); sk=r.choice([0,0,0.26,0.26,r.uniform(-0.05,0.35)]); j=r.uniform(0,0.02)
    pts=[[(x*wf+y*sk+r.normal(0,j),y+r.normal(0,j)) for x,y in l] for l in p[ch]]; xs=[x for l in pts for x,_ in l]
    x0=min(xs)-0.4; wd=max(xs)-x0+0.4; im=Image.new('L',(int(wd*BIG)+2,int(1.7*BIG)),0); g=ImageDraw.Draw(im); q=lambda t:((t[0]-x0)*BIG,(1.35-t[1])*BIG); d=w*BIG
    for l in pts:
        g.line([q(t) for t in l],fill=255,width=max(1,int(d)),joint='curve')
        for t in (l[0],l[-1]): a=q(t); g.ellipse([a[0]-d/2,a[1]-d/2,a[0]+d/2,a[1]+d/2],fill=255)
    return im
def font_letter(ch,r):
    f=font(FONTS[r.integers(len(FONTS))],130)
    try: b=f.getbbox(ch)
    except Exception: return None
    if b[2]<=b[0] or b[3]<=b[1]: return None
    im=Image.new('L',(b[2]-b[0]+76,b[3]-b[1]+76),0); ImageDraw.Draw(im).text((38-b[0],38-b[1]),ch,fill=255,font=f)
    sk=r.choice([0,0,0,r.uniform(0,0.3)]); wf=r.uniform(0.72,1.2); w,h=im.size
    return im.transform((int(w*wf+h*sk),h),Image.AFFINE,(1/wf,sk/wf,-sk*h*0.5/wf,0,1,0),Image.BILINEAR) if (sk or wf!=1) else im
def blur(a,s):
    if s<=0.05: return a
    n=int(math.ceil(3*s)); k=np.exp(-np.arange(-n,n+1)**2/(2*s*s)); k/=k.sum(); a=np.apply_along_axis(lambda v:np.convolve(v,k,'same'),0,a); return np.apply_along_axis(lambda v:np.convolve(v,k,'same'),1,a)
def sample(ch,r):
    im=(stroke_letter if r.random()<max(0.45,TECH) else font_letter)(ch,r) or font_letter(ch,r)
    if im is None: return None
    if r.random()<0.6: im=im.rotate(r.uniform(-4,4),Image.BILINEAR)
    a=np.asarray(im,np.float32)/255; ys=np.where(a.max(1)>0.5)[0]
    if len(ys)<8: return None
    cap=ys[-1]-ys[0]+1; px=math.exp(r.uniform(math.log(7.5),math.log(14 if HARD and r.random()<0.65 else 42))); z=px/cap         # letter height in picture points
    if r.random()<0.22:                                                                      # a neighbour or a line that touches
        g=ImageDraw.Draw(im); xs=np.where(a.max(0)>0.5)[0]; t=max(2,int(cap*r.uniform(0.05,0.12))); k=r.integers(3)
        if k==0: y=ys[-1]+int(cap*r.uniform(-0.02,0.1)); g.line([(0,y),(im.size[0],y)],fill=255,width=t)
        elif k==1: x=xs[-1]+int(cap*r.uniform(0,0.06)); y=ys[0]+cap*r.random(); g.line([(x,y),(x+cap*0.12,y+cap*r.uniform(-0.3,0.3))],fill=255,width=t)
        else: x=xs[0]-int(cap*r.uniform(0,0.06)); y=ys[0]+cap*r.random(); g.line([(x,y),(x-cap*0.12,y+cap*r.uniform(-0.3,0.3))],fill=255,width=t)
    w,h=im.size; m=(max(4,int(w*z)+3),max(4,int(h*z)+3)); ox,oy=r.random(2); im=im.transform(m,Image.AFFINE,(1/z,0,-ox/z,0,1/z,-oy/z),Image.BILINEAR) if z>0.5 else im.resize((max(3,round(w*z)),max(3,round(h*z))),Image.BOX,box=(ox/z*0.5,oy/z*0.5,w,h))
    b=blur(np.asarray(im,np.float32)/255,r.uniform(0.2,min(1.8,0.95+0.04*max(0,px-10)))); t=b.max()
    if t<0.15: return None
    b=b/t; b=np.clip(b+r.normal(0,r.uniform(0,0.05),b.shape),0,1)
    b=b**r.uniform(0.75,1.35)
    if HARD and r.random()<0.6:
        import io
        q=io.BytesIO(); bb=np.pad(b,4); Image.fromarray(255-(bb*r.uniform(120,240)).astype(np.uint8)).save(q,'JPEG',quality=int(r.integers(30,90))); q.seek(0); bb=255-np.asarray(Image.open(q),np.float32); b=np.clip(bb/bb.max()-0.03,0,1)[4:-4,4:-4]
    f=1 if px>26 else 2 if px>13 else 3; c=Image.fromarray((b*255).astype(np.uint8)).resize((b.shape[1]*f,b.shape[0]*f),Image.BICUBIC); b=np.asarray(c,np.float32)/255; lim=r.uniform(0.42,0.56)
    on=b>lim; ys=np.where(on.any(1))[0]; xs=np.where(on.any(0))[0]
    if len(ys)<5 or len(xs)<1: return None
    j=[int(v) for v in r.integers(-1,2,4)] if HARD and r.random()<0.3 else [0]*4
    return fit(b,max(0,xs[0]+j[0]),max(0,ys[0]+j[1]),xs[-1]+1+j[2],ys[-1]+1+j[3])
def fit(b,x1,y1,x2,y2):
    # the same as letterGrid() in tracer.js: the box, with its proportions, in 16 x 20 cells
    w,h=x2-x1,y2-y1; s=max(w/W,h/H); cx,cy=(x1+x2)/2,(y1+y2)/2; n=3; o=np.zeros((H,W),np.float32); X=np.arange(W*n); Y=np.arange(H*n)
    u=cx+((X+0.5)/n-W/2)*s-0.5; v=cy+((Y+0.5)/n-H/2)*s-0.5; i=np.floor(u).astype(int); j=np.floor(v).astype(int); fu=(u-i)[None,:]; fv=(v-j)[:,None]
    def at(jj,ii):
        ok=(jj>=y1-1)&(jj<=y2)&(jj>=0)&(jj<b.shape[0]); ok2=(ii>=x1-1)&(ii<=x2)&(ii>=0)&(ii<b.shape[1]); return b[np.clip(jj,0,b.shape[0]-1)][:,np.clip(ii,0,b.shape[1]-1)]*(ok[:,None]&ok2[None,:])
    q=(at(j,i)*(1-fu)+at(j,i+1)*fu)*(1-fv)+(at(j+1,i)*(1-fu)+at(j+1,i+1)*fu)*fv; o=q.reshape(H,n,W,n).mean((1,3)); return o/max(o.max(),1e-3)
def work(a):
    seed,n=a; r=np.random.default_rng(seed); X=np.zeros((n,H,W),np.uint8); y=np.zeros(n,np.uint8); i=0
    while i<n:
        c=r.integers(len(CLS)+3); c=int(r.choice([3,5,6,8,9])) if r.random()<0.12 else c; ch=CLS[c] if c<len(CLS)-1 else OTHER[r.integers(len(OTHER))]; k=min(c,len(CLS)-1)
        if TECH and c>=len(CLS)-1 and r.random()<0.08: ch='□'
        if ch=='x' and r.random()<0.3: ch='×' if r.random()<0.5 else 'X'
        s=sample(ch,r)
        if s is None: continue
        X[i]=np.clip(s*255,0,255); y[i]=k; i+=1
    return X,y
if __name__=='__main__':
    n=int(sys.argv[1]); out=sys.argv[2]; seed=int(sys.argv[3]); P=int(os.environ.get("P","1"))
    with Pool(P) as p: R=p.map(work,[(seed*1000+i,2000) for i in range(n//2000)])
    X=np.concatenate([a for a,_ in R]); y=np.concatenate([b for _,b in R]); np.savez(out,X=X,y=y,classes=np.array(CLS)); print(X.shape,len(CLS),'classes',np.bincount(y))
