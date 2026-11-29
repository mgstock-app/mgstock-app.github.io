#!/usr/bin/env python3
"""Collect signed Android-native Node LTS and libraries at BUILD time.

No package manager, Termux installation, executable download or setup runs
on the customer's phone. A pinned official Termux keyring verifies the
repository signature, signed index and every package checksum. The build
manifest records exact package versions and hashes for reproducibility.
"""
import gzip
import hashlib
import json
import lzma
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.request

REPO = "https://packages-cf.termux.dev/apt/termux-main/"
KEY_REV = "22c225726ce6f8387a9d81837a3f896527b3b67b"
KEYS = ["agnostic-apollo", "grimler", "kcubeterm", "landfillbaby", "mradityaalok", "2096779623", "thunder-coding", "termux-autobuilds"]
ARCHES = {"arm64-v8a": "aarch64", "x86_64": "x86_64"}

def download(url, dst):
    subprocess.run(["curl", "--fail", "--silent", "--show-error", "--location", "--retry", "2", "--max-time", "180", url, "-o", str(dst)], check=True)

def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def verified(url, dst, sha, size):
    download(url, dst)
    if dst.stat().st_size != int(size) or digest(dst) != sha:
        raise RuntimeError("Signed repository digest mismatch: " + dst.name)

def fields(text):
    out = {}
    prev = None
    for line in text.splitlines():
        if line.startswith((" ", "\t")) and prev:
            out[prev] += "\n" + line.strip()
        elif ":" in line:
            prev, val = line.split(":", 1)
            out[prev] = val.strip()
    return out

def run(*args):
    return subprocess.check_output(args, text=True).strip()

