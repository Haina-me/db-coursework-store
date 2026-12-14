'use strict';

const db = require('../db/knex');
const orderRepository = require('../repositories/orderRepository');

const ALLOWED_TRANSITIONS = {
    Pending: ['Processing', 'Cancelled'],
    Processing: ['Shipped', 'Cancelled'],
    Shipped: ['Delivered'],
    Delivered: [],
    Cancelled: [],
};

const DELETABLE_STATUSES = ['Pending', 'Cancelled'];

const ALLOWED_SHIPPING_METHODS = ['Нова Пошта', 'Укрпошта', 'Самовивіз', "Кур'єр"];


// Повернення товарів на склад для скасованого замовлення
async function restoreStock(trx, orderId) {
    const items = await orderRepository.findOrderProducts(trx, orderId);

    for (const item of items) {
        await orderRepository.incrementStock(trx, item.product_id, item.quantity);
    }
}

async function createOrder({ customerId, paymentDataId, addressId, shippingMethod }) {
    if (!customerId || !paymentDataId || !addressId || !shippingMethod) {
        throw new Error('Не вказано обовʼязкові дані для оформлення замовлення');
    }

    if (!customerId || !paymentDataId || !addressId || !shippingMethod) {
        throw new Error('Не вказано обовʼязкові дані для оформлення замовлення');
    }

    if (!ALLOWED_SHIPPING_METHODS.includes(shippingMethod)) {
        throw new Error(`Невідомий спосіб доставки: ${shippingMethod}`);
    }

    return db.transaction(async (trx) => {

        const paymentData = await orderRepository.findActivePaymentData(trx, paymentDataId, customerId);
        if (!paymentData) {
            throw new Error('Метод оплати не знайдено або він не належить клієнту');
        }

        const address = await orderRepository.findActiveAddress(trx, addressId, customerId);
        if (!address) {
            throw new Error('Адресу не знайдено або вона не належить клієнту');
        }

        const cartItems = await orderRepository.findCartItems(trx, customerId);
        if (cartItems.length === 0) {
            throw new Error('Кошик порожній');
        }

        const productIds = cartItems.map((item) => item.product_id);
        const products = await orderRepository.lockProductsByIds(trx, productIds);
        const productMap = new Map(products.map((p) => [p.product_id, p])); // хеш-таблиця  ключ: product_id значення: увесь об'єкт товару:

        for (const item of cartItems) {
            const product = productMap.get(item.product_id);
            if (!product) {
                throw new Error(`Товар з ID ${item.product_id} не знайдено`);
            }
            if (product.deleted_at !== null) {
                throw new Error(`Товар "${product.name}" більше не продається`);
            }
            if (item.quantity <= 0 || item.quantity > product.stock_quantity) {
                throw new Error(
                    `Недостатньо товару "${product.name}": у кошику ${item.quantity}, на складі ${product.stock_quantity}`
                );
            }
        }

        const order = await orderRepository.insertOrder(trx, {
            customer_id: customerId,
            payment_data_id: paymentDataId,
            shipping_address_id: addressId,
            shipping_method: shippingMethod,
        });

        const orderProducts = await orderRepository.insertOrderProducts(
            trx,
            cartItems.map((item) => ({
                order_id: order.order_id,
                product_id: item.product_id,
                quantity: item.quantity,
                price_at_purchase: productMap.get(item.product_id).price,
            }))
        );

        for (const item of cartItems) {
            await orderRepository.decrementStock(trx, item.product_id, item.quantity);
        }

        await orderRepository.clearCart(trx, customerId, productIds);

        return { ...order, products: orderProducts };
    });
}

async function updateOrderStatus(orderId, newStatus) {
    if (!orderId || !newStatus) {
        throw new Error('Необхідно вказати ID замовлення та новий статус');
    }

    return db.transaction(async (trx) => {
        const order = await orderRepository.findOrderByIdForUpdate(trx, orderId);
        if (!order) {
            throw new Error(`Замовлення з ID ${orderId} не знайдено`);
        }

        if (!ALLOWED_TRANSITIONS[order.status]?.includes(newStatus)) {
            throw new Error(`Неможливо змінити статус з "${order.status}" на "${newStatus}"`);
        }

        const updatedOrder = await orderRepository.updateOrderStatus(trx, orderId, newStatus);

        if (newStatus === 'Cancelled') {
            await restoreStock(trx, orderId);
        }

        return updatedOrder;
    });
}

