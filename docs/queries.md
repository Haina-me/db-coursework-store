# OLAP

## Зміст

- [запит 1 (Тетяна)](#запит-1)
- [запит 2 (Софія)](#запит-2)
- [запит 3 (Ярослава)](#запит-3)
- [запит 4 (Анастасія)](#запит-4)

## запит 1

```sql

```

**Результат:**

**Опис:**

## запит 2

```sql

```

**Результат:**

**Опис:**

## запит 3

```sql
WITH shipping_sales AS (
  SELECT
    o.shipping_method,
    p.product_id,
    p.name AS product_name,
    COUNT(DISTINCT op.order_id)::int AS orders_count,
    SUM(op.quantity)::int AS units_sold,
    SUM(op.quantity * op.price_at_purchase)::numeric(12, 2) AS product_revenue
  FROM order_product op
  JOIN orders o
    ON o.order_id = op.order_id
  JOIN product p
    ON p.product_id = op.product_id
  WHERE o.status <> 'Cancelled'
    AND (?::shipping_method_enum IS NULL OR o.shipping_method = ?::shipping_method_enum)
  GROUP BY
    o.shipping_method,
    p.product_id,
    p.name
  HAVING SUM(op.quantity * op.price_at_purchase) > ?::numeric
)
SELECT
  shipping_method,
  product_id,
  product_name,
  orders_count,
  units_sold,
  product_revenue,
  SUM(product_revenue) OVER (PARTITION BY shipping_method)::numeric(12, 2) AS shipping_total_revenue,
  ROUND(
    (product_revenue / NULLIF(SUM(product_revenue) OVER (PARTITION BY shipping_method), 0)) * 100,
    2
  ) AS revenue_share_pct,
  DENSE_RANK() OVER (
    PARTITION BY shipping_method
    ORDER BY product_revenue DESC, units_sold DESC
  )::int AS rank_in_shipping_method
FROM shipping_sales
ORDER BY
  shipping_method,
  rank_in_shipping_method,
  product_name;
```

**Результат:**

*Примітка: таблиця ілюструє формат виводу для фільтра shippingMethod = 'Нова Пошта' та minRevenue = 0 на замовленнях status <> 'Cancelled'.*

**Опис:**

Запит формує рейтинг товарів за виручкою в розрізі способів доставки для нескасованих замовлень із підтримкою фільтрації за методом доставки та мінімальною виручкою. У CTE shipping_sales об'єднуються таблиці order_product, orders та product, підраховуються кількість замовлень, кількість проданих одиниць і виручка, умова HAVING відсікає позиції з виручкою, меншою за заданий поріг. Потім SELECT застосовує віконні функції SUM() OVER (PARTITION BY shipping_method) і DENSE_RANK() для обчислення загальної виручки каналу доставки, частки товару у відсотках і його рангу всередині способу доставки.

## запит 4

```sql

```

**Результат:**

**Опис:**

## запит 1

```sql

```

**Результат:**

**Опис:**
