"""Paths for the workspace-local copy of the Steam installation."""
from pathlib import Path

WORKSPACE = Path(__file__).resolve().parents[1]
GAME = WORKSPACE / "manosaba_game"
BUNDLE_DIR = Path("manosaba_Data/StreamingAssets/aa/StandaloneWindows64")
BUNDLES = GAME / BUNDLE_DIR