def collect(abi, output, manifests):
    arch = ARCHES[abi]
    output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="wai-node-") as work:
        work = Path(work)
        ring = work / "keyring"
        ring.mkdir()
        # Fetch only keys in the official keyring at the reviewed immutable Git revision.
        keyargs = []
        for key in KEYS:
            dest = ring / (key + ".gpg")
            download(f"https://raw.githubusercontent.com/termux/termux-packages/{KEY_REV}/packages/termux-keyring/{key}.gpg", dest)
            keyargs += ["--keyring", str(dest)]
        release = work / "InRelease"
        download(REPO + "dists/stable/InRelease", release)
        release_text = work / "Release"
        subprocess.run(["gpgv", *keyargs, "--output", str(release_text), str(release)], check=True)
        hashes = {}
        for line in fields(release_text.read_text())["SHA256"].splitlines():
            cols = line.split()
            if len(cols) == 3:
                hashes[cols[2]] = cols[:2]
        indexes = [f"main/binary-{arch}/Packages.xz", f"main/binary-{arch}/Packages.gz", f"main/binary-{arch}/Packages"]
        index = next((n for n in indexes if n in hashes), None)
        if not index:
            raise RuntimeError("Signed binary index missing")
        index_file = work / "Packages.compressed"
        verified(REPO + "dists/stable/" + index, index_file, *hashes[index])
        raw = index_file.read_bytes()
        raw = lzma.decompress(raw) if index.endswith(".xz") else gzip.decompress(raw) if index.endswith(".gz") else raw
        packages = {}
        for paragraph in raw.decode().split("\n\n"):
            info = fields(paragraph)
            if info.get("Package") and info.get("Architecture") in {arch, "all"}:
                # The signed index may retain multiple versions. Use Debian's
                # version ordering rather than index order or lexicographic sort.
                name = info["Package"]
                previous = packages.get(name)
                if previous:
                    if info["Version"] == previous["Version"]:
                        if info["SHA256"] != previous["SHA256"]:
                            raise RuntimeError("Conflicting signed records for " + name)
                        continue
                    newer = subprocess.run(
                        ["dpkg", "--compare-versions", info["Version"], "gt", previous["Version"]],
                        check=False,
                    )
                    if newer.returncode == 1:
                        continue
                    if newer.returncode != 0:
                        raise RuntimeError("Invalid package version for " + name)
                packages[name] = info
        # Resolve the exact current signed dependency set, not recommendations or scripts.
        selected = {}
        pending = ["nodejs-lts", "ca-certificates"]
        while pending:
            name = pending.pop()
            if name in selected:
                continue
            if name not in packages:
                raise RuntimeError("Required signed package absent: " + name)
            pkg = packages[name]
            selected[name] = pkg
            for clause in (pkg.get("Depends", "") + "," + pkg.get("Pre-Depends", "")).split(","):
                opts = [re.match(r"^\s*([a-z0-9][a-z0-9+.-]*)", opt) for opt in clause.split("|")]
                names = [m.group(1) for m in opts if m]
                if not names:
                    continue
                dep = next((n for n in names if n in packages), None)
                if not dep:
                    raise RuntimeError("Unresolved dependency: " + clause)
                pending.append(dep)
        if not selected["nodejs-lts"]["Version"].startswith("24."):
            raise RuntimeError("Runtime version must remain maintained Node 24 LTS; review upgrade")
        extracted = work / "extracted"
        extracted.mkdir()
        manifest = {"abi": abi, "keyring_revision": KEY_REV, "signed_index_sha256": digest(index_file), "packages": []}
        for name, pkg in selected.items():
            path = pkg["Filename"]
            if not path.startswith("pool/") or ".." in Path(path).parts:
                raise RuntimeError("Invalid archive path")
            deb = work / (name + ".deb")
            verified(REPO + path, deb, pkg["SHA256"], pkg["Size"])
            subprocess.run(["dpkg-deb", "-x", str(deb), str(extracted)], check=True)
            manifest["packages"].append({"name": name, "version": pkg["Version"], "sha256": pkg["SHA256"], "url": REPO + path})
        prefix = extracted / "data/data/com.termux/files/usr"
        if not (prefix / "bin/node").is_file():
            raise RuntimeError("Signed runtime executable missing")
        # Android only extracts lib<name>.so entries into the immutable nativeLibraryDir.
        # Normalize versioned SONAMEs and DT_NEEDED, keeping only the ELF binaries.
        mapping = {}
        files = {}
        for path in sorted((prefix / "lib").glob("lib*.so*")):
            if path.is_symlink() or not path.is_file():
                continue
            with path.open("rb") as f:
                if f.read(4) != b"\x7fELF":
                    continue
            name = re.match(r"^(lib[^/]+?\.so)(?:\..+)?$", path.name)
            if not name:
                continue
            normal = name.group(1)
            if normal in files:
                raise RuntimeError("Multiple versions of " + normal)
            files[normal] = path
            mapping[path.name] = normal
            soname = run("patchelf", "--print-soname", str(path))
            if soname:
                mapping[soname] = normal
            mapping[normal] = normal
        files["libnode_exec.so"] = prefix / "bin/node"
        for name, source in files.items():
            dest = output / name
            shutil.copyfile(source, dest)
            dest.chmod(0o755)
            if name != "libnode_exec.so":
                subprocess.run(["patchelf", "--page-size", "16384", "--set-soname", name, str(dest)], check=True)
            for needed in run("patchelf", "--print-needed", str(dest)).splitlines():
                replacement = mapping.get(needed)
                if replacement and replacement != needed:
                    subprocess.run(["patchelf", "--page-size", "16384", "--replace-needed", needed, replacement, str(dest)], check=True)
            # Absolute Termux prefix is not used by our app; resolution only from
            # APK native library directory and Android's public system libraries.
            subprocess.run(["patchelf", "--page-size", "16384", "--remove-rpath", str(dest)], check=True)
        system = {"libc.so", "libm.so", "libdl.so", "liblog.so", "libandroid.so", "libz.so", "libatomic.so", "libgcc.so"}
        for name in files:
            needed = set(run("patchelf", "--print-needed", str(output / name)).splitlines())
            missing = needed - set(files) - system
            if missing:
                raise RuntimeError(f"APK runtime missing {name}: {missing}")
        # PEM from the signed package, bundled for Android TLS; no runtime downloads.
        ca = next((p for p in [prefix/"etc/tls/cert.pem", prefix/"etc/tls/certs/ca-certificates.crt", prefix/"etc/ssl/certs/ca-certificates.crt"] if p.is_file()), None)
        if not ca:
            # Look for actual packaged PEM data, never a host system cert or unverified download.
            ca = next((p for p in prefix.rglob("*") if p.is_file() and not p.is_symlink() and p.name in {"cert.pem", "ca-certificates.crt"}), None)
        if not ca or b"BEGIN CERTIFICATE" not in ca.read_bytes():
            raise RuntimeError("Signed CA bundle absent")
        shutil.copyfile(ca, manifests / "ca-certificates.pem")
        # Include any bundled copyright/license notices.
        license_dir = manifests / ("licenses-" + abi)
        license_dir.mkdir()
        for name in selected:
            pkg_doc = prefix / "share/doc" / name
            if pkg_doc.is_dir():
                for license_file in pkg_doc.iterdir():
                    if license_file.is_file() and not license_file.is_symlink() and any(v in license_file.name.lower() for v in ("license", "copyright", "copying")):
                        shutil.copyfile(license_file, license_dir / (name + "-" + license_file.name))
        (manifests / ("runtime-" + abi + ".json")).write_text(json.dumps(manifest, indent=2))
        print(f"Runtime verified: {abi}, {selected['nodejs-lts']['Version']}, {len(files)} native binaries")

if __name__ == "__main__":
    if len(sys.argv) != 4 or sys.argv[1] not in ARCHES:
        sys.exit("usage: android-runtime.py <arm64-v8a|x86_64> <native-dir> <manifest-dir>")
    m = Path(sys.argv[3]).resolve()
    m.mkdir(parents=True, exist_ok=True)
    collect(sys.argv[1], Path(sys.argv[2]).resolve(), m)
