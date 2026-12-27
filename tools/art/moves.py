# Goalkeepers' dives, penalty kicks and celebrations, from real players: python3 moves.py writes assets/moves.bin.
# moves.npz holds what was measured: the turn of each of the 19 bones in every frame of short stretches of match film (16 frames a second),
# measured with SAM 3D Body, and how far the camera turned (.pan). There are no pictures in it and no film is needed to run this.
# Here the bodies are stood upright, put on the game's skeleton, smoothed to 30 frames a second and given their place on the grass:
# a boot, knee or hand that rests on the ground stays where it is, and a body in the air falls as bodies do.
import json,os
import numpy as np
from scipy.spatial.transform import Rotation as Rot,RotationSpline
from scipy.ndimage import gaussian_filter1d as gf
HERE=os.path.dirname(os.path.abspath(__file__));DATA=dict(np.load(os.path.join(HERE,'moves.npz')))
BONES='hips spine chest neck head clavL armL foreL handL clavR armR foreR handR legL shinL footL legR shinR footR'.split()
PARENT=[-1,0,1,2,3,2,5,6,7,2,9,10,11,0,13,14,0,16,17]
TH,SH,AN,HALF,DROP=.4335,.457,.0886,.1117,.04
OFFS=np.array([[0,0,0],[0,.054,-.022],[0,.1236,0],[0,.355,.041],[0,.0997,.037],[.0235,.278,.052],[.168,-.0043,-.0036],[0,-.2922,0],[0,-.279,0],[-.0235,.278,.052],[-.168,-.0043,-.0036],[0,-.2922,0],[0,-.279,0],[HALF,-DROP,0],[0,-TH,0],[0,-SH,0],[-HALF,-DROP,0],[0,-TH,0],[0,-SH,0]])
def between(a,b):
    a=a/np.linalg.norm(a);b=b/np.linalg.norm(b);c=np.cross(a,b);d=a@b;s=np.linalg.norm(c);return Rot.from_rotvec(c/max(s,1e-9)*np.arctan2(s,d)).as_matrix()
yaw=lambda a:Rot.from_rotvec(np.multiply.outer(np.asarray(a,float),[0.,1,0])).as_matrix()
rx=lambda a:Rot.from_rotvec([float(a),0,0]).as_matrix()
def fkg(W,h): # world joint places on the game's body
    P=np.zeros((len(W),19,3));P[:,0]=h
    for b in range(1,19):P[:,b]=P[:,PARENT[b]]+np.einsum('tij,j->ti',W[:,PARENT[b]],OFFS[b])
    return P
# points that can rest on the grass: joint, place on it, name
PTS=[(15,(0.,-AN,.15)),(15,(0,-AN,-.06)),(18,(0,-AN,.15)),(18,(0,-AN,-.06)),(14,(0,0,.055)),(17,(0,0,.055)),(0,(.09,-.10,-.09)),(0,(-.09,-.10,-.09)),(0,(0,-.02,.10)),(1,(0,.05,-.12)),(2,(.12,.2,-.13)),(2,(-.12,.2,-.13)),(2,(0,.15,.15)),(6,(.055,0,0)),(10,(-.055,0,0)),(7,(0,0,-.045)),(11,(0,0,-.045)),(8,(0,-.17,0)),(12,(0,-.17,0)),(13,(.11,0,0)),(16,(-.11,0,0)),(4,(0,.12,-.09)),(4,(0,.18,.02)),(4,(0,.1,.1))]
def pts(W,h):
    P=fkg(W,h);return np.stack([P[:,b]+np.einsum('tij,j->ti',W[:,b],np.array(o)) for b,o in PTS],1)
def rowmat(q):return Rot.from_quat(q).as_matrix()
def smooth(Rs,s): # light smoothing of turns, odd frames damped
    T=len(Rs);q=Rot.from_matrix(Rs).as_quat()
    for i in range(1,T):
        if q[i]@q[i-1]<0:q[i]*=-1
    m=q.copy()
    for i in range(1,T-1): # a frame far from both neighbours is a slip of the tracker
        a=q[i-1]+q[i+1];a/=np.linalg.norm(a);e=2*np.arccos(min(1,abs(a@q[i])));n=2*np.arccos(min(1,abs(q[i-1]@q[i+1])))
        if e>.45 and e>n*.8:m[i]=a
    m=gf(m,s,axis=0,mode='nearest');return Rot.from_quat(m/np.linalg.norm(m,axis=1)[:,None])
