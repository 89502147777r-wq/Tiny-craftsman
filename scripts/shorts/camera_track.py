# Camera path of a short, every frame (optical flow): python3 -I camera_track.py film.mp4 NAME -> NAME.npz; needs opencv-python-headless
import sys,subprocess,json,numpy as np,cv2
cv2.setNumThreads(1)
f=sys.argv[1];v=sys.argv[2]
W,H=180,320
raw=subprocess.run(['ffmpeg','-v','error','-i',f,'-vf',f'scale={W}:{H}','-f','rawvideo','-pix_fmt','rgb24','-'],capture_output=True).stdout
F=np.frombuffer(raw,np.uint8).reshape(-1,H,W,3);n=len(F);fps=30
G=[cv2.cvtColor(x,cv2.COLOR_RGB2GRAY) for x in F]
mask=np.full((H,W),255,np.uint8);mask[int(.60*H):int(.72*H)]=0
rows=[]
for i in range(1,n):
  d=np.abs(F[i].astype(int)-F[i-1]).mean()
  p=cv2.goodFeaturesToTrack(G[i-1],250,.01,5,mask=mask);z=dx=dy=r=0;inl=0;med=0
  if p is not None and len(p)>12:
    q,st,_=cv2.calcOpticalFlowPyrLK(G[i-1],G[i],p,None,winSize=(15,15),maxLevel=3)
    b,s2,_=cv2.calcOpticalFlowPyrLK(G[i],G[i-1],q,None,winSize=(15,15),maxLevel=3)
    ok=(st[:,0]==1)&(np.abs(b-p).max((1,2))<1);inl=ok.sum()/len(p)
    if ok.sum()>10:
      M,_=cv2.estimateAffinePartial2D(p[ok]-[W/2,H/2],q[ok]-[W/2,H/2],ransacReprojThreshold=1)
      if M is not None: z=np.log(np.hypot(M[0,0],M[1,0]));r=np.degrees(np.arctan2(M[1,0],M[0,0]));dx=M[0,2]/W;dy=M[1,2]/H
  hs=np.concatenate([np.histogram(F[i][...,c],24,(0,256))[0]-np.histogram(F[i-1][...,c],24,(0,256))[0] for c in range(3)])
  rows.append((d,np.abs(hs).sum()/(3*W*H),inl,z,dx,dy,r))
R=np.array(rows)


gr=[];Y=[];S=[]
for a in F:
  x=a.astype(np.int16);mx=x.max(2);mn=x.min(2);gr.append(((x[...,1]>90)&(x[...,1]-x[...,0]>45)&(x[...,1]-x[...,2]>25)).mean());Y.append(x.mean()/255);S.append(((mx-mn)/np.maximum(mx,1)).mean())
gr,Y,S=map(np.array,(gr,Y,S));np.savez(v+'.npz',R=R,gr=gr,Y=Y,S=S);print(v,n)
