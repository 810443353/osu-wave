"""Verify the four CI packages and expose their contents to an offline scanner."""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
import zipfile


def digest(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def check_sources(folder, root):
    candidates = list(folder.rglob('app/src/main.cjs'))
    if len(candidates) != 1:
        raise ValueError(f'Cannot identify packed app in {folder}')
    src = candidates[0].parent
    package = json.loads((src.parent / 'package.json').read_text(encoding='utf-8'))
    manifest = json.loads((root / 'package.json').read_text(encoding='utf-8'))
    for key in ('version', 'preview', 'name', 'main'):
        if package.get(key) != manifest.get(key):
            raise ValueError(f'Incorrect {key} in {folder}')
    count = 0
    for f in src.rglob('*'):
        if f.is_symlink():
            raise ValueError(f'Unexpected source link {f}')
        if not f.is_file():
            continue
        def content(p):
            data = p.read_bytes()
            return data.replace(b'\r\n', b'\n') if p.suffix in ('.js', '.cjs', '.css', '.html', '.json', '.svg') else data
        if content(f) != content(root / 'src' / f.relative_to(src)):
            raise ValueError(f'Source mismatch in {f}')
        count += 1
    print(folder.name, count, 'source files matched')


def inspect(root):
    packages = root / 'packages'
    names = ['osu-wave.exe', 'osu-wave-linux-x64.AppImage', 'osu-wave-macos-arm64.dmg', 'osu-wave-macos-x64.dmg']
    for name in names:
        file = packages / name
        sha = digest(file)
        if (packages / (name + '.sha256')).read_text().strip() != sha + '  ' + name:
            raise ValueError(f'Digest mismatch for {name}')
        print(sha, name)
        out = root / ('unpacked-' + name)
        out.mkdir()
        if name.endswith('.exe'):
            # ZipFile accounts for the PE prefix of the embedded resource.
            with zipfile.ZipFile(file) as archive:
                if sum(f.file_size for f in archive.infolist()) > 2**31:
                    raise ValueError('Unexpected archive size')
                archive.extractall(out)
        elif name.endswith('.AppImage'):
            with file.open('rb') as f:
                # The original runtime is verified before packaging. The tool
                # writes e.g. the app digest into its reserved ELF sections.
                runtime = f.read(944632)
                if runtime[:4] != b'\x7fELF' or runtime[8:11] != b'AI\x02' or f.read(4) != b'hsqs':
                    raise ValueError('Unexpected AppImage runtime')
            subprocess.run(['unsquashfs', '-no-progress', '-d', out, '-offset', str(len(runtime)), file], check=True)
        else:
            tool = shutil.which('7zz') or shutil.which('7z')
            subprocess.run([tool, 'x', '-y', '-o' + str(out), file], check=True)
        check_sources(out, root)


if __name__ == '__main__':
    inspect(Path(sys.argv[1]))
