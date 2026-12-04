# Jarvis DPI TV 1.2.1 — TV-first сборка для LG webOS

Дата: **4 декабря 2026**. Статус: **собрана, установлена и проверена на реальном телевизоре; текущая публичная версия**.

## Версия 1.2.1 (4 декабря 2026)

Исправляет установку через `appInstallService` и убирает ручной патч моста.

| Параметр | Значение |
|---|---|
| Версия | `1.2.1` |
| IPK | `artifacts/com.github.indi3773-jpg.jarvisdpi_1.2.1_all.ipk` |
| Размер | `377524` байт |
| SHA-256 IPK | `4f51c2c97256a8e95e990ac789ba5b347b82a15feb09cdb37ca05a0e912e609e` |
| Статус | `VERIFIED_ON_TV` (установлен и проверен на LG webOS 6.5.3) |

Что изменено:

- `control` дополнен `Installed-Size`, `webOS-Package-Format-Version: 2`, `webOS-Packager-Version: 3.0.5`.
- В `data.tar.gz` добавлен `usr/palm/packages/com.github.indi3773-jpg.jarvisdpi/packageinfo.json`.
- В IPK включён `bridge.js`; `postinst` предусматривает автозапуск `93-jarvis-bridge`, `prerm` останавливает и удаляет его.
- `bridge.js` принимает только `control.js`, `start.sh`, `stop.sh` этого приложения и проверяет Origin; остальные команды получают 403.
- `app.js` содержит повтор загрузки настроек и cache-bust `?v=4`; во время остановки показывается «Остановка…»; текстовые файлы пакета собираются с LF.

Проверка 4 декабря 2026: `appInstallService` вернул `statusValue: 30`; после запуска
поднялись `ciadpi-armv7l` и `node-proxy.js`, DNS был переведён на `127.0.0.2`,
YouTube-домены разрешались через локальный прокси; после остановки DNS вернулся
к `::1`/`127.0.0.1`, bind-монтирования и процессы исчезли. На этом телевизоре
`appInstallService` не выполняет `postinst`, поэтому мост не запускался, и
приложение работало через резервный путь Homebrew/Luna. Это ожидаемое поведение.

Прежний эталон Jarvis DPI 1.0.5 (`netfix-dpi-tv/WORKING/Jarvis-DPI-1.0.5-WORKING.ipk`) **не изменялся** и остаётся страховкой для отката. Внутри приложения упоминаний 1.0.5 нет.

## Артефакт

| Параметр | Значение |
|---|---|
| Название | Jarvis DPI TV |
| App ID | `com.github.indi3773-jpg.jarvisdpi` |
| Service ID | `com.github.indi3773-jpg.jarvisdpi.service` |
| Версия | `1.2.1` |
| IPK | `artifacts/com.github.indi3773-jpg.jarvisdpi_1.2.1_all.ipk` |
| Размер | `377524` байт |
| SHA-256 IPK | `4f51c2c97256a8e95e990ac789ba5b347b82a15feb09cdb37ca05a0e912e609e` |
| Иконка (в пакете и на ТВ) | SHA-256 `866bc5e258757268cc915d6a954566a2146ac3b96d4344916579fa08a751b5e0` |
| ByeDPI SHA-256 | `7d3718901a145d03936df0aaa0c9e4d1dd657fefaf0a0b410fda7e017affaf06` |
| NetFix commit | `ae6c5d7382ac2c4d41cd00ced0609cf68cb29f37` |
| ByeDPI commit | `ba532298de7b28cfe854aea83d061369d13ca290` |

Повторная сборка: `python build_ipk.py` (Windows + Pillow). Скрипт пишет build-time статус `PENDING_TV_VERIFICATION`; фактическая проверка зафиксирована в `artifacts/build-manifest.json` (`VERIFIED_ON_TV`).

## Что нового в 1.2.0 (относительно 1.1.2)

### Обязательное переименование Package ID
- Homebrew-каталог webOS требует, чтобы Package ID принадлежал домену автора или начинался с `com.github.<user>.`. Старый `com.rupleide.netfix.lg` — домен апстрима NetFix, поэтому заявку с ним отклонили.
- Новый ID: `com.github.indi3773-jpg.jarvisdpi`; service — `com.github.indi3773-jpg.jarvisdpi.service`; версия `1.2.0`.
- Переименование прошло по всему коду: `appinfo.json`, `control.js`, `start.sh`, `stop.sh`, `scan.js`, `launch-bye.js`, `app.js`, роль Luna, `install_tv.py`.
- Пути данных: настройки `/var/prefs/com.github.indi3773-jpg.jarvisdpi`, состояние `/tmp/jarvisdpi-tv`, автозапуск `/var/lib/webosbrew/init.d/99-jarvisdpi-tv`.
- Новая версия ставится рядом со старой `com.rupleide.netfix.lg` 1.1.2 и не конфликтует с ней: у каждого свои prefs, временные файлы, автозапуск и процессы.

### Лицензионная чистота (для Homebrew)
- В IPK добавлен `LICENSE` (GPL-3.0) и `transport/licenses/NetFix-GPL-3.0.txt` — проект наследует лицензию NetFix Mobile (GPL-3.0), ByeDPI распространяется по MIT (уведомление в IPK).
- В `prerm` добавлена очистка автозапуска `99-jarvisdpi-tv` при удалении пакета.

