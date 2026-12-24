"""Which point of the head does each of the 478 landmarks sit on? Draw the average head from several sides, find landmarks, look them up."""
import os
import numpy as np, mh, shape as S
from PIL import Image
import mediapipe as mp
from mediapipe.tasks import python as P
from mediapipe.tasks.python import vision as V
det=V.FaceLandmarker.create_from_options(V.FaceLandmarkerOptions(base_options=P.BaseOptions(model_asset_path=os.environ['MODELS'] + '/face_landmarker.task'),output_face_blendshapes=True,num_faces=1,min_face_detection_confidence=.2,min_face_presence_confidence=.2))
def find(img):
    r=det.detect(mp.Image(image_format=mp.ImageFormat.SRGB,data=np.ascontiguousarray(img)))
    if not r.face_landmarks: return None
    h,w=img.shape[:2]; return np.array([[l.x*w,l.y*h,l.z*w] for l in r.face_landmarks[0]]),{b.category_name:b.score for b in r.face_blendshapes[0]}
A,K=S.body(S.ADULT,1.785); NB=S.NB
def proxy(name,base):
    m,a=mh.pack(f'proxies/{name}.pack'); r=a['refs'].reshape(-1,3).astype(int); w=a['weights'].reshape(-1,3); o=a['offsets'].reshape(-1,3); sc=m['scale']
    k=np.array([abs(base[s[0]][i]-base[s[1]][i])/s[2] for i,s in enumerate(sc)]); v=np.einsum('ij,ijk->ik',w,base[r])+o*k
    return v,a['faceVerts'].reshape(-1,4).astype(int),a['uvs'].reshape(-1,2)[a['faceUVs'].reshape(-1,4).astype(int)]
tri=lambda q:np.concatenate([q[:,[0,1,2]],q[:,[0,2,3]]])
HQ=np.where((S.QUADS<NB).all(1))[0]; HQ=HQ[A[S.QUADS[HQ]][...,1].min(1)>1.44]
HF=tri(S.QUADS[HQ]); u=S.UVS[S.QUV[HQ]]; HUV=np.concatenate([u[:,[0,1,2]],u[:,[0,2,3]]])
def load(n): return np.asarray(Image.open(f'{mh.ROOT}/textures/{n}').convert('RGBA')).astype(float)
def draw(v,yaw=0,pitch=0,W=700,H=800,s=2600,skin='skin_young_caucasian_male.jpg',brow=True,eye='eyes_brown.png'):
    parts=[(v[:NB],HF,HUV,load(skin),0)]
    for n,t in (('eyes_low-poly',eye),)+((('eyebrows_eyebrow001','eyebrows_eyebrow001.png'),) if brow else ()):
        pv,q,uv=proxy(n,v); parts.append((pv,tri(q),np.concatenate([uv[:,[0,1,2]],uv[:,[0,2,3]]]),load(t),1))
    c=np.array([0,1.665,.04]); cy,sy,cp,sp=np.cos(yaw),np.sin(yaw),np.cos(pitch),np.sin(pitch); R=np.array([[1,0,0],[0,cp,-sp],[0,sp,cp]])@np.array([[cy,0,sy],[0,1,0],[-sy,0,cy]])
    Z=-np.full((H,W),1e9); img=np.full((H,W,3),110.); T=-np.ones((H,W),int); B=np.zeros((H,W,3)); D=1.6
    for pv,F,UV,tex,kind in parts:
        q=(pv-c)@R.T; z=D/(D-q[:,2]); xy=np.stack([W/2+q[:,0]*z*s,H/2-q[:,1]*z*s],1); n=np.cross(q[F[:,1]]-q[F[:,0]],q[F[:,2]]-q[F[:,0]]); vn=np.zeros_like(q); [np.add.at(vn,F[:,i],n) for i in range(3)]; vn/=np.linalg.norm(vn,axis=1,keepdims=True)+1e-12; sh=.55+.55*np.clip(vn@np.array([.3,.45,.84]),0,1); h,w=tex.shape[:2]
        for i,f in enumerate(F):
            t=xy[f]; lo=np.maximum(np.floor(t.min(0)).astype(int),0); hi=np.minimum(np.ceil(t.max(0)).astype(int),[W-1,H-1])
            if (hi<lo).any(): continue
            d=(t[1,0]-t[0,0])*(t[2,1]-t[0,1])-(t[2,0]-t[0,0])*(t[1,1]-t[0,1])
            if d>=-1e-9: continue
            X,Y=np.meshgrid(np.arange(lo[0],hi[0]+1),np.arange(lo[1],hi[1]+1)); a=((X-t[0,0])*(t[2,1]-t[0,1])-(t[2,0]-t[0,0])*(Y-t[0,1]))/d; b=((t[1,0]-t[0,0])*(Y-t[0,1])-(X-t[0,0])*(t[1,1]-t[0,1]))/d
            m=(a>=-1e-6)&(b>=-1e-6)&(a+b<=1+1e-6); zz=(1-a-b)*q[f[0],2]+a*q[f[1],2]+b*q[f[2],2]+(.002 if kind else 0); m&=zz>Z[Y,X]
            if not m.any(): continue
            bc=np.stack([1-a-b,a,b],-1)[m]; uv=bc@UV[i]; c4=tex[((1-uv[:,1])*h).astype(int).clip(0,h-1),(uv[:,0]*w).astype(int).clip(0,w-1)]; al=c4[:,3:]/255; ok=al[:,0]>.05; yy,xx=Y[m][ok],X[m][ok]
            img[yy,xx]=img[yy,xx]*(1-al[ok])+c4[ok,:3]*al[ok]*(bc[ok]@sh[f])[:,None]
            if not kind or n is None: Z[yy,xx]=zz[m][ok]; T[yy,xx]=i; B[yy,xx]=bc[ok]
    return img.clip(0,255).astype(np.uint8),T,B
