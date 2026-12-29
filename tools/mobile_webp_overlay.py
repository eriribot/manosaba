"""Shared release checks and resource server adaptations for both mobile ZIPs."""

import re

_TEST_DIRS = {"test", "tests", "__tests__", "spec", "specs", "verify", "verification",
              "fixtures", "__fixtures__", "__pycache__", ".pytest_cache", "examples", "samples",
              "debug", "backups", "backup", "logs", "cache", ".git", "node_modules"}
_TEST_FILE = re.compile(r"^(?:test|spec)[_.-]|[_.-](?:test|spec)\.[^.]+$")
_PRIVATE_FILE = re.compile(r"^(?:debug_|\.env(?:\.|$)|secrets?\.|config\.ya?ml$)|\.(?:bak|tmp|log|sqlite3?|db|jsonl|pyc|pem|key)$")
_WORKSHOP_ONLY = {"trial-demo.js", "manosaba-trial-workbench.js", "manosaba-trial-workbench.css",
                  "player-sample.webp", "manosaba-ai-rehearsal.js"}


def is_test_member(name: str) -> bool:
    parts = name.replace("\\", "/").casefold().split("/")
    return bool(_TEST_DIRS.intersection(parts) or _TEST_FILE.search(parts[-1]) or
                _PRIVATE_FILE.search(parts[-1]) or parts[-1] in _WORKSHOP_ONLY or
                "/".join(parts) in {"preview/assets/relationship-map/webp/素材索引.csv",
                                    "preview/assets/relationship-map/webp/manifest.json"})


def check_release_members(names):
    for name in names:
        if is_test_member(name):
            raise ValueError(f"Test file in player package: {name}")


_SERVER_PATCHES = {
    "preview/serve.mjs": (
        (
            b"import {realpath, stat} from 'node:fs/promises';",
            b"import {stat} from 'node:fs/promises';\n"
            b"import {resolveMobileAsset} from './mobile-webp-runtime.mjs';",
        ),
        (
            b"'.png':'image/png', '.jpg':'image/jpeg', '.webp':'image/webp'",
            b"'.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.webp':'image/webp'",
        ),
        (
            b"  const file = await realpath(path.join(root, url));",
            b"  const stagePrefix = '/resource/stage/';\n"
            b"  const assetUrl = url.startsWith(stagePrefix) ? '/preview/' + url.slice(stagePrefix.length) : url;\n"
            b"  const file = await resolveMobileAsset(path.join(root, assetUrl));",
        ),
    ),
    "resource/rolecard/tavern-server/index.mjs": (
        (
            b"import {createVoiceServer,voiceRuntimeVersion} from '../../../preview/voice-server.mjs';",
            b"import {createVoiceServer,voiceRuntimeVersion} from '../../../preview/voice-server.mjs';\n"
            b"import {resolveMobileAsset} from '../../../preview/mobile-webp-runtime.mjs';",
        ),
        (
            b"async function resourceFile(root, folder, file, resolveImage = realpath) {",
            b"async function resourceFile(root, folder, file, resolveImage = resolveMobileAsset) {",
        ),
    ),
}


def package_runtime(relative_path: str, payload: bytes) -> bytes:
    """Apply exact-match patches so an upstream server change can't silently omit WebP support."""
    patches = _SERVER_PATCHES.get(relative_path, ())
    newline = b"\r\n" if b"\r\n" in payload else b"\n"
    for original, replacement in patches:
        if payload.count(original) != 1:
            raise ValueError(f"Unexpected runtime source in {relative_path}: {original.decode()}")
        payload = payload.replace(original, replacement.replace(b"\n", newline), 1)
    return payload
