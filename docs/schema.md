### Опис таблиць
#### `customer`
* `customer_id` унікальний ідентифікатор покупця (`INTEGER`, первинний ключ)
* `name` ім'я покупця (`VARCHAR(255)`, обов'язкове поле)
* `email` електронна пошта, використовується як логін (`VARCHAR(255)`, унікальна серед активних записів)
* `password_hash` хеш пароля (хешування виконується на рівні бекенду)
* `phone` номер телефону (`VARCHAR(20)`)
* `deleted_at` час м'якого видалення; `NULL` означає активний запис

#### `address`
* `address_id` унікальний ідентифікатор адреси (`INTEGER`, первинний ключ)
* `customer_id` ідентифікатор покупця, якому належить адреса (`INTEGER`, зовнішній ключ на `customer`, `ON DELETE RESTRICT`)
* `street` вулиця, номер будинку та квартири (`VARCHAR(255)`, обов'язкове поле)
* `city` місто (`VARCHAR(100)`, обов'язкове поле)
* `is_default` ознака адреси за замовчуванням (`BOOLEAN`, за замовчуванням `FALSE`)
* `deleted_at` час м'якого видалення; `NULL` означає активний запис

#### `payment_data`
* `payment_data_id` унікальний ідентифікатор платіжних даних (`INTEGER`, первинний ключ)
* `customer_id` ідентифікатор власника картки (`INTEGER`, зовнішній ключ на `customer`, `ON DELETE RESTRICT`)
* `card_type` тип платіжної картки (`card_type_enum`: `'Visa'` або `'Mastercard'`)
* `card_mask` замаскований номер картки у форматі `**** **** **** XXXX` (`VARCHAR(20)`, перевірка через `CHECK`)
* `expiration_date` термін дії картки у форматі `MM/YY` (`VARCHAR(5)`, перевірка через `CHECK`)
* `is_default` ознака картки за замовчуванням (`BOOLEAN`, за замовчуванням `FALSE`)
* `deleted_at` час м'якого видалення, `NULL` означає активний запис

#### `product`
* `product_id` унікальний ідентифікатор товару (`INTEGER`, первинний ключ)
* `name` назва товару (`VARCHAR(255)`, обов'язкове поле)
* `description` детальний опис товару (`TEXT`, може бути `NULL`)
* `price` актуальна ціна товару (`NUMERIC(12, 2)`, обов'язково `> 0`)
* `stock_quantity` залишок товару на складі (`INTEGER`, за замовчуванням `0`, обов'язково `>= 0`)
* `deleted_at` час м'якого видалення; `NULL` означає активний запис

#### `orders`
* `order_id` унікальний ідентифікатор замовлення (`INTEGER`, первинний ключ)
* `customer_id` ідентифікатор покупця, який оформив замовлення (`INTEGER`, зовнішній ключ на `customer`, `ON DELETE RESTRICT`)
* `payment_data_id` ідентифікатор обраної картки (`INTEGER`, складений зовнішній ключ із `customer_id` на `payment_data`)
* `shipping_address_id` ідентифікатор адреси доставки (`INTEGER`, складений зовнішній ключ із `customer_id` на `address`)
* `shipping_method` спосіб доставки (`shipping_method_enum`: `'Нова Пошта'`, `'Укрпошта'`, `'Самовивіз'`, `'Кур''єр'`)
* `order_date` дата та час створення замовлення (`TIMESTAMP`, за замовчуванням `NOW()`)
* `status` поточний статус замовлення (`order_status_enum`, за замовчуванням `'Pending'`)

#### `order_product`
* `order_id` ідентифікатор замовлення (`INTEGER`, частина складеного первинного ключа, зовнішній ключ на `orders`)
* `product_id` ідентифікатор товару (`INTEGER`, частина складеного первинного ключа, зовнішній ключ на `product`)
* `quantity` кількість одиниць товару в замовленні (`INTEGER`, обов'язково `> 0`)
* `price_at_purchase` зафіксована ціна товару на момент оформлення замовлення (`NUMERIC(12, 2)`, обов'язково `> 0`)

#### `cart_item`
* `customer_id` ідентифікатор покупця (`INTEGER`, частина складеного первинного ключа, зовнішній ключ на `customer`, `ON DELETE CASCADE`)
* `product_id` ідентифікатор товару в кошику (`INTEGER`, частина складеного первинного ключа, зовнішній ключ на `product`, `ON DELETE RESTRICT`)
* `quantity` кількість одиниць товару в кошику (`INTEGER`, обов'язково `> 0`)
* `added_at` дата та час додавання товару в кошик (`TIMESTAMP`, за замовчуванням `NOW()`)

### Опис індексів
* `uq_customer_email` гарантує унікальність email серед активних покупців
* `ux_address_one_default` не дозволяє активному покупцю мати більше ніж одну адресу за замовчуванням
* `ux_payment_one_default` не дозволяє активному покупцю мати більше ніж одну картку за замовчуванням 
* `idx_orders_status_order_date` прискорює пошук і фільтрацію замовлень за статусом і датою створення
* `idx_orders_customer_id_order_date` прискорює завантаження історії замовлень конкретного покупця (від новіших до старіших)
* `idx_order_product_product_id` прискорює пошук замовлень за товаром і перевірку зв'язків при роботі з товарами
* `idx_cart_item_product_id` прискорює вибірки та операції з товарами у кошиках користувачів

### Опис зв'язків
* **`customer` -> `address` (1 : N) (1 і тільки 1 – від 0 до багатьох):** Один покупець може мати кілька збережених адрес доставки, але кожна адреса належить лише одному покупцю. Видалення покупця за наявності адрес заборонене (RESTRICT)
* **`customer` -> `payment_data` (1 : N):** Один покупець може зберегти кілька платіжних карток, але кожна картка прив'язана лише до одного покупця. Видалення покупця за наявності карток заборонене (RESTRICT)
* **`customer` -> `orders` (1 : N):** Один покупець може оформити багато замовлень, але кожне замовлення належить лише одному покупцю. Видалення покупця за наявності замовлень заборонене (RESTRICT)
* **`address` -> `orders` (1 : N, складений FK `(shipping_address_id, customer_id)`):** Одна адреса може бути використана в багатьох замовленнях, але кожне замовлення має рівно одну адресу доставки. Через складений зовнішній ключ (shipping_address_id, customer_id) замовлення може використовувати лише адресу свого власника. Видалення адреси, що використовується в замовленнях, заборонене (RESTRICT)
* **`payment_data` -> `orders` (1 : N, складений FK `(payment_data_id, customer_id)`):** Одна картка може бути використана для оплати багатьох замовлень, але кожне замовлення оплачується рівно однією карткою. Через складений зовнішній ключ (payment_data_id, customer_id) замовлення може використовувати лише картку свого власника. Видалення картки, що використовується в замовленнях, заборонене (RESTRICT)
* **`orders` <->  `product` через `order_product` (M : N):** 
* **`orders` <->  `order_product` (1 : M (1 і тільки 1 – від 1 до багатьох)):**  Одне замовлення містить один або кілька товарних рядків із кількістю та ціною на момент покупки, але кожен рядок належить лише одному замовленню. Пара (order_id, product_id) унікальна: один товар в одному замовленні займає один рядок
* **`product` <-> `order_product` (M : N):** Один товар може входити в багато замовлень (або в жодне), але кожен рядок замовлення посилається лише на один товар
* **`customer` <->  `product` через `cart_item` (M : N):** 
* **`customer` <->  `cart_item` (M : N):** 
Один покупець може мати в кошику кілька товарів, але кожен рядок кошика належить лише одному покупцю. Видалення каскадом(CASCADE)
* **`product` <->  `cart_item` (M : N):** 
Один товар може бути в кошиках багатьох покупців, але кожен рядок кошика посилається лише на один товар. Фізичне видалення товару, що перебуває в кошиках, заборонене (RESTRICT)

### Обгрунтування 3НФ
Схема спроектована відповідно до 3НФ

Вимоги до кожної з НФ
1) 1НФ: усі столбци атомарні(тобто багато значень не лежать в одному осередку(Iphone14, PC5, Nintendo)), немає повторюваних столбців для однієї сутності із полями виду address_1, address_2, кожна строка унікальна без дублікацій, наявні первинні ключи для кожної таблиці
2) 2НФ: усі таблиці вже відповідають 1НФ, відсутні часткові залежності, тобто кожні неключові стовбці повністю функціонально залежать від усього первиного ключа, а не від його окремої частини (Приклад на таблиці order_product із  зі складеним ключем (order_id, product_id) є неключові стовпці quantity та price_at_purchase, отже якщо ми знаємо тільки order_id, ми не знаємо кількість quantity, бо в замовленні можуть бути різні товари. Але так само якщо ми знаємо тільки product_id, ми все ще не знаємо кількість quantity, бо в різних замовленнях цей товар купують по різному, тому лише знаючи обидва ІД разом ми можемо точно сказати про цей товар та його кількість саме у цьому замовлені)
3) 3НФ: усі таблиці вже відповідають 3НФ, і в кожній із них відсутні транзитивні залежності, таким чином що жоден неключовий стовпець не залежить від іншого неключового стовпця, а лише напряму від первинного ключа

### ERD-діаграму (Mermaid)
erDiagram
customer {
        int customer_id PK
        varchar name
        varchar email
        varchar password_hash
        varchar phone
        timestamp deleted_at
    }

    address {
        int address_id PK
        int customer_id FK
        varchar street
        varchar city
        boolean is_default
        timestamp deleted_at
    }

    payment_data {
        int payment_data_id PK
        int customer_id FK
        card_type_enum card_type
        varchar card_mask
        varchar expiration_date
        boolean is_default
        timestamp deleted_at
    }

    product {
        int product_id PK
        varchar name
        text description
        numeric price
        int stock_quantity
        timestamp deleted_at
    }

    orders {
        int order_id PK
        int customer_id FK
        int payment_data_id FK
        int shipping_address_id FK
        shipping_method_enum shipping_method
        timestamp order_date
        order_status_enum status
    }

    order_product {
        int order_id PK,FK
        int product_id PK,FK
        int quantity
        numeric price_at_purchase
    }

    cart_item {
        int customer_id PK,FK
        int product_id PK,FK
        int quantity
        timestamp added_at
    }

    customer ||--o{ address : ""
    customer ||--o{ payment_data : ""
    customer ||--o{ orders : ""
    customer ||--o{ cart_item : ""

    address ||--o{ orders : ""
    payment_data ||--o{ orders : ""

    orders ||--o{ order_product : ""
    product ||--o{ order_product : ""
    product ||--o{ cart_item : ""

![ERD-діаграма бази даних](./DiagramEr.png)