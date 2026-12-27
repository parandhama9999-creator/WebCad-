# a small network: 16x20 cells -> 10 maps 5x5 -> half -> 20 maps 3x3 -> half -> 48 -> classes. Whole weights in one byte each
import numpy as np,jax,jax.numpy as jnp,sys,glob,time,json,base64
D=[np.load(f,allow_pickle=False) for f in sorted(glob.glob('a*.npz'))]; X=np.concatenate([d['X'] for d in D]).astype(np.float32)/255; y=np.concatenate([d['y'] for d in D]).astype(np.int32); CLASSES=D[0]['classes'] if 'classes' in D[0] else None; r=np.random.default_rng(0); p=r.permutation(len(y)); X,y=X[p],y[p]; nv=8000; Xv,yv,X,y=X[:nv],y[:nv],X[nv:],y[nv:]; K=len(CLASSES) if CLASSES is not None else int(y.max())+1
A,B,F=(32,64,192) if K>20 else (16,32,64)
print('classes',K,'arch',(A,B,F))
def init(k):
    ks=jax.random.split(jax.random.PRNGKey(k),4); he=lambda k,s,n:jax.random.normal(k,s)*np.sqrt(2/n)
    return dict(c1=he(ks[0],(5,5,1,A),25),b1=jnp.zeros(A),c2=he(ks[1],(3,3,A,B),9*A),b2=jnp.zeros(B),d1=he(ks[2],(3*2*B,F),3*2*B),e1=jnp.zeros(F),d2=he(ks[3],(F,K),F),e2=jnp.zeros(K))
def net(p,x,key=None):
    x=x[...,None]; c=lambda x,w:jax.lax.conv_general_dilated(x,w,(1,1),'VALID',dimension_numbers=('NHWC','HWIO','NHWC')); m=lambda x:jax.lax.reduce_window(x,-jnp.inf,jax.lax.max,(1,2,2,1),(1,2,2,1),'VALID')
    x=m(jax.nn.relu(c(x,p['c1'])+p['b1'])); x=m(jax.nn.relu(c(x,p['c2'])+p['b2'])); x=x.reshape(x.shape[0],-1); x=jax.nn.relu(x@p['d1']+p['e1'])
    if key is not None: x=x*jax.random.bernoulli(key,0.85,x.shape)/0.85
    return x@p['d2']+p['e2']
def loss(p,x,y,k): l=jax.nn.log_softmax(net(p,x,k)); n=l.shape[1]; t=jax.nn.one_hot(y,n)*0.95+0.05/n; return -(l*t).sum(1).mean()+2e-5*sum((v**2).sum() for v in p.values())
@jax.jit
def step(p,m,v,t,x,y,k,lr):
    g=jax.grad(loss)(p,x,y,k); m=jax.tree.map(lambda a,b:0.9*a+0.1*b,m,g); v=jax.tree.map(lambda a,b:0.999*a+0.001*b*b,v,g); return jax.tree.map(lambda q,a,b:q-lr*(a/(1-0.9**t))/(jnp.sqrt(b/(1-0.999**t))+1e-8),p,m,v),m,v
ev=jax.jit(lambda p,x:net(p,x)); p=init(1); print('x',net(p,X[:2]).shape,'weights',sum(v.size for v in p.values())); z=jax.tree.map(jnp.zeros_like,p); m,v=z,z; bs=128; E=int(sys.argv[1]); n=len(y)//bs; t=0; key=jax.random.PRNGKey(5); T=time.time()
for e in range(E):
    q=r.permutation(len(y))
    for i in range(n):
        j=q[i*bs:(i+1)*bs]; t+=1; key,k=jax.random.split(key); lr=2.5e-3*0.5*(1+np.cos(np.pi*t/(E*n))); p,m,v=step(p,m,v,t,X[j],y[j],k,lr)
    o=np.concatenate([np.asarray(ev(p,Xv[i:i+1000])) for i in range(0,nv,1000)]).argmax(1); print(e,'right %.2f%%'%(100*(o==yv).mean()),'digits %.2f%%'%(100*(o==yv)[yv<10].mean()),int(time.time()-T),'s',flush=True)
save={k:np.asarray(v) for k,v in p.items()}
if CLASSES is not None: save['classes']=CLASSES
np.savez('net.npz',**save); C=np.zeros((K,K),int); np.add.at(C,(yv,o),1); print(C)