def load(name,cut=None,fps=16.,pitch=0.,roll=0.,Ftrue=1800.,drift=1.,yawfix=True,turnby=None,keep=None): # one stretch of film: turns of every bone, upright, and its times
    a,b=cut or (0,len(DATA[name]));W=rowmat(DATA[name][a:b].reshape(-1,4)).reshape(-1,19,3,3)
    for c,g in ((5,1),(9,-1)): # collar bones: how they lie with the arms hanging is how they lie at rest in the game. An arm on its way up takes its shoulder along, so then less is taken off
        up=np.degrees(np.arccos(np.clip(np.einsum('ti,ti->t',W[:,c+1,:,1],W[:,2,:,1]),-1,1)));k=np.clip((up-75)/70,0,1);k=1-.8*k*k*(3-2*k)
        W[:,c]=W[:,c]@Rot.from_rotvec(np.multiply.outer(k,[4.3,22.9*g,11.7*g]),degrees=True).as_matrix().transpose(0,2,1)
    for f,g in ((7,1),(11,-1)): # hands are small in the film and measured bent back all the time: take away half of what they are off on average, and keep part of the rest
        h=Rot.from_matrix(W[:,f].transpose(0,2,1)@W[:,f+1]);W[:,f+1]=W[:,f]@Rot.from_rotvec((Rot.from_rotvec([-1,8*g,12*g],degrees=True).inv()*h).as_rotvec()*.7).as_matrix()
    W=np.einsum('ij,tbjk->tbik',Rot.from_euler('zx',[roll,pitch],degrees=True).as_matrix(),W)
    if yawfix:
        pan=DATA[name+'.pan'][a:b];ang=np.cumsum(np.r_[0,pan[1:,0]])/Ftrue*drift;W=np.einsum('tij,tbjk->tbik',yaw(ang),W) # the picture slides right when the camera turns left
    if keep is not None:k=np.array(keep)-a;return W[k],(k-k[0])/fps # leave out the pictures where the measuring lost them
    return W,np.arange(len(W))/fps
SW=[0,1,2,3,4,9,10,11,12,5,6,7,8,16,17,18,13,14,15]
def mirror(p): # left for right
    M=np.diag([-1.,1,1]);return np.einsum('ij,tbjk,kl->tbil',M,p[0][:,SW],M),p[1]
def join(parts,gaps=()): # gaps: seconds to get from one to the next; parts: [(W,t)]: each goes on where the last one stopped, turned to face the same way
    W,t=parts[0]
    for g,(V,u) in enumerate(parts[1:]):
        best=min(np.linspace(-np.pi,np.pi,181),key=lambda a:sum(np.linalg.norm(yaw(a)@V[0,j]-W[-1,j])**2 for j in(0,1,2,13,16)))
        d=gaps[g] if g<len(gaps) and gaps[g] else u[1]-u[0];t=np.r_[t,t[-1]+d+u];W=np.concatenate([W,np.einsum('ij,tbjk->tbik',yaw(best),V)]);print('joined, turned',np.degrees(best).round())
    return W,t
