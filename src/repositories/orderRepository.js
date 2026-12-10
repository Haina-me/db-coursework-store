'use strict';

async function findCartItemsByCustomer(trx, customerId) {
    return trx('cart_item')
        .select('product_id', 'quantity')
        .where({ customer_id: customerId });
}

async function findProductForUpdate(trx, productId) {
    return trx('product')
        .select('product_id', 'name', 'price', 'stock_quantity', 'deleted_at')
        .where({ product_id: productId })
        .forUpdate()
        .first();
}

async function decrementProductStock(trx, productId, quantity) {
    return trx('product')
        .where({ product_id: productId })
        .decrement('stock_quantity', quantity);
}

async function insertOrder(trx, { customerId, addressId, paymentDataId, shippingMethod }) {
    const [order] = await trx('orders')
        .insert({
            customer_id: customerId,
            shipping_address_id: addressId,
            payment_data_id: paymentDataId,
            shipping_method: shippingMethod,
        })
        .returning('*');

    return order;
}

async function insertOrderProducts(trx, orderId, items) {
    const rows = items.map((item) => ({
        order_id: orderId,
        product_id: item.productId,
        quantity: item.quantity,
        price_at_purchase: item.price,
    }));

    return trx('order_product')
        .insert(rows)
        .returning('*');
}

async function deleteCartItems(trx, customerId, productIds) {
    return trx('cart_item')
        .where({ customer_id: customerId })
        .whereIn('product_id', productIds)
        .del();
}

module.exports = {
    findCartItemsByCustomer,
    findProductForUpdate,
    decrementProductStock,
    insertOrder,
    insertOrderProducts,
    deleteCartItems,
};
