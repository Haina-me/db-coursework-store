create index idx_orders_status_order_date
    on orders (status, order_date);

create index idx_orders_customer_id_order_date
    on orders (customer_id, order_date desc);

create index idx_order_product_product_id
    on order_product (product_id);

create index idx_cart_item_product_id
    on cart_item (product_id);

create index idx_address_customer_id 
    on address (customer_id);

create index idx_payment_data_customer_id 
    on payment_data (customer_id);
