"""Builds public/models/anatomy-{hi,lo}.bin: muscles, tendons, gland, fat and ligaments under one side of the face."""
import sys, json
from mesh import *
import build_head as bh
from anatomy_data import *
rng=np.random.default_rng(11)
# ---- smooth skin surface as a radius around the vertical axis, with the ear removed
TH=np.arange(-118,30.1,1.0); YY=np.arange(-14,13.61,.2)
def field():
    f=CACHE+'/aaa_field.npy'
    if os.path.exists(f): return np.load(f)
    R=np.full((len(TH),len(YY)),np.nan)
    for i,t in enumerate(TH):
        for j,y in enumerate(YY):
            try: p=bh.ray(t,y); R[i,j]=np.hypot(p[0],p[2]+1)
            except ValueError: pass
    np.save(f,R); return R
R=field().copy(); T_,Y_=np.meshgrid(TH,YY,indexing='ij')
hole=np.isnan(R)|((T_<-71)&(Y_>-2.4)&(Y_<4.6)); R[hole]=8
for _ in range(1500):
    A=np.pad(R,1,'edge'); R[hole]=((A[2:,1:-1]+A[:-2,1:-1]+A[1:-1,2:]+A[1:-1,:-2])/4)[hole]
def blur(A,n):
    for _ in range(n): B=np.pad(A,1,'edge'); A=(B[1:-1,1:-1]*2+B[2:,1:-1]+B[:-2,1:-1]+B[1:-1,2:]+B[1:-1,:-2])/6
    return A
RS=blur(R,3); RD=blur(R,14)                      # the deep layer is smoother than the skin
def look(A,t,y):
    a=np.clip((np.asarray(t,float)-TH[0])/1.0,0,len(TH)-1.001); b=np.clip((np.asarray(y,float)-YY[0])/.2,0,len(YY)-1.001); i=a.astype(int); j=b.astype(int); f=a-i; g=b-j
    return A[i,j]*(1-f)*(1-g)+A[i+1,j]*f*(1-g)+A[i,j+1]*(1-f)*g+A[i+1,j+1]*f*g
def skin(t,y,k=0.):
    r=look(RS,t,y)*(1-k)+np.minimum(look(RD,t,y),look(RS,t,y)+.1)*k; a=np.radians(t); return np.stack([np.sin(a)*r,np.broadcast_to(y,np.shape(r)),np.cos(a)*r-1],-1)
def nrm(t,y,k=0.):
    e=.8; h=.16; a=skin(np.add(t,e),y,k)-skin(np.subtract(t,e),y,k); b=skin(t,np.add(y,h),k)-skin(t,np.subtract(y,h),k); n=np.cross(a,b); return n/np.linalg.norm(n,axis=-1,keepdims=True)
def at(t,y,d):
    """a point d cm under the skin"""
    k=np.clip(np.asarray(d)/.8,0,1); return skin(t,y,k)-nrm(t,y,k)*np.asarray(d)[...,None]
KX=.145                                           # about how many cm one degree is across the cheek
def rs(p,n):
    """resample a line evenly with a smooth curve through its points"""
    p=np.array(p,float); q=np.r_[[2*p[0]-p[1]],p,[2*p[-1]-p[-2]]]; o=[]
    for i in range(1,len(q)-2):
        for s in np.linspace(0,1,16,endpoint=False): a,b,c,d=q[i-1:i+3]; o.append(.5*(2*b+(c-a)*s+(2*a-5*b+4*c-d)*s*s+(3*b-a-3*c+d)*s**3))
    o=np.array(o+[p[-1]]); L=np.r_[0,np.cumsum(np.hypot(np.diff(o[:,0])*KX,np.diff(o[:,1])))]; k=np.linspace(0,L[-1],n); return np.c_[np.interp(k,L,o[:,0]),np.interp(k,L,o[:,1])],L[-1]
class Mesh:
    def __init__(s): s.P=[];s.N=[];s.T=[];s.U=[];s.A=[];s.B=[];s.K=[];s.G=[];s.n=0
    def add(s,P,N,I,UV,A,B,S,K=1.):
        """A: kind, tendon, occlusion, seed. B: ligament number, when it appears, along, side"""
        m=len(P); s.P.append(P); s.N.append(N); s.T.append(np.asarray(I)+s.n); s.U.append(UV); s.A.append(A); s.B.append(B); s.G.append(S); s.K.append(np.broadcast_to(K,m)); s.n+=m
