#!/usr/bin/env python3
import io
import os
import re
import json
import tarfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
PROJ = HERE.parent
WORK = PROJ / "vless.m.vpn" / "vless.m.vpn"
PRISTINE = PROJ / "base" / "vless.m.vpn_3.0.55_all.ipk"
OUT = PROJ / "artifacts" / "vless.m.vpn_3.0.69_all.ipk"
VERSION = "3.0.69"
DONATION_FILE = PROJ / "donation.local.json"
SUPPORT_QR = WORK / "images" / "support-qr.png"


def parse_ar(data):
    if data[:8] != b"!<arch>\n":
        raise SystemExit("not an ar archive")
    members = {}
    i = 8
    while i < len(data):
        header = data[i:i + 60]
        if len(header) < 60:
            break
        name = header[:16].decode().strip()
        size = int(header[48:58].decode().strip())
        members[name] = data[i + 60:i + 60 + size]
        i += 60 + size + (size % 2)
    return members


def make_ar(members):
    out = b"!<arch>\n"
    for name, body in members:
        header = (
            name.encode().ljust(16)
            + b"0".ljust(12)
            + b"0".ljust(6)
            + b"0".ljust(6)
            + b"100644".ljust(8)
            + str(len(body)).encode().ljust(10)
            + b"`\n"
        )
        out += header + body
        if len(body) % 2:
            out += b"\n"
    return out


def load_donation_card():
    if not DONATION_FILE.exists():
        return ""
    data = json.loads(DONATION_FILE.read_text(encoding="utf-8"))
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


def main():
    donation_card = load_donation_card()
    if SUPPORT_QR.exists():
        donation_qr = SUPPORT_QR.read_bytes()
    else:
        donation_qr = donation_qr_png(donation_card)
    print("donation:", "configured" if donation_card else "not configured", "qr:", "provided" if SUPPORT_QR.exists() else "generated")
    if not PRISTINE.exists():
        raise SystemExit("pristine IPK not found: " + str(PRISTINE))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    members = parse_ar(PRISTINE.read_bytes())
    binary = members["debian-binary"]
    control_gz = members["control.tar.gz"]
    data_gz = members["data.tar.gz"]

    with tarfile.open(fileobj=io.BytesIO(control_gz), mode="r:gz") as tf:
        control = tf.extractfile("control").read().replace(b"Version: 3.0.55", b"Version: " + VERSION.encode())

    stage = HERE / "stage_vless"
    if stage.exists():
        import shutil
        shutil.rmtree(stage)
    stage.mkdir(parents=True)
    with tarfile.open(fileobj=io.BytesIO(data_gz), mode="r:gz") as tf:
        tf.extractall(stage)

    app_rel = Path("usr/palm/applications/vless.m.vpn")
    for rel in [app_rel / "xray-core" / "Sss.json", app_rel / "log" / "vless.log"]:
        p = stage / rel
        if p.exists():
            p.unlink()

    overlays = [
        "appinfo.json",
        "index.html",
        "styles.css",
        "js/app.js",
        "js/donation.js",
        "js/feedback.js",
        "js/qrcode.min.js",
        "logo.svg",
        "images/vless-v2.png",
        "base/start_vless.sh",
        "base/stop_vless.sh",
        "panel/server.js",
        "panel/index.html",
        "panel/donation.js",
        "panel/feedback.js",
        "panel/qrcode.min.js",
        "panel/start.sh",
        "panel/stop.sh",
        "panel/qr.png",
        "xray-core/start_vpn.sh",
        "xray-core/stop_vpn.sh",
        "xray-core/start-server.sh",
        "xray-core/stop-server.sh",
        "xray-core/split.list",
        "xray-core/dns_on.sh",
        "xray-core/dns_off.sh",
        "xray-core/xray",
        "xray-core/tun2socks",
    ]
    for rel in overlays:
        src = WORK / rel
        if not src.exists():
            raise SystemExit("overlay source missing: " + str(src))
        dst = stage / app_rel / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        dst.write_bytes(src.read_bytes())

    app_index = stage / app_rel / "index.html"
    app_index.write_bytes(app_index.read_bytes().replace(b"__DONATION_CARD__", donation_card.encode()))
    panel_index = stage / app_rel / "panel" / "index.html"
    panel_index.write_bytes(panel_index.read_bytes().replace(b"__DONATION_CARD__", donation_card.encode()))

    if donation_qr:
        for rel in [app_rel / "images" / "donation-qr.png", app_rel / "panel" / "donation-qr.png"]:
            dst = stage / rel
            dst.parent.mkdir(parents=True, exist_ok=True)
            dst.write_bytes(donation_qr)
            print("generated ->", rel.as_posix(), len(donation_qr))

    packageinfo = stage / "usr/palm/packages/vless.m.vpn/packageinfo.json"
    if packageinfo.exists():
        text = packageinfo.read_text(encoding="utf-8").replace('"version": "3.0.55"', '"version": "' + VERSION + '"')
        packageinfo.write_text(text, encoding="utf-8")

    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz", format=tarfile.USTAR_FORMAT) as tf:
        for root, dirs, files in os.walk(stage):
            dirs.sort()
            files.sort()
            for name in dirs:
                full = Path(root) / name
                rel = full.relative_to(stage).as_posix()
                ti = tf.gettarinfo(str(full), arcname=rel)
                ti.uid = ti.gid = 0
                ti.uname = ti.gname = ""
                ti.mtime = 0
                ti.mode = 0o755
                tf.addfile(ti)
            for name in files:
                full = Path(root) / name
                rel = full.relative_to(stage).as_posix()
                ti = tf.gettarinfo(str(full), arcname=rel)
                ti.uid = ti.gid = 0
                ti.uname = ti.gname = ""
                ti.mtime = 0
                executable = rel.endswith(".sh") or rel.endswith("/xray") or rel.endswith("/tun2socks") or rel.endswith("/clean_log")
                ti.mode = 0o100755 if executable else 0o100644
                with full.open("rb") as fh:
                    tf.addfile(ti, fh)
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

    ipk = make_ar([
        ("debian-binary", binary),
        ("control.tar.gz", control_buf.getvalue()),
        ("data.tar.gz", new_data_gz),
    ])
    OUT.write_bytes(ipk)
    print("WROTE:", OUT, len(ipk))


if __name__ == "__main__":
    main()
