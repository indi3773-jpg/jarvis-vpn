from __future__ import annotations

import ast
import gzip
import hashlib
import io
import json
import re
import shutil
import tarfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"
BUILD = ROOT / "build"
ARTIFACTS = ROOT / "artifacts"
APP_ID = "com.github.indi3773-jpg.jarvisdpi"
SERVICE_ID = "com.github.indi3773-jpg.jarvisdpi.service"
VERSION = "1.2.1"
UPSTREAM = ROOT / "upstream/NetFixMobile-1.0.7"
STRATEGY_SOURCE = UPSTREAM / "app/src/main/java/com/rupleide/netfix/core/dpibypass/StrategyTester.kt"
BRIDGE_SOURCE = ROOT / "bridge/bridge.js"


def make_icon(target: Path) -> None:
    scale = 2
    size = 512 * scale
    cx = size // 2
    cy = int(size * 0.41)

    # Фон: глубокий графит с едва заметным зелёным уклоном книзу
    image = Image.new("RGBA", (size, size), (15, 15, 17, 255))
    draw = ImageDraw.Draw(image)
    for y in range(size):
        ratio = y / (size - 1)
        color = (
            int(15 + 3 * ratio),
            int(15 + 9 * ratio),
            int(17 + 6 * ratio),
            255,
        )
        draw.line((0, y, size, y), fill=color)

    # Мягкое свечение вокруг кнопки
    glow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    for radius in range(400, 120, -10):
        alpha = int(2 + (400 - radius) * 0.12)
        gd.ellipse((cx - radius, cy - radius, cx + radius, cy + radius), fill=(34, 197, 94, min(alpha, 46)))
    image = Image.alpha_composite(image, glow)
    draw = ImageDraw.Draw(image)

    # Зелёное кольцо с бликом
    draw.ellipse((cx - 296, cy - 296, cx + 296, cy + 296), fill=(34, 197, 94, 255))
    draw.arc((cx - 290, cy - 290, cx + 290, cy + 290), 195, 305, fill=(134, 239, 172, 255), width=12)
    draw.ellipse((cx - 255, cy - 255, cx + 255, cy + 255), fill=(19, 23, 21, 255))

    # Сетка глобуса внутри диска
    draw.ellipse((cx - 235, cy - 235, cx + 235, cy + 235), outline=(74, 222, 128, 90), width=5)
    draw.ellipse((cx - 112, cy - 235, cx + 112, cy + 235), outline=(74, 222, 128, 70), width=5)
    draw.ellipse((cx - 191, cy - 235, cx + 191, cy + 235), outline=(74, 222, 128, 55), width=4)
    draw.ellipse((cx - 235, cy - 88, cx + 235, cy + 88), outline=(74, 222, 128, 70), width=5)
    draw.ellipse((cx - 235, cy - 165, cx + 235, cy + 165), outline=(74, 222, 128, 50), width=4)

    # Символ питания
    draw.arc((cx - 84, cy - 84, cx + 84, cy + 84), 300, 240, fill=(244, 244, 245, 255), width=22)
    draw.line((cx, cy - 118, cx, cy - 18), fill=(244, 244, 245, 255), width=22)

    # Надпись бренда
    font_path = Path("C:/Windows/Fonts/segoeuib.ttf")
    try:
        font = ImageFont.truetype(str(font_path), 96)
    except OSError:
        font = ImageFont.load_default()
    draw.text((cx, int(size * 0.79)), "JARVIS DPI", font=font, anchor="ma", fill=(244, 244, 245, 255))

    image = image.convert("RGB").resize((512, 512), Image.LANCZOS)
    image.save(target)


def normalize_tar(info: tarfile.TarInfo) -> tarfile.TarInfo:
    info.uid = 0
    info.gid = 0
    info.uname = "root"
    info.gname = "root"
    info.mtime = 0
    executable = info.name.endswith((".sh", "ciadpi-armv7l", "postinst", "prerm"))
    info.mode = 0o755 if info.isdir() or executable else 0o644
    return info


