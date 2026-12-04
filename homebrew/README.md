# Homebrew Channel: Jarvis DPI TV

Готовые файлы для каталога Homebrew Channel:

- `packages/com.github.indi3773-jpg.jarvisdpi.yml` — карточка приложения
- `com.github.indi3773-jpg.jarvisdpi.manifest.json` — манифест с IPK и SHA-256

## Статус

Старые сборки **Jarvis DPI TV 1.2.0** и **Jarvis VPN 3.0.12** сняты с публикации
как сломанные. Манифест обновлён на исправленную **1.2.1**, проверенную на
телевизоре; IPK опубликован в релизе `dpi-v1.2.1`.

Приём новых заявок в `webosbrew/apps-repo` временно приостановлен: команда
готовит проверочный pipeline. Заявку нельзя открыть через Pull Request, пока
ограничение действует. Обходить ограничение нельзя.

Когда приём откроется:

1. Проверить, что `packages/` в `webosbrew/apps-repo` всё ещё использует ту же схему.
2. Скопировать `packages/com.github.indi3773-jpg.jarvisdpi.yml` в свой fork.
3. Открыть Pull Request в `webosbrew/apps-repo`.
4. В описании PR указать проверку на реальном ТВ и ссылку на исходники.

## Почему только DPI TV

Jarvis DPI TV — самостоятельный проект с Package ID
`com.github.indi3773-jpg.jarvisdpi`, GPL-3.0 и полными текстами лицензий
внутри IPK.

Jarvis VPN в Homebrew пока не подаётся: он основан на ProxyTune и использует
Package ID `com.proxytune`, который относится к upstream-проекту. Для каталога
нужен отдельный Package ID и отдельное согласование производной сборки.
Jarvis VPN распространяется напрямую через GitHub Releases; сборка 3.0.13
проверена на ТВ и опубликована в релизе `vpn-v3.0.13`.
