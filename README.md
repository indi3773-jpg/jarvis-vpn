# Jarvis VPN

VPN-клиенты и DPI-обход для LG webOS в одном репозитории.

| Версия | Папка | Главное |
|---|---|---|
| Тяжёлая | `heavy/` | **VPN + WG** — Xray и AmneziaWG, подписки, диагностика |
| Облегчённая | `light/` | **ПРЯМЫЕ ССЫЛКИ ИЗ TELEGRAM** — VLESS, Trojan, VMess, Shadowsocks |
| Jarvis DPI TV | `dpi-tv/` | **DPI-ОБХОД YOUTUBE** — ByeDPI, 85 стратегий, DNS-транспорт |

## Скачать

- Тяжёлая Jarvis VPN 3.0.12: [com.proxytune_3.0.12_all.ipk](releases/com.proxytune_3.0.12_all.ipk)
- Облегчённая Jarvis VPN 3.0.69: [vless.m.vpn_3.0.69_all.ipk](releases/vless.m.vpn_3.0.69_all.ipk)
- Jarvis DPI TV 1.2.0: [com.github.indi3773-jpg.jarvisdpi_1.2.0_all.ipk](releases/com.github.indi3773-jpg.jarvisdpi_1.2.0_all.ipk)
- Контрольные суммы: [SHA256SUMS.txt](releases/SHA256SUMS.txt)

## Установка

1. Скачайте нужный IPK.
2. Установите его через Homebrew Channel или Developer Mode.
3. Для работы требуются root-права и Homebrew Channel.
4. После установки откройте приложение на ТВ.

## Поддержка разработчика

Если Jarvis VPN помог вам, можно отблагодарить разработчика.

![QR-код поддержки](docs/support-qr.png)

Обратная связь: [@Meg_Di](https://t.me/Meg_Di)

## Сборка

Тяжёлая версия:
```bash
cd heavy
python build/patch_service.py
python build/build_ipk.py
```

Облегчённая версия:
```bash
cd light
python build/build_vless_ipk.py
```

Jarvis DPI TV:
```bash
cd dpi-tv
python build_ipk.py
```

Для своей сборки создайте `donation.local.json` по образцу `donation.local.example.json`. Этот файл не публикуется.

## Homebrew Channel

Готовые файлы заявки находятся в папке [homebrew/](homebrew/README.md).

## Лицензии

- Тяжёлая версия основана на ProxyTune и распространяется по GPL-3.0: [heavy/LICENSE](heavy/LICENSE).
- Облегчённая версия: [light/LICENSE](light/LICENSE).
- Jarvis DPI TV использует ByeDPI (MIT) и материалы NetFix Mobile: [dpi-tv/transport/licenses](dpi-tv/transport/licenses).
- Сведения о сторонних компонентах: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
