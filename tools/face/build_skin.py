"""Paints the head's skin: public/models/skin{,-lo}.webp (colour), skin-n.webp (fine relief), skin-m.webp (shadow in folds, shine, hair).
ICT=<folder with the ICT-FaceKit obj files> CACHE=<scratch folder> python3 tools/face/build_skin.py
Everything is painted from each point's place on the head, so nothing here is a photograph of a person."""
from mesh import *
from PIL import Image, ImageDraw, ImageFilter
import sys
rng=np.random.default_rng(7)
P,N,hit=atlas_maps(); H,W=hit.shape; x,y,z=P[...,0],P[...,1],P[...,2]; ax=np.abs(x)
th=np.degrees(np.arctan2(x,z+1)); ath=np.abs(th); front=sstep(2.,6.,z)
def box(a,r,axis):
    c=np.cumsum(np.concatenate([np.repeat(np.take(a,[0],axis),r+1,axis),a,np.repeat(np.take(a,[-1],axis),r,axis)],axis),axis,dtype=np.float64); n=a.shape[axis]
    return ((np.take(c,np.arange(2*r+1,2*r+1+n),axis)-np.take(c,np.arange(0,n),axis))/(2*r+1)).astype(np.float32)
def gb(a,r):
    """soft blur, about a Gaussian of radius r"""
    a=np.asarray(a,np.float32); k=max(1,int(round(r*.92)))
    if r<1.2: k=1; w=min(1,r/1.2); b=box(box(a,1,0),1,1); return a*(1-w)+b*w
    for _ in range(3): a=box(box(a,k,0),k,1)
    return a
HITF=hit.astype(np.float32)
def mblur(a,r): return gb(a*HITF,r)/np.maximum(gb(HITF,r),1e-4)
def g2(cx,cy,sx,sy,X=None,Y=None): X=ax if X is None else X; Y=y if Y is None else Y; return np.exp(-((X-cx)/sx)**2/2-((Y-cy)/sy)**2/2)
def mix(a,b,t): return a+(np.asarray(b,np.float32)-a)*t[...,None]
def noise(fn,scale,**k):
    o=np.zeros((H,W),np.float32); r=chunks(fn,(P[hit]*scale).astype(np.float32),400000,**k); o[hit]=r[0] if isinstance(r,tuple) else r; return o
# ---- the seams of the closed lids and lips, read off the mesh
def seams():
    v,UV,F,T=load(); from collections import defaultdict
    c=defaultdict(int)
    for f in F:
        for i in range(len(f)): a,b=f[i],f[(i+1)%len(f)]; c[(min(a,b),max(a,b))]+=1
    pts=np.array(sorted({i for e,k in c.items() if k==1 for i in e})); p=v[pts]
    eye=p[(p[:,0]>1)&(p[:,1]>2)&(p[:,1]<5)&(p[:,2]>6)]; mouth=p[(np.abs(p[:,0])<3)&(p[:,1]<-2)&(p[:,1]>-4.5)&(p[:,2]>8)]
    return np.polyfit(eye[:,0],eye[:,1],4),(eye[:,0].min(),eye[:,0].max()),np.polyfit(np.abs(mouth[:,0]),mouth[:,1],4),np.abs(mouth[:,0]).max()
