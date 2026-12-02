# Прототипы DAIS UI

Прочитай `AGENTS.md`. Команда `node scripts/workspace.mjs status` покажет готовность зависимостей, список экранов и последний вариант. Для настройки прочитай `.agents/skills/dais-setup/SKILL.md`. Если зависимости готовы, переходи к задаче.
CLI получает MCP из профиля или `.gigacode/settings.json`. VS Code использует `.gigacode_vsc/gigacode.jsonc`. Для проверки подключения вызови инструмент `dais-ui` в текущей сессии.
Навыки доступны в `.gigacode/skills`. Если клиент их не обнаружил, прочитай нужный файл в `.agents/skills`. Для HTML используй `dais-export-html`, для публикации по запросу — `dais-publish`.
