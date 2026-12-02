#!/usr/bin/env python3
"""Rebuild a ProxyTune .ipk with the split-tunnel patch applied.

The .ipk is an ar(1) archive containing:
    debian-binary, control.tar.gz, data.tar.gz
We keep debian-binary and control.tar.gz byte-for-byte, rebuild data.tar.gz
from the patched source tree, and re-assemble the ar file.

The upstream 2.4.0 IPK is not committed. It is downloaded from the official
ProxyTune release on first build and verified against a pinned SHA-256.
"""
import os, sys, io, tarfile, gzip, re, json, hashlib, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
PROJ = os.path.dirname(HERE)
SRC_DIR = os.path.join(PROJ, "src")
ORIG_IPK = os.path.join(PROJ, "vendor", "com.proxytune_2.4.0_all.ipk")
BASE_IPK_URL = "https://github.com/sobolevcode/ProxyTune/releases/download/v2.4.0/com.proxytune_2.4.0_all.ipk"
BASE_IPK_SHA256 = "b64a71479cb6b70343701ec16093d7f4475a757a7c37c7de6a8b747f33ab5391"
OUT_IPK = os.path.join(PROJ, "artifacts", "com.proxytune_3.0.12_all.ipk")
DONATION_FILE = os.path.join(PROJ, "donation.local.json")
SUPPORT_QR = os.path.join(SRC_DIR, "com.proxytune", "support-qr.png")

PATCHED_SERVICE = os.path.join(HERE, "src", "proxy_service.js")
PATCHED_PHONE = os.path.join(SRC_DIR, "com.proxytune.service", "phone.html")
PATCHED_PHONE_CSS = os.path.join(SRC_DIR, "com.proxytune.service", "css", "phone.css")
PATCHED_PHONE_DONATION = os.path.join(SRC_DIR, "com.proxytune.service", "donation.js")
PATCHED_PHONE_FEEDBACK = os.path.join(SRC_DIR, "com.proxytune.service", "feedback.js")
PATCHED_PHONE_QR = os.path.join(SRC_DIR, "com.proxytune.service", "qrcode.min.js")
PATCHED_HTML = os.path.join(SRC_DIR, "com.proxytune", "index.html")
PATCHED_APP_JS = os.path.join(SRC_DIR, "com.proxytune", "js", "app.js")
PATCHED_CSS = os.path.join(SRC_DIR, "com.proxytune", "css", "index.css")
PATCHED_DONATION = os.path.join(SRC_DIR, "com.proxytune", "js", "donation.js")
PATCHED_FEEDBACK = os.path.join(SRC_DIR, "com.proxytune", "js", "feedback.js")
PATCHED_UNIFIED = os.path.join(SRC_DIR, "com.proxytune", "js", "unified.js")
PATCHED_LOGO = os.path.join(SRC_DIR, "com.proxytune", "logo.svg")
PATCHED_ICON = os.path.join(SRC_DIR, "com.proxytune", "icon-v6.png")
PATCHED_APPINFO = os.path.join(SRC_DIR, "com.proxytune", "appinfo.json")
PATCHED_PACKAGE = os.path.join(SRC_DIR, "com.proxytune.service", "package.json")

def parse_ar(data):
    assert data[:8] == b'!<arch>\n', data[:8]
    i = 8
    members = {}
    while i < len(data):
        hdr = data[i:i+60]
        if len(hdr) < 60:
            break
        name = hdr[0:16].decode().strip()
        size = int(hdr[48:58].decode().strip())
        body = data[i+60:i+60+size]
        members[name] = {"size": size, "body": body}
        i += 60 + size + (1 if size % 2 else 0)
    return members

def make_ar(members_ordered):
    out = b'!<arch>\n'
    for name, info in members_ordered:
        body = info["body"]
        name_part = name.encode().ljust(16)
        hdr = (name_part +
               b'0'.ljust(12) +
               b'0'.ljust(6) +
               b'0'.ljust(6) +
               b'100644'.ljust(8) +
               str(len(body)).encode().ljust(10) +
               b'`\n')
        out += hdr + body
        if len(body) % 2:
            out += b'\n'
    return out

