#!/usr/bin/env python3
"""Extract frame photographs from the source deposit without downloading the 1.58 GB archive.

Reads the zip central directory over HTTP, then fetches only the bytes of the members
asked for. Same pixels as the archive; no re-encoding.

    python3 fetch_images.py 1032 1389 1472        # specific frames
    python3 fetch_images.py --all                 # every published frame

Writes images/<frame_id>.jpg.
"""
import argparse, os, re, struct, subprocess, sys, zlib

URL = "https://zenodo.org/records/14827784/files/Dataset.zip?download=1"
UA = "Mozilla/5.0 (compatible; research)"
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "images")


def fetch(a, b):
    r = subprocess.run(["curl", "-sS", "-L", "--max-time", "120", "-A", UA,
                        "-r", "%d-%d" % (a, b), URL], capture_output=True)
    return r.stdout


def central_directory():
    tail = fetch(-4000000, -1)
    out = {}
    for m in re.finditer(rb"PK\x01\x02", tail):
        p = m.start()
        if p + 46 > len(tail):
            break
        method = struct.unpack("<H", tail[p + 10:p + 12])[0]
        csize = struct.unpack("<I", tail[p + 20:p + 24])[0]
        n = struct.unpack("<H", tail[p + 28:p + 30])[0]
        off = struct.unpack("<I", tail[p + 42:p + 46])[0]
        out[tail[p + 46:p + 46 + n].decode("utf-8", "replace")] = (method, csize, off)
    return out


def extract(cd, name, dest):
    method, csize, off = cd[name]
    hdr = fetch(off, off + 29)
    if hdr[:4] != b"PK\x03\x04":
        raise RuntimeError("bad local header for " + name)
    nlen = struct.unpack("<H", hdr[26:28])[0]
    elen = struct.unpack("<H", hdr[28:30])[0]
    start = off + 30 + nlen + elen
    blob = fetch(start, start + csize - 1)
    raw = zlib.decompress(blob, -15) if method == 8 else blob
    open(dest, "wb").write(raw)
    return len(raw)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("frames", nargs="*")
    ap.add_argument("--all", action="store_true")
    a = ap.parse_args()
    os.makedirs(OUT, exist_ok=True)
    cd = central_directory()
    members = {re.search(r'anonymous[_\-]\d{3}[_\-]\d{3}[_\-](\d+)[_\-]01_', n.split("/")[-1]).group(1): n
               for n in cd
               if "/retractors/Frontal/" in n and n.endswith(".jpg")
               and re.search(r'anonymous[_\-]\d{3}[_\-]\d{3}[_\-](\d+)[_\-]01_', n.split("/")[-1])}
    want = list(members) if a.all else a.frames
    done = 0
    for f in want:
        if f not in members:
            print("  %s: not in the deposit's retractors/Frontal folder" % f)
            continue
        n = extract(cd, members[f], os.path.join(OUT, f + ".jpg"))
        print("  %s -> %d bytes" % (f, n))
        done += 1
    print("extracted %d of %d" % (done, len(want)))


if __name__ == "__main__":
    main()
