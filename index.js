import mysql2 from 'mysql2/promise'
import express from 'express'

const app = express()

const createSuppliersTableQuery = `
CREATE TABLE IF NOT EXISTS Suppliers (
    SupplierID INT AUTO_INCREMENT PRIMARY KEY,
    SupplierName VARCHAR(255),
    ContactNumber VARCHAR(255)
);
`

const createProductsTableQuery = `
CREATE TABLE IF NOT EXISTS Products (
    ProductID INT AUTO_INCREMENT PRIMARY KEY,
    ProductName VARCHAR(255),
    Price DECIMAL(10,2),
    StockQuantity INT,
    SupplierID INT,
    FOREIGN KEY (SupplierID) REFERENCES Suppliers(SupplierID)
);
`

const createSalesTableQuery = `
CREATE TABLE IF NOT EXISTS Sales (
    SaleID INT AUTO_INCREMENT PRIMARY KEY,
    ProductID INT,
    QuantitySold INT,
    SaleDate DATE,
    FOREIGN KEY (ProductID) REFERENCES Products(ProductID)
);
`

const addCategoryColumnQuery = `ALTER TABLE Products ADD COLUMN IF NOT EXISTS Category VARCHAR(100);`

const removeCategoryColumnQuery = `ALTER TABLE Products DROP COLUMN IF EXISTS Category;`

const changeContactNumberTypeQuery = `ALTER TABLE Suppliers MODIFY COLUMN ContactNumber VARCHAR(15);`

const addProductNameNotNullQuery = `ALTER TABLE Products MODIFY COLUMN ProductName VARCHAR(255) NOT NULL;`

const insertSupplierQuery = `
INSERT INTO Suppliers (SupplierName, ContactNumber)
VALUES (?, ?)
`

const insertProductQuery = `
INSERT INTO Products (ProductName, Price, StockQuantity, SupplierID)
VALUES (?, ?, ?, ?)
`

const insertSaleQuery = `
INSERT INTO Sales (ProductID, QuantitySold, SaleDate)
VALUES (?, ?, ?)
`

const updateBreadPriceQuery = `
UPDATE Products
SET Price = 25.00
WHERE ProductName = 'Bread';
`

const deleteEggsQuery = `
DELETE FROM Products
WHERE ProductName = 'Eggs';
`

const totalQuantitySoldQuery = `
SELECT p.ProductName, COALESCE(SUM(s.QuantitySold), 0) AS TotalQuantitySold
FROM Products p
LEFT JOIN Sales s ON p.ProductID = s.ProductID
GROUP BY p.ProductID, p.ProductName
ORDER BY p.ProductName;
`

const highestStockProductQuery = `
SELECT ProductID, ProductName, Price, StockQuantity, SupplierID
FROM Products
ORDER BY StockQuantity DESC
LIMIT 1;
`

const suppliersStartingWithFQuery = `
SELECT SupplierID, SupplierName, ContactNumber
FROM Suppliers
WHERE SupplierName LIKE 'F%';
`

const neverSoldProductsQuery = `
SELECT p.ProductID, p.ProductName, p.Price, p.StockQuantity, p.SupplierID
FROM Products p
LEFT JOIN Sales s ON p.ProductID = s.ProductID
WHERE s.ProductID IS NULL;
`

const salesWithProductAndDateQuery = `
SELECT s.SaleID, p.ProductName, DATE_FORMAT(s.SaleDate, '%Y-%m-%d') AS SaleDate, s.QuantitySold
FROM Sales s
INNER JOIN Products p ON s.ProductID = p.ProductID
ORDER BY s.SaleDate, s.SaleID;
`

const createStoreManagerUserQuery = `
CREATE USER IF NOT EXISTS 'store_manager'@'localhost' IDENTIFIED BY 'StoreManager123!';
`

const grantStoreManagerBasePermissionsQuery = `
GRANT SELECT, INSERT, UPDATE ON retail_store_db.* TO 'store_manager'@'localhost';
`

const revokeStoreManagerUpdateQuery = `
REVOKE UPDATE ON retail_store_db.* FROM 'store_manager'@'localhost';
`

const grantStoreManagerDeleteOnSalesQuery = `
GRANT DELETE ON retail_store_db.Sales TO 'store_manager'@'localhost';
`

const DB_HOST = process.env.DB_HOST || '127.0.0.1'
const DB_USER = process.env.DB_USER || 'root'
const DB_PASSWORD = process.env.DB_PASSWORD || ''
const DB_NAME = process.env.DB_NAME || 'retail_store_db'

const createDatabaseConnection = (port) => {
    return mysql2.createConnection({
        host: DB_HOST,
        user: DB_USER,
        password: DB_PASSWORD,
        database: DB_NAME,
        port
    })
}

