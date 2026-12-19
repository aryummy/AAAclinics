"""Builds public/models/head-{hi,lo}.bin and marks.json.
ICT=<folder with the ICT-FaceKit obj files> python3 tools/face/build_head.py
Marks follow the ligament lines and volume zones Dr. Akef draws in his three LVL films."""
from mesh import *
import json
from anatomy_data import LIGS,WINDOW,ISLANDS
v,UV,F,T=load(); T0=tris(F); NN=normals(v,T0)
VH=v+NN*hair_rise(hair_sd(np.abs(np.degrees(np.arctan2(v[:,0],v[:,2]+1))),v[:,1]),v[:,1])[:,None]   # the same head with the thickness of its hair; marks and the layers beneath are fitted to the bare skin
def ray(th,y):
    """outermost skin hit, ray from the head's vertical axis"""
    o=np.array([0,y,-1.]); th=np.radians(th); d=np.array([np.sin(th),0,np.cos(th)])
    A,B,C=v[T0[:,0]],v[T0[:,1]],v[T0[:,2]]; e1,e2=B-A,C-A; p=np.cross(d,e2); det=(e1*p).sum(1); ok=np.abs(det)>1e-9; det=np.where(ok,det,1)
    s=o-A; u=(s*p).sum(1)/det; q=np.cross(s,e1); w=(q@d)/det; r=(e2*q).sum(1)/det
    h=ok&(u>=-1e-6)&(w>=-1e-6)&(u+w<=1+1e-6)&(r>0); i=np.where(h)[0][np.argmax(r[h])]
    return o+d*r[i]
def gauss(P,c,s): return np.exp(-(((P-c)/np.array(s))**2).sum(1)/2)
def both(P,th,y,s): return gauss(P,ray(th,y),s)+gauss(P,ray(-th,y),s)
def curve(P,pts,fade=(.12,.2)):
    """signed distance in cm to a line drawn on the face (positive = towards the ear) and how strong the line is there. Both sides of the face at once."""
    k=np.array([.165,1.]); p=np.c_[np.abs(np.degrees(np.arctan2(P[:,0],P[:,2]+1))),P[:,1]]*k
    q=np.array(pts,float)*k; n=len(q); c=[]
    q=np.r_[[2*q[0]-q[1]],q,[2*q[-1]-q[-2]]]
    for i in range(1,n):
        for t in np.linspace(0,1,10,endpoint=False): A,B,C,D=q[i-1:i+3]; c.append(.5*(2*B+(C-A)*t+(2*A-5*B+4*C-D)*t*t+(3*B-A-3*C+D)*t**3))
    c=np.array(c+[q[-2]]); best=np.full(len(P),1e9); sd=np.full(len(P),9.); tt=np.zeros(len(P)); m=len(c)-1
    for i in range(m):
        e=c[i+1]-c[i]; d=p-c[i]; t=np.clip((d@e)/(e@e),0,1); r=d-t[:,None]*e; l=np.hypot(*r.T); up=l<best
        best=np.where(up,l,best); side=np.sign(e[1]*d[:,0]-e[0]*d[:,1])*(-1 if c[-1][1]<c[0][1] else 1); sd=np.where(up,l*side,sd); tt=np.where(up,(i+t)/m,tt)
    sm=lambda x:np.clip(x,0,1)**2*(3-2*np.clip(x,0,1))
    return sd,sm(tt/fade[0])*sm((1-tt)/fade[1])*(P[:,2]>0)
def fold(P,N,pts,deep,wide,over,roll,fade=(.12,.2),drop=0):
    """a crease with loose tissue rolling over it from the outer side"""
    d,w=curve(P,pts,fade); groove=np.exp(-(d/wide)**2); lip=np.where(d>0,(d/roll)*np.exp(1-d/roll),0)
    return (w*(over*lip-deep*groove))[:,None]*N+(w*drop*lip)[:,None]*np.array([0,-1.,0])