if __name__=='__main__':
    acc=np.zeros((478,3)); wt=np.zeros(478)
    for yaw,pitch in ((0,0),(.25,0),(-.25,0),(0,.15),(0,-.15),(.5,0),(-.5,0)):
        for skin in ('skin_young_caucasian_male.jpg','skin_young_asian_male.jpg','skin_young_african_male.jpg'):
            img,T,B=draw(A,yaw,pitch,skin=skin); r=find(img)
            if r is None: print('none',yaw,pitch,skin); continue
            l,_=r
            for i,(x,y,_) in enumerate(l):
                xi,yi=int(round(x)),int(round(y)); w=0
                for r_ in range(0,6):
                    ys,xs=np.mgrid[yi-r_:yi+r_+1,xi-r_:xi+r_+1]; ok=(ys>=0)&(ys<800)&(xs>=0)&(xs<700)
                    ys,xs=ys[ok],xs[ok]; g=T[ys,xs]>=0
                    if g.any(): j=np.argmin(np.where(g,(ys-y)**2+(xs-x)**2,1e9)); w=1/(1+r_); f=HF[T[ys[j],xs[j]]]; p=B[ys[j],xs[j]]@A[f]; break
                if w: 
                    n=np.cross(A[f[1]]-A[f[0]],A[f[2]]-A[f[0]]); n/=np.linalg.norm(n); face=max(0.02,n@np.array([-np.sin(yaw)*-1*-1,0,np.cos(yaw)])); acc[i]+=p*w*face; wt[i]+=w*face
    p=acc/wt[:,None]
    m=p[:, :].copy()
    # nearest surface point
    C=A[HF]; best=[]
    from scipy.spatial import cKDTree
    # snap to the surface: nearest of dense samples
    rng=np.random.default_rng(0); nS=60; bc=rng.dirichlet([1,1,1],nS); pts=np.einsum('sj,fjk->fsk',bc,C).reshape(-1,3); d,j=cKDTree(pts).query(p); print('snap mm',(d*1000).max(),(d*1000).mean())
    np.savez(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'landmarks.npz'),f=HF[j//nS],b=bc[j%nS],p=p)
