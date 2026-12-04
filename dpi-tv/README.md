# Jarvis DPI TV 1.2.1

TV-first приложение обхода DPI для YouTube на LG webOS. Работает локально на телевизоре, без VPN-сервера и подписок.

- Платформа: LG webOS 6.5.3, armv7l (нужны root и Homebrew Channel).
- Package ID: `com.github.indi3773-jpg.jarvisdpi` (новый ID по требованию Homebrew-каталога; ставится рядом с прежней сборкой `com.rupleide.netfix.lg`).
- Транспорт: DNS 127.0.0.2:53 → SNI-прокси 127.0.0.1:80/443 → SOCKS5 ByeDPI 127.0.0.1:1080.
- Стратегии: 85 встроенных из NetFix Mobile 1.0.7 + локальный скан на телевизоре.
- IPK: [com.github.indi3773-jpg.jarvisdpi_1.2.1_all.ipk](https://github.com/indi3773-jpg/jarvis-vpn/releases/download/dpi-v1.2.1/com.github.indi3773-jpg.jarvisdpi_1.2.1_all.ipk)
- SHA-256: `4f51c2c97256a8e95e990ac789ba5b347b82a15feb09cdb37ca05a0e912e609e`
- Версия 1.2.0 снята с публикации как сломанная.

## Что нового в 1.2.1

- В `control` добавлены поля webOS (`webOS-Package-Format-Version`, `webOS-Packager-Version`, `Installed-Size`), а в IPK — `usr/palm/packages/.../packageinfo.json`. Это закрывает известную причину ошибки `ipk verified failed` при установке через `appInstallService`.
- Локальный мост `127.0.0.1:18080` входит в IPK. `postinst` предусматривает автозапуск `93-jarvis-bridge`, `prerm` останавливает мост. На проверенном телевизоре `appInstallService` не выполняет `postinst`, поэтому приложение использует резервный путь через Homebrew/Luna; работоспособность проверена именно в этом режиме.
- Мост принимает только команды `control.js` и `start.sh`/`stop.sh` этого приложения; произвольные команды отклоняются.
- Приложение само повторяет загрузку настроек и обновляет их при входе в «Стратегии»; добавлен cache-bust `?v=4`.
- Во время остановки интерфейс показывает «Остановка…», а не «Запуск…».
- Текстовые файлы IPK собираются с LF, shell-скрипты — исполняемыми.

## Статус

Версия 1.2.1 проверена 4 декабря 2026 на реальном телевизоре LG webOS 6.5.3:
установка через `appInstallService` завершилась `statusValue: 30`, интерфейс
загрузил 85 стратегий, запуск поднял ByeDPI и DNS/SNI-прокси, остановка вернула
системный DNS `::1`/`127.0.0.1` и сняла bind-монтирования. Для отката остаётся
Jarvis DPI 1.0.5 (`com.jarvis.dpi`).

Подробный отчёт: [EXPERIMENTAL-VERSION.md](EXPERIMENTAL-VERSION.md). Манифест сборки: [artifacts/build-manifest.json](artifacts/build-manifest.json).

## Возможности

- Разделы Home, Strategies, Settings, Info с крупным D-pad-фокусом.
- Сканирование и проверка стратегий прямо на ТВ.
- DNS-настройки, избранное, диагностика простым языком.
- Экспорт/импорт настроек, автозапуск, донат с QR-кодом.
- Без Android VpnService/TUN, Telegram-активации, APK-обновлений и системного прокси.

## Установка

1. Скачайте IPK из релиза `dpi-v1.2.1` или возьмите из `artifacts/`.
2. Установите через Homebrew Channel или Developer Mode.
3. Запустите приложение на ТВ и нажмите кнопку питания.

## Важно

- Jarvis DPI TV и Jarvis DPI 1.0.5 используют общий транспортный контур: одновременно запускайте только одно DPI-приложение.
- Удалённого каталога стратегий нет; новые стратегии появляются с новой сборкой IPK или через локальный скан.

## Сборка

Требуется Windows + Python с Pillow.

```bash
cd dpi-tv
python build_ipk.py
```

IPK появится в `artifacts/`. Установка на ТВ по telnet: `python install_tv.py <ipk>`; пароль ТВ передаётся только через переменную окружения `TV_PASSWORD` и в репозиторий не попадает.

## Компоненты и лицензии

- Jarvis DPI TV распространяется по **GPL-3.0** как порт идей и стратегий NetFix Mobile: полный текст в [LICENSE](LICENSE).
- ByeDPI (ciadpi) — MIT, https://github.com/hufrea/byedpi
- NetFix Mobile — уведомление в [transport/licenses/NetFix-NOTICE.txt](transport/licenses/NetFix-NOTICE.txt)
- Тексты лицензий: [transport/licenses](transport/licenses)
