# The raccoon and the cat of «A raccoon and four kittens»: bones for models that came without them (Blender's module: uv pip install bpy).
# python rig.py coon <reduced.blend> out.glb | python rig.py cat <cat.glb> out.glb ; then gltf-transform (webp, meshopt). Joints were measured on slices of each mesh. Faces -y (three.js +z), metres after K.
import bpy, sys, numpy as np
from mathutils import Vector
KIND,SRC,OUT=sys.argv[1:4]
if KIND=='coon': bpy.ops.wm.open_mainfile(filepath=SRC)
else:
    bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.gltf(filepath=SRC)
o=[o for o in bpy.data.objects if o.type=='MESH'][0];mw=o.matrix_world.copy();o.parent=None;o.matrix_world=mw
for x in list(bpy.data.objects):
    if x!=o: bpy.data.objects.remove(x)
bpy.context.view_layer.objects.active=o;o.select_set(True);bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
V=o.data.vertices
if KIND=='coon':
    K=.65;ys=[-.6,-.48,-.36,-.24,-.12,0,.12,.24,.3,.36,.49];cs=[.03,.035,.044,.042,.027,-.005,-.038,-.06,-.085,-.109,-.14]
    a=np.array([v.co for v in V]);c=np.interp(a[:,1],ys,cs)
    for v,d in zip(V,c): v.co.x-=d                                     # its spine was bent sideways: straight now
    J={'hips':((0,.17,.36),(0,.07,.37),None),'spine1':((0,.07,.37),(0,-.06,.37),'hips'),'spine2':((0,-.06,.37),(0,-.17,.37),'spine1'),'chest':((0,-.17,.37),(0,-.27,.39),'spine2'),'neck':((0,-.27,.39),(0,-.345,.42),'chest'),'head':((0,-.345,.42),(0,-.487,.375),'neck'),
     'earL':((.082,-.35,.485),(.1,-.355,.55),'head'),'earR':((-.082,-.35,.485),(-.1,-.355,.55),'head'),
     'tail1':((0,.27,.295),(0,.32,.25),'hips'),'tail2':((0,.32,.25),(0,.37,.205),'tail1'),'tail3':((0,.37,.205),(0,.42,.165),'tail2'),'tail4':((0,.42,.165),(0,.485,.11),'tail3'),
     'uppR':((-.085,-.2,.3),(-.075,-.19,.17),'chest'),'lowR':((-.075,-.19,.17),(-.045,-.305,.055),'uppR'),'pawR':((-.045,-.305,.055),(-.024,-.41,.01),'lowR'),
     'uppL':((.085,-.2,.3),(.09,-.13,.17),'chest'),'lowL':((.09,-.13,.17),(.075,-.155,.05),'uppL'),'pawL':((.075,-.155,.05),(.077,-.225,.01),'lowL'),
     'thiR':((-.1,.13,.28),(-.11,.08,.15),'hips'),'shiR':((-.11,.08,.15),(-.115,.17,.055),'thiR'),'fooR':((-.115,.17,.055),(-.122,.07,.01),'shiR'),
     'thiL':((.09,.15,.28),(.09,.13,.15),'hips'),'shiL':((.09,.13,.15),(.085,.26,.055),'thiL'),'fooL':((.085,.26,.055),(.1,.175,.01),'shiL')}
