# The owner timbre from BOTH of his recordings (2026-12-27: the loud one alone is clear but "less like me"): run in the voice dir with the c venv.
# ref.wav - the first recording, x/whole.wav - the new one without pauses. Rows of J: seconds of the new one, weight of the old print, seconds of the old one, cfg, reading.
# Likeness (cosine of voice prints to the new / the old recording): old voice .50/.76, only the new one .70/.49, blend d .70/.64, blend f .62/.70. One run at a time (3 GB).
import sys,torch,torchaudio as ta,librosa,numpy as np
from chatterbox.vc import ChatterboxVC
torch.set_num_threads(4);m=ChatterboxVC.from_local('cb','cpu');S=m.s3gen
W=torch.tensor(librosa.load('x/whole.wav',sr=24000)[0]);W16=torch.tensor(librosa.load('x/whole.wav',sr=16000)[0])
def emb(x16):
    c=[S.speaker_encoder.inference(x16[i:i+64000][None]) for i in range(0,max(1,len(x16)-40000),64000)];return torch.stack([v/v.norm() for v in c]).mean(0)
def spk(f): return emb(torch.tensor(librosa.load(f,sr=16000)[0]))
cos=lambda a,b:float(torch.nn.functional.cosine_similarity(a.flatten(),b.flatten(),0))
def ref(sec,whole=True,start=0):
    d=S.embed_ref(W[int(start*24000):int((start+sec)*24000)][None],24000,device='cpu')
    if whole:d['embedding']=S.speaker_encoder.inference(W16[None])
    return d
if __name__=='__main__':
    H=emb(W16);O=spk('ref.wav');print('new-old',round(cos(H,O),3),flush=True)
    dec=S.flow.decoder;print('cfg',getattr(dec,'inference_cfg_rate',None))
    O16=torch.tensor(librosa.load('ref.wav',sr=16000)[0]);eo=S.speaker_encoder.inference(O16[None]);en=S.speaker_encoder.inference(W16[None])
    P0=torch.tensor(librosa.load('ref.wav',sr=24000)[0])
    def mk(sec,w,old=0):
        x=W[:int(sec*24000)]
        if old:x=torch.cat([P0[:int(old*24000)],x])
        d=S.embed_ref(x[None],24000,device='cpu');d['embedding']=eo*w+en*(1-w);return d
    J=dict(a=(10,.5,0,.7,'v3dogs/'),b=(10,.5,0,.7,'x/low'),c=(10,.8,0,1.2,'x/low'),d=(8,.5,8,.7,'x/low'),e=(8,.7,8,1.2,'x/low'),f=(1,.5,11,.7,'x/low'),g=(13,.5,11,1.0,'x/low'))
    for n in sys.argv[1]:
        sec,w,old,cfg,src=J[n];m.ref_dict=mk(sec,w,old);dec.inference_cfg_rate=cfg
        for k in('01','03'):ta.save(f'x/{n}{k}v.wav',m.generate(f'{src}{k}.wav'),m.sr)
        print(n,'done',flush=True)
