# OLAP

## Зміст

- [запит 1 (Тетяна)](#запит-1)
- [запит 2 (Софія)](#запит-2)
- [запит 3 (Ярослава)](#запит-3)
- [запит 4 (Анастасія)](#запит-4)

## Запит 1: Динаміка продажів та накопичувальний виторг по місяцях

**Бізнес-питання:**
Скільки замовлень, різних товарів і грошей приносить магазин щомісяця та як зростає загальний виторг від початку роботи?

**SQL-запит:**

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

**Пояснення:**

1. У CTE monthly об'єднуються таблиці orders та order_product, після чого записи групуються за роком і місяцем.
2. count(distinct o.order_id) рахуємо унікальні замовленя. Аналогічно count(distinct op.product_id) рахує кількість різних товарів, проданих за місяць.
3. Виручка revenue обчислюється як sum(op.quantity \* op.price_at_purchase).
4. Умова having прибирає те де виручка менша за minrevenue, до обчислення накопичувального підсумку.
5. У зовнішньому запиті віконні функції рахують накопичувальну кількість замовлень cumulative_orders і накопичувальний дохід cumulative_revenue.

## Запит 2: Рейтинг найприбутковіших товарів та їхня частка у виторгу

**Бізнес-питання:** 
Які товари приносять магазину найбільше грошей і який відсоток від загального доходу дає кожен із них?

**SQL-запит:**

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
![alt text](./imgForQueries/image-3.png)

**Пояснення:**

1. У СТЕ product_revenue об'єднує таблиці product, order_product и orders після чого відбувається фільтрація та групування товару. Фільтрація відбувається через WHERE o.status <> 'Cancelled', для врахування скасованих товарів
2. Унікальність закази ми не рахуємо, оскільки все групується по кожному товару в одну строку. Свідомо була обрана ідея не рахувати кількість замовлень, бо нас цікавить лише виручка товару та його частка в загальних продажах, а не те, в скількох замовленнях він фігурував
3. revenue вираховуєьбся через формулу SUM(op.quantity \* op.price_at_purchase), тобто це сума кількості одиниць товару quantity, що помножені на ціну у момент купівлі price_at_purchase
4. Фільтрація відбувається на етапі WHERE, при цьому HAVING відсутньо тому що в умові задачі немає порога мінімальної виручки. Але за потреби у сортуванні revenue із наявністю певного нижнього порога після GROUP BY була б HAVING revenue >=
5. Віконна функція вираховує ранг товару за виручкою (RANK() OVER (ORDER BY revenue DESC)) та його долю в загальній revenue SUM(revenue) OVER ()

## Запит 3: Рейтинг товарів та їхня частка у виторгу за способами доставки

**Бізнес-питання:** 
Які товари продаються найкраще й приносять найбільше грошей у кожному способі доставки та який відсоток від виторгу цього способу доставки дає кожен товар?

**SQL-запит:**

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
    AND (NULL::shipping_method_enum IS NULL OR o.shipping_method = NULL::shipping_method_enum)
  GROUP BY
    o.shipping_method,
    p.product_id,
    p.name
  HAVING SUM(op.quantity * op.price_at_purchase) > 0::numeric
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

**Пояснення:**

1. У CTE `shipping_sales` об'єднуються таблиці `order_product`, `orders` та `product` (через `JOIN`), відкидаються скасовані замовлення (`o.status <> 'Cancelled'`) і застосовується фільтр за способом доставки (`shipping_method`), після чого записи групуються за способом доставки та товаром.
2. `COUNT(DISTINCT op.order_id)` рахує кількість унікальних замовлень, а `SUM(op.quantity)` — загальну кількість проданих одиниць товару.
3. Виручка товару `product_revenue` обчислюється як `SUM(op.quantity * op.price_at_purchase)`.
4. Умова `HAVING` прибирає позиції, де виручка не перевищує заданий поріг, ще до обчислення віконних функцій.
5. У зовнішньому запиті `SUM(product_revenue) OVER (PARTITION BY shipping_method)` рахує загальну виручку в межах способу доставки, на її основі обчислюється частка товару у відсотках (`revenue_share_pct`), а `DENSE_RANK()` визначає ранг товару всередині кожного способу доставки.
6. Результат сортується за способом доставки, рангом та назвою товару.

## Запит 4: Топ товарів за втраченим доходом із покинутих кошиків

**Бізнес-питання:**
Які товари найчастіше залишаються в кошиках без покупки і скільки потенційного доходу ми через це втрачаємо?

**SQL-запит:**

```sql
with product_lost as (
    select p.product_id,
           p.name as product_name,
           count(distinct ci.customer_id) as customers_count,
           sum(ci.quantity) as units_in_carts,
           sum(ci.quantity * p.price) as lost_revenue
    from cart_item ci
    join customer c using (customer_id)
    join product p using (product_id)
    where c.deleted_at is null
      and p.deleted_at is null
      and ci.added_at < now() - make_interval(days => 7)
      and not exists (
          select 1
          from orders o
          join order_product op using (order_id)
          where o.customer_id = ci.customer_id
            and op.product_id = ci.product_id
            and o.status <> 'Cancelled'
            and o.order_date >= ci.added_at
      )
    group by p.product_id, p.name
)
select product_id, product_name, customers_count, units_in_carts, lost_revenue,
       rank() over (order by lost_revenue desc) as revenue_rank,
       round(100 * lost_revenue / sum(lost_revenue) over (), 1) as share_percent
from product_lost
order by revenue_rank, product_id
limit 10;
```

**Пояснення:**

- join таблиць `cart_item`, `customer` та `product` (через `using`)
- фільтрація лише активних клієнтів і товарів (`deleted_at is null`)
- відбір позицій, які лежать у кошику понад 7 днів (`make_interval(days => 7)`)
- корельований підзапит `not exists` відсікає позиції, які клієнт уже купив: замовлення з цим товаром, створене після додавання в кошик і не скасоване
- групування за товаром та обчислення `customers_count` (кількість унікальних клієнтів), `units_in_carts` (сума одиниць) і `lost_revenue` (`quantity * price`)
- віконна функція `rank()` визначає місце товару за втраченим доходом
- віконна функція `sum() over ()` дає загальну суму для обчислення частки `share_percent`; частка рахується від усіх товарів, а не лише від топ-10
- сортування за рангом (за рівних значень за `product_id`) і обмеження топ-10 через `limit`
- у коді кількість днів та `limit` передаються як параметри, тому запит захищений від sql-ін'єкцій

**Результат:**
![alt text](./imgForQueries/image-2.png)
