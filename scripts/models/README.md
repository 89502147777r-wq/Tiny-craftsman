# Подготовка моделей Sketchfab (2026-12-18)
Скачать (секрет среды для api.sketchfab.com подставит токен): `curl -H "Authorization: Token placeholder" https://api.sketchfab.com/v3/models/<uid>/download` → `.glb.url`.
Инструменты (в scratchpad, не в репозитории): `npm i @gltf-transform/core@4 @gltf-transform/extensions@4 @gltf-transform/functions@4 meshoptimizer sharp`,
скрипты скопировать туда же (они ищут пакеты рядом).
- `node inspect.mjs <*.glb>` — размер, треугольники, текстуры (масштаб модели бывает любым: трубы 48 м, ключ 10 м).
- `node prep.mjs <in> <out> <масштаб> <px текстур> <join 0|1> [center 1|0]` — реальный размер, на землю, webp, meshopt.
- `node shot.mjs <папка> <имя>…` — кадр каждой модели из `assets/models/razrez/pipes/` в нашем three с HDRI (проверка глазами).
