# OLAP

## Зміст

- [запит 1 (Тетяна)](#запит-1)
- [запит 2 (Софія)](#запит-2)
- [запит 3 (Ярослава)](#запит-3)
- [запит 4 (Анастасія)](#запит-4)

## запит 1
```sql
with monthly as (
    select
        extract(year from o.order_date) as year,
        extract(month from o.order_date) as month,
        count(distinct o.order_id) as orders_count,
        count(distinct op.product_id) as unique_products_count,
        sum(op.quantity * op.price_at_purchase) as revenue
    from orders as o
    join order_product as op on op.order_id = o.order_id
    group by
        extract(year from o.order_date),
        extract(month from o.order_date)
    having sum(op.quantity * op.price_at_purchase) >= 0
)
select
    year,
    month,
    orders_count,
    unique_products_count,
    revenue,
    sum(orders_count) over (order by year, month) as cumulative_orders,
    sum(revenue) over (order by year, month) as cumulative_revenue
from monthly
order by year asc, month asc;
```

**Результат:**
![alt text](image.png)

**Опис:**
1. У CTE monthly об'єднуються таблиці orders та order_product, після чого записи групуються за роком і місяцем.
2. count(distinct o.order_id) рахуємо унікальні замовленя. Аналогічно count(distinct op.product_id) рахує кількість різних товарів, проданих за місяць.
3. Виручка revenue обчислюється як sum(op.quantity * op.price_at_purchase).
4. Умова having прибирає те де виручка менша за minrevenue, до обчислення накопичувального підсумку.
5. У зовнішньому запиті віконні функції рахують накопичувальну кількість замовлень cumulative_orders і накопичувальний дохід cumulative_revenue.

## запит 2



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



**Результат:**

**Опис:**

## запит 1



**Результат:**

**Опис:**