def make(names,flights=(),slides=(),sig=.7,noise=.035,lock=True,face0=None,verbose=1,parts=None,face=None,runs=(),speeds=(),**k):
    W,t0=parts if parts else load(names,**k)
    n=len(W)
    # to 30 a second
    t1=np.arange(int(t0[-1]*30)+1)/30;V=np.zeros((len(t1),19,3,3))
    for j in range(19):V[:,j]=RotationSpline(t0,smooth(W[:,j],sig*(1.25 if j in(0,1,2) else 1)))(t1).as_matrix()
    f=V[0,0]@[0,0,1.] if face0 is None else V[int(face0*30),0]@[0,0,1.];V=np.einsum('ij,tbjk->tbik',yaw(-np.arctan2(f[0],f[2]) if face is None else -face),V)
    T=len(V);air=np.zeros(T,bool);tt=t1
    for x,y in flights:air|=(tt>x)&(tt<y)
    p=pts(V,np.zeros((T,3)));low=p[...,1].min(1);h=-low
    # sideways travel: whatever rests on the grass stays where it is
    v=np.zeros((T,3))
    for t in range(1,T):
        g=(p[t,:,1]-low[t]+p[t-1,:,1]-low[t-1])/2;w=np.exp(-g/noise*1.)*1.;w[g>.12]=0;w/=w.sum();v[t]=-(w[:,None]*(p[t]-p[t-1])).sum(0)
    v[:,1]=0;sl=np.zeros(T,bool)
    for x,y in runs: # running: a boot on the grass goes back under him as fast as he goes on; one in the air comes forward
        i=np.where((tt>=x)&(tt<=y))[0];cand=[];conf=[]
        for t in i:
            u=max(t,1);fw=V[u,0]@[0,0,1.];fw=fw*[1,0,1];fw/=np.linalg.norm(fw)+1e-9;b=None
            for f in(0,2):
                q=min((p[u,f,1],f),(p[u,f+1,1],f+1));vv=-(p[u,q[1]]-p[u-1,q[1]])*[1,0,1];sc=vv@fw*30-14*(q[0]-low[u])
                if b is None or sc>b[0]:b=(sc,vv)
            cand.append(b[1]);conf.append(np.clip(b[0],.05,4))
        cand=np.array(cand);conf=np.array(conf)[:,None];v[i]=gf(cand*conf,2.2,axis=0,mode='nearest')/gf(conf,2.2,axis=0,mode='nearest')
    for x,y in flights: # off the grass: keep the speed he left it with
        i=np.where((tt>x)&(tt<y))[0]
        if len(i):
            q=np.r_[v[max(0,i[0]-3):i[0]],v[i[-1]+1:i[-1]+3]];v[i]=q.mean(0)
    for x,y,vx in slides:
        i=np.where((tt>=x)&(tt<y))[0];q=(tt[i]-x)/(y-x);u=v[max(0,i[0]-4):i[0]].mean(0)*30;s=np.linalg.norm(u);u=u/max(s,.01)*(vx or s);v[i]=v[i]*q[:,None]*.3+(u*((1-q)[:,None])**1.0)/30;sl[i]=True
    for x,y,u in speeds: # as fast as the film shows, where the feet alone say less
        i=np.where((tt>=x)&(tt<y))[0];v[i]*=np.maximum(1,u/30/np.maximum(np.linalg.norm(v[i],axis=1),1e-3))[:,None];sl[i]=True
    v=gf(v,1.2,axis=0,mode='nearest')
    H=h.copy();hs=gf(h,.8,mode='nearest')
    for x,y in flights:
        i=np.where((tt>x)&(tt<y))[0]
        if len(i):
            l,r=max(0,i[0]-1),min(T-1,i[-1]+1);q=(tt[i]-tt[l]);D=tt[r]-tt[l];H[i]=np.maximum(h[l]+(h[r]-h[l])*q/D+4.905*q*(D-q),h[i]);
            if verbose:print('flight',D.round(2),'s rise',(4.905*D*D/4).round(2))
    H=gf(H,.7,mode='nearest');P=np.cumsum(v,0);P[:,1]=H
    if verbose:
        q=pts(V,P);print(names,T,'frames travel',np.linalg.norm(P[-1]-P[0]).round(2),'top speed',(np.linalg.norm(gf(v,2,axis=0),axis=1).max()*30).round(2),'hip',H.min().round(2),H.max().round(2),'below',q[...,1].min().round(3))
    if lock:V,P=lockfeet(V,P,air|sl,verbose)
    return V,P
def lockfeet(V,P,off,verbose):
    T=len(V);p=pts(V,P)
    for q,(l,s,f) in enumerate(((13,14,15),(16,17,18))):
        toe,heel=p[:,q*2],p[:,q*2+1];lo=np.minimum(toe[:,1],heel[:,1]);c=np.where((toe[:,1]<heel[:,1])[:,None],toe,heel);sp=np.linalg.norm(np.gradient((toe+heel)/2,axis=0)[:,[0,2]],axis=1)*30
        on=(lo<.045)&(sp<1.3)&~off;on=np.convolve(on,[1,1,1],'same')>=2
        # turn each stay into one spot
        J=fkg(V,P);an=J[:,f].copy();goal=an.copy();w=np.zeros(T);t=0;n=0
        while t<T:
            if on[t]:
                e=t
                while e<T and on[e]:e+=1
                if e-t>=3:
                    tm=toe[t:e];hm=heel[t:e];use=tm if tm[:,1].mean()<=hm[:,1].mean()+.02 else hm;m=np.median(use,0);sh=m-use;sh[:,1]=-np.minimum(toe[t:e,1],heel[t:e,1]);k=np.arange(t,e);goal[k]=an[k]+sh;w[k]=1;n+=1
                    for d in range(1,5):
                        for z,ee in((t-d,0),(e-1+d,-1)):
                            if 0<=z<T and not on[z]:
                                g=.5+.5*np.cos(np.pi*d/5)
                                if g>w[z]:w[z]=g;goal[z]=an[z]+sh[ee]
                t=e
            else:t+=1
        goal=an+(goal-an)*w[:,None]
        dlt=gf(goal-an,.8,axis=0,mode='nearest');goal=an+dlt
        # never under the grass
        V,_=ik(V,J,goal,l,s,f)
        if verbose:print('LR'[q],'stays',n,'largest shift',np.linalg.norm(dlt,axis=1).max().round(3))
    q=pts(V,P)
    return V,P
