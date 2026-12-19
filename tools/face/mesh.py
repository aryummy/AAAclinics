"""Shared mesh helpers. Geometry: ICT-FaceKit (MIT, (c) 2020 USC ICT).
ICT env var = folder with generic_neutral_mesh.obj, eyeBlink_*.obj, identity00{0,2,4}.obj"""
import numpy as np, os
D=os.environ.get('ICT','').rstrip('/')+'/'; HERE=os.path.dirname(os.path.abspath(__file__)); OUT=os.path.join(HERE,'..','..','public','models')
CACHE=os.environ.get('CACHE','/tmp')
NF,NV=11144,11248                         # face + head and neck only
AW,AH=3072,2048                           # atlas: face tile 2048 px square, head and neck tile 1024 px square on its right
def save(name,blob):
    import gzip
    z=gzip.compress(blob,9,mtime=0); open(f'{OUT}/{name}.bin','wb').write(z); return len(z)//1024
def verts(n): return np.array([l.split()[1:4] for l in open(D+n) if l.startswith('v ')],float)
def load():
    L=open(D+'generic_neutral_mesh.obj').read().split('\n')
    b=np.array([l.split()[1:4] for l in L if l.startswith('v ')],float); vt=np.array([l.split()[1:3] for l in L if l.startswith('vt ')],float)
    f=[l.split()[1:] for l in L if l.startswith('f ')][:NF]; v=b.copy()
    for n,w in(('eyeBlink_L.obj',1),('eyeBlink_R.obj',1),('identity000.obj',1.0),('identity002.obj',-.9),('identity004.obj',-.9)): v+=w*(verts(n)-b)
    F=[[int(x.split('/')[0])-1 for x in q] for q in f]; T=[[int(x.split('/')[1])-1 for x in q] for q in f]
    uv=vt.copy(); h=vt[:,0]>1.0005                # to atlas space, v up
    uv[~h,0]=vt[~h,0]*2048/AW; uv[h,0]=(2048+(vt[h,0]-1)*1024)/AW; uv[h,1]=1-(1-vt[h,1])*.5
    return v[:NV],uv,F,T
def tris(F): return np.array([[q[0],q[i],q[i+1]] for q in F for i in range(1,len(q)-1)])
def normals(v,t):
    n=np.zeros_like(v); c=np.cross(v[t[:,1]]-v[t[:,0]],v[t[:,2]]-v[t[:,0]])
    for k in range(3): np.add.at(n,t[:,k],c)
    return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-9)
def cc(v,F,T=None,uv=None):
    """one Catmull-Clark step; texture corners are split linearly"""
    n=len(v); nf=len(F); ln=np.array([len(f) for f in F]); fi=np.repeat(np.arange(nf),ln); a=np.concatenate(F); st=np.r_[0,np.cumsum(ln)[:-1]]
    nx=np.arange(len(a))+1; nx[st+ln-1]=st; b_=a[nx]
    fp=np.zeros((nf,3)); np.add.at(fp,fi,v[a]); fp/=ln[:,None]
    e=np.sort(np.c_[a,b_],1); ue,inv,cnt=np.unique(e,axis=0,return_inverse=True,return_counts=True); inv=inv.ravel()
    mid=(v[ue[:,0]]+v[ue[:,1]])/2; es=np.zeros((len(ue),3)); np.add.at(es,inv,fp[fi]); bd=cnt!=2
    ep=np.where(bd[:,None],mid,(v[ue[:,0]]+v[ue[:,1]]+es)/4)
    val=np.zeros(n); np.add.at(val,a,1); Q=np.zeros((n,3)); np.add.at(Q,a,fp[fi]); R=np.zeros((n,3)); ec=np.zeros(n)
    for k in(0,1): np.add.at(R,ue[:,k],mid); np.add.at(ec,ue[:,k],1)
    val=np.maximum(val,1); ecc=np.maximum(ec,1); nv=(Q/val[:,None]+2*R/ecc[:,None]+(val-3)[:,None]*v)/val[:,None]
    bv=np.zeros(n); B=np.zeros((n,3))
    for k in(0,1): np.add.at(B,ue[bd,k],mid[bd]); np.add.at(bv,ue[bd,k],1)
    ib=bv>0; nv[ib]=(B[ib]/bv[ib,None]+v[ib])/2
    pv=np.empty_like(nx); pv[nx]=np.arange(len(nx)); G=np.c_[a,n+inv,n+len(ue)+fi,n+inv[pv]]; V=np.r_[nv,ep,fp]
    if T is None: return V,G
    t=np.concatenate(T); c=uv[t]; cn=c[nx]; cp=c[pv]; fm=np.zeros((nf,2)); np.add.at(fm,fi,c); fm/=ln[:,None]
    return V,G,np.stack([c,(c+cn)/2,fm[fi],(c+cp)/2],1)     # per-face corner uv