def fields(P,N,creases=True):
    """how far every point moves when volume is lost (H) and when tissue drops (G). Muscles follow without the skin creases."""
    hol=np.zeros(len(P))
    for th,y,s,a in[(-43,6.2,(1.5,1.6,1.8),.5),(-13,1.5,(1.2,.55,1.5),.24),(-21,1.4,(1.2,.55,1.5),.2),(-30,-2.0,(1.7,1.5,2),.45),(-11.5,-1.4,(.5,1.0,1.4),.2),(-13.2,-4.2,(.55,.95,1.5),.25),(-47,-1.6,(1.6,1.9,2.2),.5),(-11,4.7,(1.0,.45,1.4),.22)]: hol+=a*both(P,th,y,s)
    H=-N*hol[:,None]
    G=np.zeros_like(P)
    # cheek pad slides down, jowl hangs over the jaw, brow and outer lid drop, then the loose skin under the chin
    for th,y,s,out,dn in[(-22,-1.9,(1.3,1.3,1.8),.26,.5),(-30,.6,(1.7,1.1,2),-.14,.35),(-27,-5.3,(1.5,1.15,2.),.34,.68),(-40,-4.3,(1.9,1.5,2.4),.05,.5),(-29,5.0,(1.6,1.0,2),0,.42),(-25,4.4,(1.3,.5,1.5),.16,.36),(-14,-4.6,(.7,.8,1.4),.06,.28)]:
        g=both(P,th,y,s)[:,None]; G+=g*(N*out+np.array([0,-dn,0]))
    g=gauss(P,np.array([0,-8.2,5.6]),(2.4,1.5,2.6))[:,None]; G+=g*np.array([0,-.72,.12])
    if creases:
        G+=fold(P,N,[(10.5,-.5),(14.5,-1.5),(17.6,-2.7),(18.6,-3.9)],.15,.27,.17,.75,(.22,.45),.14)     # nose to mouth
        G+=fold(P,N,[(16.4,-3.5),(17.6,-4.5),(18.6,-5.8)],.13,.27,.08,.7,(.35,.45),.06)                  # mouth corner to jaw
        G+=fold(P,N,[(6.5,2.5),(10.5,1.75),(16.,1.4),(22.,1.7),(27.,2.4)],.1,.24,0,.5,(.25,.45))         # under the eye bag
        G+=N*(both(P,-14,2.35,(1.25,.34,1.3))*.13)[:,None]
        G-=N*(both(P,-18.5,-6.5,(.7,.6,1.4))*.2)[:,None]                                                # dip in the jaw in front of the jowl
        x=np.abs(P[:,0]); t=np.clip((-8.6-P[:,1])/1.2,0,1)*np.clip((P[:,1]+14.5)/2.5,0,1)*(P[:,2]>0)
        G+=N*(t*(.2*np.exp(-((x-1.2-.12*(-9-P[:,1]))/.42)**2)))[:,None]                            # cords in the neck
    # both lips move together along the seam, so the mouth stays closed as the face ages
    L=(np.exp(-((P[:,1]+3.2)/.62)**4)*(1-np.clip((np.abs(P[:,0])-2.5)/1.1,0,1))*np.clip((P[:,2]-5)/2,0,1))[:,None]
    S=np.zeros_like(P); a=np.clip(np.abs(P[:,0])/2.6,0,1.25)[:,None]; S[:,1]=-.36*a[:,0]**2
    # and both lids along theirs: the outer corner drops, the eye stays shut
    x=np.abs(P[:,0]); E=(np.exp(-((P[:,1]-3.45)/.62)**4)*np.clip((x-.9)/.6,0,1)*(1-np.clip((x-5.2)/1.3,0,1))*np.clip((P[:,2]-3)/2,0,1))[:,None]
    D=np.zeros_like(P); D[:,1]=-.3*np.clip((x-1.8)/3.4,0,1.1)**1.5
    return H*(1-L)*(1-E),np.clip((G*(1-L)+S*L)*(1-E)+D*E,-1,1)
Z=[[(-27,.1,(1.0,.55,1.2)),(-17.5,.25,(1.0,.5,1.2))],[(-11.7,-1.1,(.28,.75,1))],[(-10.5,-5.0,(.85,.85,1.4))],[(-43.5,5.2,(.9,1.15,1.2))],[(-46,-2.3,(1.1,1.7,1.5))]]
def zones(P):
    W=np.stack([np.max([gauss(P,ray(t,y),s) for t,y,s in z],axis=0) for z in Z],1); return W.max(1),W.argmax(1)
def window(q):
    """distance in cm inside the area where the skin can open; negative outside it"""
    def sd(W):
        k=np.array([.145,1.]); a=np.array(W,float)*k; b=np.roll(a,-1,0); p=q*k; e=b-a; o=np.empty(len(p))
        for i in range(0,len(p),20000):
            d=p[i:i+20000,None]-a; t=np.clip((d*e).sum(-1)/(e*e).sum(-1),0,1); D=np.sqrt(((d-e*t[...,None])**2).sum(-1)).min(1); y=p[i:i+20000,1:2]
            c=((a[:,1]>y)!=(b[:,1]>y))&(p[i:i+20000,:1]<(b[:,0]-a[:,0])*(y-a[:,1])/np.where(b[:,1]==a[:,1],1e-9,b[:,1]-a[:,1])+a[:,0]); o[i:i+20000]=np.where(c.sum(1)%2==1,D,-D)
        return o
    s=sd(WINDOW)
    for w in ISLANDS: s=np.minimum(s,-sd(w))
    return s
def opening(P):
    """the same distance for every point of the skin, packed so that .5 is the edge"""
    s=window(np.c_[np.degrees(np.arctan2(P[:,0],P[:,2]+1)),P[:,1]])
    # stay clear of the ear and the back of the head, with a soft edge
    dy=np.maximum(np.maximum(-2.4-P[:,1],P[:,1]-4.7),0); dz=np.maximum(P[:,2]-2.3,0); ear=np.where(np.abs(P[:,0])>5.5,np.hypot(dy,dz)-.05,3.); s=np.minimum(s,ear); s[P[:,2]<-1.5]=-3; return np.clip(.5+s/8,0,1)
