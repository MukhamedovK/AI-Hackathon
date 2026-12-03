# MarketGuard AI — пакет для backend-разработчика

Это отдельный Python-сервис анализа цен для интеграции с существующим backend проекта MarketWatch.

## Что внутри

- `api/` — HTTP API на FastAPI (`/health`, `/analyze`, `/train/anomaly`).
- `engine/` — нормализация предложений, сравнение цен, мониторинг истории, тренды и поиск синхронных изменений.
- `models/` — анализ подозрительных скидок и Isolation Forest.
- `tests/` — 35 автоматических тестов.
- `docs/BACKEND_INTEGRATION_RU.md` — инструкция backend-разработчику.
- `docs/API_CONTRACT_RU.md` — точный формат запросов и ответов.
- `examples/analyze-request.json` — пример запроса.
- `render.yaml` — пример конфигурации Render.

## Архитектура интеграции

`Admin Frontend → существующий Node.js Backend → этот Python API → результат обратно в Node.js → Admin Frontend`

Python-сервис не подключается напрямую к MongoDB и не должен вызываться из браузера. Backend-разработчик должен читать текущие записи/историю из существующей MongoDB, преобразовывать их в формат `offers` и отправлять запрос в Python API. Отдельная база цен не нужна.

## Локальный запуск

Требуется Python 3.12+ (на компьютере интегратора можно использовать Python 3.13, как при проверке этого пакета).

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
$env:MARKETGUARD_API_KEY = "вставьте-длинный-секрет-не-короче-32-символов"
python -m uvicorn api.app:app --host 127.0.0.1 --port 8000
```

Проверка в браузере:
- `http://127.0.0.1:8000/health`
- `http://127.0.0.1:8000/docs`

Для `POST /analyze` и `POST /train/anomaly` нужен HTTP-заголовок `x-marketguard-key` со значением `MARKETGUARD_API_KEY`. `/health` открыт для health check Render.

## Render

Создать отдельный Web Service из папки `marketguard-service` (или корня этого пакета, если репозиторий содержит только его):
- Runtime: Python
- Build command: `pip install -r requirements.txt`
- Start command: `uvicorn api.app:app --host 0.0.0.0 --port $PORT`
- Health check path: `/health`
- Environment variable: `MARKETGUARD_API_KEY` — секрет длиной не менее 32 символов

Если сервис лежит в подпапке общего Git-репозитория, укажите эту подпапку как Root Directory.

## Важно

- Не добавлять `MARKETGUARD_API_KEY` во frontend/Vercel и не отдавать его браузеру.
- Секрет хранится только в окружении Python Render и Node.js backend Render.
- Node.js backend вызывает `POST https://<python-service-host>/analyze` с заголовком `x-marketguard-key`.
- Не менять существующую авторизацию Admin и `requireAdmin`: проверка администратора должна оставаться на Node.js backend.
- Не создавать вторую базу цен: использовать существующие данные MarketWatch.
- Передавать реальные даты/историю только если они доступны; не генерировать историю искусственно в production.
- Ответы — предварительные сигналы для проверки человеком, а не доказательство сговора, манипуляции ценами или нарушения закона.
- Isolation Forest опционален. Для него нужны реальные baseline-данные и `anomaly_features` согласованной структуры. Не обучать модель на случайных/фиктивных признаках.
- В текущей реализации обученная Isolation Forest хранится в памяти процесса и теряется после перезапуска. Для production persistence потребуется отдельная доработка.

## Проверки пакета

35 unit-тестов пройдены успешно командой:

```powershell
python -m unittest discover -s tests -v
```
