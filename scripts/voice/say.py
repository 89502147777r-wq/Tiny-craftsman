# The narrator in the owner's voice (Qwen3-TTS 1.7B Base, Apache 2.0, on the CPU: about 6 s of work per second of speech).
# The owner's recording is NOT in the repository: ask for it in a new session, keep it in the scratchpad.
# setup: python3 -m venv q; q/bin/pip install torch torchaudio --index-url https://download.pytorch.org/whl/cpu; q/bin/pip install qwen-tts
#   the model (4.5 GB) into a folder: every file of https://modelscope.cn/models/Qwen/Qwen3-TTS-12Hz-1.7B-Base/resolve/master/<file>
#   (Qwen's own page; Hugging Face limits this address)
# sample: 10-15 s of the recording, long pauses cut: ffmpeg -ss A -to B -i rec.m4a -ac 1 -af
#   "silenceremove=stop_periods=-1:stop_duration=0.45:stop_threshold=-38dB,loudnorm=I=-20:TP=-2,aresample=24000" ref.wav
# q/bin/python say.py <model dir> <ref.wav> "<exact words of ref.wav>" <lines.txt> <out dir> [seed]   - one wav per line
import sys, time, torch, soundfile as sf
from qwen_tts import Qwen3TTSModel
model, ref, words, lines, out = sys.argv[1:6]
torch.manual_seed(int(sys.argv[6]) if len(sys.argv) > 6 else 7)
m = Qwen3TTSModel.from_pretrained(model, device_map='cpu', dtype=torch.float32)
# with the sample's words (not x_vector_only_mode: that one came out slurred)
for i, t in enumerate(l.strip() for l in open(lines, encoding='utf8') if l.strip()):
    t0 = time.time()
    w, r = m.generate_voice_clone(text=t, language='English', ref_audio=ref, ref_text=words, max_new_tokens=600)
    sf.write(f'{out}/{i + 1:02d}.wav', w[0], r); print(i + 1, round(len(w[0]) / r, 1), 's, made in', round(time.time() - t0), flush=True)