def raster(xy,attr,t,W,H,ta=None,pad=0):
    """paint per-vertex attributes into an image; ta indexes attr if it differs from t"""
    out=np.zeros((H,W,attr.shape[1]),np.float32); hit=np.zeros((H,W),bool); P=xy[t]; mn=np.floor(P.min(1)).astype(int); mx=np.ceil(P.max(1)).astype(int); ta=t if ta is None else ta
    for i in range(len(t)):
        x0,y0=max(mn[i,0],0),max(mn[i,1],0); x1,y1=min(mx[i,0],W-1),min(mx[i,1],H-1)
        if x1<x0 or y1<y0: continue
        a,b,c=P[i]; d=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
        if abs(d)<1e-12: continue
        X,Y=np.meshgrid(np.arange(x0,x1+1)+.5,np.arange(y0,y1+1)+.5)
        w1=((X-a[0])*(c[1]-a[1])-(Y-a[1])*(c[0]-a[0]))/d; w2=((b[0]-a[0])*(Y-a[1])-(b[1]-a[1])*(X-a[0]))/d; w0=1-w1-w2
        m=(w0>=-1e-3)&(w1>=-1e-3)&(w2>=-1e-3)
        if not m.any(): continue
        at=attr[ta[i]]; out[y0:y1+1,x0:x1+1][m]=w0[m,None]*at[0]+w1[m,None]*at[1]+w2[m,None]*at[2]; hit[y0:y1+1,x0:x1+1]|=m
    return out,hit
def grow(img,hit,n):
    """push colours out past the edge of each texture island so mipmaps do not bleed"""
    img=img.copy(); hit=hit.copy()
    for _ in range(n):
        s=np.zeros_like(img); c=np.zeros(hit.shape,np.float32)
        for dy,dx in((0,1),(0,-1),(1,0),(-1,0),(1,1),(-1,-1),(1,-1),(-1,1)):
            h=np.roll(hit,(dy,dx),(0,1)); s+=np.roll(img,(dy,dx),(0,1))*h[...,None]; c+=h
        m=~hit&(c>0); img[m]=s[m]/c[m][:,None]; hit|=m
    return img
def atlas_maps():
    """position and normal for every atlas texel"""
    f=CACHE+'/aaa_maps.npz'
    if os.path.exists(f): z=np.load(f); return z['P'],z['N'],z['hit']
    v,uv,F,T=load(); t=tris(F); tt=tris(T); n=normals(v,t)
    v1,G,cu=cc(v,F,T,uv); t1=tris(G); n1=normals(v1,t1); xy=cu.reshape(-1,2)*[AW,AH]; xy[:,1]=AH-xy[:,1]
    ci=np.arange(len(xy)).reshape(-1,4); tc=np.concatenate([ci[:,[0,1,2]],ci[:,[0,2,3]]]); g=G.reshape(-1)
    A=np.c_[v1[g],n1[g]]; im,hit=raster(xy,A,tc,AW,AH); N=im[...,3:]; N/=np.maximum(np.linalg.norm(N,axis=-1,keepdims=True),1e-6)
    np.savez(f,P=im[...,:3],N=N,hit=hit); return im[...,:3],N,hit
# --- noise on 3D positions, so nothing stretches with the texture layout
def _h(i,j,k,s): 
    h=(i.astype(np.uint32)*np.uint32(374761393)+j.astype(np.uint32)*np.uint32(668265263)+k.astype(np.uint32)*np.uint32(2147483647)+np.uint32(s)*np.uint32(1274126177)); h=(h^(h>>np.uint32(13)))*np.uint32(1274126177); return (h^(h>>np.uint32(16)))
def vnoise(p,s=0):
    """smooth value noise, about -1..1"""
    q=np.floor(p); f=(p-q).astype(np.float32); q=q.astype(np.int32); f=f*f*f*(f*(f*6-15)+10); o=0.
    for a in(0,1):
        for b in(0,1):
            for c in(0,1):
                w=(f[:,0] if a else 1-f[:,0])*(f[:,1] if b else 1-f[:,1])*(f[:,2] if c else 1-f[:,2]); o=o+w*((_h(q[:,0]+a,q[:,1]+b,q[:,2]+c,s)&np.uint32(0xffff)).astype(np.float32)/32767.5-1)
    return o
def fbm(p,oct=4,s=0,g=.5):
    o=0.;a=1.;t=0.
    for i in range(oct): o=o+a*vnoise(p*2**i+i*17.3,s+i); t+=a; a*=g
    return o/t
def worley(p,s=0):
    """nearest and second nearest feature distance, and a random value for the nearest cell"""
    q=np.floor(p).astype(np.int32); f=(p-q).astype(np.float32); d1=np.full(len(p),9.,np.float32); d2=d1.copy(); r=np.zeros(len(p),np.float32)
    for a in(-1,0,1):
        for b in(-1,0,1):
            for c in(-1,0,1):
                i,j,k=q[:,0]+a,q[:,1]+b,q[:,2]+c; h=[(_h(i,j,k,s+m)&np.uint32(0xffff)).astype(np.float32)/65535 for m in range(4)]
                d=(a+h[0]-f[:,0])**2+(b+h[1]-f[:,1])**2+(c+h[2]-f[:,2])**2; m=d<d1; d2=np.where(m,d1,np.minimum(d2,d)); r=np.where(m,h[3],r); d1=np.where(m,d,d1)
    return np.sqrt(d1),np.sqrt(d2),r
def chunks(fn,p,n=400000,*a,**k):
    r=[fn(p[i:i+n],*a,**k) for i in range(0,len(p),n)]; return tuple(np.concatenate(x) for x in zip(*r)) if isinstance(r[0],tuple) else np.concatenate(r)
def sstep(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def curve(x,pts): 
    """smooth y(x) through points, by |x|"""
    p=np.array(pts,float); X=np.linspace(p[0,0],p[-1,0],400); Y=np.interp(X,p[:,0],p[:,1]); k=np.hanning(31);k/=k.sum(); Y=np.convolve(np.pad(Y,15,'edge'),k,'valid'); return np.interp(x,X,Y)