def ik(V,J,goal,l,s,f):
    V=V.copy()
    for t in range(len(V)):
        hj=J[t,l];g=goal[t]-hj;D=np.linalg.norm(g)
        if np.linalg.norm(goal[t]-J[t,f])<.002:continue
        D2=min(D,(TH+SH)*.998);k0=J[t,s]-hj;gd=g/D;kn=k0-(k0@gd)*gd;fw=V[t,l]@[0,0,1.];kn=kn+.05*(fw-(fw@gd)*gd);kn/=np.linalg.norm(kn);c=(TH**2+D2**2-SH**2)/(2*TH*D2);c=min(1,c);K=hj+gd*TH*c+kn*TH*np.sqrt(1-c*c);E=hj+gd*D2
        V[t,l]=between(k0,K-hj)@V[t,l];V[t,s]=between(J[t,f]-J[t,s],E-K)@V[t,s]
    return V,None
def pack(V,P):
    L=V.copy()
    for b in range(1,19):L[:,b]=V[:,PARENT[b]].transpose(0,2,1)@V[:,b]
    T=len(V);q=Rot.from_matrix(L.reshape(-1,3,3)).as_quat().reshape(T,19,4);q*=np.where(q[...,3:]<0,-1,1);o=P.copy();o[:,[0,2]]-=o[0,[0,2]];return q,o
def palms(V,P):
    J=fkg(V,P);return np.stack([J[:,b]+np.einsum('tij,j->ti',V[:,b],np.array([0,-.09,0])) for b in(8,12)],1)
def divemeta(V,P,push,hit,off,land): # seconds: when he pushes off, is at full stretch, leaves the grass, comes down
    t=int(round(hit*30));p0=P[int(round(push*30))];h=palms(V,P)[t].mean(0);side=np.sign(P[t,0]-p0[0]);m=dict(type='dive',push=push,hit=hit,off=off,land=land,side=int(side),hip=round(float(abs(P[t,0]-p0[0])),3),hand=[round(float((h[0]-P[t,0])*side),3),round(float(h[1]),3)])
    print(m);return m
def kickmeta(V,P,hit,foot,way=None): # the ball is where the boot is as it strikes
    J=fkg(V,P);t=int(round(hit*30));f=15 if foot=='L' else 18;b=J[t,f]+V[t,f]@[0,-.04,.12];d=(J[t+1,f]-J[t-2,f]);v=(P[4]-P[0])*30/4;m=dict(type='pen',hit=hit,foot=foot,ball=[round(float(b[0]-P[0,0]+0),3),round(float(b[2]-P[0,2]),3)],dir=round(float(np.arctan2(d[0],d[2])),3) if way is None else way,pace=round(float(np.hypot(v[0],v[2])),2),way=round(float(np.arctan2(v[0],v[2])),3))
    print(m);return m
def write(out,clips): # [(name,kind,V,P,more)]
    head={'fps':30,'bones':BONES,'clips':[]};at=0;Q=[];O=[]
    for name,kind,V,P,more in clips:
        q,o=pack(V,P);Q.append(q);O.append(o);head['clips'].append({'name':name,'kind':kind,'at':at,'n':len(q),**more});at+=len(q)
    head['frames']=at;Q=np.concatenate(Q);O=np.concatenate(O);O=np.concatenate([O,O*0],1);h=json.dumps(head,separators=(',',':')).encode();h+=b' '*(-(4+len(h))%4)
    open(out,'wb').write(len(h).to_bytes(4,'little')+h+np.round(Q[...,:3]*32767).astype('<i2').tobytes()+np.round(O*2000).clip(-32767,32767).astype('<i2').tobytes()+bytes(at));print(out,at,'frames')