def normalize_text_files(root: Path) -> None:
    suffixes = {".js", ".json", ".html", ".css", ".sh", ".txt", ".md", ".svg"}
    for path in root.rglob("*"):
        if path.is_file() and path.suffix.lower() in suffixes:
            data = path.read_bytes()
            fixed = data.replace(b"\r\n", b"\n").replace(b"\r", b"\n")
            if fixed != data:
                path.write_bytes(fixed)


def make_tar_gz(source: Path, target: Path) -> None:
    with target.open("wb") as raw:
        with gzip.GzipFile(filename="", mode="wb", fileobj=raw, mtime=0) as compressed:
            with tarfile.open(fileobj=compressed, mode="w", format=tarfile.GNU_FORMAT) as archive:
                for item in sorted(source.rglob("*"), key=lambda value: value.as_posix()):
                    archive.add(item, arcname=item.relative_to(source).as_posix(), recursive=False, filter=normalize_tar)


def ar_member(name: str, data: bytes, mode: int = 0o100644) -> bytes:
    header = (
        f"{(name + '/'):<16}"
        f"{0:<12}"
        f"{0:<6}"
        f"{0:<6}"
        f"{format(mode, 'o'):<8}"
        f"{len(data):<10}"
        "`\n"
    ).encode("ascii")
    return header + data + (b"\n" if len(data) % 2 else b"")


def make_ipk(output: Path) -> None:
    debian = ar_member("debian-binary", b"2.0\n")
    control = ar_member("control.tar.gz", (BUILD / "control.tar.gz").read_bytes())
    data = ar_member("data.tar.gz", (BUILD / "data.tar.gz").read_bytes())
    output.write_bytes(b"!<arch>\n" + debian + control + data)


def validate_ipk(package: Path) -> None:
    raw = package.read_bytes()
    if not raw.startswith(b"!<arch>\n"):
        raise RuntimeError("invalid ar header")
    offset = 8
    members = {}
    while offset < len(raw):
        header = raw[offset : offset + 60]
        if len(header) != 60 or header[58:60] != b"`\n":
            raise RuntimeError("invalid ar member")
        name = header[:16].decode("ascii").strip().rstrip("/")
        size = int(header[48:58].decode("ascii").strip())
        offset += 60
        members[name] = raw[offset : offset + size]
        offset += size + (size % 2)
    if members.get("debian-binary") != b"2.0\n":
        raise RuntimeError("invalid debian-binary")
    for name in ("control.tar.gz", "data.tar.gz"):
        with tarfile.open(fileobj=io.BytesIO(members[name]), mode="r:gz") as archive:
            names = archive.getnames()
            if name == "data.tar.gz":
                required = {
                    f"usr/palm/applications/{APP_ID}/appinfo.json",
                    f"usr/palm/applications/{APP_ID}/strategies.json",
                    f"usr/palm/applications/{APP_ID}/js/strategies.js",
                    f"usr/palm/applications/{APP_ID}/images/donation-qr.png",
                    f"usr/palm/packages/{APP_ID}/packageinfo.json",
                    f"usr/palm/services/{SERVICE_ID}/bin/ciadpi-armv7l",
                    f"usr/palm/services/{SERVICE_ID}/bin/bridge.js",
                    f"usr/palm/services/{SERVICE_ID}/bin/node-proxy.js",
                    f"usr/palm/services/{SERVICE_ID}/bin/control.js",
                    f"usr/palm/services/{SERVICE_ID}/bin/start.sh",
                    f"usr/palm/services/{SERVICE_ID}/bin/stop.sh",
                    f"usr/palm/services/{SERVICE_ID}/defaults.json",
                }
                missing = required - set(names)
                if missing:
                    raise RuntimeError("missing package files: " + ", ".join(sorted(missing)))


