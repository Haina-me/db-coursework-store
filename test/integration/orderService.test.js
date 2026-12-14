'use strict';

const { db, resetDb } = require('../helpers/db');
const {
    createProduct,
    createCustomerWithDefaults,
} = require('../helpers/factories');
const { seedOrder } = require('../helpers/orderFixtures');
const orderService = require('../../src/services/orderService');

async function addCartItem(customerId, productId, quantity) {
    await db('cart_item').insert({
        customer_id: customerId,
        product_id: productId,
        quantity,
    });
}

describe('orderService integration tests', () => {
    beforeEach(async () => {
        await resetDb();
    });

    afterAll(async () => {
        await db.destroy();
    });

    // =========================================================================
    // Покриває функцію: orderService.createOrder
    // =========================================================================
    describe('createOrder', () => {
        // Покриває: orderService.createOrder (успішне оформлення, списання складу, очищення кошика, фіксація ціни)
        test('creates order from cart, fixes price_at_purchase, decrements stock, and clears only this customer cart', async () => {
            const { customer, address, payment } = await createCustomerWithDefaults();
            const other = await createCustomerWithDefaults();

            const p1 = await createProduct({ name: 'Клавіатура', price: 2500, stock_quantity: 10 });
            const p2 = await createProduct({ name: 'Мишка', price: 1200, stock_quantity: 5 });

            await addCartItem(customer.customer_id, p1.product_id, 2);
            await addCartItem(customer.customer_id, p2.product_id, 3);
            await addCartItem(other.customer.customer_id, p1.product_id, 1);

            const created = await orderService.createOrder({
                customerId: customer.customer_id,
                paymentDataId: payment.payment_data_id,
                addressId: address.address_id,
                shippingMethod: 'Нова Пошта',
            });

            expect(created.order_id).toBeDefined();
            expect(created.customer_id).toBe(customer.customer_id);
            expect(created.status).toBe('Pending');
            expect(created.products).toHaveLength(2);

            // Залишки на складі списалися
            const [updatedP1] = await db('product').where({ product_id: p1.product_id });
            const [updatedP2] = await db('product').where({ product_id: p2.product_id });
            expect(updatedP1.stock_quantity).toBe(8);
            expect(updatedP2.stock_quantity).toBe(2);

            // Кошик поточного клієнта очищено, чужий кошик не зачеплено
            const customerCart = await db('cart_item').where({ customer_id: customer.customer_id });
            const otherCart = await db('cart_item').where({ customer_id: other.customer.customer_id });
            expect(customerCart).toHaveLength(0);
            expect(otherCart).toHaveLength(1);

            // Ціна на момент покупки зафіксована в order_product
            const orderItems = await db('order_product').where({ order_id: created.order_id });
            expect(orderItems).toHaveLength(2);
            expect(Number(orderItems.find((i) => i.product_id === p1.product_id).price_at_purchase)).toBe(2500);
            expect(Number(orderItems.find((i) => i.product_id === p2.product_id).price_at_purchase)).toBe(1200);
        });

        // Покриває: orderService.createOrder (валідація обов'язкових полів)
        test('throws when required fields are missing', async () => {
            await expect(
                orderService.createOrder({ customerId: 1 })
            ).rejects.toThrow('Не вказано обовʼязкові дані для оформлення замовлення');
        });

        // Покриває: orderService.createOrder (валідація способу доставки)
        test('throws when shippingMethod is not allowed', async () => {
            await expect(
                orderService.createOrder({
                    customerId: 1,
                    paymentDataId: 1,
                    addressId: 1,
                    shippingMethod: 'Дрон',
                })
            ).rejects.toThrow('Невідомий спосіб доставки: Дрон');
        });


        // Покриває: orderService.createOrder (чужий метод оплати)
        test('throws when payment method does not belong to customer', async () => {
            const first = await createCustomerWithDefaults();
            const second = await createCustomerWithDefaults();

            await expect(
                orderService.createOrder({
                    customerId: first.customer.customer_id,
                    paymentDataId: second.payment.payment_data_id,
                    addressId: first.address.address_id,
                    shippingMethod: 'Нова Пошта',
                })
            ).rejects.toThrow('Метод оплати не знайдено або він не належить клієнту');
        });

        // Покриває: orderService.createOrder (чужа адреса доставки)
        test('throws when address does not belong to customer', async () => {
            const first = await createCustomerWithDefaults();
            const second = await createCustomerWithDefaults();

            await expect(
                orderService.createOrder({
                    customerId: first.customer.customer_id,
                    paymentDataId: first.payment.payment_data_id,
                    addressId: second.address.address_id,
                    shippingMethod: 'Нова Пошта',
                })
            ).rejects.toThrow('Адресу не знайдено або вона не належить клієнту');
        });

        // Покриває: orderService.createOrder (порожній кошик)
        test('throws when cart is empty', async () => {
            const { customer, address, payment } = await createCustomerWithDefaults();

            await expect(
                orderService.createOrder({
                    customerId: customer.customer_id,
                    paymentDataId: payment.payment_data_id,
                    addressId: address.address_id,
                    shippingMethod: 'Нова Пошта',
                })
            ).rejects.toThrow('Кошик порожній');
        });

        // Покриває: orderService.createOrder (товар із soft delete у кошику)
        test('throws when a product in cart is soft-deleted', async () => {
            const { customer, address, payment } = await createCustomerWithDefaults();
            const product = await createProduct({ name: 'Старий монітор', price: 5000, stock_quantity: 5 });

            await addCartItem(customer.customer_id, product.product_id, 1);
            await db('product')
                .where({ product_id: product.product_id })
                .update({ deleted_at: new Date() });

            await expect(
                orderService.createOrder({
                    customerId: customer.customer_id,
                    paymentDataId: payment.payment_data_id,
                    addressId: address.address_id,
                    shippingMethod: 'Нова Пошта',
                })
            ).rejects.toThrow('Товар "Старий монітор" більше не продається');
        });

        // Покриває: orderService.createOrder (відкат транзакції при нестачі товару на складі)
        test('rolls back transaction completely when one item has insufficient stock', async () => {
            const { customer, address, payment } = await createCustomerWithDefaults();
            const p1 = await createProduct({ name: 'Товар A', price: 100, stock_quantity: 10 });
            const p2 = await createProduct({ name: 'Товар B', price: 200, stock_quantity: 2 });

            await addCartItem(customer.customer_id, p1.product_id, 4);
            await addCartItem(customer.customer_id, p2.product_id, 5);

            await expect(
                orderService.createOrder({
                    customerId: customer.customer_id,
                    paymentDataId: payment.payment_data_id,
                    addressId: address.address_id,
                    shippingMethod: 'Нова Пошта',
                })
            ).rejects.toThrow('Недостатньо товару "Товар B": у кошику 5, на складі 2');

            // Транзакція відкотилася: замовлення не створено, склад не змінено, кошик на місці
            const orders = await db('orders');
            const [freshP1] = await db('product').where({ product_id: p1.product_id });
            const cart = await db('cart_item').where({ customer_id: customer.customer_id });

            expect(orders).toHaveLength(0);
            expect(freshP1.stock_quantity).toBe(10);
            expect(cart).toHaveLength(2);
        });
    });

    // =========================================================================
    // Покриває функцію: orderService.updateOrderStatus
    // =========================================================================
    describe('updateOrderStatus', () => {
        // Покриває: orderService.updateOrderStatus (валідний ланцюжок переходів без зміни залишків)
        test('transitions through Pending -> Processing -> Shipped -> Delivered without changing stock', async () => {
            const { customer, address, payment } = await createCustomerWithDefaults();
            const product = await createProduct({ name: 'Навушники', price: 3000, stock_quantity: 10 });

            const order = await seedOrder({
                customerId: customer.customer_id,
                addressId: address.address_id,
                paymentDataId: payment.payment_data_id,
                status: 'Pending',
                items: [{ productId: product.product_id, quantity: 2, priceAtPurchase: 3000 }],
            });

            const processing = await orderService.updateOrderStatus(order.order_id, 'Processing');
            expect(processing.status).toBe('Processing');

            const shipped = await orderService.updateOrderStatus(order.order_id, 'Shipped');
            expect(shipped.status).toBe('Shipped');

            const delivered = await orderService.updateOrderStatus(order.order_id, 'Delivered');
            expect(delivered.status).toBe('Delivered');

            const [freshProduct] = await db('product').where({ product_id: product.product_id });
            expect(freshProduct.stock_quantity).toBe(10);
        });

        // Покриває: orderService.updateOrderStatus + restoreStock (повернення товарів на склад при скасуванні)
        test('restores stock when cancelling Pending or Processing order', async () => {
            const { customer, address, payment } = await createCustomerWithDefaults();
            const product = await createProduct({ name: 'SSD', price: 2000, stock_quantity: 10 });

            const pendingOrder = await seedOrder({
                customerId: customer.customer_id,
                addressId: address.address_id,
                paymentDataId: payment.payment_data_id,
                status: 'Pending',
                items: [{ productId: product.product_id, quantity: 2, priceAtPurchase: 2000 }],
            });

            const processingOrder = await seedOrder({
                customerId: customer.customer_id,
                addressId: address.address_id,
                paymentDataId: payment.payment_data_id,
                status: 'Processing',
                items: [{ productId: product.product_id, quantity: 3, priceAtPurchase: 2000 }],
            });

            const cancelled1 = await orderService.updateOrderStatus(pendingOrder.order_id, 'Cancelled');
            expect(cancelled1.status).toBe('Cancelled');

            const cancelled2 = await orderService.updateOrderStatus(processingOrder.order_id, 'Cancelled');
            expect(cancelled2.status).toBe('Cancelled');

            // seedOrder не списує склад, тому 10 + 2 + 3 = 15
            const [freshProduct] = await db('product').where({ product_id: product.product_id });
            expect(freshProduct.stock_quantity).toBe(15);
        });

        // Покриває: orderService.updateOrderStatus (заборона невалідного переходу без зміни БД)
        test('rejects invalid transitions and does not alter status or stock', async () => {
            const { customer, address, payment } = await createCustomerWithDefaults();
            const product = await createProduct({ name: 'Мікрофон', price: 4000, stock_quantity: 5 });

            const shippedOrder = await seedOrder({
                customerId: customer.customer_id,
                addressId: address.address_id,
                paymentDataId: payment.payment_data_id,
                status: 'Shipped',
                items: [{ productId: product.product_id, quantity: 2, priceAtPurchase: 4000 }],
            });

            await expect(
                orderService.updateOrderStatus(shippedOrder.order_id, 'Cancelled')
            ).rejects.toThrow('Неможливо змінити статус з "Shipped" на "Cancelled"');

            const [freshOrder] = await db('orders').where({ order_id: shippedOrder.order_id });
            const [freshProduct] = await db('product').where({ product_id: product.product_id });
            expect(freshOrder.status).toBe('Shipped');
            expect(freshProduct.stock_quantity).toBe(5);
        });

        // Покриває: orderService.updateOrderStatus (заборона переходів із фінальних статусів Delivered та Cancelled)
        test('rejects transitions from terminal statuses (Delivered, Cancelled)', async () => {
            const { customer, address, payment } = await createCustomerWithDefaults();

            const deliveredOrder = await seedOrder({
                customerId: customer.customer_id,
                addressId: address.address_id,
                paymentDataId: payment.payment_data_id,
                status: 'Delivered',
            });

            const cancelledOrder = await seedOrder({
                customerId: customer.customer_id,
                addressId: address.address_id,
                paymentDataId: payment.payment_data_id,
                status: 'Cancelled',
            });

            await expect(
                orderService.updateOrderStatus(deliveredOrder.order_id, 'Cancelled')
            ).rejects.toThrow('Неможливо змінити статус з "Delivered" на "Cancelled"');

            await expect(
                orderService.updateOrderStatus(cancelledOrder.order_id, 'Pending')
            ).rejects.toThrow('Неможливо змінити статус з "Cancelled" на "Pending"');
        });

        // Покриває: orderService.updateOrderStatus (валідація аргументів і неіснуюче замовлення)
        test('throws on missing arguments or non-existent order', async () => {
            await expect(orderService.updateOrderStatus(null, 'Processing')).rejects.toThrow(
                'Необхідно вказати ID замовлення та новий статус'
            );

            await expect(orderService.updateOrderStatus(1, null)).rejects.toThrow(
                'Необхідно вказати ID замовлення та новий статус'
            );

            await expect(orderService.updateOrderStatus(999999, 'Processing')).rejects.toThrow(
                'Замовлення з ID 999999 не знайдено'
            );
        });
    });

    // =========================================================================
    // Покриває функцію: orderService.getCustomerOrders
    // =========================================================================
    describe('getCustomerOrders', () => {
        // Покриває: orderService.getCustomerOrders (порожній список і дефолтна пагінація для клієнта без замовлень)
        test('returns an empty list with default pagination for a customer with no orders', async () => {
            const { customer } = await createCustomerWithDefaults();

            const result = await orderService.getCustomerOrders(customer.customer_id);

            expect(result).toEqual({
                page: 1,
                limit: 10,
                orders: [],
            });
        });

        // Покриває: orderService.getCustomerOrders (ізоляція за клієнтом, фільтр за статусом, сортування та пагінація)
        test('filters by customer and status, sorts by date, and paginates correctly', async () => {
            const { customer, address, payment } = await createCustomerWithDefaults();
            const other = await createCustomerWithDefaults();

            const o1 = await seedOrder({
                customerId: customer.customer_id,
                addressId: address.address_id,
                paymentDataId: payment.payment_data_id,
                status: 'Delivered',
                orderDate: '2026-09-01 10:00:00',
            });
            const o2 = await seedOrder({
                customerId: customer.customer_id,
                addressId: address.address_id,
                paymentDataId: payment.payment_data_id,
                status: 'Pending',
                orderDate: '2026-09-05 10:00:00',
            });
            const o3 = await seedOrder({
                customerId: customer.customer_id,
                addressId: address.address_id,
                paymentDataId: payment.payment_data_id,
                status: 'Delivered',
                orderDate: '2026-09-10 10:00:00',
            });
            // Замовлення іншого клієнта не має потрапити у вибірку
            await seedOrder({
                customerId: other.customer.customer_id,
                addressId: other.address.address_id,
                paymentDataId: other.payment.payment_data_id,
                status: 'Delivered',
                orderDate: '2026-09-12 10:00:00',
            });

            // Сортування за спаданням + пагінація (сторінка 1 і 2)
            const page1 = await orderService.getCustomerOrders(customer.customer_id, {
                sortDirection: 'desc',
                page: 1,
                limit: 2,
            });
            expect(page1.page).toBe(1);
            expect(page1.limit).toBe(2);
            expect(page1.orders.map((o) => o.order_id)).toEqual([o3.order_id, o2.order_id]);

            const page2 = await orderService.getCustomerOrders(customer.customer_id, {
                sortDirection: 'desc',
                page: 2,
                limit: 2,
            });
            expect(page2.page).toBe(2);
            expect(page2.orders.map((o) => o.order_id)).toEqual([o1.order_id]);

            // Фільтрація за статусом + сортування за зростанням (перевірка нормалізації регістру 'ASC')
            const deliveredAsc = await orderService.getCustomerOrders(customer.customer_id, {
                status: 'Delivered',
                sortDirection: 'ASC',
            });
            expect(deliveredAsc.orders.map((o) => o.order_id)).toEqual([o1.order_id, o3.order_id]);
        });

        // Покриває: orderService.getCustomerOrders (обмеження максимального limit до MAX_LIMIT = 100)
        test('caps limit at MAX_LIMIT (100)', async () => {
            const { customer } = await createCustomerWithDefaults();

            const result = await orderService.getCustomerOrders(customer.customer_id, { limit: 500 });

            expect(result.limit).toBe(100);
        });

        // Покриває: orderService.getCustomerOrders (валідація customerId, page, limit, status, sortDirection)
        test('validates customerId, pagination, status, and sortDirection', async () => {
            await expect(orderService.getCustomerOrders(0)).rejects.toThrow(
                'customerId має бути додатним цілим числом'
            );
            await expect(orderService.getCustomerOrders(1, { page: 0 })).rejects.toThrow(
                'page та limit мають бути додатними цілими числами'
            );
            await expect(orderService.getCustomerOrders(1, { limit: -5 })).rejects.toThrow(
                'page та limit мають бути додатними цілими числами'
            );
            await expect(orderService.getCustomerOrders(1, { status: 'Unknown' })).rejects.toThrow(
                'Невідомий статус: Unknown'
            );
            await expect(orderService.getCustomerOrders(1, { sortDirection: 'sideways' })).rejects.toThrow(
                "sortDirection має бути 'asc' або 'desc'"
            );
        });
    });

    // =========================================================================
    // Покриває функцію: orderService.deleteOrder
    // =========================================================================
    describe('deleteOrder', () => {
        // Покриває: orderService.deleteOrder + restoreStock (видалення Pending-замовлення, його позицій і повернення товару на склад)
        test('deletes Pending order, its items, and restores stock', async () => {
            const { customer, address, payment } = await createCustomerWithDefaults();
            const product = await createProduct({ name: 'Вебкамера', price: 1500, stock_quantity: 10 });

            const order = await seedOrder({
                customerId: customer.customer_id,
                addressId: address.address_id,
                paymentDataId: payment.payment_data_id,
                status: 'Pending',
                items: [{ productId: product.product_id, quantity: 3, priceAtPurchase: 1500 }],
            });

            const deleted = await orderService.deleteOrder(order.order_id);
            expect(deleted.order_id).toBe(order.order_id);

            const orders = await db('orders').where({ order_id: order.order_id });
            const items = await db('order_product').where({ order_id: order.order_id });
            const [freshProduct] = await db('product').where({ product_id: product.product_id });

            expect(orders).toHaveLength(0);
            expect(items).toHaveLength(0);
            expect(freshProduct.stock_quantity).toBe(13);
        });

        // Покриває: orderService.deleteOrder (видалення Cancelled-замовлення без повторного повернення товару на склад)
        test('deletes Cancelled order without restoring stock a second time', async () => {
            const { customer, address, payment } = await createCustomerWithDefaults();
            const product = await createProduct({ name: 'Килимок', price: 500, stock_quantity: 10 });

            const order = await seedOrder({
                customerId: customer.customer_id,
                addressId: address.address_id,
                paymentDataId: payment.payment_data_id,
                status: 'Cancelled',
                items: [{ productId: product.product_id, quantity: 4, priceAtPurchase: 500 }],
            });

            await orderService.deleteOrder(order.order_id);

            const orders = await db('orders').where({ order_id: order.order_id });
            const items = await db('order_product').where({ order_id: order.order_id });
            const [freshProduct] = await db('product').where({ product_id: product.product_id });

            expect(orders).toHaveLength(0);
            expect(items).toHaveLength(0);
            expect(freshProduct.stock_quantity).toBe(10);
        });

        // Покриває: orderService.deleteOrder (заборона видалення для статусів Processing, Shipped, Delivered)
        test.each(['Processing', 'Shipped', 'Delivered'])(
            'rejects deleting order with status %s',
            async (status) => {
                const { customer, address, payment } = await createCustomerWithDefaults();

                const order = await seedOrder({
                    customerId: customer.customer_id,
                    addressId: address.address_id,
                    paymentDataId: payment.payment_data_id,
                    status,
                });

                await expect(orderService.deleteOrder(order.order_id)).rejects.toThrow(
                    `Не можна видалити замовлення зі статусом "${status}"`
                );

                const existing = await db('orders').where({ order_id: order.order_id });
                expect(existing).toHaveLength(1);
            }
        );

        // Покриває: orderService.deleteOrder (валідація відсутнього ID та неіснуючого замовлення)
        test('throws on missing orderId or non-existent order', async () => {
            await expect(orderService.deleteOrder()).rejects.toThrow(
                'Необхідно вказати ID замовлення'
            );

            await expect(orderService.deleteOrder(999999)).rejects.toThrow(
                'Замовлення з ID 999999 не знайдено'
            );
        });
    });

    // =========================================================================
    // Покриває функцію: orderService.getOrderDetails
    // =========================================================================
    describe('getOrderDetails', () => {
        // Покриває: orderService.getOrderDetails (повернення деталей замовлення та розрахунок сум за історичною ціною price_at_purchase)
        test('returns formatted order details and calculates totals using historical price_at_purchase', async () => {
            const { customer, address, payment } = await createCustomerWithDefaults();
            const p1 = await createProduct({ name: 'Ноутбук', price: 30000, stock_quantity: 5 });
            const p2 = await createProduct({ name: 'Чохол', price: 800, stock_quantity: 20 });

            const order = await seedOrder({
                customerId: customer.customer_id,
                addressId: address.address_id,
                paymentDataId: payment.payment_data_id,
                status: 'Processing',
                shippingMethod: "Кур'єр",
                orderDate: '2026-10-01 14:30:00',
                items: [
                    { productId: p1.product_id, quantity: 1, priceAtPurchase: 28000 },
                    { productId: p2.product_id, quantity: 2, priceAtPurchase: 750 },
                ],
            });

            // Підвищуємо актуальну ціну в каталозі після оформлення замовлення
            await db('product').where({ product_id: p1.product_id }).update({ price: 35000 });

            const details = await orderService.getOrderDetails(order.order_id, {
                customerId: customer.customer_id,
            });

            expect(details).toMatchObject({
                orderId: order.order_id,
                shippingMethod: "Кур'єр",
                status: 'Processing',
                total: 29500, // 28000 * 1 + 750 * 2
            });
            expect(details.orderDate).toBeDefined();
            expect(details.items).toHaveLength(2);
            expect(details.items).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({
                        productId: p1.product_id,
                        name: 'Ноутбук',
                        quantity: 1,
                        priceAtPurchase: 28000,
                        lineTotal: 28000,
                    }),
                    expect.objectContaining({
                        productId: p2.product_id,
                        name: 'Чохол',
                        quantity: 2,
                        priceAtPurchase: 750,
                        lineTotal: 1500,
                    }),
                ])
            );

            // Перевірка виклику без customerId
            const detailsWithoutCustomer = await orderService.getOrderDetails(order.order_id);
            expect(detailsWithoutCustomer.orderId).toBe(order.order_id);
        });

        // Покриває: orderService.getOrderDetails (повернення null для неіснуючого замовлення або чужого customerId)
        test('returns null for non-existent order or mismatched customerId', async () => {
            const first = await createCustomerWithDefaults();
            const second = await createCustomerWithDefaults();
            const product = await createProduct({ name: 'Кабель', price: 300, stock_quantity: 10 });

            const order = await seedOrder({
                customerId: first.customer.customer_id,
                addressId: first.address.address_id,
                paymentDataId: first.payment.payment_data_id,
                items: [{ productId: product.product_id, quantity: 1, priceAtPurchase: 300 }],
            });

            expect(await orderService.getOrderDetails(999999)).toBeNull();
            expect(
                await orderService.getOrderDetails(order.order_id, {
                    customerId: second.customer.customer_id,
                })
            ).toBeNull();
        });

        // Покриває: orderService.getOrderDetails (валідація orderId та опційного customerId)
        test('validates orderId and optional customerId', async () => {
            await expect(orderService.getOrderDetails(-5)).rejects.toThrow(
                'orderId має бути додатним цілим числом'
            );
            await expect(orderService.getOrderDetails(0)).rejects.toThrow(
                'orderId має бути додатним цілим числом'
            );
            await expect(orderService.getOrderDetails(1, { customerId: 'abc' })).rejects.toThrow(
                'customerId має бути додатним цілим числом'
            );
        });
    });

    // =========================================================================
    // Покриває функцію: orderService.getMonthlyAnalytics
    // =========================================================================
    describe('getMonthlyAnalytics', () => {
        // Покриває: orderService.getMonthlyAnalytics (порожній результат за відсутності дохідних замовлень)
        test('returns an empty array when there are no matching orders', async () => {
            const { customer, address, payment } = await createCustomerWithDefaults();
            const product = await createProduct({ name: 'Товар', price: 100, stock_quantity: 10 });

            // Лише Pending-замовлення не входить до дефолтних REVENUE_STATUSES
            await seedOrder({
                customerId: customer.customer_id,
                addressId: address.address_id,
                paymentDataId: payment.payment_data_id,
                status: 'Pending',
                orderDate: '2026-09-10 10:00:00',
                items: [{ productId: product.product_id, quantity: 1, priceAtPurchase: 100 }],
            });

            const stats = await orderService.getMonthlyAnalytics();
            expect(stats).toEqual([]);
        });

        // Покриває: orderService.getMonthlyAnalytics (щомісячна агрегація, унікальні товари, ігнорування Pending/Cancelled та накопичувальні підсумки)
        test('aggregates monthly stats and cumulative totals for default revenue statuses', async () => {
            const { customer, address, payment } = await createCustomerWithDefaults();
            const p1 = await createProduct({ name: 'Товар 1', price: 100, stock_quantity: 50 });
            const p2 = await createProduct({ name: 'Товар 2', price: 200, stock_quantity: 50 });

            // Вересень: 2 дохідні замовлення (p1 повторюється в обох, отже унікальних товарів 2)
            await seedOrder({
                customerId: customer.customer_id,
                addressId: address.address_id,
                paymentDataId: payment.payment_data_id,
                status: 'Delivered',
                orderDate: '2026-09-05 10:00:00',
                items: [{ productId: p1.product_id, quantity: 2, priceAtPurchase: 100 }], // 200
            });
            await seedOrder({
                customerId: customer.customer_id,
                addressId: address.address_id,
                paymentDataId: payment.payment_data_id,
                status: 'Processing',
                orderDate: '2026-09-20 15:00:00',
                items: [
                    { productId: p1.product_id, quantity: 1, priceAtPurchase: 100 }, // 100
                    { productId: p2.product_id, quantity: 1, priceAtPurchase: 200 }, // 200
                ],
            });

            // Вересень: Pending і Cancelled мають ігноруватися за замовчуванням
            await seedOrder({
                customerId: customer.customer_id,
                addressId: address.address_id,
                paymentDataId: payment.payment_data_id,
                status: 'Pending',
                orderDate: '2026-09-25 12:00:00',
                items: [{ productId: p2.product_id, quantity: 10, priceAtPurchase: 200 }],
            });
            await seedOrder({
                customerId: customer.customer_id,
                addressId: address.address_id,
                paymentDataId: payment.payment_data_id,
                status: 'Cancelled',
                orderDate: '2026-09-26 12:00:00',
                items: [{ productId: p2.product_id, quantity: 10, priceAtPurchase: 200 }],
            });

            // Жовтень: 1 дохідне замовлення
            await seedOrder({
                customerId: customer.customer_id,
                addressId: address.address_id,
                paymentDataId: payment.payment_data_id,
                status: 'Shipped',
                orderDate: '2026-10-03 09:00:00',
                items: [{ productId: p2.product_id, quantity: 3, priceAtPurchase: 200 }], // 600
            });

            const stats = await orderService.getMonthlyAnalytics();

            expect(stats).toHaveLength(2);

            // Вересень: 2 замовлення, 2 унікальні товари, дохід 500
            expect(stats[0].year).toBe(2026);
            expect(stats[0].month).toBe(9);
            expect(Number(stats[0].ordersCount)).toBe(2);
            expect(Number(stats[0].uniqueProductsCount)).toBe(2);
            expect(stats[0].revenue).toBe(500);
            expect(Number(stats[0].cumulativeOrders)).toBe(2);
            expect(stats[0].cumulativeRevenue).toBe(500);

            // Жовтень: 1 замовлення, 1 унікальний товар, дохід 600; накопичувально: 3 замовлення і 1100
            expect(stats[1].year).toBe(2026);
            expect(stats[1].month).toBe(10);
            expect(Number(stats[1].ordersCount)).toBe(1);
            expect(Number(stats[1].uniqueProductsCount)).toBe(1);
            expect(stats[1].revenue).toBe(600);
            expect(Number(stats[1].cumulativeOrders)).toBe(3);
            expect(stats[1].cumulativeRevenue).toBe(1100);
        });

        // Покриває: orderService.getMonthlyAnalytics (кастомний список статусів та фільтрація за minRevenue)
        test('supports custom statuses and minRevenue filter', async () => {
            const { customer, address, payment } = await createCustomerWithDefaults();
            const product = await createProduct({ name: 'Товар', price: 100, stock_quantity: 50 });

            await seedOrder({
                customerId: customer.customer_id,
                addressId: address.address_id,
                paymentDataId: payment.payment_data_id,
                status: 'Pending',
                orderDate: '2026-08-10 10:00:00',
                items: [{ productId: product.product_id, quantity: 2, priceAtPurchase: 100 }], // 200
            });
            await seedOrder({
                customerId: customer.customer_id,
                addressId: address.address_id,
                paymentDataId: payment.payment_data_id,
                status: 'Pending',
                orderDate: '2026-09-10 10:00:00',
                items: [{ productId: product.product_id, quantity: 10, priceAtPurchase: 100 }], // 1000
            });

            const stats = await orderService.getMonthlyAnalytics({
                statuses: ['Pending'],
                minRevenue: 500,
            });

            expect(stats).toHaveLength(1);
            expect(stats[0].revenue).toBe(1000);
            expect(stats[0].cumulativeRevenue).toBe(1000);
        });

        // Покриває: orderService.getMonthlyAnalytics (валідація statuses та minRevenue)
        test('validates statuses and minRevenue', async () => {
            await expect(orderService.getMonthlyAnalytics({ statuses: [] })).rejects.toThrow(
                'statuses має бути непорожнім масивом відомих статусів'
            );
            await expect(orderService.getMonthlyAnalytics({ statuses: 'Delivered' })).rejects.toThrow(
                'statuses має бути непорожнім масивом відомих статусів'
            );
            await expect(orderService.getMonthlyAnalytics({ statuses: ['Invalid'] })).rejects.toThrow(
                'statuses має бути непорожнім масивом відомих статусів'
            );
            await expect(orderService.getMonthlyAnalytics({ minRevenue: -10 })).rejects.toThrow(
                'minRevenue має бути невід’ємним числом'
            );
            await expect(orderService.getMonthlyAnalytics({ minRevenue: null })).rejects.toThrow(
                'minRevenue має бути невід’ємним числом'
            );
            await expect(orderService.getMonthlyAnalytics({ minRevenue: '' })).rejects.toThrow(
                'minRevenue має бути невід’ємним числом'
            );
            await expect(orderService.getMonthlyAnalytics({ minRevenue: 'abc' })).rejects.toThrow(
                'minRevenue має бути невід’ємним числом'
            );
        });
    });


});