else:
    K=.25
    for v in V: v.co.z+=.86528
    J={'hips':((0,.5,.95),(0,.2,.93),None),'spine1':((0,.2,.93),(0,-.1,.92),'hips'),'spine2':((0,-.1,.92),(0,-.4,.9),'spine1'),'chest':((0,-.4,.9),(0,-.68,.93),'spine2'),'neck':((0,-.68,.93),(0,-.88,1.03),'chest'),'head':((0,-.88,1.03),(0,-1.2,.98),'neck'),
     'tail1':((0,.62,1.02),(0,.8,1.12),'hips'),'tail2':((0,.8,1.12),(0,.95,1.27),'tail1'),'tail3':((0,.95,1.27),(0,1.1,1.46),'tail2'),'tail4':((0,1.1,1.46),(0,1.25,1.72),'tail3')}
    for s,n in ((1,'L'),(-1,'R')):
        J['ear'+n]=((s*.10,-1.0,1.2),(s*.13,-1.0,1.32),'head')
        J['upp'+n]=((s*.13,-.55,.85),(s*.14,-.5,.5),'chest');J['low'+n]=((s*.14,-.5,.5),(s*.10,-.55,.16),'upp'+n);J['paw'+n]=((s*.10,-.55,.16),(s*.11,-.74,.03),'low'+n)
        J['thi'+n]=((s*.16,.45,.85),(s*.19,.36,.52),'hips');J['shi'+n]=((s*.19,.36,.52),(s*.21,.58,.22),'thi'+n);J['foo'+n]=((s*.21,.58,.22),(s*.24,.27,.03),'shi'+n)
for v in V: v.co*=K
ar=bpy.data.armatures.new('rig');r=bpy.data.objects.new('Rig',ar);bpy.context.scene.collection.objects.link(r);bpy.context.view_layer.objects.active=r;bpy.ops.object.mode_set(mode='EDIT')
for n,(h,t,p) in J.items():
    b=ar.edit_bones.new(n);b.head=Vector(h)*K;b.tail=Vector(t)*K
    if p:b.parent=ar.edit_bones[p]
bpy.ops.object.mode_set(mode='OBJECT')
# weights: smooth falloff from the nearest bones, legs only take what is near them (heat maps fail on the open whisker cards)
P=np.array([v.co for v in V]);N=list(J);W=np.zeros((len(P),len(N)))
R={'hips':.13,'spine1':.13,'spine2':.13,'chest':.13,'neck':.09,'head':.10,'tail':.045,'ear':.02,'upp':.055,'low':.035,'paw':.035,'thi':.075,'shi':.045,'foo':.035}
S=1 if KIND=='coon' else .9
def seg(a,b):
    a,b=np.array(a)*K,np.array(b)*K;d=b-a;u=np.clip(((P-a)@d)/(d@d),0,1);return np.linalg.norm(P-(a+u[:,None]*d),axis=1),u
for i,n in enumerate(N):
    d,u=seg(*J[n][:2]);k=n.rstrip('LR1234') if n[-1] in 'LR' or n[:4]=='tail' else n;rad=R.get(k,R.get(n[:4],.1))*S*(K/.65 if KIND=='coon' else 1)
    W[:,i]=(rad/(d+.004))**4
    if n[-1] in 'LR':                                               # the other side's leg never pulls
        s=1 if n[-1]=='L' else -1;W[:,i]*=np.clip((s*P[:,0]+.012)/.024,0,1)
W/=W.sum(1,keepdims=True)
# smooth over the mesh, welded by position
key=np.unique(np.round(P,5),axis=0,return_inverse=True)[1].reshape(-1);m=key.max()+1;G=np.zeros((m,len(N)));cnt=np.bincount(key,minlength=m)
np.add.at(G,key,W);G/=cnt[:,None];E=np.array([[key[a] for a in e.vertices] for e in o.data.edges]);dg=np.bincount(E.ravel(),minlength=m)
for _ in range(14 if KIND=='coon' else 5):
    A=np.zeros_like(G);np.add.at(A,E[:,0],G[E[:,1]]);np.add.at(A,E[:,1],G[E[:,0]]);G=.5*G+.5*A/np.maximum(dg,1)[:,None]*(dg>0)[:,None]+(.5*G)*(dg==0)[:,None]
W=G[key]
if KIND=='cat':pass
for i,n in enumerate(N):
    g=o.vertex_groups.new(name=n)
top=np.argsort(-W,axis=1)[:,:4]
for v in range(len(P)):
    w=W[v,top[v]];w/=w.sum()
    for j,x in zip(top[v],w):
        if x>.004:o.vertex_groups[N[j]].add([v],float(x),'REPLACE')
o.parent=r;md=o.modifiers.new('a','ARMATURE');md.object=r
bpy.ops.export_scene.gltf(filepath=OUT,export_format='GLB',export_animations=False,export_skins=True)
print('ok',len(P))
