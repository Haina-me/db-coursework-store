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
![alt text](./imgForQueries/image.png)

**Опис:**
1. У CTE monthly об'єднуються таблиці orders та order_product, після чого записи групуються за роком і місяцем.
2. count(distinct o.order_id) рахуємо унікальні замовленя. Аналогічно count(distinct op.product_id) рахує кількість різних товарів, проданих за місяць.
3. Виручка revenue обчислюється як sum(op.quantity * op.price_at_purchase).
4. Умова having прибирає те де виручка менша за minrevenue, до обчислення накопичувального підсумку.
5. У зовнішньому запиті віконні функції рахують накопичувальну кількість замовлень cumulative_orders і накопичувальний дохід cumulative_revenue.

## запит 2
```sql
      WITH product_revenue AS (
      SELECT p.product_id, p.name, SUM(op.quantity * op.price_at_purchase) AS revenue
      FROM product p
      JOIN order_product op ON op.product_id = p.product_id
      JOIN orders o ON o.order_id = op.order_id
      WHERE o.status <> 'Cancelled'
      GROUP BY p.product_id, p.name
      )
      SELECT 
      -- віконна функція 
      RANK() OVER (ORDER BY revenue DESC) AS rank_by_revenue,
      product_id, name, revenue,
      ROUND( revenue * 100.0 / NULLIF(SUM(revenue) OVER (), 0), 2) AS share_pct
      FROM product_revenue
      ORDER BY rank_by_revenue ASC, product_id ASC
      LIMIT ?
```
**Результат:**

**Опис:**
1. У СТЕ product_revenue об'єднує таблиці product, order_product и orders після чого відбувається фільтрація та групування товару. Фільтрація відбувається через WHERE o.status <> 'Cancelled', для врахування скасованих товарів 
2. Унікальність закази ми не рахуємо, оскільки все групується по кожному товару в одну строку. Свідомо була обрана ідея не рахувати кількість замовлень, бо нас цікавить лише виручка товару та його частка в загальних продажах, а не те, в скількох замовленнях він фігурував
3. revenue вираховуєьбся через формулу SUM(op.quantity * op.price_at_purchase), тобто це сума кількості одиниць товару quantity, що помножені на ціну у момент купівлі price_at_purchase
4. Фільтрація відбувається на етапі WHERE, при цьому HAVING відсутньо тому що в умові задачі немає порога мінімальної виручки. Але за потреби у сортуванні revenue із наявністю певного нижнього порога після GROUP BY була б HAVING revenue >=
5. Віконна функція вираховує ранг товару за виручкою (RANK() OVER (ORDER BY revenue DESC)) та його долю в загальній revenue SUM(revenue) OVER ()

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
![alt text](./imgForQueries/image-1.png)
**Опис:**

Запит формує рейтинг товарів за виручкою в розрізі способів доставки для нескасованих замовлень із підтримкою фільтрації за методом доставки та мінімальною виручкою. У CTE shipping_sales об'єднуються таблиці order_product, orders та product, підраховуються кількість замовлень, кількість проданих одиниць і виручка, умова HAVING відсікає позиції з виручкою, меншою за заданий поріг. Потім SELECT застосовує віконні функції SUM() OVER (PARTITION BY shipping_method) і DENSE_RANK() для обчислення загальної виручки каналу доставки, частки товару у відсотках і його рангу всередині способу доставки.

## запит 4



**Результат:**
![alt text](./imgForQueries/image-2.png)

**Опис:**
