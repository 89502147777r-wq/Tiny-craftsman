# Moves and drifts from camera_track.py output (NAME.npz in this folder) -> seg.json, cam_NAME.csv
import numpy as np,json,sys
out={}
CUT=dict(A=[48.93,62.73],B=[],C=[],D=[],E=[6.43,42.1,48.83,52.27,55.87,58.2,76.8,85.93,88.3],F=[2.63,6.27,10.93,12.13,14.27,17.57,19.83,20.77,22.33,23.07,24.2,25.9,28.37,30.6,32.8,36.3,38.6,40.9,42.87,46.53,48.03,51.37,53.43,54.47,56.67,59.13,61.2,62.6,63.77,66.67,68.53,70.63,72.33,76.0,78.8,81.4,84.67,86.03,87.47,90.43,92.0,95.8,98.07,99.83,101.63,104.7,107.07])
for v in 'ABCDEF':
  R=np.load(v+'.npz')['R'];z,dx,dy,r=[R[:,k].copy() for k in(3,4,5,6)];bad=(R[:,2]<.3)|(abs(z)>.2)|(abs(dx)>.35);idx=np.arange(len(z))
  for q in(z,dx,dy,r): q[bad]=np.interp(idx[bad],idx[~bad],q[~bad])
  k=np.hanning(11);k/=k.sum();Z,X,Y,O=[np.convolve(q,k,'same')*30 for q in(z,dx,dy,r)]
  s=np.hypot(X,Y*1.0)+abs(Z)
  hi=s>.45
  # close gaps <0.17 s, drop < .2 s
  e=np.diff(np.r_[0,hi.astype(int),0]);S=[[a,b] for a,b in zip(np.where(e==1)[0],np.where(e==-1)[0])];M=[]
  for a,b in S:
    if M and a-M[-1][1]<5:M[-1][1]=b
    else:M.append([a,b])
  M=[m for m in M if m[1]-m[0]>=6];P=[];p=0
  for a,b in M:
    if a>p:P.append(('drift',p,a))
    P.append(('MOVE',a,b));p=b
  if p<len(s):P.append(('drift',p,len(s)))
  L=[]
  for t,a,b in P:
    zf=float(np.exp(Z[a:b].sum()/30));px=float(X[a:b].sum()/30);py=float(Y[a:b].sum()/30);ro=float(O[a:b].sum()/30);pk=float(s[a:b].max());pp=int(a+s[a:b].argmax())
    L.append(dict(t=t,a=round(a/30,2),b=round(b/30,2),zoom=round(zf,2),pan=round(px,2),tilt=round(py,2),roll=round(ro),peak=round(pk,2),at=round((pp-a)/max(1,b-a),2)))
  out[v]=L;mv=[l for l in L if l['t']=='MOVE'];dr=[l for l in L if l['t']=='drift'];T=len(s)/30
  print(v,'moves',len(mv),'per min %.0f'%(len(mv)/T*60),'dur med %.2f'%np.median([l['b']-l['a'] for l in mv]) if mv else '','every %.1f s'%(T/max(1,len(mv))),'share %.0f%%'%(100*sum(l['b']-l['a'] for l in mv)/T),'drift med %.2f max %.1f'%(np.median([l['b']-l['a'] for l in dr]),max(l['b']-l['a'] for l in dr)),'peak med %.2f'%np.median([l['peak'] for l in mv]) if mv else '','peak pos %.2f'%np.median([l['at'] for l in mv]) if mv else '','drift speed %.3f'%np.median(s[s<.45]),'frozen(<.01) %.0f%%'%(100*(s<.01).mean()))
  open(f'cam_{v}.csv','w').write('frame,t,pan_w_s,tilt_h_s,zoom_s,roll_deg_s\n'+'\n'.join(f'{i+1},{(i+1)/30:.3f},{X[i]:.3f},{Y[i]:.3f},{Z[i]:.3f},{O[i]:.1f}' for i in range(len(s))))
json.dump(out,open('seg.json','w'))