def tilt(name,frames,both=True): # camera tilt and roll that put both boots on one level in these frames, lightly pulled to an upright camera
    W=rowmat(DATA[name][frames].reshape(-1,4)).reshape(-1,19,3,3)
    best=None
    for p in range(-24,25,2):
        for r in range(-10,11,2):
            q=pts(np.einsum('ij,tbjk->tbik',Rot.from_euler('zx',[r,p],degrees=True).as_matrix(),W),np.zeros((len(W),3)))[...,1];e=(np.minimum(q[:,0],q[:,1])-np.minimum(q[:,2],q[:,3]));c=np.mean(np.minimum(abs(e),.2))+.0008*abs(p)+.002*abs(r)
            if best is None or c<best[0]:best=(c,p,r)
    print(name,'tilt',best);return dict(pitch=best[1],roll=best[2])

# --- the movements
C=[]
k=tilt('fly',list(range(24,41)));V,P=make('fly',flights=[(.56,1.03)],runs=[(0,.56)],**k);C.append(('fly','fly',V,P,dict(type='party')))
l=tilt('low',[24,25,26,27,28,29]);g=join([load('gk1',(0,12)),load('gk2b',(0,12)),mirror(load('low',(13,26),**l))],(0,.35))
V,P=make('dive',parts=g,flights=[(.80,1.12)],face=0);C.append(('dive','dive',V,P,divemeta(V,P,.36,.93,.8,1.15)))
k=tilt('gkb',[0,1,2,3,4,5]);l=tilt('low',[24,25,26,27,28,29])
g=join([load('gkb',(4,25),fps=18,**k),mirror(load('low',(8,26),**l))])
V,P=make('dive2',parts=g,flights=[(.62,1.0)],face=np.pi);C.append(('dive2','dive2',V,P,divemeta(V,P,.3,.84,.72,1.05)))
k=tilt('up',[0,1,2,3,24,26])
g=join([load('up',keep=[0,1,2,3,4,5,9,10,11],**k),mirror(load('low',(12,26),**l))],(.14,))
V,P=make('dive3',parts=g,flights=[(.33,.55)],face=0);C.append(('dive3','dive3',V,P,divemeta(V,P,.12,.56,.33,.62)))
k=tilt('slide1',list(range(0,18)))
g=join([load('slide1',(4,25),**k),load('slide2')],(.25,))
V,P=make('knees',parts=g,runs=[(0,1.17)],slides=[(1.17,2.2,None)]);C.append(('knees','knees',V,P,dict(type='party')))
V,P=make('kick1',pitch=6,cut=(0,34),runs=[(0,9)]);C.append(('pen','pen',V,P,kickmeta(V,P,.6,'R')))
k=tilt('kick4',list(range(14,30)));V,P=make('kick4',cut=(0,35),runs=[(0,.45)],speeds=[(0,.33,4.2)],**k);C.append(('pen2','pen2',V,P,kickmeta(V,P,.46,'R')))
k=tilt('fly',list(range(24,41)));V,P=make('fly',cut=(33,min(43,len(load('fly')[0]))),**k);C.append(('roar','roar',V,P,dict(type='react')))
V,P=make('sad',cut=(0,14));C.append(('sad','sad',V,P,dict(type='react')))
k=tilt('wait',list(range(0,26)));V,P=make('wait',face=0,**k);C.append(('wait','wait',V,P,dict(type='react')))
V,P=make('sit',runs=[(0,.35)]);C.append(('sit','sit',V,P,dict(type='party')))
for c in C: # a goalkeeper dives along the goal line, not back into the goal: no part of the body ends more than 30 cm behind where they stood
    if c[4]['type']!='dive':continue
    V,P=c[2],c[3];T=np.arange(len(P))/30;J=fkg(V,P);back=np.maximum(0,J[0,0,2]-.3-np.minimum(J[:,:,2].min(1),pts(V,P)[:,:,2].min(1)));print(c[0],'back',back[::6].round(2))
    push=np.maximum.accumulate(gf(np.maximum.accumulate(back),3,mode='nearest'));a,b=c[4]['push'],c[4]['land']+.25;u=np.clip((T-a)/(b-a),0,1);P[:,2]+=np.maximum(push,push.max()*u*u*(3-2*u)) # most of it in the air
for c in C: # which way a celebration has turned by the end
    if c[4]['type']=='party':f=c[2][-1,0]@[0,0,1.];c[4]['face']=round(float(np.arctan2(f[0],f[2])),2);c[4]['go']=round(float(np.hypot(*(c[3][-1]-c[3][0])[[0,2]])),1);print(c[0],c[4])
write(os.path.join(HERE,'../../assets/moves.bin'),C)
