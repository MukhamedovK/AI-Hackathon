# Инструкция backend-разработчику MarketWatch

## 1. Цель

Подключить MarketGuard AI к существующему Node.js backend так, чтобы анализ был доступен только из Admin. Customer frontend не должен обращаться к Python API напрямую.

## 2. Обязательный поток данных

1. Admin отправляет запрос на существующий Node.js backend endpoint, защищённый текущими middleware аутентификации и `requireAdmin`.
2. Node.js backend получает из текущей MongoDB активные предложения и исторические наблюдения цен.
3. Backend нормализует каждое предложение в объект, описанный в `API_CONTRACT_RU.md`.
4. Backend вызывает Python `POST /analyze` с `x-marketguard-key`.
5. Backend возвращает результат Admin UI.

Python-сервис не должен иметь прямое подключение к MongoDB. Источник истины — существующая база MarketWatch.

## 3. Переменные окружения

### Python Render service

- `MARKETGUARD_API_KEY` — длинный случайный секрет (минимум 32 символа).

### Node.js backend Render service

- `MARKETGUARD_API_URL` — HTTPS origin Python-сервиса, например `https://marketguard-ai-example.onrender.com` (без `/analyze`).
- `MARKETGUARD_API_KEY` — то же значение, что в Python Render.

Не добавлять эти значения в Admin Vercel или Client Vercel. API key никогда не должен попадать в JavaScript bundle, HTML, localStorage или запросы браузера.

## 4. Пример вызова из Node.js

```js
const response = await fetch(`${process.env.MARKETGUARD_API_URL}/analyze`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'x-marketguard-key': process.env.MARKETGUARD_API_KEY,
  },
  body: JSON.stringify({ offers }),
  signal: AbortSignal.timeout(30000),
});

if (!response.ok) {
  const details = await response.text();
  throw new Error(`MarketGuard API error ${response.status}: ${details}`);
}

const analysis = await response.json();
```

Добавьте обработку сетевого timeout/ошибок и безопасное логирование без вывода секрета. Не возвращайте внутренние stack traces клиенту.

## 5. Доступ и безопасность

- Оставить существующие `authenticate` и `requireAdmin` на Node.js route.
- Не создавать публичный proxy endpoint без admin-проверки.
- Ограничивать размер/количество данных: Python API принимает максимум 5000 offers за запрос.
- Не отправлять персональные данные покупателей: движку нужны только данные о товаре, продавце, цене, единице, количестве и история цен.
- Секреты задаются в Render Environment, не коммитятся в Git.

## 6. Формирование offer из существующей БД

Обязательные поля:
- `seller_id`: стабильный идентификатор продавца из существующей модели;
- `item_name`: название товара;
- `category`: категория;
- `comparison_level`: `A`, `B`, `C` или `D`;
- `price`: положительная числовая цена;
- `unit`: единица (`kg`, `g`, `l`, `ml`, `piece`, `шт`, `dona`, `m`, `cm` и т. п.);
- `quantity`: положительное числовое количество, к которому относится цена.

Дополнительные поля:
- `currency` (по умолчанию UZS);
- `branch_id`;
- `attributes` — объект характеристик для сопоставления точных товаров;
- `source`;
- `item_id` — идентификатор товара для отчёта;
- `history` — массив `{ "date": "YYYY-MM-DD", "price": 123 }`;
- `as_of` — дата среза `YYYY-MM-DD`;
- `previous_price` — предыдущая цена, если доступна;
- `price_change_date` — дата изменения цены;
- `claimed_old_price` — заявленная старая цена для проверки скидки.

### Уровни сопоставления

- `A` — тот же точный товар/модель/артикул; для группы должны совпадать название, attributes, нормализованная единица и валюта.
- `B` — тип товара и категория; группировка более широкая, перед выводами нужно учитывать качество/бренд/характеристики.
- `C` — стандартизированная измеримая услуга.
- `D` — индивидуальная услуга; автоматически не сравнивается, требуется ручное сопоставление объёма работ.

Не назначайте `A` только потому, что названия похожи. Используйте реальные идентификаторы/атрибуты из MarketWatch.

## 7. Интерпретация результата

В ответе есть `summary`, `offers`, `comparison_groups`, `coordination` и `notice`.

- `comparison_groups` — группы предложений, прошедшие проверку сопоставимости.
- `price_monitor` и `trend` появляются при переданной истории.
- `discount` появляется при наличии истории и `claimed_old_price`.
- `coordination` требует `previous_price` для нескольких сопоставимых продавцов с датами изменений.
- `anomaly` будет `unknown`, пока модель не обучена и не переданы валидные `anomaly_features`.

Не показывать `unknown` как отсутствие риска. Это означает недостаточность данных/модели. Любые сигналы требуют человеческой проверки.

## 8. Развёртывание

1. Backend-разработчик размещает папку сервиса на Render как отдельный Python Web Service.
2. Проверяет `/health`.
3. Настраивает секреты в двух Render services.
4. Реализует admin-only Node.js endpoint.
5. Проверяет успешный запрос с тестовыми данными.
6. Только после проверки подключает Admin UI.

Не менять Client frontend. Не удалять/не мигрировать существующие коллекции MongoDB.