def load_donation_card():
    if not os.path.exists(DONATION_FILE):
        return ""
    with open(DONATION_FILE, "r", encoding="utf-8") as f:
        data = json.load(f)
    digits = re.sub(r"\D", "", str(data.get("card", "")))
    if len(digits) != 16:
        raise SystemExit("donation.local.json: card must contain 16 digits")
    return " ".join(digits[i:i + 4] for i in range(0, 16, 4))


def donation_qr_png(card):
    if not card:
        return None
    import qrcode
    from qrcode.constants import ERROR_CORRECT_M
    image = qrcode.make(card, error_correction=ERROR_CORRECT_M, box_size=8, border=4)
    buf = io.BytesIO()
    image.save(buf, format="PNG")
    return buf.getvalue()


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def ensure_base_ipk():
    if os.path.exists(ORIG_IPK):
        actual = sha256_file(ORIG_IPK)
        if actual != BASE_IPK_SHA256:
            raise SystemExit(
                "vendor base IPK checksum mismatch:\n  expected "
                + BASE_IPK_SHA256
                + "\n  actual   "
                + actual
            )
        return
    os.makedirs(os.path.dirname(ORIG_IPK), exist_ok=True)
    part = ORIG_IPK + ".part"
    print("downloading upstream ProxyTune 2.4.0 base IPK...")
    try:
        urllib.request.urlretrieve(BASE_IPK_URL, part)
    except Exception as exc:
        try:
            os.remove(part)
        except OSError:
            pass
        raise SystemExit("failed to download base IPK: " + str(exc))
    actual = sha256_file(part)
    if actual != BASE_IPK_SHA256:
        os.remove(part)
        raise SystemExit(
            "downloaded base IPK checksum mismatch:\n  expected "
            + BASE_IPK_SHA256
            + "\n  actual   "
            + actual
        )
    os.replace(part, ORIG_IPK)
    print("base IPK verified:", actual)