const createServerConnection = (port) => {
    return mysql2.createConnection({
        host: DB_HOST,
        user: DB_USER,
        password: DB_PASSWORD,
        port
    })
}

let db = null

const connectDatabase = async () => {
    const configuredPort = Number(process.env.DB_PORT || 3307)

    try {
        db = await createDatabaseConnection(configuredPort)
        console.log(`database is connected on port ${configuredPort}`)
        return true
    } catch (err) {
        if (err.code === 'ER_BAD_DB_ERROR') {
            try {
                const serverConnection = await createServerConnection(configuredPort)
                await serverConnection.execute(`CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\``)
                await serverConnection.end()

                db = await createDatabaseConnection(configuredPort)
                console.log(`database ${DB_NAME} was created and connected on port ${configuredPort}`)
                return true
            } catch (createDbErr) {
                console.error(`failed to create database ${DB_NAME}: ${createDbErr.code || createDbErr.message}`)
                return false
            }
        }

        console.error(`failed to connect on port ${configuredPort}: ${err.code || err.message}`)
        return false
    }
}

const runQuery = (query, values = []) => {
    if (!db) {
        throw new Error('database connection is not available')
    }

    return db.execute(query, values)
}

const seedFreshFoodsData = async () => {
    const [supplierRows] = await runQuery(
        'SELECT SupplierID FROM Suppliers WHERE SupplierName = ? LIMIT 1',
        ['FreshFoods']
    )

    let supplierId = supplierRows[0]?.SupplierID

    if (!supplierId) {
        const [insertSupplierResult] = await runQuery(insertSupplierQuery, [
            'FreshFoods',
            '01001234567'
        ])
        supplierId = insertSupplierResult.insertId
    }

    const products = [
        ['Milk', 15.00, 50],
        ['Bread', 10.00, 30],
        ['Eggs', 20.00, 40]
    ]

    for (const [productName, price, stockQuantity] of products) {
        const [existingProductRows] = await runQuery(
            'SELECT ProductID FROM Products WHERE ProductName = ? LIMIT 1',
            [productName]
        )

        if (existingProductRows.length === 0) {
            await runQuery(insertProductQuery, [
                productName,
                price,
                stockQuantity,
                supplierId
            ])
        }
    }

    const [milkRows] = await runQuery(
        'SELECT ProductID FROM Products WHERE ProductName = ? LIMIT 1',
        ['Milk']
    )

    const milkProductId = milkRows[0]?.ProductID

    if (milkProductId) {
        const [saleRows] = await runQuery(
            'SELECT SaleID FROM Sales WHERE ProductID = ? AND QuantitySold = ? AND SaleDate = ? LIMIT 1',
            [milkProductId, 2, '2025-05-20']
        )

        if (saleRows.length === 0) {
            await runQuery(insertSaleQuery, [milkProductId, 2, '2025-05-20'])
        }
    }
}

const setupDatabase = async () => {
    const isConnected = await connectDatabase()

    if (!isConnected) {
        console.error('database setup skipped because MySQL is not reachable')
        return false
    }

    await runQuery(createSuppliersTableQuery)
    await runQuery(createProductsTableQuery)
    await runQuery(createSalesTableQuery)
    await runQuery(addCategoryColumnQuery)
    await runQuery(removeCategoryColumnQuery)
    await runQuery(changeContactNumberTypeQuery)
    await runQuery(addProductNameNotNullQuery)
    await seedFreshFoodsData()
    await runQuery(updateBreadPriceQuery)
    await runQuery(deleteEggsQuery)
    await runQuery(createStoreManagerUserQuery)
    await runQuery(grantStoreManagerBasePermissionsQuery)
    await runQuery(revokeStoreManagerUpdateQuery)
    await runQuery(grantStoreManagerDeleteOnSalesQuery)

    const [totalSold] = await runQuery(totalQuantitySoldQuery)
    console.log('Total quantity sold for each product:', totalSold)

    const [highestStock] = await runQuery(highestStockProductQuery)
    console.log('Product with highest stock:', highestStock)

    const [suppliersF] = await runQuery(suppliersStartingWithFQuery)
    console.log('Suppliers starting with F:', suppliersF)

    const [neverSold] = await runQuery(neverSoldProductsQuery)
    console.log('Products never sold:', neverSold)

    const [salesDetails] = await runQuery(salesWithProductAndDateQuery)
    console.log('Sales with product name and date:', salesDetails)

    return true
}

setupDatabase()
    .then((isCompleted) => {
        if (isCompleted) {
            console.log('retail store database setup completed')
        }
    })
    .catch((err) => {
        console.error('database setup failed:', err.message)
    })

app.listen(3000, () => {
    console.log('server is running on port 3000')
})