def quad(nu,nv,close=False):
    i,j=np.meshgrid(np.arange(nu-(0 if close else 1)),np.arange(nv-1),indexing='ij'); a=i*nv+j; b=((i+1)%nu)*nv+j; return np.concatenate([np.stack([a,b,b+1],-1).reshape(-1,3),np.stack([a,b+1,a+1],-1).reshape(-1,3)])
def gridn(P,out,close=False):
    du=(np.roll(P,-1,0)-np.roll(P,1,0)) if close else np.gradient(P,axis=0); dv=np.gradient(P,axis=1); n=np.cross(du,dv); n/=np.maximum(np.linalg.norm(n,axis=-1,keepdims=True),1e-9); s=np.sign((n*out).sum(-1).mean()) or 1; return n*s,s
ring_pt=lambda r,k,f: np.c_[r['c'][0]+np.where(np.cos(f)<0,-k[0]*np.abs(np.cos(f))**.9,k[1]*np.abs(np.cos(f))**.9),r['c'][1]+np.where(np.sin(f)>0,k[2]*np.abs(np.sin(f))**.9,-k[3]*np.abs(np.sin(f))**.9)]
def sheet(m,M,q,kind):
    """a muscle or tendon as a closed-looking body that follows its fibres"""
    ring=m.get('ring'); seed=rng.random()
    if ring:
        nu=int(96*q); nv=max(9,int(22*q)); f=np.linspace(0,2*np.pi,nu,endpoint=False)
        a=ring_pt(ring,ring['inner'],f); b=ring_pt(ring,ring['outer'],f); v=np.linspace(0,1,nv)[None,:,None]; g=a[:,None]*(1-v)+b[:,None]*v
    else:
        L=max(rs(x,9)[1] for x in m['guides']); nu=max(8,int(L*5.5*q)+4); G=np.stack([rs(x,nu)[0] for x in m['guides']],0)
        W=np.hypot((G[0]-G[-1])[:,0]*KX,(G[0]-G[-1])[:,1]).max(); nv=max(7,int(W*7*q)+5); s=np.linspace(0,len(G)-1,nv); H=np.r_[[2*G[0]-G[1]],G,[2*G[-1]-G[-2]]]; i=np.minimum(s.astype(int),len(G)-2); t=(s-i)[:,None,None]; a,b,c,d=H[i],H[i+1],H[i+2],H[i+3]
        g=(.5*(2*b+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t**3)).transpose(1,0,2)
    u=np.linspace(0,1,nu,endpoint=not ring)[:,None]; v=np.linspace(0,1,nv)[None]; x=2*v-1
    prof=(1-np.abs(x)**3.2); bl=np.sin(np.pi*np.clip(u*.94+.03,0,1))**.45 if not ring else 1.
    edge=sstep(.80,1,np.abs(x)); t,y=g[...,0],g[...,1]; base=np.vectorize(m['depth'])(t,y) if callable(m['depth']) else m['depth']; d=base-m['bulge']*prof*bl+.10*edge
    if m['id']=='orbicularis-oculi': d=d-.10*(1-sstep(0,.45,v))      # thin over the lids
    P=at(t,y,np.broadcast_to(d,t.shape)); out=nrm(t,y,.5); N,s=gridn(P,out,bool(ring)); I=quad(nu,nv,bool(ring)); I=I if s>0 else I[:,::-1]
    du=np.linalg.norm(np.diff(P,axis=0),axis=-1).sum(0).mean(); dv=np.linalg.norm(np.diff(P,axis=1),axis=-1).sum(1).max()
    a,b=m.get('tendon',(0,0)); ten=np.zeros_like(t) if kind==0 else np.ones_like(t)
    if kind==0 and not ring:
        wob=.5+.5*np.sin(v*dv*5.1+seed*20)*np.sin(v*dv*2.3+seed*9)
        if a: ten=np.maximum(ten,1-sstep(a*.45,a*(1.0+.55*wob),u*np.ones_like(t)))
        if b: ten=np.maximum(ten,1-sstep(b*.45,b*(1.0+.55*wob),(1-u)*np.ones_like(t)))
        for th,tip in m.get('slips',[]):        # pointed white slips that run on past the solid sheet
            w=.55*np.clip((tip-u)/(tip-a*.5),0,1)**.8; ten=np.maximum(ten,1-sstep(.55,1.05,np.abs((t-th)*KX-.1*np.sin(u*7+th))/np.maximum(w,.02)))*(u<tip-.02)
    fr=m.get('fray',(0,0)); fr_=np.ones_like(t)
    if fr[0]: fr_=np.minimum(fr_,u/fr[0])
    if fr[1]: fr_=np.minimum(fr_,(1-u)/fr[1])
    if ring and m.get('feather'): fr_=np.where(np.sin(f)[:,None]>.25,np.minimum(1,(1-v)/m['feather']),fr_)      # strands of the brow muscle show between the top fibres
    n=nu*nv; UV=np.stack([(u*np.ones_like(t))*du,(v*np.ones_like(t))*dv],-1).reshape(n,2)
    M.add(P.reshape(n,3),N.reshape(n,3),I,UV,np.c_[np.full(n,kind),ten.ravel(),np.ones(n),np.full(n,seed)],np.c_[np.zeros(n),np.zeros(n),np.clip(fr_,0,1).ravel(),(1-np.abs(x)*np.ones_like(t)).ravel()],np.c_[t.ravel(),y.ravel(),np.broadcast_to(d,t.shape).ravel()])