def main():
    ensure_base_ipk()
    donation_card = load_donation_card()
    if os.path.exists(SUPPORT_QR):
        with open(SUPPORT_QR, "rb") as f:
            donation_qr = f.read()
    else:
        donation_qr = donation_qr_png(donation_card)
    print("donation:", "configured" if donation_card else "not configured", "qr:", "provided" if os.path.exists(SUPPORT_QR) else "generated")
    os.makedirs(os.path.dirname(OUT_IPK), exist_ok=True)

    orig = open(ORIG_IPK, "rb").read()
    members = parse_ar(orig)
    print("ar members:", list(members.keys()))

    binary = members["debian-binary"]["body"]
    control_gz = members["control.tar.gz"]["body"]
    data_gz = members["data.tar.gz"]["body"]

    with tarfile.open(fileobj=io.BytesIO(control_gz), mode="r:gz") as tf:
        control = tf.extractfile("control").read().replace(b"Version: 2.4.0", b"Version: 3.0.12")

    # remember original file modes (exec bits on bin/ etc.)
    orig_modes = {}
    with tarfile.open(fileobj=io.BytesIO(data_gz), mode="r:gz") as tf:
        for ti in tf.getmembers():
            orig_modes[ti.name] = ti.mode

    # 1) extract original data.tar.gz to a staging root
    stage = os.path.join(HERE, "stage")
    if os.path.exists(stage):
        import shutil; shutil.rmtree(stage)
    os.makedirs(stage)
    with tarfile.open(fileobj=io.BytesIO(data_gz), mode="r:gz") as tf:
        tf.extractall(stage)
    print("data.tar.gz entries:", len(tarfile.open(fileobj=io.BytesIO(data_gz), mode="r:gz").getnames()))

    # 2) overlay patched files
    def overlay(src, rel, transform=None):
        dst = os.path.join(stage, rel)
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        with open(src, "rb") as f:
            blob = f.read()
        if transform:
            blob = transform(blob)
        with open(dst, "wb") as f:
            f.write(blob)
        print("overlay ->", rel, len(blob))

    overlay(PATCHED_SERVICE, "usr/palm/services/com.proxytune.service/proxy_service.js")
    overlay(PATCHED_PHONE, "usr/palm/services/com.proxytune.service/phone.html", lambda b: b.replace(b"__DONATION_CARD__", donation_card.encode()))
    overlay(PATCHED_PHONE_CSS, "usr/palm/services/com.proxytune.service/css/phone.css")
    overlay(PATCHED_PHONE_DONATION, "usr/palm/services/com.proxytune.service/donation.js")
    overlay(PATCHED_PHONE_FEEDBACK, "usr/palm/services/com.proxytune.service/feedback.js")
    overlay(PATCHED_PHONE_QR, "usr/palm/services/com.proxytune.service/qrcode.min.js")
    overlay(PATCHED_HTML, "usr/palm/applications/com.proxytune/index.html", lambda b: b.replace(b"__DONATION_CARD__", donation_card.encode()))
    overlay(PATCHED_APP_JS, "usr/palm/applications/com.proxytune/js/app.js")
    overlay(PATCHED_CSS, "usr/palm/applications/com.proxytune/css/index.css")
    overlay(PATCHED_DONATION, "usr/palm/applications/com.proxytune/js/donation.js")
    overlay(PATCHED_FEEDBACK, "usr/palm/applications/com.proxytune/js/feedback.js")
    overlay(PATCHED_UNIFIED, "usr/palm/applications/com.proxytune/js/unified.js")
    overlay(PATCHED_LOGO, "usr/palm/applications/com.proxytune/logo.svg")
    overlay(PATCHED_ICON, "usr/palm/applications/com.proxytune/icon-v6.png")
    overlay(PATCHED_APPINFO, "usr/palm/applications/com.proxytune/appinfo.json")
    overlay(PATCHED_PACKAGE, "usr/palm/services/com.proxytune.service/package.json")

    if donation_qr:
        for rel in ["usr/palm/applications/com.proxytune/donation-qr.png", "usr/palm/services/com.proxytune.service/donation-qr.png"]:
            dst = os.path.join(stage, rel)
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            with open(dst, "wb") as f:
                f.write(donation_qr)
            print("generated ->", rel, len(donation_qr))

    # 3) rebuild data.tar.gz (gzip, deterministic)
    def tar_filter(ti):
        ti.uid = ti.gid = 0
        ti.uname = ti.gname = ""
        orig = orig_modes.get(ti.name, ti.mode)
        if ti.isreg():
            # keep original exec bits (bin/ tools), default 0644
            ti.mode = orig if (orig & 0o111) else 0o100644
        elif ti.isdir():
            ti.mode = 0o755
        return ti

    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz", format=tarfile.USTAR_FORMAT) as tf:
        for root, dirs, files in os.walk(stage):
            for d in sorted(dirs):
                full = os.path.join(root, d)
                rel = os.path.relpath(full, stage).replace(os.sep, "/")
                ti = tf.gettarinfo(full, arcname=rel)
                tf.addfile(tar_filter(ti))
            for f in sorted(files):
                full = os.path.join(root, f)
                rel = os.path.relpath(full, stage).replace(os.sep, "/")
                ti = tf.gettarinfo(full, arcname=rel)
                with open(full, "rb") as fh:
                    tf.addfile(tar_filter(ti), fh)
    new_data_gz = buf.getvalue()

    with tarfile.open(fileobj=io.BytesIO(new_data_gz), mode="r:gz") as tf:
        installed_size = sum(ti.size for ti in tf.getmembers() if ti.isfile())
    control = re.sub(rb"Installed-Size: \d+", b"Installed-Size: " + str(installed_size).encode(), control)
    control_buf = io.BytesIO()
    with tarfile.open(fileobj=control_buf, mode="w:gz", format=tarfile.USTAR_FORMAT) as tf:
        ti = tarfile.TarInfo("control")
        ti.size = len(control)
        ti.mode = 0o644
        ti.mtime = 0
        tf.addfile(ti, io.BytesIO(control))
    control_gz = control_buf.getvalue()

    # 4) re-assemble ar
    new_members = [
        ("debian-binary", {"body": binary}),
        ("control.tar.gz", {"body": control_gz}),
        ("data.tar.gz", {"body": new_data_gz}),
    ]
    ipk = make_ar(new_members)
    with open(OUT_IPK, "wb") as f:
        f.write(ipk)
    print("WROTE:", OUT_IPK, len(ipk))

if __name__ == "__main__":
    main()
