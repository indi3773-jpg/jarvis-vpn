# Upstream base IPK

The heavy build uses an official upstream 2.4.0 IPK.

- File: `base-2.4.0_all.ipk` (not stored in this repository)
- SHA-256: `b64a71479cb6b70343701ec16093d7f4475a757a7c37c7de6a8b747f33ab5391`

`build/build_ipk.py` downloads the base IPK on first run and verifies the
pinned SHA-256 before building.
