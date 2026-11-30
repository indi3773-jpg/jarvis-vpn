from __future__ import annotations

import argparse
import base64
import hashlib
import json
import os
import telnetlib
import time
from pathlib import Path

APP_ID = "com.github.indi3773-jpg.jarvisdpi"


class Tv:
    def __init__(self, host: str, password: str):
        self.connection = telnetlib.Telnet(host, 23, timeout=15)
        self.connection.read_until(b"login: ", timeout=15)
        self.connection.write(b"root\n")
        self.connection.read_until(b"Password: ", timeout=15)
        self.connection.write(password.encode() + b"\n")
        self.connection.read_until(b"# ", timeout=15)

    def command(self, command: str, timeout: float = 30.0) -> str:
        marker = "__NETFIX_LG_COMMAND_END__"
        self.connection.write(command.encode() + b"\n")
        self.connection.write(("echo " + marker + "\n").encode())
        output = bytearray()
        expected = ("\r\n" + marker + "\r\n").encode()
        deadline = time.time() + timeout
        while expected not in output:
            if time.time() > deadline:
                raise TimeoutError(command)
            output.extend(self.connection.read_until(b"\n", timeout=max(1.0, deadline - time.time())))
        text = output.decode("utf-8", "replace").replace("\r", "")
        end = text.find("\n" + marker)
        return text[:end] if end >= 0 else text

    def close(self) -> None:
        try:
            self.connection.write(b"exit\n")
            self.connection.close()
        except OSError:
            pass


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("package", type=Path)
    parser.add_argument("--host", default="192.168.3.5")
    args = parser.parse_args()
    password = os.environ.get("TV_PASSWORD")
    if not password:
        raise SystemExit("TV_PASSWORD is required")

    package = args.package.resolve()
    digest = hashlib.sha256(package.read_bytes()).hexdigest()
    remote = "/tmp/" + package.name
    encoded = base64.b64encode(package.read_bytes())
    tv = Tv(args.host, password)
    try:
        tv.command("rm -f " + remote + ".b64 /tmp/netfix-lg-install.out /tmp/netfix-lg-install.done /tmp/netfix-lg-install.pid")
        existing = tv.command("sha256sum " + remote + " 2>/dev/null || true", timeout=15)
        if digest in existing:
            print("reuse_sha256=" + digest)
        else:
            tv.command("rm -f " + remote)
            chunk_size = 256
            for offset in range(0, len(encoded), chunk_size):
                chunk = encoded[offset : offset + chunk_size].decode("ascii")
                tv.command("printf '%s' '" + chunk + "' >> " + remote + ".b64", timeout=30)
            result = tv.command(
                "base64 -d " + remote + ".b64 > " + remote
                + " && rm -f " + remote + ".b64 && sha256sum " + remote,
                timeout=30,
            )
            if digest not in result:
                raise RuntimeError("uploaded package checksum mismatch: " + result)
            print("upload_sha256=" + digest)

        install = (
            "nohup sh -c 'luna-send -n 100 "
            "luna://com.webos.appInstallService/dev/install "
            "\"{\\\"id\\\":\\\"testing\\\",\\\"ipkUrl\\\":\\\"" + remote + "\\\",\\\"subscribe\\\":true}\" "
            "> /tmp/netfix-lg-install.out 2>&1 & child=$!; echo $child > /tmp/netfix-lg-install.pid; wait $child; echo $? > /tmp/netfix-lg-install.done' "
            ">/dev/null 2>&1 &"
        )
        tv.command(install)
        wait = "i=0; while [ ! -f /tmp/netfix-lg-install.done ] && [ $i -lt 90 ]; do sleep 1; i=$((i+1)); done"
        output = tv.command(wait + "; cat /tmp/netfix-lg-install.out 2>/dev/null; echo INSTALL_EXIT=$(cat /tmp/netfix-lg-install.done 2>/dev/null || echo missing)", timeout=110)
        print(output.strip())
        if '"statusValue":30' not in output:
            raise RuntimeError("appInstallService did not report successful installation")
        tv.command("if [ -f /tmp/netfix-lg-install.pid ]; then kill $(cat /tmp/netfix-lg-install.pid) 2>/dev/null || true; fi", timeout=10)
        listing = tv.command("luna-send -n 1 luna://com.webos.applicationManager/dev/listApps '{}' 2>&1", timeout=30)
        if APP_ID not in listing:
            raise RuntimeError("installed app was not registered")
        role_path = f"/var/palm/ls2-dev/roles/pub/{APP_ID}.json"
        role_exists = tv.command(f"test -f {role_path} && echo yes || echo no", timeout=10).strip()
        if role_exists != "yes":
            role = {
                "role": {
                    "exeName": "/usr/bin/WebAppMgr",
                    "appId": APP_ID,
                    "type": "devmode",
                    "allowedNames": [APP_ID, ""],
                },
                "permissions": [
                    {
                        "service": APP_ID,
                        "outbound": ["org.webosbrew.hbchannel.service"],
                        "inbound": [],
                    }
                ],
            }
            encoded_role = base64.b64encode(json.dumps(role, indent=2).encode("utf-8")).decode("ascii")
            tv.command(
                "mkdir -p /var/palm/ls2-dev/roles/pub && printf '%s' '"
                + encoded_role
                + f"' | base64 -d > {role_path} && chmod 644 {role_path}",
                timeout=15,
            )
            print("role_fallback=created")
        else:
            print("role_fallback=already-present")
        print("registered=" + APP_ID)
    finally:
        tv.close()


if __name__ == "__main__":
    main()
