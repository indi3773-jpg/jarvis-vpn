<p align="center">
  <img src="docs/banner.svg" alt="Jarvis TV — VPN и DPI для LG webOS" width="100%">
</p>

<h1 align="center">Jarvis TV</h1>

<p align="center">
  Два приложения для LG webOS: полный VPN и локальный обход DPI для YouTube.<br>
  Всё работает на телевизоре, без подписок и облачных аккаунтов.
</p>

<p align="center">
  <b>Нужны root-права и Homebrew Channel.</b><br>
  Это не приложения из официального магазина LG.
</p>

---

## Что выбрать

| Приложение | Для чего | Как работает |
|---|---|---|
| **Jarvis VPN** | Полный VPN для телевизора: YouTube, браузер и другие приложения | Xray + AmneziaWG, подписки и прямые ссылки, режим «только YouTube» или «весь телевизор» |
| **Jarvis DPI TV** | Только обход блокировки YouTube | Локальный ByeDPI на телевизоре, без VPN-сервера и подписок |

Если нужен именно YouTube без VPN — берите **Jarvis DPI TV**.  
Если нужен полноценный VPN для всего телевизора — берите **Jarvis VPN**.

---

## Приложения

<table>
<tr>
<td width="50%" valign="top">
<p align="center"><img src="docs/heavy-icon.png" width="112" alt="Jarvis VPN"></p>
<h3 align="center">Jarvis VPN</h3>
<p align="center"><b>VPN + WG</b></p>

<ul>
<li>Xray и AmneziaWG в одном приложении</li>
<li>VLESS, Trojan, VMess, Shadowsocks, SOCKS5</li>
<li>Прямые ссылки из Telegram и подписки</li>
<li>Режим «только YouTube» и «весь телевизор»</li>
<li>История серверов, диагностика и журнал</li>
<li>Управление с ТВ и телефона</li>
<li>Автозапуск после включения ТВ</li>
</ul>

<p align="center"><a href="https://github.com/indi3773-jpg/jarvis-vpn/releases/download/vpn-v3.0.12/com.proxytune_3.0.12_all.ipk"><b>Скачать Jarvis VPN 3.0.12</b></a></p>
</td>
<td width="50%" valign="top">
<p align="center"><img src="docs/dpi-tv-icon.png" width="112" alt="Jarvis DPI TV"></p>
<h3 align="center">Jarvis DPI TV</h3>
<p align="center"><b>DPI-ОБХОД YOUTUBE</b></p>

<ul>
<li>Локальный обход DPI, без VPN-сервера</li>
<li>85 встроенных стратегий и скан на ТВ</li>
<li>Крупный интерфейс для пульта</li>
<li>Избранное и понятная диагностика</li>
<li>Экспорт и импорт настроек</li>
<li>Автозапуск после включения ТВ</li>
<li>Донат с QR-кодом</li>
</ul>

<p align="center"><a href="https://github.com/indi3773-jpg/jarvis-vpn/releases/download/dpi-v1.2.0/com.github.indi3773-jpg.jarvisdpi_1.2.0_all.ipk"><b>Скачать Jarvis DPI TV 1.2.0</b></a></p>
</td>
</tr>
</table>

---

## Скачать

