const { db } = require('./dbHelper');

async function seedOrder({
    customerId,
    addressId,
    paymentDataId,
    status = 'Pending',
    shippingMethod = 'Нова Пошта',
    orderDate = new Date(),
    items = [],
}) {
    return db.transaction(async (trx) => {
        const [order] = await trx('orders')
            .insert({
                customer_id: customerId,
                shipping_address_id: addressId,
                payment_data_id: paymentDataId,
                shipping_method: shippingMethod,
                order_date: orderDate,
                status,
            })
            .returning('*');

        if (items.length > 0) {
            const orderItems = items.map((item) => ({
                order_id: order.order_id,
                product_id: item.productId ?? item.product_id,
                quantity: item.quantity,
                price_at_purchase: item.priceAtPurchase ?? item.price_at_purchase,
            }));

            await trx('order_product').insert(orderItems);
        }

        return order;
    });
}

module.exports = {
    seedOrder,
};
