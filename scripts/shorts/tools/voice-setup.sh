# voice-setup.sh <dir>: the voice programs (Qwen3-TTS + chatterbox), free and local; run in the background
set -x
mkdir -p "$1" && cd "$1" || exit 1
uv venv -q -p 3.12 q && VIRTUAL_ENV=$PWD/q uv pip install -q torch torchaudio --index-url https://download.pytorch.org/whl/cpu || exit 1
VIRTUAL_ENV=$PWD/q uv pip install -q qwen-tts soundfile faster-whisper || exit 1
uv venv -q -p 3.11 c && VIRTUAL_ENV=$PWD/c uv pip install -q torch==2.6.0 torchaudio==2.6.0 --index-url https://download.pytorch.org/whl/cpu
VIRTUAL_ENV=$PWD/c uv pip install -q "setuptools<80" chatterbox-tts
q/bin/python - <<'P'
from huggingface_hub import snapshot_download
print(snapshot_download('Qwen/Qwen3-TTS-12Hz-0.6B-CustomVoice',local_dir='qm'))
P
q/bin/python - <<'P'
from huggingface_hub import hf_hub_download
print(hf_hub_download('ResembleAI/chatterbox','s3gen.safetensors',local_dir='cb'))
P
# Hugging Face often answers 429 in the middle: what is missing comes from its other door or from ModelScope
get(){ [ -s "$1/$3" ] && return; mkdir -p "$(dirname "$1/$3")"; for u in "https://huggingface.co/$2/resolve/main/$3" "https://modelscope.cn/models/$2/resolve/master/$3"; do for k in 1 2; do curl -fsSL --retry 2 -o "$1/$3.part" "$u" && mv "$1/$3.part" "$1/$3" && return; sleep 3; done; done; echo "MISSING $1/$3"; exit 1; }
for f in config.json generation_config.json merges.txt vocab.json tokenizer_config.json preprocessor_config.json model.safetensors speech_tokenizer/config.json speech_tokenizer/preprocessor_config.json speech_tokenizer/model.safetensors; do get qm Qwen/Qwen3-TTS-12Hz-0.6B-CustomVoice $f; done
get cb ResembleAI/chatterbox s3gen.safetensors
du -sh q c qm cb; echo SETUP DONE
