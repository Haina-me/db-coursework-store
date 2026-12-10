INSERT INTO customer (name, email, password_hash, phone, deleted_at) VALUES
('Олена Коваленко',  'olena@example.com',  '$2b$12$hash_olena',  '+380501111111', DEFAULT),
('Андрій Шевченко',  'andriy@example.com', '$2b$12$hash_andriy', '+380502222222', DEFAULT),
('Марія Бондаренко', 'maria@example.com',  '$2b$12$hash_maria',  '+380503333333', DEFAULT),
('Іван Мельник',     'ivan@example.com',   '$2b$12$hash_ivan',   '+380504444444', '2026-09-20 12:00:00');

INSERT INTO address (customer_id, city, street, is_default, deleted_at) VALUES
(1, 'Київ',    'вул. Хрещатик, 1, кв. 10', TRUE,    DEFAULT),
(1, 'Львів',   'вул. Городоцька, 25',      DEFAULT, DEFAULT),
(1, 'Одеса',   'вул. Дерибасівська, 5',    DEFAULT, '2026-08-15 10:00:00'),
(2, 'Харків',  'просп. Науки, 14, кв. 3',  TRUE,    DEFAULT),
(3, 'Дніпро',  'вул. Яворницького, 7',     TRUE,    DEFAULT),
(4, 'Полтава', 'вул. Соборності, 2',       DEFAULT, '2026-09-20 12:00:00');

INSERT INTO payment_data (customer_id, card_type, card_mask, expiration_date, is_default, deleted_at) VALUES
(1, 'Visa',       '**** **** **** 1111', '12/28', TRUE,    DEFAULT),
(1, 'Mastercard', '**** **** **** 2222', '06/27', DEFAULT, DEFAULT),
(1, 'Visa',       '**** **** **** 3333', '01/26', DEFAULT, '2026-08-15 10:00:00'),
(2, 'Mastercard', '**** **** **** 4444', '09/29', TRUE,    DEFAULT),
(3, 'Visa',       '**** **** **** 5555', '03/30', TRUE,    DEFAULT),
(4, 'Visa',       '**** **** **** 6666', '11/27', TRUE,    '2026-09-20 12:00:00');

INSERT INTO product (name, description, price, stock_quantity, deleted_at) VALUES
('Ноутбук ProBook 15',    'Ноутбук 15.6", 16 ГБ RAM, SSD 512 ГБ', 32999.99, 10, DEFAULT),
('Мишка бездротова',      'Оптична мишка, USB-приймач',             499.50, 50, DEFAULT),
('Клавіатура механічна',  'RGB-підсвітка, перемикачі Red',         1299.00,  0, DEFAULT),
('Навушники Studio',      'Накладні, шумозаглушення',              2499.00, 25, DEFAULT),
('Монітор 24" (старий)',  'Модель знято з виробництва',            3999.00,  3, '2026-09-25 09:00:00'),
('Монітор 27" 4K',        'IPS, 144 Гц, USB-C',                   14999.00,  2, DEFAULT);

INSERT INTO orders (customer_id, shipping_address_id, payment_data_id, shipping_method, order_date, status) VALUES
(1, 1, 1, 'Нова Пошта', '2026-09-01 10:15:00', 'Delivered'),
(1, 2, 2, 'Укрпошта',   '2026-09-10 14:30:00', 'Shipped'),
(2, 4, 4, 'Самовивіз',  '2026-10-01 09:00:00', 'Processing'),
(4, 6, 6, 'Кур''єр',    '2026-09-05 16:45:00', 'Delivered'),
(3, 5, 5, 'Нова Пошта', '2026-10-10 11:20:00', 'Pending'),
(2, 4, 4, 'Нова Пошта', '2026-10-12 18:00:00', 'Cancelled'),
(2, 4, 4, 'Кур''єр',    '2026-09-01 16:30:00', 'Delivered');

INSERT INTO order_product (order_id, product_id, quantity, price_at_purchase) VALUES
(1, 1, 1, 34999.99),
(1, 2, 2,   450.00),
(2, 4, 1,  2499.00),
(3, 2, 1,   499.50),
(3, 4, 2,  2499.00),
(4, 5, 1,  3999.00),
(5, 2, 3,   499.50),
(5, 6, 5, 14999.00),
(6, 3, 1,  1299.00),
(7, 4, 2,  2499.00);

INSERT INTO cart_item (customer_id, product_id, quantity, added_at) VALUES
(1, 4, 1, '2026-10-15 12:00:00'),
(2, 1, 1, '2026-10-16 15:30:00'),
(3, 2, 2, '2026-10-17 18:10:00');

SELECT * FROM customer ORDER BY customer_id;
SELECT * FROM address ORDER BY customer_id, address_id;
SELECT * FROM payment_data ORDER BY customer_id, payment_data_id;
SELECT * FROM product ORDER BY product_id;
SELECT * FROM orders ORDER BY order_id;
SELECT * FROM order_product ORDER BY order_id, product_id;
SELECT * FROM cart_item ORDER BY customer_id, product_id;