| Приложение | Версия | Размер | Файл |
|---|---:|---:|---|
| Jarvis VPN | 3.0.12 | 33,8 МБ | [com.proxytune_3.0.12_all.ipk](https://github.com/indi3773-jpg/jarvis-vpn/releases/download/vpn-v3.0.12/com.proxytune_3.0.12_all.ipk) |
| Jarvis DPI TV | 1.2.0 | 375 КБ | [com.github.indi3773-jpg.jarvisdpi_1.2.0_all.ipk](https://github.com/indi3773-jpg/jarvis-vpn/releases/download/dpi-v1.2.0/com.github.indi3773-jpg.jarvisdpi_1.2.0_all.ipk) |

Контрольные суммы: [releases/SHA256SUMS.txt](releases/SHA256SUMS.txt)

---

## Установка

1. Скачайте нужный IPK по ссылке выше.
2. Установите его через **Homebrew Channel** (установка IPK) или **Developer Mode**.
3. Откройте приложение на телевизоре.
4. Для **Jarvis DPI TV** нажмите кнопку питания на главном экране.
5. Для **Jarvis VPN** добавьте сервер из Telegram или подписку и включите VPN.

После установки приложение работает локально на телевизоре. Настройки и конфигурация VPN хранятся на самом ТВ.

---

## Как выглядит Jarvis DPI TV

<table>
<tr>
<td width="50%"><img src="docs/dpi-tv-home.png" alt="Главный экран Jarvis DPI TV" width="100%"><br><sub>Главный экран</sub></td>
<td width="50%"><img src="docs/dpi-tv-running.png" alt="Обход включён" width="100%"><br><sub>Обход включён</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/dpi-tv-strategies.png" alt="Стратегии" width="100%"><br><sub>Стратегии</sub></td>
<td width="50%"><img src="docs/dpi-tv-settings.png" alt="Настройки" width="100%"><br><sub>Настройки</sub></td>
</tr>
</table>

---

## Homebrew Channel

**Jarvis DPI TV** подготовлен для каталога Homebrew:

- Package ID: `com.github.indi3773-jpg.jarvisdpi`
- Лицензия: GPL-3.0, тексты лицензий включены в IPK
- Исходники и сборка: [dpi-tv/](dpi-tv/)
- Файлы заявки: [homebrew/](homebrew/)

Приём новых заявок в `webosbrew/apps-repo` сейчас временно приостановлен: команда не успевает проверять поток приложений и готовит проверочный pipeline. Заявка будет отправлена после открытия приёма. Ограничение репозитория мы не обходим.

**Jarvis VPN** распространяется напрямую с GitHub: у него другой Package ID и производная кодовая база, поэтому в Homebrew он пока не подаётся.

---

## Поддержка

Если приложение помогло, можно поблагодарить разработчика.

<img src="docs/support-qr.png" alt="QR-код для поддержки" width="190">

Обратная связь: [@Meg_Di](https://t.me/Meg_Di)

---

## Важно

- Приложения предназначены для **root-телевизоров LG** с Homebrew Channel.
- Не запускайте одновременно два приложения, которые меняют сеть или DNS.
- Перед экспериментами с DNS и VPN полезно сохранить текущие настройки.
- Лёгкая VPN-сборка 3.0.69 снята с публикации и больше не поддерживается.
- Официальный магазин LG такие приложения не принимает: им нужен root.

---

## Лицензии

| Компонент | Лицензия |
|---|---|
| Jarvis VPN | GPL-3.0, на основе ProxyTune |
| Jarvis DPI TV | GPL-3.0, порт идей и стратегий NetFix Mobile |
| ByeDPI (ciadpi) | MIT |
| Xray и AmneziaWG | Лицензии соответствующих проектов |

Подробности: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)

---

<details>
<summary><b>Сборка и структура репозитория</b></summary>

### Jarvis VPN

```bash
cd heavy
python build/build_ipk.py
```

Сборка сама скачивает официальный базовый IPK ProxyTune 2.4.0 и проверяет его SHA-256. Готовый файл появится в `heavy/artifacts/`.

### Jarvis DPI TV

```bash
cd dpi-tv
python build_ipk.py
```

Нужен Windows и Python с Pillow. Готовый файл появится в `dpi-tv/artifacts/`.

### Структура

- `heavy/` — исходники и сборка Jarvis VPN
- `dpi-tv/` — исходники и сборка Jarvis DPI TV
- `releases/` — актуальные IPK и контрольные суммы
- `homebrew/` — файлы заявки для Homebrew Channel
- `docs/` — иконки и скриншоты

</details>