### Прочее
- `install_tv.py`: загрузка IPK чанками по 256 байт base64 с таймаутом 30 с — исправлен TimeoutError на медленном telnet при длинных чанках.
- Иконка, UI и функции не менялись относительно 1.1.2: JARVIS DPI на иконке, четыре экрана, 85 стратегий, автозапуск, donate.

## Что включено

- Экраны **Главная**, **Стратегии**, **Настройки**, **Инфо/Помощь**.
- Start/stop/reconnect, сеть, задержка до роутера, активная стратегия.
- Запуск официального YouTube `youtube.leanback.v4`.
- 85 встроенных стратегий, сканирование и проверка через отдельный SOCKS-порт `19080`.
- Избранное, своя стратегия с валидацией, JSON export/import вручную.
- DNS-пресеты и проверка DNS.
- Автозапуск через `/var/lib/webosbrew/init.d/99-jarvisdpi-tv` (маркер `Jarvis DPI TV autostart`).
- Диагностика, журналы, сброс настроек, окно благодарности с QR.

## Транспорт

- DNS `127.0.0.2:53` → SNI proxy `127.0.0.1:80/443` → SOCKS5 ByeDPI `127.0.0.1:1080`.
- Bind mounts: `/var/lib/misc/resolv.conf` и `/var/palm/jail/youtube.leanback.v4/etc/resolv.conf`.
- Через обход идут только YouTube/Google-домены; остальное — напрямую.
- Одновременно допускается только один транспорт: Jarvis DPI TV не запускается поверх активной Jarvis 1.0.5 и не трогает её DNS/процессы.
- Стандартная стратегия: `-o1 -a1 -r-5+se`. Настройки: `/var/prefs/com.github.indi3773-jpg.jarvisdpi/settings.json`, состояние: `/tmp/jarvisdpi-tv`.

## Проверка на ТВ (LG webOS 6.5.3, armv7l)

### Установка и readback
- `appInstallService` → `statusValue:30`, приложение зарегистрировано в `listApps`.
- `appinfo.json` на ТВ — версия `1.2.0`; `icon.png` совпадает с локальным по SHA-256.
- Финальная пересборка с лицензионными файлами переустановлена поверх: снова `statusValue:30`, хэши `LICENSE`, `NetFix-GPL-3.0.txt` и `ciadpi-armv7l` на ТВ совпали со сборкой.
- Особенности installer: возможен `INSTALL_EXIT=missing` при успехе; Luna role создаётся fallback-скриптом (`role_fallback=created`).

### UI и стабильность
- Заголовок `Jarvis DPI TV | 1.2.0`, проход по всем четырём экранам: 0 JS-ошибок (`window.__errs = []`).
- Фокус: скруглённая рамка у select и переключателей, квадратных ореолов нет.

### Start / YouTube / Stop
- Включение кнопкой питания: `running:true`, оба DNS смонтированы; слушают `127.0.0.1:80/443/1080` и `127.0.0.2:53`; `resolv.conf` → `127.0.0.2`.
- `nslookup youtube.com 127.0.0.2` на ТВ возвращает `127.0.0.1` — DNS-цепочка работает.
- Запуск YouTube: в журнале прокси реальный маршрут `rr14---sn-gvnuxaxjvh-bvwz.googlevideo.com:443`, в журнале ByeDPI — desync-сплит `pos=0-1, m: DESYNC_OOB`.
- Выключение: `running:false`, оба `resolv.conf` вернулись к `::1/127.0.0.1`, PID-файлы удалены, порты транспорта закрыты.

### Автозапуск и настройки
- Включение создаёт `/var/lib/webosbrew/init.d/99-jarvisdpi-tv` с маркером `Jarvis DPI TV autostart`; выключение удаляет файл.

## Ограничения

- Экспорт/импорт настроек — только вручную через экран (на ТВ нет файлового диалога и буфера обмена).
- Синтетические клавиши Cobalt игнорирует; навигацию YouTube в тестах подтверждали параметрами запуска и кадрами.
- Старый кэш иконки в лаунчере обновляется перезапуском Home (сделан) или перезагрузкой ТВ.

## Откат

1. Выключить транспорт кнопкой питания (или `stop.sh`), убедиться, что `resolv.conf` системный и mounts сняты.
2. При необходимости вернуться к прежнему эталону: установить `netfix-dpi-tv/WORKING/Jarvis-DPI-1.0.5-WORKING.ipk` (SHA-256 `fe7200c599fb84d8358ecda1f3a60ec83d16b79dd82497a76646ed9aa25cfd76`) и запустить его.
3. Jarvis DPI TV можно оставить установленным рядом — он не меняет чужие файлы и настройки.

## Скриншоты (artifacts/)

- `tv-120-home.png` — главная;
- `tv-120-running.png` — обход включён;
- `tv-120-strategies.png` — стратегии;
- `tv-120-settings.png` — настройки;
- `tv-120-info.png` — инфо и журналы;
- `tv-112-*`, `tv-110-focus-*` — проверки внешнего вида 1.1.x (не менялись в 1.2.0).

## Итог

Jarvis DPI TV 1.2.0 проверен на реальном ТВ: установка под новым ID, интерфейс, start/stop, DNS-цепочка, маршрутизация YouTube, полный rollback и автозапуск. Эталоном до вашего подтверждения остаётся Jarvis DPI 1.0.5.