def bed(M,q):
    """the deep bed: fascia and thin fat over bone"""
    t=np.arange(-84,5,1.5/q); y=np.arange(-12.2,12.6,.24/q); t,y=np.meshgrid(t,y,indexing='ij'); d=np.full(t.shape,.86); d-=.45*np.exp(-((t+6)/9)**2)*sstep(-2.2,-.5,y)*(1-sstep(3,6,y))
    P=at(t,y,d); out=nrm(t,y,.5); N,s=gridn(P,out); I=quad(*t.shape); I=I if s>0 else I[:,::-1]; n=t.size
    M.add(P.reshape(n,3),N.reshape(n,3),I,np.c_[t.ravel()*KX,y.ravel()],np.c_[np.full(n,3),np.zeros(n),np.ones(n),np.zeros(n)],np.c_[np.zeros((n,2)),np.ones((n,2))],np.c_[t.ravel(),y.ravel(),d.ravel()],.6)
def inside(p,W):
    a=np.array(W,float); b=np.roll(a,-1,0); c=((a[:,1]>p[:,1:2])!=(b[:,1]>p[:,1:2]))&(p[:,:1]<(b[:,0]-a[:,0])*(p[:,1:2]-a[:,1])/np.where(b[:,1]==a[:,1],1e-9,b[:,1]-a[:,1])+a[:,0]); ins=c.sum(1)%2==1
    k=np.array([KX,1]); e=(b-a)*k; w=(p[:,None]-a)*k; s=np.clip((w*e).sum(-1)/(e*e).sum(-1),0,1); D=np.sqrt(((w-e*s[...,None])**2).sum(-1)).min(1); return np.where(ins,D,-D)
def lobules(M,outline,depth,size,kind,q,flat=.55,seedn=0,only=None):
    """gland or fat: many small soft lobes packed together"""
    o=np.array(outline,float); r=np.random.default_rng(seedn); lo,hi=o.min(0),o.max(0); pts=[]
    for _ in range(9000 if only is None else 30000):
        p=lo+(hi-lo)*r.random(2)
        if inside(p[None],outline)[0]<size*.25: continue
        if only is not None and top(p[0],p[1])<only: continue
        if all(np.hypot((p[0]-a[0])*KX,p[1]-a[1])>size*.82 for a in pts): pts.append(p)
    nu,nv=(10,6) if q>=1 else (7,4); f=np.linspace(0,2*np.pi,nu,endpoint=False); ph=np.linspace(0,np.pi*.56,nv)
    for p in pts:
        c=at(np.array([p[0]]),np.array([p[1]]),np.array([depth+.04*r.random()]))[0]; n=nrm(np.array([p[0]]),np.array([p[1]]),.5)[0]; a=np.cross(n,[0,1,0]); a/=np.linalg.norm(a); b=np.cross(n,a); w=size*(.60+.42*r.random()); s=1+.16*np.cos(2*f+6*r.random())+.08*np.cos(3*f+6*r.random()); an=r.random()*3
        D=np.sin(ph)[None,:,None]*(np.cos(f+an)[:,None,None]*a*(1+.3*r.random())+np.sin(f+an)[:,None,None]*b)*s[:,None,None]+np.cos(ph)[None,:,None]*n*flat; P=c+D*w; N,sg=gridn(P,np.broadcast_to(n,P.shape),True); N[:,0]=n; I=quad(nu,nv,True); I=I if sg>0 else I[:,::-1]; m=nu*nv; se=r.random()
        M.add(P.reshape(m,3),N.reshape(m,3),I,np.stack([np.sin(ph)[None]*np.cos(f)[:,None]*w,np.sin(ph)[None]*np.sin(f)[:,None]*w],-1).reshape(m,2),np.c_[np.full(m,kind),np.zeros(m),np.ones(m),np.full(m,se)],np.c_[np.zeros((m,2)),np.ones(m),1-np.tile(ph,nu)/ph[-1]],np.c_[np.full(m,p[0]),np.full(m,p[1]),np.full(m,depth-.25*size)])
