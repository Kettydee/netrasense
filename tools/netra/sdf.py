import numpy as np
from skimage.measure import marching_cubes
import fast_simplification
A=np.array
def vec(p): return p[...,0],p[...,1],p[...,2]
def smin(a,b,k):
    h=np.maximum(k-np.abs(a-b),0)/k
    return np.minimum(a,b)-h*h*h*k/6
def smax(a,b,k): return -smin(-a,-b,k)
def sph(p,c,r): return np.linalg.norm(p-A(c),axis=-1)-r
def ell(p,c,r):
    q=p-A(c); r=A(r,float)
    k0=np.linalg.norm(q/r,axis=-1); k1=np.linalg.norm(q/(r*r),axis=-1)
    return k0*(k0-1)/np.maximum(k1,1e-6)
def cap(p,a,b,ra,rb=None):
    rb=ra if rb is None else rb
    a=A(a,float);b=A(b,float);pa=p-a;ba=b-a
    h=np.clip((pa@ba)/(ba@ba),0,1)
    return np.linalg.norm(pa-h[...,None]*ba,axis=-1)-(ra+(rb-ra)*h)
def box(p,c,h,r):
    q=np.abs(p-A(c))-(A(h,float)-r)
    return np.linalg.norm(np.maximum(q,0),axis=-1)+np.minimum(q.max(-1),0)-r
def ss(a,b,x):
    t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def grad(f,p,e=2e-3):
    g=np.stack([f(p+A(d)*e)-f(p-A(d)*e) for d in ([1,0,0],[0,1,0],[0,0,1])],-1)
    return g/np.maximum(np.linalg.norm(g,axis=-1,keepdims=True),1e-9)
def polygonise(f,lo,hi,h,target):
    lo=A(lo,float);hi=A(hi,float);n=np.ceil((hi-lo)/h).astype(int)+1
    ax=[lo[i]+np.arange(n[i])*h for i in range(3)]
    vol=np.empty(n,np.float32)
    for i,x in enumerate(ax[0]):
        Y,Z=np.meshgrid(ax[1],ax[2],indexing='ij')
        vol[i]=f(np.stack([np.full_like(Y,x),Y,Z],-1))
    v,t,_,_=marching_cubes(vol,0,spacing=(h,)*3); v=v+lo; t=t[:,::-1]
    # outward winding
    a,b,c=v[t[:,0]],v[t[:,1]],v[t[:,2]]
    fn=np.cross(b-a,c-a); cen=(a+b+c)/3
    if (fn*grad(f,cen)).sum(-1).mean()<0: t=t[:,::-1]
    if len(t)>target:
        v,t=fast_simplification.simplify(v.astype(np.float32),t.astype(np.int32),1-target/len(t),agg=4)
    v=v.astype(float)
    for _ in range(2):  # snap back to the surface
        g=grad(f,v); v=v-g*np.clip(f(v),-h,h)[:,None]
    return v,t,grad(f,v)
def project(f,p,d,maxd=4):
    p=A(p,float).copy(); d=A(d,float); d=d/np.linalg.norm(d,axis=-1,keepdims=True); t=np.zeros(p.shape[:-1])
    for _ in range(90):
        s=f(p+d*t[...,None]); t=t+np.clip(s,-.1,.2)*.7
    return p+d*t[...,None]
