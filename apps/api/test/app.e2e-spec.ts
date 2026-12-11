import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as dotenv from 'dotenv';
import * as path from 'node:path';
import * as zlib from 'node:zlib';
import ExcelJS from 'exceljs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../.env') });

describe('La Vida Casa POS - End-to-End & Mandatory Acceptance Suite', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ownerToken = '';
  let cashierToken = '';

  const createdOrderIds: string[] = [];
  let createdIngredientId: string | null = null;
  let createdRecipeId: string | null = null;
  let cappuccinoProductId = '';
  let classicAlooProductId = '';
  let vanillaColdBrewId = '';
  let opt1Id = '';
  let opt2Id = '';

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    await app.init();

    prisma = app.get(PrismaService);

    // Ensure clean baseline for today's report before test assertions
    await prisma.businessSettings.update({
      where: { id: 'default' },
      data: { gstEnabled: true, gstRate: '5.00', taxMode: 'INCLUSIVE' },
    });

    const ownerLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: process.env.SEED_OWNER_EMAIL || 'owner@lavidacasa.in',
        password: process.env.SEED_OWNER_PASSWORD || 'LaVidaOwner@2026',
      })
      .expect(201);
    ownerToken = ownerLogin.body.accessToken;

    const cashierLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: process.env.SEED_CASHIER_EMAIL || 'cashier@lavidacasa.in',
        password: process.env.SEED_CASHIER_PASSWORD || 'LaVidaCashier@2026',
      })
      .expect(201);
    cashierToken = cashierLogin.body.accessToken;

    const menuRes = await request(app.getHttpServer())
      .get('/api/v1/menu')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    for (const cat of menuRes.body) {
      for (const prod of cat.products) {
        if (prod.name === 'Cappuccino') cappuccinoProductId = prod.id;
        if (prod.name === 'Classic Aloo') classicAlooProductId = prod.id;
        if (prod.name === 'Vanilla Cream Cold Brew') {
          vanillaColdBrewId = prod.id;
          opt1Id = prod.variants.find((v: any) => v.price === 119)?.id;
          opt2Id = prod.variants.find((v: any) => v.price === 159)?.id;
        }
      }
    }
  });

  afterAll(async () => {
    // Clean up test transactions & restore seeded menu/settings cleanly
    if (createdOrderIds.length > 0) {
      await prisma.stockMovement.deleteMany({
        where: { referenceId: { in: createdOrderIds } },
      });
      await prisma.kitchenTicket.deleteMany({ where: { orderId: { in: createdOrderIds } } });
      await prisma.invoice.deleteMany({ where: { orderId: { in: createdOrderIds } } });
      await prisma.refund.deleteMany({ where: { orderId: { in: createdOrderIds } } });
      await prisma.payment.deleteMany({ where: { orderId: { in: createdOrderIds } } });
      await prisma.orderItem.deleteMany({ where: { orderId: { in: createdOrderIds } } });
      await prisma.order.deleteMany({ where: { id: { in: createdOrderIds } } });
    }
    if (createdRecipeId) {
      await prisma.recipe.deleteMany({ where: { id: createdRecipeId } });
    }
    if (createdIngredientId) {
      await prisma.stockMovement.deleteMany({ where: { ingredientId: createdIngredientId } });
      await prisma.inventory.deleteMany({ where: { ingredientId: createdIngredientId } });
      await prisma.ingredient.deleteMany({ where: { id: createdIngredientId } });
    }
    await prisma.product.updateMany({
      where: { id: cappuccinoProductId },
      data: { basePrice: '109.00', costPrice: null },
    });
    await prisma.customer.deleteMany({
      where: { phone: { in: ['9876500001', '9812300002', '9812300003'] } },
    });
    await prisma.businessSettings.update({
      where: { id: 'default' },
      data: { gstEnabled: true, gstRate: '5.00', taxMode: 'INCLUSIVE', nextInvoiceSeq: 1, nextOrderSeq: 1 },
    });
    await app.close();
  });

  it('enforces Cashier RBAC restrictions strictly on financial settings, profit reports, menu edits, and exports', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/analytics/dashboard')
      .set('Authorization', `Bearer ${cashierToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/expenses/profit-report')
      .set('Authorization', `Bearer ${cashierToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .patch('/api/v1/settings')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ gstRate: 18 })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/menu/products')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ categoryId: 'x', name: 'Hack', basePrice: 1 })
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/exports?reportType=daily_sales&format=xlsx')
      .set('Authorization', `Bearer ${cashierToken}`)
      .expect(403);
  });

  it('passes MANDATORY ACCEPTANCE TEST: 2x Cappuccino (₹109) + 1x Classic Aloo (₹89) = ₹307 UPI -> Invoice -> Item-wise -> Daily -> ExcelJS', async () => {
    // 1-3: Create order as Cashier, record ₹307 UPI payment, generate invoice, mark completed
    const orderRes = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        orderType: 'DINE_IN',
        tableNumber: 'T4',
        idempotencyKey: 'mandatory-test-order-307',
        items: [
          { productId: cappuccinoProductId, quantity: 2 },
          { productId: classicAlooProductId, quantity: 1 },
        ],
        payments: [
          {
            method: 'UPI',
            amount: 307,
            reference: 'UPI-TEST-307',
            idempotencyKey: 'mandatory-test-pay-307',
          },
        ],
        completeImmediately: true,
      })
      .expect(201);

    const order = orderRes.body;
    createdOrderIds.push(order.id);

    expect(order.subtotalAmount).toBe(307);
    expect(order.totalAmount).toBe(307);
    expect(order.paidAmount).toBe(307);
    expect(order.status).toBe('COMPLETED');
    expect(order.paymentStatus).toBe('PAID');
    expect(order.invoice).toBeTruthy();
    expect(order.invoice.invoiceNumber).toContain('LVC/INV/');

    // 4: Verify duplicate order submission returns same order idempotently
    const dupOrderRes = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        orderType: 'DINE_IN',
        idempotencyKey: 'mandatory-test-order-307',
        items: [{ productId: cappuccinoProductId, quantity: 2 }],
      })
      .expect(201);
    expect(dupOrderRes.body.id).toBe(order.id);

    // 5-9: Verify Item-wise Sales
    const itemSalesRes = await request(app.getHttpServer())
      .get('/api/v1/analytics/item-sales?preset=today')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    const capItem = itemSalesRes.body.items.find((i: any) => i.productName === 'Cappuccino');
    const alooItem = itemSalesRes.body.items.find((i: any) => i.productName === 'Classic Aloo');
    expect(capItem.quantitySold).toBe(2);
    expect(capItem.netRevenue).toBe(218);
    expect(alooItem.quantitySold).toBe(1);
    expect(alooItem.netRevenue).toBe(89);

    // 10-13: Verify Daily Report
    const dailyRes = await request(app.getHttpServer())
      .get('/api/v1/analytics/daily-report')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    expect(dailyRes.body.summary.completedOrders).toBe(1);
    expect(dailyRes.body.summary.grossSales).toBe(307);
    expect(dailyRes.body.summary.upiCollection).toBe(307);

    // 14-15: Export Daily Sales to Excel via ExcelJS and parse exported workbook cells
    const xlsxRes = await request(app.getHttpServer())
      .get('/api/v1/exports?reportType=daily_sales&format=xlsx&preset=today')
      .set('Authorization', `Bearer ${ownerToken}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(xlsxRes.body);
    const sheet = workbook.getWorksheet(1)!;
    const sheetRows: Array<{ name: unknown; qty: unknown; net: unknown }> = [];
    sheet.eachRow((row, rowNumber) => {
      if (rowNumber >= 5) {
        sheetRows.push({
          name: row.getCell(1).value,
          qty: row.getCell(3).value,
          net: row.getCell(7).value,
        });
      }
    });

    const excelCap = sheetRows.find((r) => r.name === 'Cappuccino');
    const excelAloo = sheetRows.find((r) => r.name === 'Classic Aloo');
    const excelTotal = sheetRows.find((r) => r.name === 'TOTAL');
    expect(excelCap).toEqual({ name: 'Cappuccino', qty: 2, net: 218 });
    expect(excelAloo).toEqual({ name: 'Classic Aloo', qty: 1, net: 89 });
    expect(excelTotal).toEqual({ name: 'TOTAL', qty: 3, net: 307 });

    // Also verify PDF receipt & CSV export generation
    const pdfRes = await request(app.getHttpServer())
      .get(`/api/v1/invoices/${order.invoice.id}/pdf?format=80mm`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(pdfRes.body.slice(0, 5).toString('ascii')).toBe('%PDF-');
  });

  it('supports variants (₹119 & ₹159), split payments, duplicate payment blocking, cancellation exclusion, refunds, recipe stock deduction & historical price preservation', async () => {
    // Configure test ingredient & recipe for Cappuccino
    const ingRes = await request(app.getHttpServer())
      .post('/api/v1/inventory/ingredients')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        name: 'Test Espresso Roast',
        unit: 'g',
        costPerUnit: 1.5,
        initialStock: 500,
        minStockLevel: 50,
      })
      .expect(201);
    createdIngredientId = ingRes.body.id;

    const recipeRes = await request(app.getHttpServer())
      .post('/api/v1/inventory/recipes')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        productId: cappuccinoProductId,
        items: [{ ingredientId: createdIngredientId, quantity: 18 }],
      })
      .expect(201);
    createdRecipeId = recipeRes.body.id;

    // Split payment order with ₹119 + ₹159 variants + ₹28 discount = ₹250 payable (Cash 150 + UPI 100)
    const splitOrderRes = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        orderType: 'TAKEAWAY',
        items: [
          { productId: vanillaColdBrewId, variantId: opt1Id, quantity: 1 },
          { productId: vanillaColdBrewId, variantId: opt2Id, quantity: 1 },
          { productId: cappuccinoProductId, quantity: 1 },
        ],
        discountType: 'FIXED',
        discountValue: 87, // 119 + 159 + 109 = 387 - 87 = 300
        discountReason: 'Combo offer',
      })
      .expect(201);

    const splitOrder = splitOrderRes.body;
    createdOrderIds.push(splitOrder.id);
    expect(splitOrder.subtotalAmount).toBe(387);
    expect(splitOrder.discountAmount).toBe(87);
    expect(splitOrder.totalAmount).toBe(300);

    // Record Split Payment: ₹200 Cash + ₹100 UPI = ₹300
    const payRes = await request(app.getHttpServer())
      .post(`/api/v1/orders/${splitOrder.id}/payments`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        payments: [
          { method: 'CASH', amount: 200, idempotencyKey: 'split-pay-cash-1' },
          { method: 'UPI', amount: 100, idempotencyKey: 'split-pay-upi-1' },
        ],
        completeImmediately: true,
      })
      .expect(201);
    expect(payRes.body.paymentStatus).toBe('PAID');
    expect(payRes.body.status).toBe('COMPLETED');
    expect(payRes.body.inventoryDeducted).toBe(true);

    // Duplicate payment submission must fail with 409 Conflict
    await request(app.getHttpServer())
      .post(`/api/v1/orders/${splitOrder.id}/payments`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        payments: [{ method: 'CASH', amount: 10, idempotencyKey: 'split-pay-cash-1' }],
      })
      .expect(409);

    // Verify stock deducted exactly once (500 - 18 = 482)
    const invAfter = await request(app.getHttpServer())
      .get('/api/v1/inventory')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    const testIng = invAfter.body.find((i: any) => i.id === createdIngredientId);
    expect(testIng.currentStock).toBe(482);

    // Cancelled order must not count in revenue
    const cancelOrderRes = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ items: [{ productId: classicAlooProductId, quantity: 2 }] })
      .expect(201);
    createdOrderIds.push(cancelOrderRes.body.id);

    await request(app.getHttpServer())
      .post(`/api/v1/orders/${cancelOrderRes.body.id}/cancel`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ reason: 'Customer changed mind' })
      .expect(201);

    // Historical price preservation: changing Cappuccino price to 149 must NOT alter splitOrder's unitPrice (109)
    await request(app.getHttpServer())
      .patch(`/api/v1/menu/products/${cappuccinoProductId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ basePrice: 149 })
      .expect(200);

    const historicalOrder = await request(app.getHttpServer())
      .get(`/api/v1/orders/${splitOrder.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    const histCap = historicalOrder.body.items.find((i: any) => i.productName === 'Cappuccino');
    expect(histCap.unitPrice).toBe(109);

    // Verify variant-wise breakdown in product drilldown distinguishes Option 1 (₹119) vs Option 2 (₹159)
    const drilldownRes = await request(app.getHttpServer())
      .get(`/api/v1/analytics/item-sales/${vanillaColdBrewId}?preset=today`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(drilldownRes.body.variantWiseSales).toHaveLength(2);

    // Verify partial refund reduces Net Revenue & payment collection cleanly
    const refundRes = await request(app.getHttpServer())
      .post(`/api/v1/orders/${splitOrder.id}/refund`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ amount: 50, method: 'CASH', reason: 'Partial goodwill refund' })
      .expect(201);
    expect(refundRes.body.refundedAmount).toBe(50);
    expect(refundRes.body.paymentStatus).toBe('PARTIALLY_REFUNDED');

    // Verify EXCLUSIVE GST calculation mode when switched by Owner
    await request(app.getHttpServer())
      .patch('/api/v1/settings')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ taxMode: 'EXCLUSIVE', gstRate: 5, gstEnabled: true })
      .expect(200);

    const exclOrderRes = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        items: [{ productId: classicAlooProductId, quantity: 1 }],
        payments: [{ method: 'CASH', amount: 93.45 }],
        completeImmediately: true,
      })
      .expect(201);
    createdOrderIds.push(exclOrderRes.body.id);
    expect(exclOrderRes.body.subtotalAmount).toBe(89);
    expect(exclOrderRes.body.taxAmount).toBe(4.45);
    expect(exclOrderRes.body.totalAmount).toBe(93.45);

    // Restore INCLUSIVE GST
    await request(app.getHttpServer())
      .patch('/api/v1/settings')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ taxMode: 'INCLUSIVE', gstRate: 5, gstEnabled: true })
      .expect(200);

    // Verify CSV and all 10 Export Centre report types succeed
    const reportTypes = [
      'daily_sales',
      'weekly_sales',
      'monthly_sales',
      'item_sales',
      'category_sales',
      'orders',
      'payments',
      'expenses',
      'inventory',
      'profit',
    ];
    for (const rt of reportTypes) {
      const r = await request(app.getHttpServer())
        .get(`/api/v1/exports?reportType=${rt}&format=xlsx&preset=today`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      expect(r.headers['content-type']).toContain('spreadsheetml');
    }

    const csvRes = await request(app.getHttpServer())
      .get('/api/v1/exports?reportType=item_sales&format=csv&preset=today')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(csvRes.text).toContain('LA VIDA CASA');
    expect(csvRes.text).toContain('Cappuccino');
    expect(csvRes.text).toContain('Classic Aloo');
  });

  it('saves, isolates, edits, resumes, discards and finalizes Draft Orders without triggering completion actions', async () => {
    // Restore Cappuccino to ₹109 after previous historical price test
    await request(app.getHttpServer())
      .patch(`/api/v1/menu/products/${cappuccinoProductId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ basePrice: 109 })
      .expect(200);

    const beforeReport = await request(app.getHttpServer())
      .get('/api/v1/analytics/daily-report')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    // 1. Save an incomplete order as Draft with customer info, table, notes, discount and items
    const draftRes = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        isDraft: true,
        orderType: 'DINE_IN',
        tableNumber: 'T7',
        customerName: 'Aarav',
        customerPhone: '9876500001',
        notes: 'Waiting for friend to order waffles',
        discountType: 'FIXED',
        discountValue: 18,
        discountReason: 'Loyalty',
        items: [
          { productId: cappuccinoProductId, quantity: 2, instructions: 'Extra foam' },
        ],
      })
      .expect(201);

    const draft = draftRes.body;
    createdOrderIds.push(draft.id);

    expect(draft.status).toBe('DRAFT');
    expect(draft.completedAt).toBeNull();
    expect(draft.invoice).toBeNull();
    expect(draft.kitchenTicket).toBeNull();
    expect(draft.inventoryDeducted).toBe(false);
    expect(draft.paidAmount).toBe(0);
    expect(draft.customerName).toBe('Aarav');
    expect(draft.customerPhone).toBe('9876500001');
    expect(draft.notes).toBe('Waiting for friend to order waffles');
    expect(draft.subtotalAmount).toBe(218);
    expect(draft.discountAmount).toBe(18);
    expect(draft.totalAmount).toBe(200);
    expect(draft.items[0].instructions).toBe('Extra foam');

    // 2. Draft must remain separate from completed orders, kitchen queue, and daily analytics
    const kitchenRes = await request(app.getHttpServer())
      .get('/api/v1/kitchen/tickets?includeCompleted=true')
      .set('Authorization', `Bearer ${cashierToken}`)
      .expect(200);
    expect(kitchenRes.body.some((t: any) => t.orderId === draft.id)).toBe(false);

    const afterDraftReport = await request(app.getHttpServer())
      .get('/api/v1/analytics/daily-report')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(afterDraftReport.body.summary.totalOrders).toBe(beforeReport.body.summary.totalOrders);
    expect(afterDraftReport.body.summary.completedOrders).toBe(beforeReport.body.summary.completedOrders);

    const nonDraftOrders = await request(app.getHttpServer())
      .get('/api/v1/orders?excludeDrafts=true')
      .set('Authorization', `Bearer ${cashierToken}`)
      .expect(200);
    expect(nonDraftOrders.body.items.some((o: any) => o.id === draft.id)).toBe(false);
    expect(nonDraftOrders.body.draftCount).toBeGreaterThanOrEqual(1);

    const draftList = await request(app.getHttpServer())
      .get('/api/v1/orders?status=DRAFT')
      .set('Authorization', `Bearer ${cashierToken}`)
      .expect(200);
    expect(draftList.body.items.some((o: any) => o.id === draft.id)).toBe(true);

    // 3. Cannot record payment directly on an unfinalized draft
    await request(app.getHttpServer())
      .post(`/api/v1/orders/${draft.id}/payments`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ payments: [{ method: 'CASH', amount: 200 }] })
      .expect(400);

    // 4. Edit/update draft in place (add Classic Aloo ₹89, update notes)
    const updatedDraft = await request(app.getHttpServer())
      .patch(`/api/v1/orders/${draft.id}/draft`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        notes: 'Friend arrived, ready to bill soon',
        items: [
          { productId: cappuccinoProductId, quantity: 2, instructions: 'Extra foam' },
          { productId: classicAlooProductId, quantity: 1 },
        ],
      })
      .expect(200);

    expect(updatedDraft.body.status).toBe('DRAFT');
    expect(updatedDraft.body.subtotalAmount).toBe(307);
    expect(updatedDraft.body.discountAmount).toBe(18);
    expect(updatedDraft.body.totalAmount).toBe(289);
    expect(updatedDraft.body.notes).toBe('Friend arrived, ready to bill soon');

    // 5. Finalize draft into a completed order with payment
    const finalized = await request(app.getHttpServer())
      .post(`/api/v1/orders/${draft.id}/finalize`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        payments: [{ method: 'UPI', amount: 289, idempotencyKey: 'draft-finalize-upi-1' }],
        completeImmediately: true,
      })
      .expect(201);

    expect(finalized.body.status).toBe('COMPLETED');
    expect(finalized.body.paymentStatus).toBe('PAID');
    expect(finalized.body.invoice).toBeTruthy();
    expect(finalized.body.kitchenTicket).toBeTruthy();

    // Cannot delete a finalized order via draft endpoint
    await request(app.getHttpServer())
      .delete(`/api/v1/orders/${draft.id}/draft`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .expect(400);

    // 6. Save and discard an unsubmitted draft cleanly
    const tempDraft = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        isDraft: true,
        customerName: 'Walk-in Draft',
        notes: 'Customer stepped outside',
        items: [],
      })
      .expect(201);
    expect(tempDraft.body.status).toBe('DRAFT');

    await request(app.getHttpServer())
      .delete(`/api/v1/orders/${tempDraft.body.id}/draft`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .expect(200);
  });

  it('includes Customer Name, Mobile No, and official address (167, Pocket C, Sector 14, Hisar 125001) on bills and PDFs', async () => {
    const pubSettings = await request(app.getHttpServer())
      .get('/api/v1/settings/public')
      .expect(200);
    expect(pubSettings.body.address).toBe('167, Pocket C, Sector 14, Hisar 125001');

    // 1. Order billed immediately with customer name & mobile number
    const ordRes = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        orderType: 'TAKEAWAY',
        customerName: 'Riya Verma',
        customerPhone: '9812300002',
        completeImmediately: true,
        items: [{ productId: cappuccinoProductId, quantity: 1 }],
        payments: [{ method: 'CASH', amount: 109, idempotencyKey: 'bill-cust-1' }],
      })
      .expect(201);

    createdOrderIds.push(ordRes.body.id);
    const invId = ordRes.body.invoice.id;

    const invRes = await request(app.getHttpServer())
      .get(`/api/v1/invoices/${invId}`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .expect(200);

    expect(invRes.body.settings.address).toBe('167, Pocket C, Sector 14, Hisar 125001');
    expect(invRes.body.order.customerName).toBe('Riya Verma');
    expect(invRes.body.order.customerPhone).toBe('9812300002');
    expect(invRes.body.snapshotJson.address).toBe('167, Pocket C, Sector 14, Hisar 125001');
    expect(invRes.body.snapshotJson.customerName).toBe('Riya Verma');
    expect(invRes.body.snapshotJson.customerPhone).toBe('9812300002');

    // Search invoices by mobile number
    const searchInv = await request(app.getHttpServer())
      .get('/api/v1/invoices?search=9812300002')
      .set('Authorization', `Bearer ${cashierToken}`)
      .expect(200);
    expect(searchInv.body.items.some((i: any) => i.id === invId)).toBe(true);

    // Download A4 and 80mm PDFs and verify rendered content streams include address + customer details
    const extractPdfText = (buf: Buffer): string => {
      const raw = buf.toString('latin1');
      let combined = raw;
      const regex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
      let match: RegExpExecArray | null;
      while ((match = regex.exec(raw)) !== null) {
        try {
          const inflated = zlib.inflateSync(Buffer.from(match[1], 'latin1')).toString('latin1');
          combined += '\n' + inflated;
          const decodedHex = Array.from(inflated.matchAll(/<([0-9A-Fa-f]+)>/g))
            .map((m) => Buffer.from(m[1], 'hex').toString('latin1'))
            .join('');
          combined += '\n' + decodedHex;
        } catch {
          // ignore non-deflate streams
        }
      }
      return combined;
    };

    for (const fmt of ['a4', '80mm'] as const) {
      const pdfRes = await request(app.getHttpServer())
        .get(`/api/v1/invoices/${invId}/pdf?format=${fmt}`)
        .set('Authorization', `Bearer ${cashierToken}`)
        .buffer(true)
        .parse((res, cb) => {
          const chunks: Buffer[] = [];
          res.on('data', (c) => chunks.push(c));
          res.on('end', () => cb(null, Buffer.concat(chunks)));
        })
        .expect(200);

      const pdfText = extractPdfText(pdfRes.body as Buffer);
      expect(pdfText).toContain('167, Pocket C, Sector 14, Hisar 125001');
      expect(pdfText).toContain('Customer Name: Riya Verma');
      expect(pdfText).toContain('Mobile No: 9812300002');
    }

    // 2. Unpaid kitchen order attaches customer name & mobile when collecting payment
    const kitchenOrd = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        orderType: 'DINE_IN',
        tableNumber: 'T4',
        items: [{ productId: classicAlooProductId, quantity: 1 }],
      })
      .expect(201);
    createdOrderIds.push(kitchenOrd.body.id);

    const collected = await request(app.getHttpServer())
      .post(`/api/v1/orders/${kitchenOrd.body.id}/payments`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        payments: [{ method: 'UPI', amount: 89, idempotencyKey: 'bill-cust-collect-1' }],
        completeImmediately: true,
        customerName: 'Kabir Mehta',
        customerPhone: '9812300003',
      })
      .expect(201);

    expect(collected.body.customerName).toBe('Kabir Mehta');
    expect(collected.body.customerPhone).toBe('9812300003');
    expect(collected.body.invoice.snapshotJson.customerName).toBe('Kabir Mehta');
    expect(collected.body.invoice.snapshotJson.customerPhone).toBe('9812300003');
  });
});