def strand(M,t0,y0,dirv,L,w,d0,d1,li,at_,tw,q,bend):
    d0=min(d0,float(top(t0,y0))-.02)
    """one flat fibrous band: wide foot on the deep layer, narrow waist, flared end in the skin"""
    ns=max(6,int(9*q)); s=np.linspace(0,1,ns); dx,dy=np.array(dirv,float)/np.hypot(*dirv); side=np.array([-dy,dx]); off=bend*np.sin(np.pi*s)
    t=t0+(dx*L*s+side[0]*off)/KX; y=y0+dy*L*s+side[1]*off; d=np.minimum(d0+(d1-d0)*(s**.8)-.05*np.sin(np.pi*s),top(t,y)-.035-.04*np.sin(np.pi*s)).clip(.03); C=at(t,y,d); n=nrm(t,y,.4); T=np.gradient(C,axis=0); T/=np.linalg.norm(T,axis=1,keepdims=True); b=np.cross(T,n); b/=np.linalg.norm(b,axis=1,keepdims=True); n=np.cross(b,T)
    a=tw*np.sin(np.pi*s*.9); b2=b*np.cos(a)[:,None]+n*np.sin(a)[:,None]; n2=np.cross(b2,T); n2*=np.sign((n2*n).sum(1))[:,None]
    W=w*(.62+.62*(1-s)**2+.50*s**2.4); k=np.array([-1,0,1.]); P=C[:,None]+b2[:,None]*(W[:,None]*k)[...,None]*.5+n2[:,None]*(.16*W[:,None]*(1-k*k))[...,None]; N=n2[:,None]*.75+b2[:,None]*(k*.66)[None,:,None]; N/=np.linalg.norm(N,axis=-1,keepdims=True)
    I=quad(ns,3); f=np.cross(P[1,1]-P[0,1],P[0,2]-P[0,1])@n2[0]; I=I if f>0 else I[:,::-1]
    m=ns*3; se=rng.random(); o=np.ones((ns,3))
    M.add(P.reshape(m,3),N.reshape(m,3),I,np.stack([s[:,None]*L*o,(k*.5+.5)*w*o],-1).reshape(m,2),np.c_[np.full(m,2),np.ones(m),np.ones(m),np.full(m,se)],np.c_[np.full(m,li),np.full(m,at_),(s[:,None]*o).ravel(),((1-np.abs(k))*o).ravel()],np.c_[np.repeat(t,3),np.repeat(y,3),np.repeat(d,3)],(.35+.65*s[:,None]*o).ravel())