async function deleteOrder(orderId) {
    if (!orderId) {
        throw new Error('Необхідно вказати ID замовлення');
    }

    return db.transaction(async (trx) => {
        const order = await orderRepository.findOrderByIdForUpdate(trx, orderId);
        if (!order) {
            throw new Error(`Замовлення з ID ${orderId} не знайдено`);
        }

        if (!DELETABLE_STATUSES.includes(order.status)) {
            throw new Error(`Не можна видалити замовлення зі статусом "${order.status}"`);
        }

        if (order.status === 'Pending') {
            await restoreStock(trx, orderId);
        }

        await orderRepository.deleteOrderProducts(trx, orderId);
        await orderRepository.deleteOrderById(trx, orderId);

        return order;
    });
}


//Список замовлень клієнта з фільтрацією за статусом, сортуванням та пагінацією (LIMIT/OFFSET)
const ORDER_STATUSES = Object.keys(ALLOWED_TRANSITIONS);
const SORT_DIRECTIONS = ['asc', 'desc'];
const MAX_LIMIT = 100;

function isPositiveInteger(value) {
    return Number.isInteger(value) && value > 0;
}

async function getCustomerOrders(
    customerId,
    { status, sortDirection = 'desc', page = 1, limit = 10 } = {}
) {
    const id = Number(customerId);
    const pageNumber = Number(page);
    const pageSize = Number(limit);
    const normalizedDirection = String(sortDirection).toLowerCase();

    if (!isPositiveInteger(id)) {
        throw new Error('customerId має бути додатним цілим числом');
    }
    if (!isPositiveInteger(pageNumber) || !isPositiveInteger(pageSize)) {
        throw new Error('page та limit мають бути додатними цілими числами');
    }
    if (status && !ORDER_STATUSES.includes(status)) {
        throw new Error(`Невідомий статус: ${status}`);
    }
    if (!SORT_DIRECTIONS.includes(normalizedDirection)) {
        throw new Error("sortDirection має бути 'asc' або 'desc'");
    }

    const safeLimit = Math.min(pageSize, MAX_LIMIT);
    const orders = await orderRepository.findByCustomerId(db, id, {
        status,
        sortDirection: normalizedDirection,
        limit: safeLimit,
        offset: (pageNumber - 1) * safeLimit,
    });

    return { page: pageNumber, limit: safeLimit, orders };
}


// Деталі конкретного замовлення разом із позиціями та загальною сумою
async function getOrderDetails(orderId, { customerId } = {}) {
    const id = Number(orderId);
    if (!isPositiveInteger(id)) {
        throw new Error('orderId має бути додатним цілим числом');
    }

    let parsedCustomerId;
    if (customerId !== undefined) {
        parsedCustomerId = Number(customerId);
        if (!isPositiveInteger(parsedCustomerId)) {
            throw new Error('customerId має бути додатним цілим числом');
        }
    }

    const rows = await orderRepository.findDetailsById(db, id, {
        customerId: parsedCustomerId,
    });
    if (rows.length === 0) {
        return null;
    }

    const [first] = rows;
    return {
        orderId: first.order_id,
        shippingMethod: first.shipping_method,
        orderDate: first.order_date,
        status: first.status,
        total: Number(first.order_total),
        items: rows.map((row) => ({
            productId: row.product_id,
            name: row.product_name,
            quantity: row.quantity,
            priceAtPurchase: Number(row.price_at_purchase),
            lineTotal: Number(row.line_total),
        })),
    };
}

const REVENUE_STATUSES = ['Processing', 'Shipped', 'Delivered'];


// Щомісячний дохід, кількість замовлень і унікальних товарів із накопичувальним підсумком
async function getMonthlyAnalytics({
    statuses = REVENUE_STATUSES,
    minRevenue = 0,
} = {}) {
    const isValidStatuses =
        Array.isArray(statuses) &&
        statuses.length > 0 &&
        statuses.every((status) => ORDER_STATUSES.includes(status));

    if (!isValidStatuses) {
        throw new Error('statuses має бути непорожнім масивом відомих статусів');
    }

    const parsedMinRevenue = Number(minRevenue);
    if (
        minRevenue === null ||
        minRevenue === '' ||
        !Number.isFinite(parsedMinRevenue) ||
        parsedMinRevenue < 0
    ) {
        throw new Error('minRevenue має бути невід’ємним числом');
    }

    const rows = await orderRepository.getMonthlyStats(db, {
        statuses,
        minRevenue: parsedMinRevenue,
    });

    return rows.map((row) => ({
        year: row.year,
        month: row.month,
        ordersCount: row.orders_count,
        uniqueProductsCount: row.unique_products_count,
        revenue: Number(row.revenue),
        cumulativeOrders: row.cumulative_orders,
        cumulativeRevenue: Number(row.cumulative_revenue),
    }));
}




module.exports = {
    createOrder,
    updateOrderStatus,
    deleteOrder,
    getCustomerOrders,
    getOrderDetails,
    getMonthlyAnalytics
};