def string_list(source: str, name: str) -> list[str]:
    match = re.search(rf"val\s+{re.escape(name)}\s*=\s*listOf\((.*?)^\s*\)", source, re.S | re.M)
    if not match:
        raise RuntimeError(f"strategy list not found: {name}")
    values = []
    for line in match.group(1).splitlines():
        item = re.match(r"\s*(\"(?:\\.|[^\"\\])*\")\s*,?", line)
        if item:
            values.append(ast.literal_eval(item.group(1)))
    return values


def build_strategies() -> dict:
    source = STRATEGY_SOURCE.read_text(encoding="utf-8")
    general = string_list(source, "defaultStrategies")
    video = string_list(source, "YOUTUBE_VIDEO_STRATEGIES")
    community = string_list(source, "COMMUNITY_STRATEGIES")
    discord_match = re.search(r"const\s+val\s+DISCORD_COMBINED_STRATEGY\s*=\s*(\"(?:\\.|[^\"\\])*\")", source)
    if not discord_match:
        raise RuntimeError("Discord strategy constant not found")
    discord = ast.literal_eval(discord_match.group(1))
    items = [{
        "id": "proven-lg",
        "name": "YouTube · основная",
        "args": "-o1 -a1 -r-5+se",
        "category": "proven",
        "sourceOrder": 0,
    }]
    for index, args in enumerate(general, 1):
        items.append({
            "id": f"general-{index:02d}",
            "name": "YouTube · проверенная" if args == "-o1 -a1 -r-5+se" else f"Универсальная {index:02d}",
            "args": args,
            "category": "general",
            "sourceOrder": index,
        })
    for index, args in enumerate(video, 1):
        items.append({"id": f"video-{index:02d}", "name": f"Видео {index:02d}", "args": args, "category": "video", "sourceOrder": index})
    for index, args in enumerate(community, 1):
        items.append({"id": f"community-{index:02d}", "name": f"Community {index:02d}", "args": args, "category": "community", "sourceOrder": index})
    items.append({"id": "discord-combined", "name": "Discord combined", "args": discord, "category": "community", "sourceOrder": 99})
    category_order = {"proven": 0, "general": 1, "video": 2, "community": 3}
    items.sort(key=lambda item: (category_order[item["category"]], item["sourceOrder"]))
    return {
        "schema": 1,
        "source": "NetFixMobile v1.0.7",
        "commit": "ae6c5d7382ac2c4d41cd00ced0609cf68cb29f37",
        "strategies": items,
    }


