import numpy as np, json, struct, sys, trimesh
from sdf import *
rng=np.random.default_rng(4)
parts=[]
def lin(h):
    c=A([(h>>16)&255,(h>>8)&255,h&255])/255.
    return np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)
BONES=['root','upper','head','armL','foreL','armR','foreR','legL','legR','lidL','lidR']
B={n:i for i,n in enumerate(BONES)}
HC=A([0,5.98,0.0])          # head centre while sculpting
HN=A([0,6.115,0.015]);HS=.80   # where it sits on the body, and its size
toN=lambda p:(np.asarray(p,float)-HC)*HS+HN
toH=lambda p:(np.asarray(p,float)-HN)/HS+HC
HEAD=[False]
S=lambda s:A([s*.42,4.93,0.0]); E=lambda s:A([s*.665,4.24,-.03]); W=lambda s:A([s*.775,3.60,.09])
EYE=A([.278,-.035,.505])
eyeC=lambda s:HC+EYE*A([s,1,1]); ER=.235
pivot={'root':[0,0,0],'upper':[0,3.55,0],'head':[0,5.38,0],'armL':S(1),'foreL':E(1),'armR':S(-1),'foreR':E(-1),
 'legL':[.21,3.12,0],'legR':[-.21,3.12,0],'lidL':toN(eyeC(1)),'lidR':toN(eyeC(-1))}
parent={'upper':'root','head':'upper','armL':'upper','foreL':'armL','armR':'upper','foreR':'armR','legL':'root','legR':'root','lidL':'head','lidR':'head'}
SMALL=[0]
def add(mat,v,t,n,col,w):
    """w: bone name or list of (bone, weights)"""
    v=np.asarray(v,float);k=len(v)
    if HEAD[0]:v=toN(v)
    col=np.broadcast_to(np.asarray(col,float),(k,3)).copy()
    J=np.zeros((k,len(BONES)))
    if isinstance(w,str): J[:,B[w]]=1
    else:
        for b,x in w: J[:,B[b]]+=x
    J/=J.sum(1,keepdims=True)
    parts.append(dict(small=len(v)<60 or mat=='shine',mat=mat,v=v,t=np.asarray(t,int),n=np.asarray(n,float),c=col,J=J))
def mix(a,b,t): t=np.asarray(t)[...,None]; return a*(1-t)+b*t

# ─────────── sweeps and small shapes ───────────
def catmull(P,n):
    from scipy.interpolate import CubicSpline
    P=A(P,float); s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1)**.5)]
    return CubicSpline(s/s[-1],P)(np.linspace(0,1,n))
def frames(C,up=None):
    T=np.gradient(C,axis=0);T/=np.linalg.norm(T,axis=1,keepdims=True)
    if up is not None:
        N=np.broadcast_to(A(up,float),C.shape); N=N-(N*T).sum(1,keepdims=True)*T; N/=np.linalg.norm(N,axis=1,keepdims=True)
    else:
        n=np.cross(T[0],[0,0,1.]); 
        if np.linalg.norm(n)<.1:n=np.cross(T[0],[1.,0,0])
        n/=np.linalg.norm(n);N=[n]
        for i in range(1,len(C)):
            n=N[-1]-N[-1]@T[i]*T[i];N.append(n/np.linalg.norm(n))
        N=A(N)
    return T,N,np.cross(T,N)
def grid_mesh(P,closed_u=True):
    m,k=P.shape[:2]; idx=np.arange(m*k).reshape(m,k); q=[]
    kk=k if closed_u else k-1
    for j in range(kk):
        a=idx[:-1,j];b=idx[1:,j];c=idx[1:,(j+1)%k];d=idx[:-1,(j+1)%k]
        q+= [np.stack([a,b,c],1),np.stack([a,c,d],1)]
    return P.reshape(-1,3),np.concatenate(q)
def vnormals(v,t):
    n=np.zeros_like(v);f=np.cross(v[t[:,1]]-v[t[:,0]],v[t[:,2]]-v[t[:,0]])
    for i in range(3):np.add.at(n,t[:,i],f)
    return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12)
def tube(C,R,k=10,up=None,flat=1.,ridge=0,twist=0,ridges=5):
    C=A(C,float);R=np.broadcast_to(np.asarray(R,float),(len(C),)).copy()
    T,N,Bn=frames(C,up);a=np.linspace(0,2*np.pi,k,endpoint=False)
    s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(C,axis=0),axis=1))]
    r=1+ridge*np.cos(ridges*(a[None]+twist*s[:,None]))
    P=C[:,None]+R[:,None,None]*r[...,None]*(np.cos(a)[None,:,None]*N[:,None]*flat+np.sin(a)[None,:,None]*Bn[:,None])
    # rounded ends
    P=np.concatenate([np.repeat(C[:1]-T[:1]*R[0]*.5,k,0)[None],P,np.repeat(C[-1:]+T[-1:]*R[-1]*.5,k,0)[None]])
    v,t=grid_mesh(P)
    n=vnormals(v,t)
    n[:k]=-T[0];n[-k:]=T[-1]
    cen=np.repeat(np.r_[C[:1],C,C[-1:]],k,0)
    if ((v-cen)*n).sum()<0:t=t[:,::-1];n[k:-k]*=-1
    return v,t,n
def lathe(prof,c,k=20,scale=(1,1,1)):
    prof=A(prof,float);a=np.linspace(0,2*np.pi,k,endpoint=False)
    P=np.stack([prof[:,0,None]*np.cos(a),np.repeat(prof[:,1,None],k,1),prof[:,0,None]*np.sin(a)],-1)*A(scale)+A(c)
    v,t=grid_mesh(P);n=vnormals(v,t)
    if ((v-v.mean(0))*n).sum()<0:t=t[:,::-1];n=-n
    return v,t,n
