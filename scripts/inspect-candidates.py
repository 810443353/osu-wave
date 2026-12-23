"""Verify the four CI packages and expose their contents to an offline scanner."""
import hashlib
import io
import json
import mmap
from pathlib import Path
import shutil
import struct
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
            return data.replace(b'\r\n', b'\n') if p.suffix in ('.js', '.cjs', '.css', '.html', '.json', '.svg', '.pem') else data
        if content(f) != content(root / 'src' / f.relative_to(src)):
            raise ValueError(f'Source mismatch in {f}')
        count += 1
    print(folder.name, count, 'source files matched')


def embedded_zip(file):
    # This .NET launcher stores payload.zip as an embedded resource, followed
    # by native resources. The ZIP footer may not be in the EXE's last 64 KiB.
    with file.open('rb') as f, mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ) as data:
        end = data.rfind(b'PK\x05\x06')
        if end < 0 or end + 22 > len(data):
            raise ValueError('Missing ZIP footer')
        size, offset, comment = struct.unpack_from('<IIH', data, end + 12)
        start = end - size - offset
        if start < 0 or comment or data[start:start+4] != b'PK\x03\x04':
            raise ValueError('Invalid embedded payload')
        return io.BytesIO(data[start:end+22])


def check_windows_zip(packages, exe, sha):
    wrapper = packages / 'osu-wave-windows-x64.zip'
    if (packages / (wrapper.name + '.sha256')).read_text().strip() != digest(wrapper) + '  ' + wrapper.name:
        raise ValueError('Windows ZIP digest mismatch')
    with zipfile.ZipFile(wrapper) as archive:
        entries = archive.infolist()
        if len(entries) != 1 or entries[0].file_size != exe.stat().st_size:
            raise ValueError('Expected just the portable EXE')
        name = entries[0].filename
        if not name.startswith('osu!wave V') or not name.endswith('.exe') or '/' in name or '\\' in name:
            raise ValueError('Incorrect Windows filename')
        with archive.open(entries[0]) as stream:
            if hashlib.file_digest(stream, 'sha256').hexdigest() != sha:
                raise ValueError('Windows downloads differ')
        print(name, 'matches', exe.name)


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
            check_windows_zip(packages, file, sha)
            with embedded_zip(file) as payload, zipfile.ZipFile(payload) as archive:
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
