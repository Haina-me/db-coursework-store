'use strict';

const orderRepository = require('../repositories/orderRepository');

class NotFoundError extends Error {
    constructor(message) {
        super(message);
        this.name = 'NotFoundError';
    }
}

class InsufficientStockError extends Error {
    constructor(message) {
        super(message);
        this.name = 'InsufficientStockError';
    }
}

async function createOrder(db, payload) {
    const {
        customerId,
        addressId,
        paymentDataId,
        shippingMethod,
        items,
    } = payload;

    return db.transaction(async (trx) => {
        let sourceItems;

        if (Array.isArray(items) && items.length > 0) {
            sourceItems = items;
        } else {
            const cartRows = await orderRepository.findCartItemsByCustomer(trx, customerId);

            sourceItems = cartRows.map((row) => ({
                productId: row.product_id,
                quantity: row.quantity,
            }));
        }

        if (sourceItems.length === 0) {
            throw new Error('Order must contain at least one item');
        }

        const sortedItems = [...sourceItems].sort((a, b) => a.productId - b.productId);
        const verifiedItems = [];

        for (const item of sortedItems) {
            const product = await orderRepository.findProductForUpdate(trx, item.productId);

            if (!product || product.deleted_at !== null) {
                throw new NotFoundError(`Товар з id=${item.productId} не знайдено або видалено`);
            }

            if (product.stock_quantity < item.quantity) {
                throw new InsufficientStockError(
                    `Недостатньо товару "${product.name}": на складі ${product.stock_quantity}, замовлено ${item.quantity}`,
                );
            }

            verifiedItems.push({
                productId: item.productId,
                quantity: item.quantity,
                price: product.price,
            });

            await orderRepository.decrementProductStock(trx, item.productId, item.quantity);
        }

        const order = await orderRepository.insertOrder(trx, {
            customerId,
            addressId,
            paymentDataId,
            shippingMethod,
        });

        const orderItems = await orderRepository.insertOrderProducts(
            trx,
            order.order_id,
            verifiedItems,
        );

        const purchasedProductIds = verifiedItems.map((item) => item.productId);
        await orderRepository.deleteCartItems(trx, customerId, purchasedProductIds);

        return {
            ...order,
            items: orderItems,
        };
    });
}

module.exports = {
    createOrder,
    InsufficientStockError,
    NotFoundError,
};
