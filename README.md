# TechStore - твій помічник з вибору якісної техніки

## Таблиця компонентів

- [Огляд проєкту](#огляд-проєкту)
- [Список членів команди](#список-членів-команди)
- [Внесок кожного члена команди](#внесок-кожного-члена-команди)
- [Технологічний стек](#технологічний-стек)
- [Інструкції з налаштування](#інструкції-з-налаштування)
- [Запуск програми](#запуск-програми)
- [Виконання тестів](#виконання-тестів)
- [Структура проєкту](#структура-проєкту)

## **Огляд проєкту**

**TechStore** — це сучасний backend-застосунок (веб-сервіс) для магазину техніки, який забезпечує бізнес-логіку, управління каталогом та обліку даних про асортимент, категорії, технічні характеристики, ціни, наявність на складі, кошик і замовлення клієнтів, а також надає інструменти для їхньої презентації та адміністрування.

### **Список членів команди**

- **[Зотова Анастасія](https://github.com/anastasiiaaz)**
- **[Кіосова Софія](https://github.com/sofiakiosova37-boop)**
- **[Петровська Тетяна](https://github.com/Haina-me)**
- **[Семенюк Ярослава](https://github.com/Ro-sya)**

### **Внесок кожного члена команди**

Щоб детальніше ознайомитися з внеском кожного учасника команди, ви можете перейти за посиланням [Внесок кожного члена команди](./docs/CONTRIBUTIONS.MD)

### **Технологічний стек**

- **Мова програмування:** JavaScript 24.7.0
- **База даних:** PostgreSQl 19
- **ORM:** Knex.js 3.3.0
- **Тести:** Jest 30.5.2
- **Контейнеризація:** Docker + Docker Compose

### **Інструкції з налаштування**

1. **Клонування репозиторію:**

```bash
git clone https://github.com/Haina-me/db-coursework-store.git
cd db-coursework-store
```

2. **Встановлення залежностей**

```bash
npm install
```
3. **Налаштування середовища**

```bash
Copy-Item .env.example
```

[Дивитися .env.example](./.env.example)

1. **Налаштування бази даних**
    - Запустіть Docker Desktop і підніміть сервіси з docker-compose.yml
      ```bash
      docker compose up -d
      docker compose ps
      ```
    
    - Створіть тестову базу даних усередині контейнера та застосуйте початкову схему
      ```bash
      Get-Content test\helpers\test-db.sql | docker exec -i store_db psql -U postgres
      Get-Content migrations\001_initial_schema.sql | docker exec -i store_db psql -U postgres -d store_test
      ```

    - За потреби завантажте тестові дані
      ```bash
      Get-Content migrations\002_seed_data.sql | docker exec -i store_db psql -U postgres -d store_test
      ```

### **Запуск програми**

- **Запуск застосунку**

```bash
npm start
```

### **Виконання тестів**

- **Виконання всіх тестів:**

```bash
npm test
```
### **Структура проєкту**

```
db-coursework-store/
├── docs/
│   ├── imgForQueries/
│   │   ├── image-1.png
│   │   ├── image-2.png
│   │   ├── image-3.png
│   │   └── image.png
│   ├── .gitkeep
│   ├── CONTRIBUTIONS.md
│   ├── DiagramEr.png
│   ├── queries.md
│   └── schema.md
│
│
├── migrations/
│   ├── 001_initial_schema.sql
│   ├── 002_seed_data.sql
│   └── 003_add_indexes.sql
│
├── src/
│   ├── controllers/
│   │   ├── cartController.js
│   │   ├── customerController.js
│   │   └── productController.js
│   │
│   ├── db/
│   │   └── knex.js
│   │
│   ├── middleware/
│   │   └── errorHandler.js
│   │
│   ├── repositories/
│   │   ├── cartRepository.js
│   │   ├── customerRepository.js
│   │   ├── orderRepository.js
│   │   └── productRepository.js
│   │
│   ├── routes/
│   │   ├── cartRoutes.js
│   │   ├── customerRoutes.js
│   │   └── productRoutes.js
│   │
│   ├── services/
│   │   ├── cartService.js
│   │   ├── customerService.js
│   │   ├── orderService.js
│   │   └── productService.js
│   │
│   ├── utils/
│   │   └── validators.js
│   │
│   ├── app.js
│   ├── index.js
│   └── server.js
│
├── test/
│   ├── helpers/
│   │   ├── db.js
│   │   ├── factories.js
│   │   ├── orderFixtures.js
│   │   └── test-db.sql
│   │
│   ├── integration/
│   │   ├── abandonedCarts.test.js
│   │   ├── addToCart.test.js
│   │   ├── cartModification.test.js
│   │   ├── cartQueries.test.js
│   │   ├── constraints.test.js
│   │   ├── customers-analytics.test
│   │   ├── customers-default.test.js
│   │   ├── customers-default.test.js
│   │   ├── customers-soft-delete.test
│   │   ├── customers.test
│   │   ├── orderService.test
│   │   └── products.test
│   │
│   ├── setup/ 
│   │   └── globalSetup.js
│   │
│   └── unit/
│       ├── cartValidation.test.js
│       └── validators.test.js
│
├── .env.example               # Приклад конфігурації змінних середовища
├── .gitignore                 # Файли та каталоги, які слід ігнорувати
├── docker-compose.yml         # Опис і запуск багатоконтейнерного середовища
├── Dockerfile                 # Налаштування контейнера Docker
├── LICENSE                    # Умови ліцензування проекту
├── package-lock.json          # Файл блокування для залежностей
├── package.json               # Залежності проекту
└── README.md                  # Основна документація проекту
```