def ball(c,r,k=10):
    r=np.broadcast_to(np.asarray(r,float),(3,));th=np.linspace(0,np.pi,max(5,k//2+1))
    v,t,n=lathe(np.stack([np.sin(th),np.cos(th)],1),[0,0,0],k)
    n=v/r;n/=np.linalg.norm(n,axis=1,keepdims=True)
    return v*r+A(c),t,n
def basis(n,d):
    n=n/np.linalg.norm(n);d=d-d@n*n;d/=np.linalg.norm(d);return n,d,np.cross(n,d)
def stitch(p,n,d,L,r,col,w,mat='felt'):
    """One raised thread, lying on the surface."""
    n,d,b=basis(n,d);u=np.linspace(-1,1,5);a=np.linspace(0,2*np.pi,5,endpoint=False)
    rr=r*np.sqrt(np.clip(1-u**2*.92,0,1));lift=r*.5-(u**2)*r*.7
    P=p+(u*L/2)[:,None,None]*d+lift[:,None,None]*n+rr[:,None,None]*(np.cos(a)[None,:,None]*n+np.sin(a)[None,:,None]*b)
    v,t=grid_mesh(P);nn=vnormals(v,t)
    if ((v-np.repeat((p+(u*L/2)[:,None]*d+lift[:,None]*n),5,0))*nn).sum()<0:t=t[:,::-1];nn=-nn
    add(mat,v,t,nn,col,w)
def bead(p,n,d,sz,col,w,mat='felt',k=7):
    n,d,b=basis(n,d);v,t,nn=ball([0,0,0],1.,k);M=np.stack([d*sz[0],b*sz[1],n*sz[2]]);Mi=np.stack([d/sz[0],b/sz[1],n/sz[2]])
    nn=nn@Mi;nn/=np.linalg.norm(nn,axis=1,keepdims=True);add(mat,v@M+p,t,nn,col,w)

# ─────────── palette ───────────
SKIN=lin(0xdba283);BLUSH=lin(0xdd6f62);LIP=lin(0xc9615c);HAIR=lin(0x17110f);HAIR2=lin(0x33262a)
MARI=lin(0xe08a12);MARI2=lin(0xc46c08);INDIGO=lin(0x33409a);INDIGO2=lin(0x232c70);GOLD=lin(0xe0a83a)
CREAM=lin(0xcfc3ae);CUFF=lin(0xb8ab95);TAN=lin(0x8a5128);TAN2=lin(0x5c3318)
PINK=lin(0xcf3f6e);TEAL=lin(0x1f8a86);ROSE=lin(0xb02c50);DENIM=lin(0x2a4066);DENIM2=lin(0x56739c);WHITE=lin(0xd9d6cf);LEAF=lin(0x3d8a55);IVORY=lin(0xd8cfbd)

# ─────────── head ───────────
HEAD[0]=True
EW,EU,ED,TILT=.178,.122,.088,.13       # eye opening: half width, up, down, outer corner lift
def lidopen(q):  # almond opening, in eye space: <0 inside; x points outward
    x,y,_=vec(q);y=y-TILT*x;k=np.where(y>0,EU,ED)
    return (np.abs(x/EW)**2.1+np.abs(y/k)**1.9-1)*.055
def headF(p):
    q=p-HC;qx=q.copy();qx[...,0]=np.abs(q[...,0])
    d=ell(q,[0,.08,0],[.715,.82,.77])
    d=smin(d,ell(qx,[.255,-.25,.40],[.30,.27,.30]),.28)
    d=smin(d,ell(q,[0,-.60,.36],[.235,.195,.23]),.40)
    e=qx-EYE
    d=smin(d,np.linalg.norm(e,axis=-1)-(ER+.032),.07)
    d=smin(d,ell(q,[0,-.06,.735],[.036,.15,.06]),.11)
    d=smin(d,ell(q,[0,-.185,.812],[.050,.043,.058]),.055)
    d=smin(d,ell(qx,[.040,-.198,.775],[.028,.026,.038]),.035)
    # carve the eyes and the corners of the smile
    d=smax(d,-np.maximum(lidopen(e),-(e[...,2])),.028)
    d=smax(d,-(np.linalg.norm(e,axis=-1)-(ER-.004)),.01)
    d=smax(d,-sph(qx,[.205,-.360,.765],.012),.05)
    # ears
    ear=ell(qx,[.80,-.06,-.02],[.085,.17,.12]); ear=smax(ear,-ell(qx,[.885,-.04,.035],[.04,.10,.065]),.04)
    d=smin(d,ear,.05)
    return d
def headcol(v):
    q=v-HC;x,y,z=vec(q);ax=np.abs(x)
    c=np.broadcast_to(SKIN,v.shape).copy()
    c=mix(c,BLUSH,.62*np.exp(-(((ax-.40)/.19)**2+((y+.27)/.13)**2))*(z>.1))
    c=mix(c,BLUSH,.40*np.exp(-(((x)/.075)**2+((y+.19)/.06)**2))*(z>.5))
    c=mix(c,BLUSH,.35*np.exp(-((ax-.88)/.06)**2)*(z<.15)*(ax>.75))
    e=np.stack([ax,y,z],-1)-EYE; L=lidopen(e)
    c=mix(c,lin(0xa5614c),.55*np.exp(-((L-.030)/.013)**2)*(z>.35)*(e[...,1]>.03)+.35*np.exp(-(L/.012)**2)*(z>.35))
    return c
v,t,n=polygonise(headF,[-1.0,5.0,-.95],[1.0,6.95,1.05],.0165,16000)
add('skin',v,t,n,headcol(v),'head')
faceZ=lambda x,y:project(headF,HC+A([x,y,1.3]),[0,0,-1.])

for s,nm in((1,'lidL'),(-1,'lidR')):
    c=eyeC(s);gaze=A([-s*.03,.035,1.]);gaze/=np.linalg.norm(gaze)
    th=np.r_[np.linspace(0,.30,7),np.linspace(.31,.56,9),np.linspace(.57,.63,4),np.linspace(.66,1.9,10)]
    a=np.linspace(0,2*np.pi,40,endpoint=False);g,u,b=basis(gaze,A([1.,0,0]))
    P=ER*(np.cos(th)[:,None,None]*g+np.sin(th)[:,None,None]*(np.cos(a)[None,:,None]*u+np.sin(a)[None,:,None]*b))
    v,t=grid_mesh(P);n=v/ER
    if (np.cross(v[t[:,1]]-v[t[:,0]],v[t[:,2]]-v[t[:,0]])*v[t[:,0]]).sum()<0:t=t[:,::-1]
    TH=np.repeat(th,40);AN=np.tile(a,len(th))
    col=np.broadcast_to(lin(0xcdc6bd),v.shape).copy()
    iris=mix(np.broadcast_to(lin(0x3a1c0c),v.shape),np.broadcast_to(lin(0x7a4320),v.shape),np.clip(.5+.5*np.sin(AN*13)*.35+(-np.sin(AN))*.5*np.sign(b[1]),0,1))
    col=np.where((TH<.565)[:,None],iris,col);col=np.where(((TH>.50)&(TH<.60))[:,None],lin(0x2a150b),col);col=np.where((TH<.305)[:,None],lin(0x080504),col)
    add('eye',v+c,t,n,col,'head')
    for dx,dy,r in((.050,.066,.026),(-.040,-.036,.011)):
        d=A([dx,dy,0])+0;w=g*np.sqrt(ER**2-dx*dx-dy*dy)+u*dx+A([0,dy,0]);nn=w/np.linalg.norm(w)
        bead(c+nn*(ER+.002),nn,A([1.,0,0]),(r,r,.006),A([1.,1,1]),'head','shine',12)
    # eyelid that swings down for a blink; parked inside the head
    R=ER+.012;th=np.linspace(1e-4,1.35,14);P=R*(np.cos(th)[:,None,None]*A([0,1.,0])+np.sin(th)[:,None,None]*(np.cos(a)[None,:,None]*A([1.,0,0])+np.sin(a)[None,:,None]*A([0,0,1.])))
    v,t=grid_mesh(P);n=v/R
    if (np.cross(v[t[:,1]]-v[t[:,0]],v[t[:,2]]-v[t[:,0]])*v[t[:,0]]).sum()<0:t=t[:,::-1]
    rot=-1.15;cr,sr=np.cos(rot),np.sin(rot);M=A([[1,0,0],[0,cr,-sr],[0,sr,cr]])
    add('skin',v@M.T+c,t,n@M.T,mix(np.broadcast_to(SKIN,v.shape),lin(0xa5614c),ss(1.1,1.35,np.repeat(th,40))*.8),nm)
    # upper lash line with a flick, and a soft lower line
    ph=np.linspace(np.pi*.98,.03,26);X=EW*1.01*np.sign(np.cos(ph))*np.abs(np.cos(ph))**.95;Y=EU*1.02*np.sin(ph)**1.05+TILT*X
    X=np.r_[X,EW+.022,EW+.046];Y=np.r_[Y,TILT*EW+.018,TILT*EW+.044]
    C=catmull([project(headF,c+A([s*x_,y_,.6]),[0,0,-1.])+A([0,.003,.003]) for x_,y_ in zip(X,Y)],44);u_=np.linspace(0,1,44)
    add('hair',*tube(C,.002+.0125*ss(0,.55,u_)*(1-ss(.84,1,u_)),7),lin(0x120b09),'head')
    for x0,le in((.095,.040),(.130,.046),(.160,.048)):      # a few lashes at the outer corner
        y0=EU*(1-(x0/EW)**2.1)**(1/1.9)+TILT*x0;b0=project(headF,c+A([s*x0,y0,.6]),[0,0,-1.])
        tip=b0+A([s*le*.75,le*.75,.012]);C=catmull([b0,(b0+tip)/2+A([s*.006,-.004,.006]),tip],8);add('hair',*tube(C,np.linspace(.0062,.0012,8),6),lin(0x120b09),'head')
    # brow: thick, tapered, a little lifted
    bx=np.linspace(-.135,.200,14);by=.182+.052*np.sin(np.linspace(.15,2.55,14))+.05*(bx+.135)
    C=catmull([project(headF,HC+A([s*(EYE[0]+x_),y_,1.3]),[0,0,-1.])+A([0,0,.002]) for x_,y_ in zip(bx,by)],26);u_=np.linspace(0,1,26)
    add('hair',*tube(C,.002+.0205*ss(-.12,.34,u_)*(1-ss(.35,1.,u_)*.93),9,up=[0,0,1],flat=.45),lin(0x241814),'head')
# smile
def smile(w,y0,k,n=22):
    x=np.linspace(-w,w,n);return A([project(headF,HC+A([x_,y0+k*(abs(x_)/w)**2.0,1.3]),[0,0,-1.]) for x_ in x])
LW=.168;ly=lambda x:-.428+.064*(np.abs(x)/LW)**1.8
def lipchain(xs,yf,rf):
    P=[project(headF,HC+A([x_,ly(x_)+yf(x_),1.3]),[0,0,-1.])-A([0,0,.006]) for x_ in xs];R=[rf(x_) for x_ in xs];return P,R
xu=np.linspace(-LW,LW,17);xl=np.linspace(-LW*.88,LW*.88,15)
UP=lipchain(xu,lambda x:.013*(1-(abs(x)/LW)**2)+.007*np.exp(-((abs(x)-.040)/.020)**2),lambda x:.005+.0155*(1-(abs(x)/LW)**1.7))
LO=lipchain(xl,lambda x:-.024*(1-(abs(x)/(LW*.88))**2),lambda x:.004+.0225*(1-(abs(x)/(LW*.88))**2.0))
def chainF(p,ch):
    P,R=ch;d=np.full(p.shape[:-1],9.)
    for i in range(len(P)-1):d=smin(d,cap(p,P[i],P[i+1],R[i],R[i+1]),.006)
    return d
lipF=lambda p:np.minimum(chainF(p,UP),chainF(p,LO))
v,t,n=polygonise(lipF,HC+A([-.20,-.50,.55]),HC+A([.20,-.32,.90]),.0056,3600)
add('smooth',v,t,n,mix(np.broadcast_to(LIP,v.shape),lin(0x9c3f42),ss(.0,.012,v[:,1]-HC[1]-ly(v[:,0]))*.45),'head')
u_=np.linspace(0,1,40);bell=np.sin(np.pi*u_);C=catmull([project(headF,HC+A([x_,ly(x_),1.3]),[0,0,-1.])+A([0,0,.0075*(1-(abs(x_)/.19)**2)]) for x_ in np.linspace(-.190,.190,21)],40)
add('smooth',*tube(C,.0008+.0042*bell**.5,6),lin(0x6a2526),'head')
p=faceZ(0,.235);bead(p,A([0,.25,1.]),A([1.,0,0]),(.017,.017,.008),lin(0x9c1430),'head','smooth',12)   # bindi

# ─────────── hair ───────────
def hcut(y,z,ax):
    return np.maximum(y-(.605-.65*(ax/.78)**1.8),(-.10+.05*ss(-.1,.3,y)-.42*ss(-.20,-.62,y))-z)
def hairF(p):
    q=p-HC;x,y,z=vec(q);ax=np.abs(x)
    phi=np.arctan2(z+.25,y+.35)
    far=ss(.42,.80,np.hypot(z+.25,y+.35));fine=far*ss(.03,.16,ax)*ss(.86,.72,ax)
    groove=.013*np.cos(phi*46+1.5*np.sin(phi*7)+ax*3)*fine+.018*np.cos(phi*13+.6)*ss(.05,.3,ax)*ss(.25,.7,np.hypot(z+.25,y+.35))
    groove=groove*ss(.0,.16,hcut(y,z,ax))
    part=.05*np.exp(-(x/.035)**2)*(z>-.35)
    d=ell(q,[0,.085,-.075],[.895,.925,.885])
    d=smin(d,ell(q,[0,-.33,-.30],[.80,.42,.55]),.12)+part-groove*.8
    cut=hcut(y,z,ax)
    d=smax(d,-cut,.07)
    d=smax(d,-.70-.12*np.cos(ax*2)-y,.12)
    return d
v,t,n=polygonise(hairF,[-1.0,5.1,-1.05],[1.0,7.02,.95],.017,15000)
def haircol(v):
    q=v-HC;far=ss(.42,.80,np.hypot(q[:,2]+.25,q[:,1]+.35));phi=np.arctan2(q[:,2]+.25,q[:,1]+.35);ax=abs(q[:,0])
    return mix(np.broadcast_to(HAIR,v.shape),HAIR2,np.clip(.35+.35*np.cos(phi*46+1.5*np.sin(phi*7)+ax*3),0,1)*.6*far)
add('hair',v,t,n,haircol(v),'head')
# ─────────── jhumkas ───────────
for s in(1,-1):
    top=HC+A([s*.872,-.235,.035]);bead(top,A([s,0,.5]),A([0,1.,0]),(.030,.030,.018),GOLD,'head','metal',12)
    pr=[(.001,0),(.022,-.004),(.055,-.030),(.082,-.075),(.092,-.115),(.086,-.122),(.06,-.112),(.001,-.10)]
    add('metal',*lathe(pr,top+A([s*.012,-.045,0]),20),GOLD,'head')
    for i in range(10):
        a=i*2*np.pi/10;bead(top+A([s*.012+np.cos(a)*.083,-.180,np.sin(a)*.083]),A([np.cos(a),0,np.sin(a)]),A([0,1.,0]),(.015,.015,.015),lin(0xd8d2c8) if i%2 else ROSE,'head','smooth',7)

HEAD[0]=False
# ─────────── slim torso and a short marigold kurti ───────────
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import gaussian_filter1d
PY=[2.60,2.90,3.25,3.60,3.98,4.30,4.62,4.86,5.02,5.12,5.24]
PX=[.660,.625,.575,.490,.415,.450,.485,.450,.335,.215,.150]
PZ=[.490,.462,.425,.365,.312,.335,.370,.315,.235,.170,.130]
fx=PchipInterpolator(PY,PX);fz=PchipInterpolator(PY,PZ)
def torsoF(p,off=0.):
    x,y,z=vec(p);yy=np.clip(y,2.60,5.24);rx=fx(yy)+off;rz=fz(yy)+off
    a=np.arctan2(z/rz,x/rx);low=ss(3.9,2.7,y)
    fold=.017*low*np.cos(a*8+.7*np.sin(a*2))+.007*low*np.cos(a*15+1)
    crease=.008*np.exp(-((y-3.98)/.16)**2)*np.cos(y*44+a*3)
    k=np.sqrt((x/rx)**2+(z/rz)**2);d=(k-1)*np.minimum(rx,rz)*.93-fold-crease
    return smax(smax(d,y-5.22,.05),2.64-y+.014*np.cos(a*8),.04)
CW=lambda s:E(s)+(W(s)-E(s))*.62          # where the sleeve ends
def sleeveF(p,s,off=0.):
    q=S(s);e=E(s);w=CW(s)
    d=smin(cap(p,q,e,.155+off,.138+off),cap(p,e,w,.138+off,.165+off),.08)
    x,y,z=vec(p)
    d=d-.008*np.cos((y-4)*38+z*7)*np.exp(-((y-4.24)/.16)**2)-.004*np.cos(y*26+x*9)
    ax=(w-e)/np.linalg.norm(w-e);h=(p-w)@ax
    d=smax(d,h,.025)
    return smax(d,-np.maximum(cap(p,e,w+ax*.3,.105+off,.135+off),-(h+.26)),.025)
def bodyF(p):return smin(torsoF(p),smin(sleeveF(p,1),sleeveF(p,-1),.02),.10)
NECK=(A([0,5.24,.035]),.265)               # a soft round neckline
def kurtaF(p):
    d=bodyF(p);x,y,z=vec(p)
    d=smax(d,-np.maximum(torsoF(p,-.042),y-3.25),.025)
    d=smax(d,-ell(p,NECK[0],[.285,.255,.36]),.028)
    d=smax(d,-np.maximum(np.abs(z)-.008-.09*ss(3.15,2.6,y),y-3.15),.025)
    return d
def armw(v):
    out=[];tot=0
    for s,a,f in((1,'armL','foreL'),(-1,'armR','foreR')):
        q,e,w=S(s),E(s),W(s);L=np.linalg.norm(e-q);tt=(v-q)@((e-q)/L)
        dist=np.minimum(cap(v,q,e,0),cap(v,e,w,0))
        arm=ss(-.05,.24,tt)*(1-ss(.185,.29,dist))
        fw=ss(-.11,.11,(v-e)@((w-e)/np.linalg.norm(w-e)))
        out+=[(a,arm*(1-fw)),(f,arm*fw)];tot=tot+arm
    return [('upper',np.clip(1-tot,0,1))]+out
v,t,n=polygonise(kurtaF,[-1.1,2.5,-.65],[1.1,5.35,.65],.0195,22000)
x,y,z=vec(v)
c=mix(np.broadcast_to(MARI,v.shape),MARI2,np.clip(.5+.5*np.sin(x*7+y*4)*np.sin(z*8-y*3),0,1)*.3)
add('felt',v,t,n,c,armw(v))
# neck and collarbones
def neckF(p):
    q=p.copy();q[...,0]=np.abs(p[...,0])
    d=smin(torsoF(p,-.030),cap(p,[0,4.95,-.035],[0,5.78,-.02],.146,.130),.15)
    return smax(d,4.72-p[...,1],.02)
v,t,n=polygonise(neckF,[-.48,4.66,-.42],[.48,5.95,.42],.0155,5000)
hh=ss(5.18,5.55,v[:,1]);add('skin',v,t,n,mix(np.broadcast_to(SKIN,v.shape),BLUSH,.08),[('upper',1-hh),('head',hh)])

# ── stitched details
def on_body(p,d,f=bodyF):
    P=project(f,A(p)[None],A(d)[None])[0];return P,grad(f,P[None])[0]
def radial(y,a):
    d=A([np.cos(a),0,np.sin(a)]);P=project(torsoF,A([[0,y,0]])+d*1.2,-d[None])[0];return P,grad(torsoF,P[None])[0]
def flower(P,N,r,col,mid,w,k=5,rot=0.,mat='felt'):
    n_,d_,b_=basis(N,A([1.,.01,0]) if abs(N[0])<.9 else A([0,0,1.]))
    for i in range(k):
        a=rot+i*2*np.pi/k;dd=np.cos(a)*d_+np.sin(a)*b_
        bead(P+dd*r*.62+n_*.003,n_,dd,(r*.46,r*.30,.011),col,w,mat)
    bead(P+n_*.008,n_,d_,(r*.27,r*.27,.012),mid,w,mat)
def slit(a):return abs(np.sin(a))<.15
def band(f,O,D,w,col,lift=.007):
    P=project(f,O,D);N=grad(f,P);P=P+N*lift
    v,t=grid_mesh(P,False);n=N.reshape(-1,3)
    if (np.cross(v[t[:,1]]-v[t[:,0]],v[t[:,2]]-v[t[:,0]])*n[t[:,0]]).sum()<0:t=t[:,::-1]
    add('felt',v,t,n,col,w)
for a0,a1 in((.12,np.pi-.12),(np.pi+.12,2*np.pi-.12)):
    a=np.linspace(a0,a1,110);yy=np.linspace(2.675,2.775,5);D=np.stack([np.cos(a),0*a,np.sin(a)],-1)
    band(torsoF,np.stack([D*1.2+A([0,y_,0]) for y_ in yy]),np.broadcast_to(-D,(5,110,3)),'upper',ROSE)
for i in range(44):
    a=i*2*np.pi/44+.03
    if slit(a):continue
    P,N=radial(2.726,a)
    if i%2==0:flower(P,N,.036,WHITE,GOLD,'upper',rot=a)
    else:bead(P,N,np.cross(N,[0,1.,0]),(.013,.013,.010),GOLD,'upper',k=6)
for i in range(66):
    a=i*2*np.pi/66
    if slit(a):continue
    P,N=radial(2.812,a);stitch(P,N,np.cross(N,[0,1.,0]),.036,.0065,WHITE,'upper')
for r_,yy in enumerate((3.02,3.27,3.52,3.77,4.02)):      # small block-print sprigs
    k=9
    for i in range(k):
        a=(i+.5*(r_%2))*2*np.pi/k+.18
        if slit(a) and yy<3.2:continue
        P,N=radial(yy,a);side=np.cross(N,[0,1.,0])
        bead(P+A([0,.022,0]),N,A([0,1.,0]),(.021,.015,.009),ROSE,'upper',k=6)
        for sg in(1,-1):bead(P+side*sg*.019-A([0,.002,0]),N,A([sg*.5,1.,0]),(.016,.009,.008),WHITE,'upper',k=6)
        stitch(P-A([0,.028,0]),N,A([0,1.,0]),.034,.005,LEAF,'upper')
# neckline: a stitched edge
a=np.linspace(0,2*np.pi,53)[:-1];ring=[]
for a_ in a:
    d=A([np.cos(a_),0,np.sin(a_)]);lo,hi=.02,.8          # walk out along the cut until the cloth starts
    ys=[]
    P=None
    for r_ in np.linspace(.12,.34,60):
        q=project(bodyF,A([[d[0]*r_,5.7,.035+d[2]*r_]]),A([[0,-1.,0]]))[0]
        if ell(q[None],NECK[0],[.285,.255,.36])[0]>.016:P=q;break
    if P is not None:ring.append((P,grad(bodyF,P[None])[0],d))
for i,(P,N,d) in enumerate(ring):
    T_=ring[(i+1)%len(ring)][0]-ring[i-1][0];stitch(P,N,T_,.034,.0085,ROSE if i%2 else WHITE,'upper')
for s in(1,-1):         # cuffs
    e,w=E(s),CW(s);axv=(w-e)/np.linalg.norm(w-e);_,d1,d2=basis(axv,A([0,0,1.]));f_=lambda q:sleeveF(q,s);nm='foreL' if s>0 else 'foreR'
    a=np.linspace(0,2*np.pi,50);D=np.cos(a)[:,None]*d1+np.sin(a)[:,None]*d2
    band(f_,np.stack([w+axv*h_+D*.4 for h_ in np.linspace(-.085,-.020,4)]),np.broadcast_to(-D,(4,50,3)),nm,ROSE)
    for i in range(18):
        a=i*2*np.pi/18;d=np.cos(a)*d1+np.sin(a)*d2
        P=project(f_,(w+axv*-.052+d*.4)[None],-d[None])[0];bead(P,d,axv,(.014,.014,.010),WHITE if i%2 else GOLD,nm,k=6)
        P=project(f_,(w+axv*-.108+d*.4)[None],-d[None])[0];stitch(P,d,np.cross(axv,d),.030,.006,WHITE,nm)

# ─────────── slender forearms and hands ───────────
HZ=.80
def handF(p,s):
    q=(p-W(s))/HZ;q=q*A([s,1,1])
    d=A([.10,-.96,.24]);d/=np.linalg.norm(d);side=A([0,.24,.96]);side-=side@d*d;side/=np.linalg.norm(side);nrm=np.cross(d,side)
    if nrm[0]>0:nrm=-nrm
    h=np.stack([q@d,q@side,q@nrm],-1)
    r=box(h,[.130,0,.0],[.120,.092,.042],.042)
    for i,(off,L,cu) in enumerate(((.067,.185,.24),(.023,.212,.32),(-.023,.196,.40),(-.065,.150,.50))):
        a=A([.225,off,0]);L1=L*.52;L2=L*.52
        b=a+A([np.cos(cu)*L1,off*.12,np.sin(cu)*L1]);c_=b+A([np.cos(cu*2.3)*L2,0,np.sin(cu*2.3)*L2])
        rr=.028 if i<3 else .0245
        r=smin(r,np.minimum(cap(h,a,b,rr,rr*.95),cap(h,b,c_,rr*.95,rr*.80)),.020)
    a=A([.06,.066,.012]);b=A([.15,.142,.040]);c_=A([.240,.158,.068])
    r=smin(r,smin(cap(h,a,b,.040,.034),cap(h,b,c_,.034,.026),.02),.042)
    return smin(r*HZ,cap(p,E(s)+(W(s)-E(s))*.1,W(s),.088,.056),.06)
for s,nm in((1,'foreL'),(-1,'foreR')):
    f=lambda p:handF(p,s);w=W(s)
    v,t,n=polygonise(f,w-A([.30,.52,.24]),w+A([.30,.50,.34]),.0100,5600)
    tip=ss(.24,.40,np.linalg.norm(v-w,axis=1)*(v[:,1]<w[1]))
    add('skin',v,t,n,mix(np.broadcast_to(SKIN,v.shape),BLUSH,.05+tip*.35),nm)
e,w=E(1),W(1);axv=(w-e)/np.linalg.norm(w-e);_,d1,d2=basis(axv,A([0,0,1.]))      # two thin bangles
for off,cc in((-.015,GOLD),(-.045,GOLD)):
    a=np.linspace(0,2*np.pi,33);C=w+axv*off+(.080+.004*(off<-.03))*(np.cos(a)[:,None]*d1+np.sin(a)[:,None]*d2);add('metal',*tube(C,.0085,7),cc,'foreL')

# ─────────── wide-leg jeans ───────────
for s,nm in((1,'legL'),(-1,'legR')):
    hip=A([s*.205,3.30,0]);ank=A([s*.30,.10,.0])
    def legF(p,off=0.):
        x,y,z=vec(p);h=np.clip((3.30-y)/3.2,0,1);cx=s*(.205+.095*h);rx=.200+.105*ss(.25,1,h)+off;rz=.265+.055*ss(.3,1,h)-.02*np.sin(h*np.pi)+off
        q=x-cx;a=np.arctan2(z/rz,q/rx*s)
        k=np.sqrt((q/rx)**2+(z/rz)**2);d=(k-1)*np.minimum(rx,rz)*.95
        d=d-.018*ss(1.0,.25,y)*np.cos(y*15+a*1.5+s)-.010*ss(2.2,.8,y)*np.cos(a*5+y*2)-.008*np.exp(-((y-1.75)/.25)**2)*np.cos(y*30+a*2)
        return d
    def jeanF(p):
        y=p[...,1];d=smax(legF(p),y-3.32,.05);d=smax(d,.165+.02*np.cos(p[...,2]*7)-y,.02)
        return smax(d,-np.maximum(legF(p,-.040),y-.75),.018)
    v,t,n=polygonise(jeanF,[s*.25-.42,.08,-.42],[s*.25+.42,3.40,.42],.0215,9000)
    x,y,z=vec(v);fade=np.exp(-((x-s*.25)/.11)**2)*(z>0)*(.65*np.exp(-((y-1.95)/.55)**2)+.25)
    add('denim',v,t,n,mix(np.broadcast_to(DENIM,v.shape),DENIM2,np.clip(fade,0,1)*.75),nm)
    def ray(y_,a_):
        cx=s*(.205+.095*np.clip((3.30-y_)/3.2,0,1));d=A([np.cos(a_)*s,0,np.sin(a_)]);P=project(legF,A([[cx,y_,0]])+d*.8,-d[None])[0];return P,grad(legF,P[None])[0]
    for i in range(34):                         # tan stitching: hem and outer seam
        P,N=ray(.235,i*2*np.pi/34);stitch(P,N,np.cross(N,[0,1.,0]),.034,.0052,lin(0xb98343),nm)
    for i in range(46):
        y_=.30+i*.052
        for da in(-.05,.05):
            if i%2==0 or da>0:P,N=ray(y_,da);stitch(P,N,A([0,1.,0]),.030,.0045,lin(0xb98343),nm)
    # ── white sneakers with a marigold heel and teal laces
    o=A([s*.305,0,.03])
    def L2(p):q=(p-o)*A([s,1,1]);c_,s_=np.cos(.10),np.sin(.10);return np.stack([q[...,0]*c_-q[...,2]*s_,q[...,1],q[...,0]*s_+q[...,2]*c_],-1)
    def outline(x,z,g=0.):
        w_=.150+.022*ss(-.05,.25,z)-.012*np.exp(-((z-.05)/.12)**2)+g
        return np.where(z>.27,np.hypot(x,(z-.27)*.92)-w_,np.where(z<-.14,np.hypot(x,z+.14)-w_,np.abs(x)-w_))
    def soleF(p):
        x,y,z=vec(L2(p));return smax(outline(x,z,.012),np.abs(y-.052)-.050,.024)
    def upF(p):
        x,y,z=vec(L2(p));top=.300-.165*ss(-.02,.36,z);k=np.clip((y-.09)/np.maximum(top-.09,.02),0,1)
        d=smax(outline(x,z,-.012-.050*k**2),y-top,.075);return smax(d,.07-y,.01)
    v,t,n=polygonise(soleF,o+A([-.26,-.02,-.36]),o+A([.26,.13,.50]),.0125,2600);add('smooth',v,t,n,mix(np.broadcast_to(WHITE,v.shape),lin(0xb9a88e),(v[:,1]<.018)*1.),nm)
    v,t,n=polygonise(upF,o+A([-.26,.04,-.36]),o+A([.26,.36,.50]),.0120,4200);q=L2(v)
    c=np.broadcast_to(WHITE,v.shape).copy();c=mix(c,MARI,ss(-.165,-.175,q[:,2]));add('smooth',v,t,n,c,nm)
    inv=lambda q:o+A([(q[0]*np.cos(.10)+q[2]*np.sin(.10))*s,q[1],-q[0]*np.sin(.10)+q[2]*np.cos(.10)])
    for i in range(4):
        z_=.13+i*.052;pts=[project(upF,inv([x_,.6,z_+.012*(1 if i%2 else -1)*x_/.07]).reshape(1,3),A([[0,-1.,0]]))[0]+A([0,.004,0]) for x_ in np.linspace(-.072,.072,7)]
        add('smooth',*tube(catmull(pts,12),.0115,7),TEAL,nm)

# ─────────── jhola: a patchwork bag worn high on the chest ───────────
BX,BY=-.185,4.30
bz=float(project(bodyF,A([[BX,BY,1.2]]),A([[0,0,-1.]]))[0,2]);BC=A([BX,BY,bz+.088]);BH=A([.215,.215,.100]);PHONE=BC+A([0,.205,0])
def bagcell(q):return (q[...,0]+BH[0])/(2*BH[0])*3,(q[...,1]+BH[1])/(2*BH[1])*3
def bagF(p):
    q=p-BC;u,w=bagcell(q);sag=.022*ss(.08,-.21,q[...,1])*(1-(q[...,0]/.23)**2)
    d=box(q,[0,0,0],BH,.072)-sag
    fu=np.abs(u-np.round(u));fw=np.abs(w-np.round(w));inn=(np.round(u)%3!=0);inw=(np.round(w)%3!=0)
    d=d+.012*np.exp(-(fu/.075)**2)*inn+.012*np.exp(-(fw/.075)**2)*inw
    return smax(d,-box(p,BC+A([0,.18,.0]),[.165,.155,.048],.022),.022)
v,t,n=polygonise(bagF,BC-A([.28,.29,.17]),BC+A([.28,.28,.19]),.0098,9000)
u,w=bagcell(v-BC);iu=np.clip(np.floor(u),0,2).astype(int);iw=np.clip(np.floor(w),0,2).astype(int)
pal=A([[TEAL,WHITE,PINK],[ROSE,INDIGO,TEAL],[INDIGO,PINK,WHITE]]);c=pal[iu,iw]
back=(v[:,2]<BC[2]-.03);c=np.where(back[:,None],INDIGO2,c)
add('felt',v,t,n,c,'upper')
for k in(1,2):
    for i in range(12):
        a=-.176+i*.032
        for P0,D in(((-BH[0]+k*2*BH[0]/3,a),A([1.,0,0])),((a,-BH[1]+k*2*BH[1]/3),A([0,1.,0]))):
            P=project(bagF,(BC+A([P0[0],P0[1],.5]))[None],A([[0,0,-1.]]))[0]
            if P[2]<BC[2]+.04:continue
            stitch(P+A([0,0,.009]),A([0,0,1.]),D,.028,.005,GOLD,'upper')
P=project(bagF,(BC+A([0,0,.5]))[None],A([[0,0,-1.]]))[0];flower(P,A([0,0,1.]),.062,MARI,GOLD,'upper',k=7)
for i in range(5):
    sx=-.15+i*.075;top=BC+A([sx,-BH[1]-.012-.014*(1-(sx/.21)**2),.015]);bead(top,A([0,0,1.]),A([1.,0,0]),(.016,.016,.016),GOLD,'upper',k=8)
    add('felt',*tube(top+A([[0,-.011,0],[0,-.03,.003],[0,-.068,.006],[0,-.092,.006]]),[.009,.016,.021,.019],9,ridge=.16,ridges=5),[PINK,TEAL,MARI,TEAL,PINK][i],'upper')
def rest(P,d,lift):P=project(bodyF,A(P,float)[None],A(d,float)[None])[0];return P+grad(bodyF,P[None])[0]*lift
SP=[BC+A([.19,.15,.02]),rest([.12,4.66,1.2],[0,0,-1],.022),rest([.235,4.86,1.2],[0,0,-1],.022),rest([.30,6,.08],[0,-1,0],.022),rest([.29,6,-.09],[0,-1,0],.022),rest([.18,4.72,-1.2],[0,0,1],.022),rest([-.05,4.42,-1.2],[0,0,1],.022),rest([-.28,4.18,-1.2],[0,0,1],.022),
    project(torsoF,A([[-1.2,4.12,-.06]]),A([[1.,0,0]]))[0]+A([-.016,0,0]),project(torsoF,A([[-1.0,4.17,.8]]),A([[.8,0,-.75]]))[0]+A([-.012,0,.016]),BC+A([-.200,.10,0])]
C=catmull(SP,110);NN=grad(bodyF,C)
T=np.gradient(C,axis=0);T/=np.linalg.norm(T,axis=1,keepdims=True);NN=NN-(NN*T).sum(1,keepdims=True)*T;NN/=np.linalg.norm(NN,axis=1,keepdims=True);BB=np.cross(T,NN)
a=np.linspace(0,2*np.pi,12,endpoint=False);P=C[:,None]+np.sign(np.cos(a))[None,:,None]*np.abs(np.cos(a))[None,:,None]**.6*.042*BB[:,None]+np.sin(a)[None,:,None]*.012*NN[:,None]
v,t=grid_mesh(P);n=vnormals(v,t)
if ((v-np.repeat(C,12,0))*n).sum()<0:t=t[:,::-1];n=-n
add('felt',v,t,n,INDIGO2,'upper')
for i in range(3,107,3):
    for sg in(.024,-.024):stitch(C[i]+BB[i]*sg+NN[i]*.011,NN[i],T[i],.030,.0052,GOLD,'upper')

# ─────────── long, open, wavy hair ───────────
hairN=lambda p:hairF(toH(p))*HS
clearF=lambda p:np.minimum(bodyF(p),neckF(p))
def lock(P,rad,wide,waves,amp,phase,flat=.50,n_=70,clear=.05,shade=0.,k_=12):
    """One soft ribbon of hair through P; it is kept outside her clothes."""
    C=catmull(P,n_);L=np.r_[0,np.cumsum(np.linalg.norm(np.diff(C,axis=0),axis=1))];u=L/L[-1]
    for _ in range(14):
        d=clearF(C);need=np.maximum(clear+rad*flat-d,0)*ss(0,.12,u)
        if need.max()<1e-3:break
        C=C+grad(clearF,C)*need[:,None];C[1:-1]=C[1:-1]*.5+(C[:-2]+C[2:])*.25
    T=np.gradient(C,axis=0);T/=np.linalg.norm(T,axis=1,keepdims=True)
    out=C-A([0,0,-.02]);out[:,1]=0;out/=np.linalg.norm(out,axis=1,keepdims=True)
    on=ss(5.75,6.05,C[:,1])[:,None];g_=toH(C)-HC-A([0,.085,-.075]);g_/=np.linalg.norm(g_,axis=1,keepdims=True);out=out*(1-on)+g_*on;out=gaussian_filter1d(out,2,axis=0);out/=np.linalg.norm(out,axis=1,keepdims=True)
    out=out-(out*T).sum(1,keepdims=True)*T;out/=np.linalg.norm(out,axis=1,keepdims=True);sd=np.cross(T,out)
    w_=ss(.30,.62,u);th=phase+waves*2*np.pi*u**1.15
    C=C+sd*(amp*w_*np.sin(th))[:,None]+out*(amp*.45*w_*(1+np.cos(th)))[:,None]
    R=rad*ss(-.10,.16,u)*(1-ss(.66,1.0,u)**1.5*.95)
    T=np.gradient(C,axis=0);T/=np.linalg.norm(T,axis=1,keepdims=True);sd=sd-(sd*T).sum(1,keepdims=True)*T;sd/=np.linalg.norm(sd,axis=1,keepdims=True);ou=np.cross(sd,T);ou*=np.sign((ou*out).sum(1,keepdims=True))
    a=np.linspace(0,2*np.pi,k_,endpoint=False);rr=1+.07*np.cos(a*5+phase)
    P_=C[:,None]+(R[:,None]*rr*np.cos(a))[...,None]*wide*sd[:,None]+(R[:,None]*rr*np.sin(a))[...,None]*flat*ou[:,None]
    v,t=grid_mesh(P_);n=vnormals(v,t)
    if ((v-np.repeat(C,k_,0))*n).sum()<0:t=t[:,::-1];n=-n
    hh=ss(5.35,4.75,v[:,1])
    col=mix(np.broadcast_to(HAIR,v.shape),HAIR2,np.clip(shade+.35*np.tile(np.cos(a*5+phase),n_),0,1)*.7)
    add('hair',v,t,n,col,[('head',1-hh),('upper',hh)])
def scalp(phi,yo,lift):                          # a point on the cap: phi 0 = front, + toward her left
    d=A([np.sin(phi),0,np.cos(phi)]);f=lambda p:ell(toH(p)-HC,[0,.085,-.075],[.895,.925,.885])*HS;q=project(f,(HN+A([0,yo*HS,-.05])+d*1.6)[None],-d[None])[0];return q+d*lift
rg=np.random.default_rng(7)
def fall(phi,length,rad,lift,yo=.62,spread=0.,front=None,**kw):
    d=A([np.sin(phi),0,np.cos(phi)]);p0=scalp(phi,yo,-.07);p1=scalp(phi,yo*.45,-.01+lift*.4);p2=scalp(phi,-.16,lift);p3=scalp(phi,-.50,lift+.04)
    P=[p0,p1,p2,p3]
    if front is not None:P+=[A(q) for q in front]
    else:
        ex,ez=.50+spread,.40+spread*.5
        for y_ in np.linspace(5.25,length,5):
            k=(5.25-y_)/1.5;P.append(A([d[0]*(ex+.05*k),y_,-.05+d[2]*(ez+.02*k)]))
    lock(P,rad,1.15,kw.pop('waves',2.2+rg.random()*.5),kw.pop('amp',.062+.02*rg.random()),rg.random()*6.28,**kw)
# under layer fills the back, upper layer makes the shape
for i,ph in enumerate(np.linspace(1.95,2*np.pi-1.95,13)):fall(ph,3.72+.10*rg.random()+.18*abs(np.cos(ph/2)),.150,.00,shade=.0,clear=.02)
for i,ph in enumerate(np.linspace(1.78,2*np.pi-1.78,15)):fall(ph+.05*rg.normal(),3.60+.22*rg.random()+.25*abs(np.cos(ph/2)),.105,.055,spread=.05,shade=.18*rg.random(),clear=.11)
# her left side comes forward over the shoulder
for j,(x_,z_,yl,ph,r_) in enumerate(((.50,.10,3.92,1.72,.105),(.43,.20,3.78,1.62,.115),(.355,.30,3.86,1.55,.095),(.47,.27,4.00,1.66,.080))):
    fall(ph,0,r_,.045+.02*j,front=[(x_+.06,5.32,z_*.35),(x_+.045,5.02,z_*.95),(x_-.02,4.72,z_+.18),(x_-.05,4.35,z_+.22),(x_-.055,yl+.18,z_+.20),(x_-.03,yl,z_+.21)],shade=.12*j,clear=.03+.028*j,waves=2.1+.2*j,amp=.055)
# on her right most of it stays behind, one lock rests on the shoulder's edge
fall(-1.70,0,.080,.05,front=[(-.565,5.34,.02),(-.575,5.02,.05),(-.60,4.72,.10),(-.63,4.45,.13)],shade=.15,clear=.03,waves=1.6,amp=.045)
# front sweeps from the parting, over the temple and behind the ear
for s in(1,-1):
    for j,(P,r_) in enumerate((([(.03,.90,.18),(.26,.84,.50),(.55,.62,.56),(.79,.30,.36),(.895,-.02,.02),(.90,-.38,-.16),(.80,-.80,-.20)],.115),
                               ([(.03,.92,.02),(.38,.88,.34),(.70,.58,.34),(.89,.22,.10),(.94,-.18,-.12),(.90,-.62,-.24)],.120))):
        Q=[toN(HC+A([s*x,y,z])) for x,y,z in P];C_=catmull(Q,50);d_=hairN(C_);C_=C_-grad(hairN,C_)*(d_-.004-.010*j)[:,None]*(1-ss(.55,.9,np.linspace(0,1,50)))[:,None]
        lock(C_[::7],r_*HS,1.2,.6,.012,j+s,flat=.40,n_=60,clear=.0,shade=.12+.1*j)
    # a fine face-framing strand
    P=[(.08,.82,.40),(.40,.70,.66),(.64,.36,.60),(.735,-.02,.48),(.72,-.36,.42),(.76,-.66,.36),(.74,-.92,.38)] if s>0 else [(.08,.82,.40),(.44,.68,.63),(.69,.30,.54),(.765,-.06,.42),(.77,-.34,.38),(.735,-.60,.40)]
    C_=catmull([toN(HC+A([s*x,y,z])) for x,y,z in P],50);f_=lambda p:np.minimum(hairN(p),headF(toH(p))*HS)
    for _ in range(2):C_=C_-grad(f_,C_)*(f_(C_)-.012)[:,None]*(1-ss(.40,.70,np.linspace(0,1,50)))[:,None]
    lock(C_[::7],.034,1.1,1.2,.014,s*1.,flat=.6,n_=44,clear=.0,shade=.3,k_=8)


# ─────────── bake ambient occlusion ───────────
print('verts',sum(len(p['v']) for p in parts),'tris',sum(len(p['t']) for p in parts))
off=0;AV=[];AT=[]
for p in parts:
    AV.append(p['v']);AT.append(p['t']+off);off+=len(p['v'])
AV=np.concatenate(AV);AT=np.concatenate(AT);AN=np.concatenate([p['n'] for p in parts]);lid=np.concatenate([p['J'][:,9]+p['J'][:,10] for p in parts])>.5
small=np.concatenate([np.full(len(p['v']),p['small']) for p in parts]);tri_ok=~(lid|small)[AT].any(1);tm=trimesh.Trimesh(AV,AT[tri_ok],process=False)
from trimesh.ray.ray_pyembree import RayMeshIntersector
ri=RayMeshIntersector(tm,scale_to_box=False)
NR=int(sys.argv[1]) if len(sys.argv)>1 else 64
i_=np.arange(NR)+.5;r_=np.sqrt(i_/NR);ph=np.pi*(1+5**.5)*i_;loc=np.stack([r_*np.cos(ph),r_*np.sin(ph),np.sqrt(1-r_**2)],1)
h=np.where(np.abs(AN[:,:1])>.9,A([[0,1.,0]]),A([[1.,0,0]]));t1=np.cross(AN,h);t1/=np.maximum(np.linalg.norm(t1,axis=1,keepdims=True),1e-9);t2=np.cross(AN,t1)
occ=np.zeros(len(AV))
for l in loc:
    D=l[0]*t1+l[1]*t2+l[2]*AN;O=AV+AN*.012
    from_,ray,_=None,None,None
    pt,ray,tr=ri.intersects_location(O,D,multiple_hits=False);dist=np.linalg.norm(pt-O[ray],axis=1);occ[ray]+=np.clip(1-dist/.95,0,1)**.7
ao=1-occ/NR;ao=np.clip(ao,0,1)**1.15;ao[lid]=.9
o=0
for p in parts:
    k=len(p['v']);a=ao[o:o+k];o+=k
    if p['mat'] in('shine',):continue
    if p['mat']=='eye':a=.55+.45*a
    tint=A([.55,.22,.14]) if p['mat']=='skin' else A([0,0,0])   # skin shadows stay warm
    p['c']=p['c']*(a[:,None]+(1-a[:,None])*tint*.45)

# ─────────── write the GLB ───────────
MATS=['skin','hair','felt','denim','smooth','metal','eye','shine']
buf=bytearray();views=[];acc=[]
def push(arr,ct,ty,target,norm=False,mm=False):
    while len(buf)%4:buf.append(0)
    views.append(dict(buffer=0,byteOffset=len(buf),byteLength=arr.nbytes,**({'target':target} if target else {})));buf.extend(arr.tobytes())
    a=dict(bufferView=len(views)-1,componentType=ct,count=len(arr),type=ty)
    if norm:a['normalized']=True
    if mm:a['min']=arr.min(0).tolist();a['max']=arr.max(0).tolist()
    acc.append(a);return len(acc)-1
prims=[]
nodes=[{'name':'Netra','children':[1,2]}]+[{'name':'body'}]
bn0=len(nodes)
for b in BONES:
    pv=A(pivot[b],float);q=pv-(A(pivot[parent[b]],float) if b in parent else 0);nd={'name':b,'translation':[round(float(x),5) for x in q]}
    ch=[bn0+B[c] for c in BONES if parent.get(c)==b]
    if ch:nd['children']=ch
    nodes.append(nd)
meshes=[];nodes[0]['children']=[bn0]
nodes.pop(1);nodes=[nodes[0]]+nodes[1:]
fix=lambda i:i-1
for nd in nodes:
    if 'children' in nd:nd['children']=[fix(c) for c in nd['children']]
bn0-=1
for mi,m_ in enumerate(MATS):
    ps=[p for p in parts if p['mat']==m_]
    o=0;V=[];N_=[];C_=[];JJ=[];TT=[]
    for p in ps:V.append(p['v']);N_.append(p['n']);C_.append(p['c']);JJ.append(p['J']);TT.append(p['t']+o);o+=len(p['v'])
    V=(np.round(np.concatenate(V)*2048)/2048).astype('<f4');N_=np.concatenate(N_).astype('<f4');N_/=np.maximum(np.linalg.norm(N_,axis=1,keepdims=True),1e-9);C_=np.concatenate(C_);JJ=np.concatenate(JJ);TT=np.concatenate(TT)
    TT=TT[(TT[:,0]!=TT[:,1])&(TT[:,1]!=TT[:,2])&(TT[:,0]!=TT[:,2])]
    j=np.argsort(-JJ,1)[:,:4];w=np.take_along_axis(JJ,j,1);w=(w/w.sum(1,keepdims=True)).astype('<f4')
    C4=np.c_[np.clip(C_,0,1),np.ones(len(C_))];C16=(C4*65535+.5).astype('<u2')
    pr=dict(attributes=dict(POSITION=push(V,5126,'VEC3',34962,mm=True),NORMAL=push(N_,5126,'VEC3',34962),COLOR_0=push(C16,5123,'VEC4',34962,True),JOINTS_0=push(j.astype('u1'),5121,'VEC4',34962),WEIGHTS_0=push(w,5126,'VEC4',34962)),indices=push(TT.astype('<u4').ravel(),5125,'SCALAR',34963),material=mi)
    meshes.append(dict(name=m_,primitives=[pr]));print(m_,len(V),len(TT))
ibm=np.tile(np.eye(4),(len(BONES),1,1))
for b in BONES:ibm[B[b],3,:3]=-A(pivot[b],float)
ib=push(ibm.astype('<f4').reshape(-1,16),5126,'MAT4',None)
nm0=len(nodes)
for i,m_ in enumerate(MATS):nodes.append(dict(name=m_,mesh=i,skin=0))
nodes[0]['children']+=list(range(nm0,nm0+len(MATS)))
nodes.append({'name':'phone','translation':[float(x) for x in PHONE-A(pivot['upper'])]});nodes[bn0+B['upper']].setdefault('children',[]).append(len(nodes)-1)
g=dict(asset=dict(version='2.0',generator='NetraSense netra.py',copyright='NetraSense'),scene=0,scenes=[dict(nodes=[0])],nodes=nodes,meshes=meshes,
 materials=[dict(name=m_,pbrMetallicRoughness=dict(metallicFactor=1. if m_=='metal' else 0.,roughnessFactor=.8)) for m_ in MATS],skins=[dict(joints=list(range(bn0,bn0+len(BONES))),inverseBindMatrices=ib,skeleton=bn0)],accessors=acc,bufferViews=views,buffers=[dict(byteLength=len(buf))])
while len(buf)%4:buf.append(0)
g['buffers'][0]['byteLength']=len(buf)
js=json.dumps(g,separators=(',',':')).encode();js+=b' '*(-len(js)%4)
open('netra_raw.glb','wb').write(struct.pack('<III',0x46546C67,2,28+len(js)+len(buf))+struct.pack('<II',len(js),0x4E4F534A)+js+struct.pack('<II',len(buf),0x4E4942)+bytes(buf))
print('phone',PHONE,'written')