def ligaments(M,q):
    nl=len(LIGS)
    for li,l in enumerate(LIGS):
        tot=sum(rs(p['p'],9)[1] for p in l['paths']); run=0
        for p in l['paths']:
            g,L=rs(p['p'],60)
            if p['style']=='sheet':
                nu=max(10,int(L*8*q)); nv=9; g,_=rs(p['p'],nu); s=np.linspace(0,1,nu); w=np.interp(s,np.linspace(0,1,len(p['width'])),p['width']); T=np.gradient(g*[KX,1],axis=0); T/=np.linalg.norm(T,axis=1,keepdims=True); S=np.c_[-T[:,1],T[:,0]]; v=np.linspace(-1,1,nv)
                c=g[:,None]+(S[:,None]*(w[:,None]*.5*v)[...,None])/[KX,1]; t,y=c[...,0],c[...,1]; d=np.minimum(.30,top(t,y)-.03)-.05*(1-v**2)[None]+.08*sstep(.75,1,np.abs(v))[None]; P=at(t,y,d); N,sg=gridn(P,nrm(t,y,.4)); I=quad(nu,nv); I=I if sg>0 else I[:,::-1]; n=nu*nv; o=np.ones_like(t)
                M.add(P.reshape(n,3),N.reshape(n,3),I,np.stack([s[:,None]*L*o,(v*.5+.5)*w[:,None]],-1).reshape(n,2),np.c_[np.full(n,2),np.full(n,.5),np.ones(n),np.full(n,rng.random())],np.c_[np.full(n,li),((run+s[:,None]*L*o)/tot).ravel(),.70*o.ravel(),(np.minimum((1-np.abs(v))*.62,np.minimum(s,1-s)[:,None]*L*.8)*o).ravel()],np.c_[t.ravel(),y.ravel(),d.ravel()],.7)
            else:
                k=0.
                while k<=L:
                    t0=np.interp(k,np.linspace(0,L,60),g[:,0]); y0=np.interp(k,np.linspace(0,L,60),g[:,1]); n=max(1,int(round(p['n']*(.75+.5*rng.random())))); big=.85+.35*rng.random(); wob=.14*(rng.random()-.5)
                    if isinstance(p['dir'],str): e_=np.array([np.interp(k+.1,np.linspace(0,L,60),g[:,0])-np.interp(k-.1,np.linspace(0,L,60),g[:,0]),np.interp(k+.1,np.linspace(0,L,60),g[:,1])-np.interp(k-.1,np.linspace(0,L,60),g[:,1])])*[KX,1]; dv=np.array([e_[1],-e_[0]])
                    else: dv=np.array(p['dir'],float)
                    for j in range(n):
                        f=(j-(n-1)/2)/max(1,(n-1)/2) if n>1 else 0; fan=f*.20+wob+.05*(rng.random()-.5); c_,s_=np.cos(fan),np.sin(fan); e=np.array([dv[0]*c_-dv[1]*s_,dv[0]*s_+dv[1]*c_]); sd=np.array([-dv[1],dv[0]])/np.hypot(*dv); o=f*p['span']*.5
                        ln=p['len'][0]+(p['len'][1]-p['len'][0])*rng.random(); dd=.62
                        strand(M,t0+sd[0]*o/KX,y0+sd[1]*o,e,ln*big,p['w']*(.55+1.0*rng.random()**1.3),dd,.05+.04*rng.random(),li,(run+k)/tot,.5*(rng.random()-.5),q,.22*(rng.random()-.5)*ln)
                        # the band splits into hair-fine threads as it nears the skin
                        for h in range(p.get('hair',3) if q>=1 else min(1,p.get('hair',3))):
                            fx=fan+.5*(rng.random()-.5); c_,s_=np.cos(fx),np.sin(fx); e2=np.array([dv[0]*c_-dv[1]*s_,dv[0]*s_+dv[1]*c_]); z=(.12+.45*rng.random())*ln*big; u0=e/np.hypot(*e)
                            strand(M,t0+(sd[0]*o+u0[0]*z)/KX,y0+sd[1]*o+u0[1]*z,e2,ln*(.5+.35*rng.random()),p['w']*(.07+.07*rng.random()),.30,.03,li,(run+k)/tot,.3,q*.7,.12*(rng.random()-.5)*ln)
                    k+=p['gap']*(.8+.45*rng.random())
            run+=L
def heights(G,solid=None):
    if solid is not None: G=G[solid]
    t0,y0=-120.,-14.; gt=np.full((300,560),1.0,np.float32); a=((G[:,0]-t0)/.5).astype(int).clip(0,299); b=((G[:,1]-y0)/.05).astype(int).clip(0,559); np.minimum.at(gt,(a,b),G[:,2].astype(np.float32))
    for _ in range(2): gt=np.minimum.reduce([gt,np.roll(gt,1,0),np.roll(gt,-1,0),np.roll(gt,1,1),np.roll(gt,-1,1)])
    return gt,a,b
