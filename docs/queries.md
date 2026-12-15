# OLAP

## Модуль замовлень (`orderRepository.js`)

### 1. Щомісячна аналітика продажів із накопичувальним підсумком (`getMonthlyStats`)

**Реалізація на Knex:**

```javascript
async function getMonthlyStats(db, { statuses, minRevenue = 0 } = {}) {
    return db
        .with('monthly', (qb) => {
            qb.from('orders as o')
                .join('order_product as op', 'op.order_id', 'o.order_id')
                .select(
                    db.raw('EXTRACT(YEAR FROM o.order_date) AS year'),
                    db.raw('EXTRACT(MONTH FROM o.order_date) AS month'),
                    db.raw('COUNT(DISTINCT o.order_id) AS orders_count'),
                    db.raw('COUNT(DISTINCT op.product_id) AS unique_products_count'),
                    db.raw('SUM(op.quantity * op.price_at_purchase) AS revenue')
                )
                .groupByRaw(
                    'EXTRACT(YEAR FROM o.order_date), EXTRACT(MONTH FROM o.order_date)'
                )
                .havingRaw('SUM(op.quantity * op.price_at_purchase) >= ?', [minRevenue]);

            if (Array.isArray(statuses) && statuses.length > 0) {
                qb.whereIn('o.status', statuses);
            }
        })
        .from('monthly')
        .select(
            db.raw('monthly.year::int AS year'),
            db.raw('monthly.month::int AS month'),
            db.raw('orders_count::int AS orders_count'),
            db.raw('unique_products_count::int AS unique_products_count'),
            'revenue',
            db.raw(
                '(SUM(orders_count) OVER (ORDER BY monthly.year, monthly.month))::int AS cumulative_orders'
            ),
            db.raw(
                'SUM(revenue) OVER (ORDER BY monthly.year, monthly.month) AS cumulative_revenue'
            )
        )
        .orderBy('monthly.year', 'asc')
        .orderBy('monthly.month', 'asc');
}
```

**SQL-еквівалент:**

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

**Пояснення логіки:**
1. У CTE monthly об'єднуються таблиці orders та order_product, після чого записи групуються за роком і місяцем.
2. count(distinct o.order_id) рахуємо унікальні замовленя. Аналогічно count(distinct op.product_id) рахує кількість різних товарів, проданих за місяць.
3. Виручка revenue обчислюється як sum(op.quantity * op.price_at_purchase).
4. Умова having прибирає те де виручка менша за minrevenue, до обчислення накопичувального підсумку.
5. У зовнішньому запиті віконні функції рахують накопичувальну кількість замовлень cumulative_orders і накопичувальний дохід cumulative_revenue.
6. Приведення типів ::int конвертує результати extract (numeric) та count / sum (bigint), які драйвер pg повертає як рядки, у цілі числа для коректної роботи в javascript. - реалізовано у knex варіанті.

---

### 2. Деталізація замовлення з позиціями та загальною сумою (`findDetailsById`)

**Реалізація на Knex:**

```javascript
async function findDetailsById(db, orderId, { customerId } = {}) {
    const query = db('order_product as op')
        .join('orders as o', 'o.order_id', 'op.order_id')
        .join('product as p', 'p.product_id', 'op.product_id')
        .select(
            'o.order_id',
            'o.customer_id',
            'o.shipping_method',
            'o.order_date',
            'o.status',
            'p.product_id',
            'p.name as product_name',
            'op.quantity',
            'op.price_at_purchase',
            db.raw('op.quantity * op.price_at_purchase AS line_total'),
            db.raw('SUM(op.quantity * op.price_at_purchase) OVER () AS order_total')
        )
        .where('o.order_id', orderId)
        .orderBy('p.product_id', 'asc');

    if (customerId) {
        query.andWhere('o.customer_id', customerId);
    }

    return query;
}
```

**SQL-еквівалент:**

```sql
select
    o.order_id,
    o.customer_id,
    o.shipping_method,
    o.order_date,
    o.status,
    p.product_id,
    p.name as product_name,
    op.quantity,
    op.price_at_purchase,
    op.quantity * op.price_at_purchase as line_total,
    sum(op.quantity * op.price_at_purchase) over () as order_total
from order_product as op
inner join orders as o on o.order_id = op.order_id
inner join product as p on p.product_id = op.product_id
where o.order_id = ?
order by p.product_id asc;
```

**Пояснення логіки:**
1. Запит з'єднує таблицю позицій order_product із orders та product, отримуючи актуальну назву товару.
2. Вираз line_total обчислює вартість окремої позиції.
3. Віконна функція рахує загальну суму по всіх позиціях замовлення.
4. І все сортується за p.product_id. 
        

