# Upstream base IPK

The heavy build is based on the official ProxyTune 2.4.0 IPK:

- Source: https://github.com/sobolevcode/ProxyTune
- Release: https://github.com/sobolevcode/ProxyTune/releases/tag/v2.4.0
- File: `com.proxytune_2.4.0_all.ipk`
- SHA-256: `b64a71479cb6b70343701ec16093d7f4475a757a7c37c7de6a8b747f33ab5391`

The file is not stored in this repository. `build/build_ipk.py` downloads it on
first run and verifies the pinned SHA-256 before building.
