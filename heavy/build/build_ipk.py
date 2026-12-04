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
VERSION = "3.0.13"
APP_ID = "com.proxytune"
SERVICE_ID = "com.proxytune.service"
OUT_IPK = os.path.join(PROJ, "artifacts", "com.proxytune_" + VERSION + "_all.ipk")
DONATION_FILE = os.path.join(PROJ, "donation.local.json")
SUPPORT_QR = os.path.join(SRC_DIR, "com.proxytune", "support-qr.png")

PATCHED_SERVICE = os.path.join(SRC_DIR, "com.proxytune.service", "proxy_service.js")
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
        control = tf.extractfile("control").read().replace(b"Version: 2.4.0", b"Version: " + VERSION.encode())
    control = control.replace(b"Maintainer: N/A <nobody@example.com>", b"Maintainer: Jarvis VPN")
    control = control.replace(b"Description: This is a webOS application.", b"Description: Jarvis VPN for LG webOS")
    control = control.replace(b"webOS-Packager-Version: x.y.x", b"webOS-Packager-Version: 3.0.5")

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
    packageinfo = {
        "id": APP_ID,
        "version": VERSION,
        "app": APP_ID,
        "services": [SERVICE_ID],
    }
    packageinfo_path = os.path.join(stage, "usr/palm/packages", APP_ID, "packageinfo.json")
    os.makedirs(os.path.dirname(packageinfo_path), exist_ok=True)
    with open(packageinfo_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(packageinfo, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print("generated ->", os.path.relpath(packageinfo_path, stage))

    if donation_qr:
        for rel in ["usr/palm/applications/com.proxytune/donation-qr.png", "usr/palm/services/com.proxytune.service/donation-qr.png"]:
            dst = os.path.join(stage, rel)
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            with open(dst, "wb") as f:
                f.write(donation_qr)
            print("generated ->", rel, len(donation_qr))

    # 3) rebuild data.tar.gz (gzip, deterministic)
    def normalize_text_files(root):
        suffixes = {".js", ".json", ".html", ".css", ".sh", ".txt", ".md", ".svg"}
        for base, _, files in os.walk(root):
            for name in files:
                path = os.path.join(base, name)
                if os.path.splitext(name)[1].lower() not in suffixes:
                    continue
                with open(path, "rb") as fh:
                    data = fh.read()
                fixed = data.replace(b"\r\n", b"\n").replace(b"\r", b"\n")
                if fixed != data:
                    with open(path, "wb") as fh:
                        fh.write(fixed)

    normalize_text_files(stage)

    def tar_filter(ti):
        ti.uid = ti.gid = 0
        ti.uname = ti.gname = ""
        ti.mtime = 0
        orig = orig_modes.get(ti.name, ti.mode)
        if ti.isreg():
            # keep original exec bits (bin/ tools), default 0644
            ti.mode = orig if (orig & 0o111) else 0o100644
        elif ti.isdir():
            ti.mode = 0o755
        return ti

    buf = io.BytesIO()
    with gzip.GzipFile(filename="", mode="wb", fileobj=buf, mtime=0) as compressed:
        with tarfile.open(fileobj=compressed, mode="w", format=tarfile.USTAR_FORMAT) as tf:
            for root, dirs, files in os.walk(stage):
                dirs.sort()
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
    service_roots = (
        "/media/developer/apps/usr/palm/services/" + SERVICE_ID + " "
        "/media/cryptofs/apps/usr/palm/services/" + SERVICE_ID + " "
        "/usr/palm/services/" + SERVICE_ID
    )
    init_body = (
        "#!/bin/sh\n"
        "SVC_DIR=\"\"\n"
        "for d in " + service_roots + "; do\n"
        "  if [ -f \"$d/proxy_service.js\" ]; then SVC_DIR=\"$d\"; break; fi\n"
        "done\n"
        "[ -n \"$SVC_DIR\" ] || exit 0\n"
        "if wget -qO- http://127.0.0.1:8888/status >/dev/null 2>&1; then exit 0; fi\n"
        "setsid -f sh -c \"nohup /usr/bin/node $SVC_DIR/proxy_service.js >/tmp/jarvis-vpn-service.log 2>&1\" </dev/null >/dev/null 2>&1\n"
    )
    postinst = (
        "#!/bin/sh\n"
        "SVC_DIR=\"\"\n"
        "for d in " + service_roots + "; do\n"
        "  if [ -f \"$d/proxy_service.js\" ]; then SVC_DIR=\"$d\"; break; fi\n"
        "done\n"
        "if [ -f /tmp/jarvis-vpn-service.pid ]; then\n"
        "  PID=$(cat /tmp/jarvis-vpn-service.pid)\n"
        "  if [ -n \"$PID\" ] && grep -q proxy_service.js \"/proc/$PID/cmdline\" 2>/dev/null; then\n"
        "    kill \"$PID\" 2>/dev/null || true\n"
        "    sleep 1\n"
        "  fi\n"
        "  rm -f /tmp/jarvis-vpn-service.pid\n"
        "fi\n"
        "if [ -n \"$SVC_DIR\" ]; then\n"
        "  mkdir -p /var/lib/webosbrew/init.d\n"
        "  cat > /var/lib/webosbrew/init.d/98-jarvis-vpn-service <<'SVCINIT'\n"
        + init_body +
        "SVCINIT\n"
        "  chmod 755 /var/lib/webosbrew/init.d/98-jarvis-vpn-service\n"
        "  sh /var/lib/webosbrew/init.d/98-jarvis-vpn-service >/dev/null 2>&1 || true\n"
        "fi\n"
        "exit 0\n"
    )
    prerm = (
        "#!/bin/sh\n"
        "if [ -f /tmp/jarvis-vpn-service.pid ]; then\n"
        "  PID=$(cat /tmp/jarvis-vpn-service.pid)\n"
        "  if [ -n \"$PID\" ] && grep -q proxy_service.js \"/proc/$PID/cmdline\" 2>/dev/null; then\n"
        "    kill \"$PID\" 2>/dev/null || true\n"
        "  fi\n"
        "  rm -f /tmp/jarvis-vpn-service.pid\n"
        "fi\n"
        "case \"$1\" in\n"
        "  remove|purge) rm -f /var/lib/webosbrew/init.d/98-jarvis-vpn-service /var/lib/webosbrew/init.d/99-proxytune ;;\n"
        "esac\n"
        "exit 0\n"
    )
    control_dir = os.path.join(HERE, "control")
    if os.path.exists(control_dir):
        import shutil
        shutil.rmtree(control_dir)
    os.makedirs(control_dir)
    with open(os.path.join(control_dir, "control"), "wb") as f:
        f.write(control)
    with open(os.path.join(control_dir, "postinst"), "w", encoding="utf-8", newline="\n") as f:
        f.write(postinst)
    with open(os.path.join(control_dir, "prerm"), "w", encoding="utf-8", newline="\n") as f:
        f.write(prerm)
    control_buf = io.BytesIO()
    with gzip.GzipFile(filename="", mode="wb", fileobj=control_buf, mtime=0) as compressed:
        with tarfile.open(fileobj=compressed, mode="w", format=tarfile.USTAR_FORMAT) as tf:
            for name in ("control", "postinst", "prerm"):
                path = os.path.join(control_dir, name)
                with open(path, "rb") as f:
                    blob = f.read()
                ti = tarfile.TarInfo(name)
                ti.size = len(blob)
                ti.mode = 0o755 if name in ("postinst", "prerm") else 0o644
                ti.mtime = 0
                ti.uid = ti.gid = 0
                ti.uname = ti.gname = "root"
                tf.addfile(ti, io.BytesIO(blob))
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
    digest = hashlib.sha256(ipk).hexdigest()
    manifest = {
        "package": os.path.basename(OUT_IPK),
        "size": len(ipk),
        "sha256": digest,
        "base_sha256": BASE_IPK_SHA256,
        "app_id": APP_ID,
        "service_id": SERVICE_ID,
        "version": VERSION,
        "status": "PENDING_TV_VERIFICATION",
    }
    manifest_path = os.path.join(os.path.dirname(OUT_IPK), "build-manifest.json")
    with open(manifest_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print("WROTE:", OUT_IPK, len(ipk))
    print(json.dumps(manifest, ensure_ascii=False))

if __name__ == "__main__":
    main()