def write(name,P,t,uvc):
    """uvc: uv for every triangle corner; points on a texture seam are duplicated and listed in `dup`"""
    key=np.c_[t.reshape(-1),np.round(uvc.reshape(-1,2)*65535).astype(int)]; U,first,inv=np.unique(key,axis=0,return_index=True,return_inverse=True); inv=inv.ravel()
    m=len(P); seen=np.full(m,-1); idx=np.empty(len(U),int); dup=[]; uv=np.zeros((m,2))
    for i,(p,a,b) in enumerate(U):
        if seen[p]<0: seen[p]=1; idx[i]=p; uv[p]=(a,b)
        else: idx[i]=m+len(dup); dup.append((p,a,b))
    dup=np.array(dup); src=np.r_[np.arange(m),dup[:,0]]; uv=np.r_[uv,dup[:,1:]]; tt=idx[inv].reshape(-1,3)
    N=normals(P,t); H,G=fields(P,N); w,zi=zones(P); op=opening(P); n=len(src); big=n>65535; q=lambda a,s:np.clip(np.round(a/s),-32767,32767).astype('<i2')[src].tobytes()
    bl=b''.join([q(P,20/32767),q(H,1/32767),q(G,1/32767),uv.astype('<u2').tobytes(),np.c_[np.clip(w,0,1)*255,zi,op*255,np.zeros(m)].astype('u1')[src].tobytes(),dup[:,0].astype('<u4').tobytes()])
    bl+=b'\0'*(-len(bl)%4)+tt.astype('<u4' if big else '<u2').tobytes()
    kb=save(name,np.array([n,tt.size,int(big),len(dup)],'<u4').tobytes()+bl); print(name,n,tt.size//3,kb,'KB')
# ---- marks
def spline(pts,step):
    p=np.array(pts,float); p=np.r_[[2*p[0]-p[1]],p,[2*p[-1]-p[-2]]]; o=[]
    for i in range(1,len(p)-2):
        for s in np.linspace(0,1,24,endpoint=False): a,b_,c,d=p[i-1:i+3]; o.append(.5*(2*b_+(c-a)*s+(2*a-5*b_+4*c-d)*s*s+(3*b_-a-3*c+d)*s**3))
    o.append(p[-2]); P=np.array([ray(*q) for q in o]); L=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))]
    k=np.linspace(0,L[-1],max(2,int(round(L[-1]/step))+1)); return np.stack([np.interp(k,L,P[:,j]) for j in range(3)],1)
def attach(P):
    P=np.array(P)
    i=np.array([np.argmin(((v-p)**2).sum(1)) for p in P]); H,G=fields(P,NN[i]); return [[*map(lambda x:round(float(x),3),r)] for r in np.c_[P,NN[i],H,G]]
def marks():
    out={"ligaments":[{"id":l["id"],"label":l["label"],"paths":[attach(spline(p["p"],.3)) for p in l["paths"]]} for l in LIGS]}
    out["zones"]=[{"id":a,"label":b_,"at":attach([ray(*c)])[0]} for a,b_,c in[("under-eye","Under the eyes",(-24,.1)),("nose","Around the nose",(-11.7,-1.1)),("mouth-chin","Mouth corner and chin",(-10.5,-5)),("temple","Temple",(-43.5,5.2)),("side","Side of the face",(-46,-2.3))]]
    out["lift"]=[attach(spline(p,.25)) for p in([(-17,-5.2),(-28,-3.2),(-39,-.4)],[(-14,-1.2),(-25,.2),(-38,2.6)],[(-27,4.6),(-33,6.2),(-39,8.4)],[(-30,-4.6),(-42,-2.2),(-52,1.0)])]
    out["anchors"]={k:attach([ray(*c)])[0] for k,c in{"forehead":(0,9),"glabella":(0,5.2),"crow":(-33,3.4),"undereye":(-13,1.2),"temple":(-42.5,6.1),"cheek":(-24,-.6),"smile":(-12,-1.8),"lips":(0,-3),"chin":(0,-6),"jaw":(-27,-5),"neck":(-12,-10),"skin":(-19,-3),"hair":(-20,12.5)}.items()}
    json.dump(out,open(f'{OUT}/marks.json','w'),separators=(',',':')); print('marks',os.path.getsize(f'{OUT}/marks.json')//1024,'KB')
if __name__=='__main__':
    write('head-lo',VH,T0,UV[tris(T)])
    v1,F1,C1=cc(VH,F,T,UV); write('head-hi',v1,np.concatenate([F1[:,[0,1,2]],F1[:,[0,2,3]]]),np.concatenate([C1[:,[0,1,2]],C1[:,[0,2,3]]]))
    marks()
