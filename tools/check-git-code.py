"""Audit exactly the staged tree. Never print matching strings or credential values."""
import io
from pathlib import Path
import re
import subprocess
import sys
import tarfile

ROOT = Path(__file__).resolve().parents[1]
SUSPICIOUS = re.compile(
    r"-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----|(?:gh[pousr]_|github_pat_|sk-(?:proj-|ant-)?)"
    r"[a-zA-Z0-9_-]{24,}|AIza[a-zA-Z0-9_-]{30,}|AKIA[A-Z0-9]{16}|Bearer [a-zA-Z0-9._-]{28,}|"
    r"https?://[^/\s@]+:[^/\s@]+@|[A-Z]:[\\/](?:Users|SillyTavern|devtools|魔裁百破)[\\/]|"
    r"(?<![\w.-])/(?:home|Users)/[\w.-]+/|data:(?:image|video|audio)/[a-z0-9.+-]+;base64,[a-z0-9+/]{400,}|"
    r"\b(?:password|token|api_?key|secret)\b['\"]?\s*[:=]\s*['\"][^'\"\n]{22,}['\"]", re.I)
ALLOWED_JSON = {"resource/rolecard/tavern-extension/manifest.json", "preview/voice-runtime/fsb5/package.json",
                "service-assets.json"}
ALLOWED_SPECIAL = {".gitignore", ".gitattributes", "README.rst", "INSTALL.md", "preview/voice-runtime/fsb5/LICENSE"}


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT)


def load_tree(ref):
    tree = git("write-tree").decode().strip() if ref == "index" else git(
        "rev-parse", "--verify", "--end-of-options", ref + "^{tree}").decode().strip()
    if not re.fullmatch("[0-9a-f]{40,64}", tree):
        raise ValueError("Invalid tree")
    files = {}
    with tarfile.open(fileobj=io.BytesIO(git("archive", "--format=tar", tree)), mode="r:") as archive:
        for item in archive:
            if item.isdir():
                continue
            if not item.isfile() or item.size > 768*1024:
                raise ValueError("Binary, oversized or linked member " + item.name)
            files[item.name] = archive.extractfile(item).read()
    tracked = set(git("ls-tree", "-rz", "--name-only", tree).decode().split("\0")) - {""}
    if tracked != set(files):
        raise ValueError("Git links or export exclusions found")
    return tree, files


def check(ref):
    tree, files = load_tree(ref)
    rules = files[".gitignore"].decode().splitlines()
    if next(row for row in rules if row and not row.startswith("#")) != "*":
        raise ValueError("The default rule must deny unlisted files")
    allow = {row[2:] for row in rules if row.startswith("!/") and not row.endswith("/")}
    if set(files) != allow:
        raise ValueError("Unreviewed or unstaged source paths " + str(sorted(set(files) ^ allow)))
    for name, buf in files.items():
        if name not in ALLOWED_SPECIAL | ALLOWED_JSON and not re.fullmatch(
                r"(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+(?:\.test)?\.(?:js|mjs|cjs|css|html|py|sh)", name):
            raise ValueError("Unexpected source type " + name)
        if name.split('/')[0] not in {"tools", "preview", "resource"} and "/" in name:
            raise ValueError("Not a source folder " + name)
        text = buf.decode("utf-8-sig")
        if "\0" in text:
            raise ValueError("Binary content " + name)
        for hit in SUSPICIOUS.finditer(text):
            # In the two character tables "secret" is a Chinese narrative field.
            # Inspect all other matches, including ASCII credentials in those files.
            if (name in {"preview/js/manosaba-bond-scenes.js", "preview/js/manosaba-prison-core.js"}
                    and re.fullmatch(r"""secret["']?\s*:\s*["'][^\x00-\x7F]+["']""",hit[0])):
                continue
            raise ValueError("Review possible local path or sensitive content at " + name + ":" +
                             str(text.count("\n",0,hit.start())+1))
    print("Source tree", tree, "files", len(files), "bytes", sum(map(len,files.values())))
    return files


if __name__ == "__main__":
    check(sys.argv[1] if len(sys.argv) > 1 else "index")