def main() -> None:
    if BUILD.exists():
        shutil.rmtree(BUILD)
    ARTIFACTS.mkdir(parents=True, exist_ok=True)
    stage = BUILD / "stage"
    control_dir = BUILD / "control"
    app_target = stage / "usr/palm/applications" / APP_ID
    service_target = stage / "usr/palm/services" / SERVICE_ID
    shutil.copytree(SRC / APP_ID, app_target)
    shutil.copytree(SRC / SERVICE_ID, service_target)
    shutil.copy2(BRIDGE_SOURCE, service_target / "bin/bridge.js")
    package_target = stage / "usr/palm/packages" / APP_ID
    package_target.mkdir(parents=True)
    (package_target / "packageinfo.json").write_text(
        json.dumps({"id": APP_ID, "version": VERSION, "app": APP_ID}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
        newline="\n",
    )
    make_icon(app_target / "icon.png")
    strategies = build_strategies()
    (app_target / "strategies.json").write_text(json.dumps(strategies, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    (app_target / "js/strategies.js").write_text("window.JARVIS_STRATEGIES = " + json.dumps(strategies["strategies"], ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8", newline="\n")

    licenses = service_target / "licenses"
    licenses.mkdir()
    shutil.copy2(ROOT / "transport/licenses/byedpi-LICENSE.txt", licenses / "byedpi-LICENSE.txt")
    shutil.copy2(ROOT / "transport/licenses/NetFix-NOTICE.txt", licenses / "NetFix-NOTICE.txt")
    shutil.copy2(ROOT / "transport/licenses/NetFix-GPL-3.0.txt", licenses / "NetFix-GPL-3.0.txt")
    # Полный текст GPL-3.0 кладём и в каталог приложения — требование лицензии NetFix
    shutil.copy2(ROOT / "transport/licenses/NetFix-GPL-3.0.txt", app_target / "LICENSE")

    for script in (service_target / "bin/start.sh", service_target / "bin/stop.sh", service_target / "bin/ciadpi-armv7l"):
        script.chmod(0o755)

    installed_size = sum(item.stat().st_size for item in stage.rglob("*") if item.is_file())
    control_dir.mkdir()
    (control_dir / "control").write_text(
        f"Package: {APP_ID}\n"
        f"Version: {VERSION}\n"
        "Section: misc\n"
        "Priority: optional\n"
        "Architecture: all\n"
        f"Installed-Size: {installed_size}\n"
        "Maintainer: Jarvis DPI TV\n"
        "Description: Local YouTube DPI bypass for LG webOS\n"
        "webOS-Package-Format-Version: 2\n"
        "webOS-Packager-Version: 3.0.5\n",
        encoding="utf-8",
        newline="\n",
    )
    service_roots = (
        f"/media/developer/apps/usr/palm/services/{SERVICE_ID} "
        f"/media/cryptofs/apps/usr/palm/services/{SERVICE_ID} "
        f"/usr/palm/services/{SERVICE_ID}"
    )
    init_body = (
        "#!/bin/sh\n"
        "SVC_DIR=\"\"\n"
        f"for d in {service_roots}; do\n"
        "  if [ -f \"$d/bin/bridge.js\" ]; then SVC_DIR=\"$d\"; break; fi\n"
        "done\n"
        "[ -n \"$SVC_DIR\" ] || exit 0\n"
        "if [ -f /tmp/jarvis-bridge.pid ]; then\n"
        "  PID=$(cat /tmp/jarvis-bridge.pid)\n"
        "  if [ -n \"$PID\" ] && grep -q bridge.js \"/proc/$PID/cmdline\" 2>/dev/null; then exit 0; fi\n"
        "fi\n"
        "setsid -f sh -c \"nohup /usr/bin/node $SVC_DIR/bin/bridge.js >/tmp/jarvis-bridge.log 2>&1\" </dev/null >/dev/null 2>&1\n"
    )
    (control_dir / "postinst").write_text(
        "#!/bin/sh\n"
        "set -e\n"
        "SVC_DIR=\"\"\n"
        f"for d in {service_roots}; do\n"
        "  if [ -f \"$d/bin/bridge.js\" ]; then SVC_DIR=\"$d\"; break; fi\n"
        "done\n"
        "if [ -n \"$SVC_DIR\" ]; then\n"
        "  chmod 755 \"$SVC_DIR/bin/start.sh\" \"$SVC_DIR/bin/stop.sh\" \"$SVC_DIR/bin/ciadpi-armv7l\" 2>/dev/null || true\n"
        "fi\n"
        "mkdir -p /var/palm/ls2-dev/roles/pub\n"
        f"cat > /var/palm/ls2-dev/roles/pub/{APP_ID}.json <<'ROLE'\n"
        "{\n"
        "  \"role\": {\n"
        "    \"exeName\": \"/usr/bin/WebAppMgr\",\n"
        f"    \"appId\": \"{APP_ID}\",\n"
        "    \"type\": \"devmode\",\n"
        f"    \"allowedNames\": [\"{APP_ID}\", \"\"]\n"
        "  },\n"
        "  \"permissions\": [\n"
        "    {\n"
        f"      \"service\": \"{APP_ID}\",\n"
        "      \"outbound\": [\"org.webosbrew.hbchannel.service\"],\n"
        "      \"inbound\": []\n"
        "    }\n"
        "  ]\n"
        "}\n"
        "ROLE\n"
        f"chmod 644 /var/palm/ls2-dev/roles/pub/{APP_ID}.json\n"
        "mkdir -p /var/lib/webosbrew/init.d\n"
        "cat > /var/lib/webosbrew/init.d/93-jarvis-bridge <<'BRIDGE'\n"
        + init_body
        + "BRIDGE\n"
        "chmod 755 /var/lib/webosbrew/init.d/93-jarvis-bridge\n"
        "if [ -f /tmp/jarvis-bridge.pid ]; then\n"
        "  PID=$(cat /tmp/jarvis-bridge.pid)\n"
        "  if [ -n \"$PID\" ] && grep -q bridge.js \"/proc/$PID/cmdline\" 2>/dev/null; then\n"
        "    kill \"$PID\" 2>/dev/null || true\n"
        "    sleep 1\n"
        "  fi\n"
        "  rm -f /tmp/jarvis-bridge.pid\n"
        "fi\n"
        "sh /var/lib/webosbrew/init.d/93-jarvis-bridge >/dev/null 2>&1 || true\n"
        "exit 0\n",
        encoding="utf-8",
        newline="\n",
    )
    (control_dir / "prerm").write_text(
        "#!/bin/sh\n"
        "if [ -f /tmp/jarvis-bridge.pid ]; then\n"
        "  PID=$(cat /tmp/jarvis-bridge.pid)\n"
        "  if [ -n \"$PID\" ] && grep -q bridge.js \"/proc/$PID/cmdline\" 2>/dev/null; then\n"
        "    kill \"$PID\" 2>/dev/null || true\n"
        "  fi\n"
        "  rm -f /tmp/jarvis-bridge.pid\n"
        "fi\n"
        f"if [ -x /media/developer/apps/usr/palm/services/{SERVICE_ID}/bin/stop.sh ]; then\n"
        f"  /bin/sh /media/developer/apps/usr/palm/services/{SERVICE_ID}/bin/stop.sh >/dev/null 2>&1 || true\n"
        "fi\n"
        "case \"$1\" in\n"
        "  remove|purge) rm -f /var/lib/webosbrew/init.d/93-jarvis-bridge /var/lib/webosbrew/init.d/99-jarvisdpi-tv ;;\n"
        "esac\n"
        f"rm -f /var/palm/ls2-dev/roles/pub/{APP_ID}.json\n"
        "exit 0\n",
        encoding="utf-8",
        newline="\n",
    )
    (control_dir / "postinst").chmod(0o755)
    (control_dir / "prerm").chmod(0o755)

    normalize_text_files(stage)
    make_tar_gz(stage, BUILD / "data.tar.gz")
    make_tar_gz(control_dir, BUILD / "control.tar.gz")
    package = ARTIFACTS / f"{APP_ID}_{VERSION}_all.ipk"
    make_ipk(package)
    validate_ipk(package)
    digest = hashlib.sha256(package.read_bytes()).hexdigest()
    binary_hash = hashlib.sha256((service_target / "bin/ciadpi-armv7l").read_bytes()).hexdigest()
    if binary_hash != "7d3718901a145d03936df0aaa0c9e4d1dd657fefaf0a0b410fda7e017affaf06":
        raise RuntimeError("proven ByeDPI binary checksum mismatch")
    manifest = {
        "package": f"artifacts/{package.name}",
        "size": package.stat().st_size,
        "sha256": digest,
        "app_id": APP_ID,
        "version": VERSION,
        "binary_sha256": binary_hash,
        "netfix_commit": "ae6c5d7382ac2c4d41cd00ced0609cf68cb29f37",
        "byedpi_commit": "ba532298de7b28cfe854aea83d061369d13ca290",
        "status": "PENDING_TV_VERIFICATION",
    }
    (ARTIFACTS / "build-manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(json.dumps(manifest, ensure_ascii=False))


if __name__ == "__main__":
    main()
