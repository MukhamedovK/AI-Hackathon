# MarketGuard AI — API contract

Base URL: `https://<python-render-service>`

## GET /health

Публичный health check. Возвращает, например:

```json
{"status":"healthy","service":"MarketGuard AI","version":"0.2.0"}
```

## POST /analyze

Требует заголовок:

```http
x-marketguard-key: <MARKETGUARD_API_KEY>
Content-Type: application/json
```

Тело запроса:

```json
{
  "offers": [
    {
      "seller_id": "seller_1",
      "item_id": "item_1",
      "item_name": "Test Rice",
      "category": "Food",
      "comparison_level": "A",
      "price": 18000,
      "currency": "UZS",
      "unit": "kg",
      "quantity": 1,
      "attributes": {"brand": "TestBrand", "quality": "standard"},
      "history": [
        {"date": "2026-11-27", "price": 17000},
        {"date": "2026-11-29", "price": 17500},
        {"date": "2026-12-01", "price": 18000}
      ],
      "as_of": "2026-12-03",
      "previous_price": 17500,
      "price_change_date": "2026-12-01",
      "claimed_old_price": 20000
    }
  ]
}
```

`offers` — массив максимум из 5000 объектов. Для каждого объекта обязательны `seller_id`, `item_name`, `category`, `comparison_level`, `price`, `unit`, `quantity`. `currency` по умолчанию `UZS`. `attributes` должен быть объектом.

## POST /train/anomaly

Требует тот же заголовок `x-marketguard-key`.

```json
{
  "baseline_rows": [
    {"feature_1": 1.2, "feature_2": 0.4},
    {"feature_1": 1.1, "feature_2": 0.5}
  ]
}
```

Требуется от 10 до 10000 строк. Каждая строка — числовые признаки одной и той же структуры. В production этот endpoint использовать только после согласования реальной схемы признаков и набора baseline. В текущей версии модель хранится в памяти процесса, не персистентна и сбрасывается после перезапуска.

## HTTP статусы

- `200` — анализ выполнен;
- `401` — неверный/отсутствующий ключ;
- `422` — некорректные входные данные;
- `503` — `MARKETGUARD_API_KEY` не настроен или короче 32 символов;
- `500` — внутренняя ошибка анализа (без подробностей stack trace в ответе).
