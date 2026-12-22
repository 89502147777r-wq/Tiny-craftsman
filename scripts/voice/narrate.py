# The narrator: a native English voice reads the line, then only the owner's timbre is laid over it (no Russian accent; cloning
# straight from his Russian recording kept the accent - the owner refused it). Everything is free and runs on the CPU, ~3 s per second of speech.
# The owner's recording is NOT in the repository: ask for it in a new session, keep it in the scratchpad.
#   1 read (venv q: torch torchaudio from the cpu index, qwen-tts; model Qwen3-TTS-12Hz-0.6B-CustomVoice, Apache 2.0):
#     q/bin/python narrate.py read <model dir> <lines.txt> <dir> [Ryan|Aiden]          -> <dir>/01.wav ...
#   2 timbre (venv c: torch==2.6.0 torchaudio==2.6.0 from the cpu index, "setuptools<80", chatterbox-tts, MIT; dir cb holds s3gen.safetensors):
#     c/bin/python narrate.py timbre <cb dir> <ref.wav> <dir>                           -> <dir>/01v.wav ...
# ref.wav: 10 s of the recording, long pauses cut: ffmpeg -ss A -to B -i rec.m4a -ac 1 -af
#   "silenceremove=stop_periods=-1:stop_duration=0.45:stop_threshold=-38dB,loudnorm=I=-20:TP=-2,aresample=24000" ref.wav
# models: https://modelscope.cn/models/<Qwen/Qwen3-TTS-12Hz-0.6B-CustomVoice | ResembleAI/chatterbox>/resolve/master/<file> or Hugging Face
import sys, glob, torch
torch.manual_seed(5)
if sys.argv[1] == 'read':
    import soundfile as sf
    from qwen_tts import Qwen3TTSModel
    model, lines, out = sys.argv[2:5]; who = sys.argv[5] if len(sys.argv) > 5 else 'Ryan'
    m = Qwen3TTSModel.from_pretrained(model, device_map='cpu', dtype=torch.float32)
    for i, t in enumerate(l.strip() for l in open(lines, encoding='utf8') if l.strip()):
        w, r = m.generate_custom_voice(text=t, language='English', speaker=who, max_new_tokens=600)
        sf.write(f'{out}/{i + 1:02d}.wav', w[0], r); print(i + 1, round(len(w[0]) / r, 1), 's', flush=True)
else:
    import torchaudio
    from chatterbox.vc import ChatterboxVC
    cb, ref, out = sys.argv[2:5]; m = ChatterboxVC.from_local(cb, 'cpu')
    for f in sorted(glob.glob(f'{out}/[0-9][0-9].wav')):
        torchaudio.save(f[:-4] + 'v.wav', m.generate(f, target_voice_path=ref), m.sr); print(f, flush=True)
