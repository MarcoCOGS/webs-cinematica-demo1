import io
import json
import struct
from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parent.parent
base = root / 'public/media/blackline/2f62de9ec9'
index = json.loads((root / 'src/cinematic/sequence-index.json').read_text())
counts = {'high': 0, 'preview': 0, 'still': 0}
errors = []

def decode(data, label, kind):
    try:
        with Image.open(io.BytesIO(data)) as image:
            image.load()
            if image.format != 'WEBP' or image.width < 1 or image.height < 1:
                raise ValueError('Invalid image format or dimensions')
        counts[kind] += 1
        if sum(counts.values()) % 500 == 0:
            print(json.dumps(counts), flush=True)
    except Exception as error:
        errors.append(f'{label}: {error}')

for name, pack in index['pk'].items():
    for part, file in enumerate(pack['f']):
        data = (base / file).read_bytes()
        offset = 0
        end = pack['s'][part + 1] if part + 1 < len(pack['s']) else len(pack['l'])
        for frame in range(pack['s'][part], end):
            length = int(pack['l'][frame])
            decode(data[offset:offset + length], f'{file}:{frame}', 'high')
            offset += length

for file in sorted((base / 'b').glob('l*.bin')):
    data = file.read_bytes()
    count = struct.unpack_from('<I', data)[0]
    offset = 4 + count * 8
    for i in range(count):
        frame, length = struct.unpack_from('<II', data, 4 + i * 8)
        decode(data[offset:offset + length], f'{file.name}:{frame}', 'preview')
        offset += length

for file in sorted(base.rglob('*.webp')):
    decode(file.read_bytes(), str(file.relative_to(base)), 'still')

result = {'decoder': 'Pillow/libwebp', 'counts': counts, 'errors': errors}
(root / 'docs/referencia/blackline/asset-decode-report.json').write_text(json.dumps(result, indent=2) + '\n')
print(json.dumps(result), flush=True)
raise SystemExit(bool(errors))
