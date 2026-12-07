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

<p align="center"><b>Версия 3.0.14 · проверена на телевизоре</b></p>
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

<p align="center"><b>Версия 1.2.1 · проверена на телевизоре</b></p>
</td>
</tr>
</table>

---

## Скачать

| Приложение | Версия | IPK | SHA-256 |
|---|---|---|---|
| **Jarvis VPN** | 3.0.14 | [Jarvis-VPN_3.0.14_all.ipk](https://github.com/indi3773-jpg/jarvis-vpn/releases/download/vpn-v3.0.14/Jarvis-VPN_3.0.14_all.ipk) | `76b7d74079269df37c08dc31d9f07c90cb2db75367542dcd63cf4047fd365b63` |
| **Jarvis DPI TV** | 1.2.1 | [com.github.indi3773-jpg.jarvisdpi_1.2.1_all.ipk](https://github.com/indi3773-jpg/jarvis-vpn/releases/download/dpi-v1.2.1/com.github.indi3773-jpg.jarvisdpi_1.2.1_all.ipk) | `4f51c2c97256a8e95e990ac789ba5b347b82a15feb09cdb37ca05a0e912e609e` |

Старые сборки **3.0.12** и **1.2.0** сняты с публикации как сломанные: после установки не запускался сервис, из-за чего у VPN не появлялся QR-код телефонной панели, а DPI мог не устанавливаться через `appInstallService`.

Новые сборки проверены 4 декабря 2026 на телевизоре LG webOS 6.5.3:
VPN 3.0.14 сохраняет ссылку, показывает QR, открывает телефонную панель и чисто
запускает/останавливает Xray; DPI 1.2.1 устанавливается, запускает ByeDPI и
после остановки полностью возвращает системный DNS. В интерфейсе VPN и на
телефонной панели остался только бренд Jarvis VPN.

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

## Другие проекты

**Volya** — лёгкий обход YouTube и Discord для Windows: одна кнопка, без ключей, VPN и TUN.
Репозиторий: [indi3773-jpg/volya](https://github.com/indi3773-jpg/volya)

---

## Поддержка

Если приложение помогло, можно поблагодарить разработчика.

<img src="docs/support-qr.png" alt="QR-код для поддержки" width="190">

Обратная связь: [@Meg_Di](https://t.me/Meg_Di)

---

## Совместимость и ограничения

Проект проверен на **одном телевизоре**: LG webOS 6.5.3, ARMv7, root и Homebrew Channel.
Это не гарантия работы на другой модели, другой версии webOS или на телевизоре без root.

Обязательные условия:

- Нужны **root и Homebrew Channel**. Одного Developer Mode недостаточно: приложение не сможет управлять DNS, сервисами и сетевыми маршрутами.
- **Jarvis VPN** использует Node, Luna-сервис и встроенные бинарники Xray/AmneziaWG для ARM и ARM64. На старых webOS поведение сервисов и определение сетевого интерфейса может отличаться.
- **Jarvis DPI TV** содержит ByeDPI, собранный под **ARMv7**. На ARM64-среде он может не запуститься.
- DPI привязан к системным путям `resolv.conf` и jail YouTube. На другой версии webOS эти пути могут отличаться.
- На проверенном ТВ `appInstallService` не выполняет `postinst`, поэтому DPI работает через резервный путь Homebrew/Luna. Если hbchannel на телевизоре не работает, может потребоваться настройка.
- Автозапуск после перезагрузки и восстановление после аварийного выключения отдельно не гарантируются.
- Не запускайте одновременно два приложения, которые меняют сеть или DNS.

Ориентировочная оценка совместимости (субъективная, **не гарантия**):

| Сценарий | VPN | DPI |
|---|---:|---:|
| Похожий LG webOS 4–6, ARMv7, Homebrew работает | 80–90% | 65–80% |
| Root есть, модель и версия webOS неизвестны | 60–75% | 40–60% |
| Только Developer Mode, без root | 0% | 0% |
| Обычный телевизор без root/Homebrew | ~0% | ~0% |

Если приложение не запустилось, для диагностики нужны: модель ТВ, версия webOS, способ установки и экспорт логов из приложения. Точечная доработка может понадобиться не каждому телевизору, а отдельным версиям webOS и архитектурам.

- Лёгкая VPN-сборка 3.0.69 снята с публикации и больше не поддерживается.
- Официальный магазин LG такие приложения не принимает: им нужен root.

---

## Лицензии

| Компонент | Лицензия |
|---|---|
| Jarvis VPN | GPL-3.0, производная сборка |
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

Сборка сама скачивает официальный базовый IPK и проверяет его SHA-256. Готовый файл появится в `heavy/artifacts/`.

### Jarvis DPI TV

```bash
cd dpi-tv
python build_ipk.py
```

Нужен Windows и Python с Pillow. Готовый файл появится в `dpi-tv/artifacts/`.

### Структура

- `heavy/` — исходники и сборка Jarvis VPN
- `dpi-tv/` — исходники и сборка Jarvis DPI TV
- `homebrew/` — файлы заявки для Homebrew Channel
- `docs/` — иконки и скриншоты

</details>