EYE,(EX0,EX1),MOUTH,MX=seams(); print('lid seam x',round(EX0,2),round(EX1,2),'mouth corner',round(MX,2),file=sys.stderr)
lid=lambda X:np.polyval(EYE,np.clip(X,EX0-.5,EX1+.6)); lipseam=lambda X:np.polyval(MOUTH,np.clip(X,0,MX+.3))
# ---- fine hairs are drawn as strokes on a flat sheet, then laid onto the face
class Sheet:
    def __init__(s,x0,x1,y0,y1,ppc=260,ss=2): s.b=(x0,x1,y0,y1); s.k=ppc*ss; s.ss=ss; s.im=Image.new('RGB',(int((x1-x0)*s.k),int((y1-y0)*s.k))); s.d=ImageDraw.Draw(s.im,'RGBA')
    def stroke(s,p,w0,w1,a):
        """a tapering hair through points p (cm); widths in cm"""
        p=np.asarray(p); q=np.c_[(p[:,0]-s.b[0])*s.k,(s.b[3]-p[:,1])*s.k]; n=len(q)-1
        for i in range(n): t=i/max(n-1,1); s.d.line([tuple(q[i]),tuple(q[i+1])],fill=(255,255,255,int(255*a*(1-.55*t))),width=max(1,int(round((w0+(w1-w0)*t)*s.k))))
    def done(s): s.a=np.asarray(s.im.resize((s.im.width//s.ss,s.im.height//s.ss),Image.LANCZOS))[...,0].astype(np.float32)/255; s.k/=s.ss; return s
    def at(s,X,Y):
        u=(X-s.b[0])*s.k-.5; w=(s.b[3]-Y)*s.k-.5; h,wd=s.a.shape; ok=(u>=0)&(u<wd-1)&(w>=0)&(w<h-1); u=np.clip(u,0,wd-1.001); w=np.clip(w,0,h-1.001)
        i=u.astype(int); j=w.astype(int); fu=u-i; fw=w-j; A=s.a
        return ok*((A[j,i]*(1-fu)+A[j,i+1]*fu)*(1-fw)+(A[j+1,i]*(1-fu)+A[j+1,i+1]*fu)*fw)
def hairpath(root,ang,length,bend,n=7):
    """a hair from root, starting at angle ang (radians, from +x), turning by bend along its length"""
    t=np.linspace(0,1,n); a=ang+bend*t; d=np.c_[np.cos(a),np.sin(a)]*(length/(n-1)); return np.r_[[root],root+np.cumsum(d[:-1],0)]
BROW=np.array([(1.48,5.29),(2.0,5.40),(2.75,5.55),(3.55,5.70),(4.25,5.78),(4.9,5.70),(5.45,5.55),(5.92,5.37)])*[XS,1]
def browline(t): L=np.r_[0,np.cumsum(np.linalg.norm(np.diff(BROW,axis=0),axis=1))]; s=t*L[-1]; return np.c_[np.interp(s,L,BROW[:,0]),np.interp(s,L,BROW[:,1])]
def brows(seed):
    r=np.random.default_rng(seed); S=Sheet(.7,6.6,4.2,6.4)
    for _ in range(760):
        t=r.beta(1.25,1.5); o=r.uniform(-1,1); c=browline(np.array([t,min(t+.02,1)])); tg=c[1]-c[0]; tg/=np.linalg.norm(tg)+1e-9; nm=np.array([-tg[1],tg[0]])
        wd=.46*(1-t)**.6*sstep(-.06,.16,t)+.08; root=c[0]+nm*o*wd/2+r.normal(0,.015,2); base=np.arctan2(tg[1],tg[0])
        up=.7*(1-sstep(0.,.18,t)); lean=(-.42*o if o>0 else -.55*o)*sstep(.1,.35,t)           # inner hairs stand up, outer ones lie along the brow and meet in the middle
        S.stroke(hairpath(root,base+up+lean+r.normal(0,.13),r.uniform(.42,.78)*(1-.45*t),-.35*np.sign(up+lean+.01)*r.uniform(.3,1)),.013,.005,r.uniform(.4,.85)*(1-.3*t))
    return S.done()
def lashes(seed):
    r=np.random.default_rng(seed); S=Sheet(1.2,5.4,1.9,3.9)
    for i in range(240):
        t=r.uniform(0,1)**.85; X=EX0-.12+(EX1-EX0+.5)*t; root=np.array([X,float(lashline(X))+r.normal(0,.012)]); fan=-.25+1.2*t**1.2                # fan out towards the temple
        ln=(.46+.42*np.sin(np.pi*min(t*1.05,1))**.7)*r.uniform(.7,1.08); S.stroke(hairpath(root,-np.pi/2+fan+r.normal(0,.08),ln,r.uniform(.45,.85)),.021,.005,r.uniform(.6,.95))
    return S.done()
lashline=lambda X:lid(X)+.09*sstep(EX1-.25,EX1+.5,X)        # the line lifts a little at the outer corner
def ear_m(): return sstep(6.4*XS,7.0*XS,ax)*sstep(-2.2,-1.2,y)*sstep(5.,4.,y)*sstep(4.,2.,z)*sstep(-4.5,-2.5,z)
# ---- paint
def paint():
    out={}
    # shape: hollows and folds, from how the surface bends
    Pb2=np.stack([mblur(P[...,i],22) for i in range(3)],-1)
    Pb1=np.stack([mblur(P[...,i],9) for i in range(3)],-1); inface=front*sstep(-8.5,-7.,y)+ear_m()
    cav1=np.clip((((Pb1-P)*N).sum(-1)-.006)*26,0,1)*hit*np.clip(inface,0,1); cav2=np.clip((((Pb2-P)*N).sum(-1)-.012)*7,0,1)*hit; fold=np.clip(cav1*.6+cav2*.42,0,1)*(1-.75*g2(0,-4.6,2.4,.8)*front)
    big=noise(fbm,.33,oct=3,s=3); mid=noise(fbm,2.2,oct=4,s=5); fine=noise(fbm,14,oct=3,s=9); d1,d2,rr=[np.zeros((H,W),np.float32) for _ in range(3)]
    wr=chunks(worley,(P[hit]*26).astype(np.float32),300000,s=11); d1[hit],d2[hit],rr[hit]=wr
    skin=np.zeros((H,W,3),np.float32)+np.array([.878,.708,.622],np.float32); k=XS
    ear=ear_m()
    red=np.clip(.30*g2(4.35*k,-.15,1.7,1.35)*front+.15*g2(5.5*k,1.1,1.3,.9)*front+.15*g2(0,-.25,1.2,.85)*front+.04*g2(0,2.,.55,1.6)*front+.09*g2(0,-6.4,1.6,1.)*front+.36*ear+.04*big+.025*mid,0,1)
    skin=mix(skin,[.835,.515,.500],red)
    skin=mix(skin,[.905,.760,.640],.22*g2(0,8.6,4.5,2.2)*front+.12*g2(0,-1.9,1.4,.5)*front)                               # forehead and upper lip, paler
    skin=mix(skin,[.640,.440,.420],np.clip(.15*g2(3.05*k,3.75,1.7,.85)+.09*g2(2.2*k,2.55,1.1,.55)+.05*g2(3.3*k,2.5,1.5,.7),0,1)*front)   # round the eyes
    shade=sstep(.02,.16,y-lid(ax))*sstep(1.0,.3,y-lid(ax))*sstep(EX0-.4,EX0+.2,ax)*sstep(EX1+.8,EX1+.1,ax)*front; skin=mix(skin,[.655,.455,.410],.30*shade)                   # a soft shadow on the lid
    glow=.17*g2(4.9*k,1.25,1.5,.6)+.13*g2(0,1.9,.33,1.7)+.10*g2(0,-6.3,.85,.55)+.11*g2(4.3*k,4.85,1.0,.28)+.10*g2(1.55*k,2.95,.3,.3)+.10*g2(0,7.6,2.2,1.4); skin=mix(skin,[.945,.815,.740],np.clip(glow,0,1)*front)   # light catches the high points
    skin=mix(skin,[.870,.725,.630],.35*sstep(-7.5,-11,y))                                                                   # neck
    skin*=(1+.035*big[...,None]*np.array([1,.6,.4])+.022*mid[...,None]+.012*fine[...,None])
    pore=sstep(.16,.0,d1)*(rr>.35); skin*=1-.035*pore[...,None]*front[...,None]
    fr=noise(worley,5.5,s=21); frk=sstep(.11,.03,fr)*(noise(vnoise,5.5,s=4)>.25)*np.clip(g2(3.9,.4,2.6,1.3)+g2(0,.6,1.3,1.4),0,1)*front; skin=mix(skin,[.62,.42,.33],.09*frk)
    for mx,my,ms in((-4.25*k,-1.7,.062),): skin=mix(skin,[.36,.22,.17],.85*sstep(ms,ms*.45,np.hypot(x-mx,y-my))*front)
    skin*=(1-fold[...,None]*np.array([.30,.40,.42]))                                                                        # folds: darker and redder
    # lips
    u=np.clip(ax/MX,0,1); m=lipseam(ax); hu=1.07*(1-u**2.3)**.62-.15*np.exp(-(ax/.36)**2)+.02; hl=1.04*(1-u**2.6)**.5
    dl=np.where(y>m,hu-(y-m),hl-(m-y)); lipm=sstep(-.07,.09,dl)*sstep(8.,9.2,z)*sstep(MX+.12,MX-.05,ax); out['lip']=lipm
    crease=noise(vnoise,np.array([34,2.2,2.2],np.float32),s=13)*.6+noise(vnoise,np.array([78,4,4],np.float32),s=14)*.4
    lipc=np.zeros((H,W,3),np.float32)+np.array([.790,.468,.468],np.float32); lipc=mix(lipc,[.63,.31,.34],sstep(.38,.0,np.abs(y-m))*.7+.12*(y>m)); lipc=mix(lipc,[.86,.58,.57],.55*g2(0,-.55,.9,.28,ax,y-m))
    lipc*=(1+.07*crease[...,None]); skin=mix(skin,[.90,.74,.66],.22*sstep(.2,.0,np.abs(dl+.09))*(dl<0)*(y>m)*sstep(8.,9.2,z)*sstep(MX-.2,MX-.9,ax)); skin=skin*(1-lipm[...,None])+lipc*lipm[...,None]
    # brows and lashes: one sheet for each side so the two are not mirror copies
    br=np.where(x>0,brows(1).at(ax,y),brows(2).at(ax,y))*front; ls=np.where(x>0,lashes(3).at(ax,y),lashes(4).at(ax,y))*front
    body=gb(br,8)*1.5; skin=mix(skin,[.39,.275,.215],np.clip(body,0,.5)); skin=mix(skin,[.175,.115,.09],np.clip(br*1.15,0,.9))
    root=sstep(.085,.018,np.abs(y-lashline(ax)))*sstep(EX0-.35,EX0+.1,ax)*sstep(EX1+.62,EX1+.2,ax)*front; skin=mix(skin,[.17,.10,.085],.85*root); skin=mix(skin,[.085,.06,.05],np.clip(ls*1.3,0,.95)); out['hairs']=np.clip(br+ls,0,1)
    # hair
    hd=np.full((H,W),-9,np.float32); hd[hit]=hair_sd(ath[hit],y[hit]); C=np.array(HAIRC); a=np.array(BUN)-C; a/=np.linalg.norm(a); e1=np.cross(a,[1,0,0]); e1/=np.linalg.norm(e1); e2=np.cross(a,e1)
    d=P-C; d/=np.maximum(np.linalg.norm(d,axis=-1,keepdims=True),1e-6); az=np.arctan2(d@e1,d@e2); po=np.arccos(np.clip(d@a,-1,1))
    q=np.stack([np.cos(az)*1,np.sin(az)*1,po*.012],-1)[hit].astype(np.float32); st=np.zeros((H,W),np.float32); st2=st.copy(); st3=st.copy()
    st[hit]=chunks(fbm,q*46,400000,oct=3,s=31); st2[hit]=chunks(fbm,q*190,400000,oct=3,s=37); st3[hit]=chunks(vnoise,q*9,400000,s=41)
    edge=noise(fbm,.8,oct=2,s=51)*.11; hd=hd+edge*sstep(4.,7.,y); soft=sstep(3.2,5.5,y)*.75+.25; cov=sstep(-.28,.5,hd+(.15*st+.2*st2)*soft)**1.1; wisp=sstep(-.6,-.05,hd)*sstep(.35,.8,st2*.7+st*.3+.2)*(1-cov)*.25*soft; cov=mblur(np.clip(cov+wisp,0,1),1.2)
    hc=np.zeros((H,W,3),np.float32)+np.array([.132,.082,.058],np.float32); hc*=(1+.4*st2[...,None]+.26*st[...,None]+.22*st3[...,None]); hc=mix(hc,[.36,.23,.15],.2*sstep(.3,.8,st2))
    skin=mix(skin,skin*np.array([.80,.74,.72],np.float32),sstep(-1.,.1,hd)*.5); skin=skin*(1-cov[...,None])+hc*cov[...,None]; out['hair']=cov
    out['colour']=np.clip(skin,0,1)
    # ---- relief (heights in cm) and how shiny each part is
    hgt=-.0045*pore*front+.004*fine+.0018*noise(fbm,60,oct=2,s=17)
    hgt=hgt*(1-lipm)+lipm*(.014*crease+.004*fine); hgt+=.012*np.clip(br+ls,0,1); hgt=hgt*(1-cov)+cov*(.018*st2+.012*st+.006*noise(fbm,np.array([1,1,1],np.float32)*0+1,oct=1,s=3)*0)
    cmx=np.maximum(np.linalg.norm(np.gradient(P,axis=1),axis=-1),.004); cmy=np.maximum(np.linalg.norm(np.gradient(P,axis=0),axis=-1),.004)
    hs=mblur(hgt,.6); sx=np.gradient(hs,axis=1)/cmx; sy=-np.gradient(hs,axis=0)/cmy; k=1.0; n=np.stack([-sx*k,-sy*k,np.ones_like(sx)],-1); n/=np.linalg.norm(n,axis=-1,keepdims=True); out['normal']=n*.5+.5
    rough=.53-.07*np.clip(g2(0,1.5,1.3,4.5)*front,0,1)-.03*mid; rough=rough*(1-lipm)+lipm*.27; rough=rough*(1-cov)+cov*(.40+.08*st2); ao=np.clip(1-.75*fold,0,1)
    out['m']=np.stack([ao,np.clip(rough,0,1),cov],-1); return out
HAIRC=(0,3.4,-1.)                         # strands follow circles through the bun and a point between the eyes
def webp(a,name,q,size=None):
    im=Image.fromarray((np.clip(a,0,1)*255+.5).astype('u1'))
    if size: im=im.resize(size,Image.LANCZOS)
    im.save(f'{OUT}/{name}.webp',quality=q,method=6); print(name,im.size,os.path.getsize(f'{OUT}/{name}.webp')//1024,'KB')
if __name__=='__main__':
    o=paint(); pad=lambda a,n=24:grow(np.pad(a,((n,n),(n,n),(0,0)),mode='edge'),np.pad(hit,n),n)[n:-n,n:-n]
    c=pad(o['colour']); webp(c,'skin',88); webp(c,'skin-lo',86,(AW//2,AH//2)); webp(pad(o['normal'].astype(np.float32),8),'skin-n',90,(AW//2,AH//2)); webp(pad(o['m'].astype(np.float32),8),'skin-m',86,(AW//2,AH//2))
