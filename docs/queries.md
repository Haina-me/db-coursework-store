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



**Результат:**

**Опис:**

## запит 4



**Результат:**

**Опис:**

## запит 1



**Результат:**

**Опис:**