truncate cart_item, order_product, orders, payment_data, address, product, customer
restart identity cascade;

insert into customer (name, email, password_hash, phone, deleted_at) values
('Олена Коваленко',  'olena@example.com',  '$2b$12$hash_olena',  '+380501111111', default),
('Андрій Шевченко',  'andriy@example.com', '$2b$12$hash_andriy', '+380502222222', default),
('Марія Бондаренко', 'maria@example.com',  '$2b$12$hash_maria',  '+380503333333', default),
('Іван Мельник',     'ivan@example.com',   '$2b$12$hash_ivan',   '+380504444444', '2026-09-20 12:00:00');

insert into address (customer_id, city, street, is_default, deleted_at) values
(1, 'Київ',    'вул. Хрещатик, 1, кв. 10', true,    default),
(1, 'Львів',   'вул. Городоцька, 25',      default, default),
(1, 'Одеса',   'вул. Дерибасівська, 5',    default, '2026-08-15 10:00:00'),
(2, 'Харків',  'просп. Науки, 14, кв. 3',  true,    default),
(3, 'Дніпро',  'вул. Яворницького, 7',     true,    default),
(4, 'Полтава', 'вул. Соборності, 2',       default, '2026-09-20 12:00:00');

insert into payment_data (customer_id, card_type, card_mask, expiration_date, is_default, deleted_at) values
(1, 'Visa',       '**** **** **** 1111', '12/28', true,    default),
(1, 'Mastercard', '**** **** **** 2222', '06/27', default, default),
(1, 'Visa',       '**** **** **** 3333', '01/26', default, '2026-08-15 10:00:00'),
(2, 'Mastercard', '**** **** **** 4444', '09/29', true,    default),
(3, 'Visa',       '**** **** **** 5555', '03/30', true,    default),
(4, 'Visa',       '**** **** **** 6666', '11/27', default, '2026-09-20 12:00:00');

insert into product (name, description, price, stock_quantity, deleted_at) values
('Ноутбук ProBook 15',    'Ноутбук 15.6", 16 ГБ RAM, SSD 512 ГБ', 32999.99, 10, default),
('Мишка бездротова',      'Оптична мишка, USB-приймач',             499.50, 50, default),
('Клавіатура механічна',  'RGB-підсвітка, перемикачі Red',         1299.00,  0, default),
('Навушники Studio',      'Накладні, шумозаглушення',              2499.00, 25, default),
('Монітор 24" (старий)',  'Модель знято з виробництва',            3999.00,  3, '2026-09-25 09:00:00'),
('Монітор 27" 4K',        'IPS, 144 Гц, USB-C',                   14999.00,  2, default);

insert into orders (customer_id, shipping_address_id, payment_data_id, shipping_method, order_date, status) values
(1, 1, 1, 'Нова Пошта', '2026-08-14 13:20:00', 'Delivered'),
(1, 1, 1, 'Нова Пошта', '2026-09-01 10:15:00', 'Delivered'),
(2, 4, 4, 'Кур''єр',    '2026-09-01 16:30:00', 'Delivered'),
(4, 6, 6, 'Кур''єр',    '2026-09-05 16:45:00', 'Delivered'),
(1, 2, 2, 'Укрпошта',   '2026-09-10 14:30:00', 'Shipped'),
(2, 4, 4, 'Самовивіз',  '2026-10-01 09:00:00', 'Processing'),
(3, 5, 5, 'Нова Пошта', '2026-10-10 11:20:00', 'Pending'),
(2, 4, 4, 'Нова Пошта', '2026-10-12 18:00:00', 'Cancelled'),
(3, 5, 5, 'Нова Пошта', '2026-11-08 15:40:00', 'Delivered');

insert into order_product (order_id, product_id, quantity, price_at_purchase) values
(1, 4, 1,  2499.00),
(1, 2, 2,   499.50),
(2, 1, 1, 34999.99),
(2, 2, 2,   450.00),
(3, 4, 2,  2499.00),
(4, 5, 1,  3999.00),
(5, 4, 1,  2499.00),
(6, 2, 1,   499.50),
(6, 4, 2,  2499.00),
(6, 3, 1,  1299.00), 
(6, 6, 1, 14999.00),  
(7, 2, 3,   499.50),
(7, 6, 2, 14999.00),
(8, 3, 1,  1299.00),
(9, 1, 1, 32999.99),
(9, 4, 1,  2499.00);

insert into cart_item (customer_id, product_id, quantity, added_at) values
(1, 4, 1, '2026-11-15 12:00:00'),
(2, 1, 1, '2026-11-16 15:30:00'),
(3, 2, 2, '2026-11-17 18:10:00'),
(2, 6, 3, '2026-10-18 11:00:00');