'use strict';

const ORDER_COLUMNS = [
    'order_id',
    'customer_id',
    'payment_data_id',
    'shipping_address_id',
    'shipping_method',
    'order_date',
    'status',
];

const ORDER_PRODUCT_COLUMNS = [
    'order_id',
    'product_id',
    'quantity',
    'price_at_purchase',
];

// дістати активний метод оплати клієнта
async function findActivePaymentData(trx, paymentDataId, customerId) {
    return trx('payment_data')
        .select('payment_data_id')
        .where({ payment_data_id: paymentDataId, customer_id: customerId })
        .whereNull('deleted_at')
        .first();
}

// дістати активну адресу клієнта
async function findActiveAddress(trx, addressId, customerId) {
    return trx('address')
        .select('address_id')
        .where({ address_id: addressId, customer_id: customerId })
        .whereNull('deleted_at')
        .first();
}

// дістати товари в кошику клієнта
async function findCartItems(trx, customerId) {
    return trx('cart_item')
        .select('product_id', 'quantity')
        .where({ customer_id: customerId })
        .orderBy('product_id', 'asc')
        .forUpdate();
}

// дістати товари з блокуванням рядків
async function lockProductsByIds(trx, productIds) {
    return trx('product')
        .select('product_id', 'name', 'price', 'stock_quantity', 'deleted_at')
        .whereIn('product_id', productIds)
        .orderBy('product_id', 'asc')
        .forUpdate();
}

// покласти нове замовлення
async function insertOrder(trx, orderData) {
    const [order] = await trx('orders')
        .insert(orderData)
        .returning(ORDER_COLUMNS);
    return order;
}

// покласти товари замовлення
async function insertOrderProducts(trx, orderProducts) {
    return trx('order_product')
        .insert(orderProducts)
        .returning(ORDER_PRODUCT_COLUMNS);
}

// списати товари зі складу
async function decrementStock(trx, productId, quantity) {
    return trx('product')
        .where({ product_id: productId })
        .decrement('stock_quantity', quantity);
}

// очистити з кошика клієнта лише замовлені товари
async function clearCart(trx, customerId, productIds) {
    return trx('cart_item')
        .where({ customer_id: customerId })
        .whereIn('product_id', productIds)
        .del();
}

// дістати замовлення з блокуванням рядка
async function findOrderByIdForUpdate(trx, orderId) {
    return trx('orders')
        .select(ORDER_COLUMNS)
        .where({ order_id: orderId })
        .forUpdate()
        .first();
}

// дістати товари замовлення
async function findOrderProducts(trx, orderId) {
    return trx('order_product')
        .select('product_id', 'quantity')
        .where({ order_id: orderId })
        .orderBy('product_id', 'asc');
}

// оновлення статусу замовлення
async function updateOrderStatus(trx, orderId, status) {
    const [order] = await trx('orders')
        .where({ order_id: orderId })
        .update({ status })
        .returning(ORDER_COLUMNS);
    return order;
}

// повернення товарів на склад
async function incrementStock(trx, productId, quantity) {
    return trx('product')
        .where({ product_id: productId })
        .increment('stock_quantity', quantity);
}

// видалення позицій замовлення та самого замовлення
async function deleteOrderProducts(trx, orderId) {
    return trx('order_product').where({ order_id: orderId }).del();
}

async function deleteOrderById(trx, orderId) {
    return trx('orders').where({ order_id: orderId }).del();
}

// список замовлень клієнта з фільтрацією за статусом, сортуванням та пагінацією (LIMIT/OFFSET)
async function findByCustomerId(
    db,
    customerId,
    { status, sortDirection = 'desc', limit = 10, offset = 0 } = {}
) {
    const direction = String(sortDirection).toLowerCase() === 'asc' ? 'asc' : 'desc';

    const query = db('orders')
        .select(ORDER_COLUMNS)
        .where('customer_id', customerId);

    if (status) {
        query.andWhere('status', status);
    }

    return query
        .orderBy('order_date', direction)
        .orderBy('order_id', direction)
        .limit(limit)
        .offset(offset);
}

// деталі конкретного замовлення разом із позиціями та загальною сумою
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

// щомісячний дохід, кількість замовлень і унікальних товарів із накопичувальним підсумком
async function getMonthlyStats(db, { statuses, minRevenue = 0 } = {}) {
    return db
        .with('monthly', (qb) => {
            qb.from('orders as o')
                .leftJoin('order_product as op', 'op.order_id', 'o.order_id')
                .select(
                    db.raw('EXTRACT(YEAR FROM o.order_date) AS year'),
                    db.raw('EXTRACT(MONTH FROM o.order_date) AS month'),
                    db.raw('COUNT(DISTINCT o.order_id) AS orders_count'),
                    db.raw('COUNT(DISTINCT op.product_id) AS unique_products_count'),
                    db.raw('COALESCE(SUM(op.quantity * op.price_at_purchase), 0) AS revenue')
                )
                .groupByRaw(
                    'EXTRACT(YEAR FROM o.order_date), EXTRACT(MONTH FROM o.order_date)'
                )
                .havingRaw('COALESCE(SUM(op.quantity * op.price_at_purchase), 0) >= ?', [
                    minRevenue,
                ]);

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

module.exports = {
    findActivePaymentData,
    findActiveAddress,
    findCartItems,
    lockProductsByIds,
    findByCustomerId,
    insertOrder,
    insertOrderProducts,
    decrementStock,
    clearCart,
    findOrderByIdForUpdate,
    findOrderProducts,
    updateOrderStatus,
    incrementStock,
    deleteOrderProducts,
    deleteOrderById,
    findDetailsById,
    getMonthlyStats,
};