TOP=None
def top(t,y):
    """depth of whatever lies nearest the skin at this point"""
    a=((np.asarray(t)+120)/.5).astype(int).clip(0,299); b=((np.asarray(y)+14)/.05).astype(int).clip(0,559); return TOP[a,b]
def occlude(M,G,P):
    """structures above darken what lies beside and below them"""
    gt=heights(G,np.concatenate(M.B)[:len(G),2]>.5)[0]; a=((G[:,0]+120)/.5).astype(int).clip(0,299); b=((G[:,1]+14)/.05).astype(int).clip(0,559)
    s1=blur(gt,6); s2=blur(gt,40); o=np.clip(G[:,2]-s1[a,b]-.02,0,1)*1.5+np.clip(G[:,2]-s2[a,b]-.02,0,1)*1.1; return np.clip(np.exp(-o*1.35),.12,1)
def build(name,q):
    global rng,TOP; rng=np.random.default_rng(11); M=Mesh(); bed(M,q)
    for m in MUSCLES:
        if m['id']=='masseter-deep': [sheet(b,M,q,5) for b in BONES]
        sheet(m,M,q,0)
    for m in TENDONS: sheet(m,M,q,1)
    TOP=blur(heights(np.concatenate(M.G),np.concatenate(M.B)[:,2]>.6)[0],1); lobules(M,FAT,.60,.36,6,q,.5,8,.62)
    lobules(M,PAROTID['outline'],PAROTID['depth'],.30,4,q,.36,3)
    nt=M.n; TOP=blur(heights(np.concatenate(M.G))[0],3); ligaments(M,q)
    P=np.concatenate(M.P); N=np.concatenate(M.N); T=np.concatenate(M.T); U=np.concatenate(M.U); A=np.concatenate(M.A); B=np.concatenate(M.B); G=np.concatenate(M.G); K=np.concatenate(M.K)
    # ligaments do not darken muscle: they are drawn in later on the page
    ao=np.ones(len(P)); ao[:nt]=occlude(M,G[:nt],P[:nt]); A[:,2]=ao
    w=bh.window(G[:,:2]); P=P-nrm(G[:,0],G[:,1],.5)*(np.clip(-w-.06,0,.8)*.75)[:,None]; A[:,2]*=np.clip(1+(w+.32)*1.8,.06,1)
    # keep only what can be seen through the opening
    keep=(w[T]>-.75).any(1); T=T[keep]; used=np.unique(T); mp=np.full(len(P),-1); mp[used]=np.arange(len(used)); T=mp[T]; P,N,U,A,B,G,K=(x[used] for x in(P,N,U,A,B,G,K))
    S=skin(G[:,0],G[:,1]); H,Sg=bh.fields(S,nrm(G[:,0],G[:,1]),False); H=H*K[:,None]; Sg=Sg*K[:,None]
    n=len(P); split=int((A[T[:,0],0]!=2).sum()); o=np.argsort(A[T[:,0],0]==2,kind='stable'); T=T[o]
    q16=lambda a,s:np.clip(np.round(a/s),-32767,32767).astype('<i2').tobytes(); q8=lambda a,s:np.clip(np.round(a/s),-127,127).astype('i1')
    pad=lambda x:np.c_[x,np.zeros(len(x),x.dtype)].tobytes()
    bl=b''.join([q16(P,20/32767),q16(U,40/32767),pad(q8(N,1/127)),pad(q8(H,1/127)),pad(q8(Sg,1/127)),np.c_[A[:,0]*40,A[:,1]*255,A[:,2]*255,A[:,3]*255].round().clip(0,255).astype('u1').tobytes(),np.c_[B[:,0],B[:,1]*255,B[:,2]*255,B[:,3]*255].round().clip(0,255).astype('u1').tobytes()])
    big=n>65535; bl+=b'\0'*(-len(bl)%4)+T.astype('<u4' if big else '<u2').tobytes()
    kb=save(name,np.array([n,T.size,int(big),split*3],'<u4').tobytes()+bl); print(name,n,'points',len(T),'triangles',kb,'KB')
if __name__=='__main__': build('anatomy-hi',1.16); build('anatomy-lo',.75)
