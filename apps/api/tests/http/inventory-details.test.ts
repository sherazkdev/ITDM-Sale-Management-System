import { describe, expect, it } from "vitest";
import request from "supertest";
import ExcelJS from "exceljs";
import { inflateSync } from "node:zlib";
import { buildApplication } from "../../src/server.js";
import { AuthService } from "../../src/modules/auth/auth.service.js";
import { cookiePairFromSetCookie, loginAsAdmin, sessionRequestHeaders } from "../helpers/auth-test.js";

const prefix = "/api/v1";

describe("Inventory Details", () => {
  it("registers, edits and reports a fixed asset while preserving PO, custody and write-off history", async () => {
    const { app, prisma } = buildApplication();
    const headers = sessionRequestHeaders(await loginAsAdmin(app));
    const tag = String(Date.now());
    const cat = await prisma.assetCategory.create({ data: { categoryName: "Existing Catalog " + tag } });
    const vendor = await prisma.vendor.create({ data: { vendorName: "Details Vendor " + tag } });
    const orderData = { vendorId: vendor.vendorId, poDate: new Date(), totalAmount: 10, currency: "USD", status: "OPEN" };
    const po = await prisma.purchaseOrder.create({ data: { ...orderData, poNumber: "DETAIL-PO-" + tag, orderType: "LVO" } });
    const differentPo = await prisma.purchaseOrder.create({ data: { ...orderData, poNumber: "DETAIL-OTHER-" + tag } });
    const line = await prisma.purchaseOrderLine.create({
      data: { purchaseOrderId: po.purchaseOrderId, lineNumber: 1, description: "Supplier description",
        lineType: "MATERIAL", quantity: 1, unitPrice: 10, lineSubtotal: 10 },
    });
    const assetCode = "DETAIL-DEVICE-" + tag;
    const add = await request(app).post(prefix + "/assets").set(headers).send({
      assetCode, assetName: "Field laptop", itemType: "Hardware", subcategory: cat.categoryName.toUpperCase(),
      make: "Lenovo", model: "T14", description: "Local description", serialNumber: "LAP-SERIAL-01",
      purchaseOrderId: String(po.purchaseOrderId), purchaseOrderLineId: String(line.purchaseOrderLineId),
      purchaseDate: "2024-02-29", purchaseCost: "100.25", currentLocation: "Field Store C",
    }).expect(201);
    const assetId = add.body.data.assetId;
    const assetPath = prefix + "/assets/" + assetId;
    const found = await request(app).get(assetPath).set(headers).expect(200);
    expect(found.body.data).toMatchObject({
      assetCode, itemType: "Hardware", categoryId: String(cat.categoryId), make: "Lenovo", model: "T14",
      itemDescription: "Local description", serialNumber: "LAP-SERIAL-01",
      linkedPoNumber: po.poNumber, linkedPurchaseOrderType: "LVO", purchaseCost: "100.25", currentLocation: "Field Store C",
      purchaseDate: "2024-02-29T00:00:00.000Z",
    });
    const newCategory = "Field Laptops " + tag;
    await request(app).patch(assetPath).set(headers).send({
      subcategory: newCategory, model: "T14 Gen 2", currentLocation: "Temporary Branch",
    }).expect(200);
    await request(app).patch(assetPath).set(headers).send({ purchaseDate: "2023-02-29" }).expect(422);
    await request(app).patch(assetPath).set(headers).send({ itemType: "Appliance" }).expect(422);
    const refreshed = await request(app).get(assetPath).set(headers).expect(200);
    expect(refreshed.body.data).toMatchObject({
      assetId, assetCode, category: { categoryName: newCategory }, model: "T14 Gen 2",
      serialNumber: "LAP-SERIAL-01", linkedPoNumber: po.poNumber, purchaseCost: "100.25",
    });
    const poSearch = await request(app).get(prefix + "/search/purchase-orders/" + po.poNumber).set(headers).expect(200);
    expect(JSON.stringify(poSearch.body.data)).toContain(assetCode);

    for (const [suffix, poId] of [["conflict", String(differentPo.purchaseOrderId)], ["line", undefined], ["blank", undefined]]) {
      const fixture = await request(app).post(prefix + "/assets").set(headers).send({
        assetCode: assetCode + "-" + suffix, assetName: "PO linkage fixture",
        purchaseOrderId: poId, purchaseOrderLineId: suffix === "blank" ? undefined : String(line.purchaseOrderLineId),
      }).expect(201);
      const result = await request(app).get(prefix + "/assets/" + fixture.body.data.assetId).set(headers).expect(200);
      expect(result.body.data).toMatchObject({
        linkedPoNumber: suffix === "line" ? po.poNumber : null,
        linkedPurchaseOrderType: suffix === "line" ? "LVO" : null,
        purchaseOrderConflict: suffix === "conflict",
      });
    }
    const employee = await prisma.employee.create({
      data: { employeeNumber: "DETAIL-HOLDER-" + tag, fullName: "Details Holder", department: "IT" },
    });
    const movement = { employeeId: String(employee.employeeId), assets: [{ assetId }] };
    const writeOff = { toStatus: "WRITTEN_OFF", reason: "Damaged beyond repair" };
    await request(app).post(prefix + "/asset-issuances").set(headers).send(movement).expect(201);
    await request(app).post(assetPath + "/status").set(headers).send(writeOff).expect(409);
    await request(app).post(prefix + "/asset-returns").set(headers).send(movement).expect(201);
    await request(app).post(assetPath + "/status").set(headers).send(writeOff).expect(200);
    await request(app).post(assetPath + "/status").set(headers).send(writeOff).expect(409);
    const history = await request(app).get(assetPath + "/history").set(headers).expect(200);
    expect(history.body.data.map((event: { transactionType: string }) => event.transactionType)).toEqual(["ISSUE", "RETURN"]);
    const statusHistory = await request(app).get(assetPath + "/status-history").set(headers).expect(200);
    expect(statusHistory.body.data).toMatchObject([{ fromStatus: "IN_STOCK", toStatus: "WRITTEN_OFF" }]);
    const audit = await prisma.auditLog.count({ where: { action: "asset.status_change", targetId: assetId } });
    expect(audit).toBe(1);
    const report = (await request(app).get(prefix + "/reports/inventory").set(headers).expect(200)).body.data;
    const row: string[] = report.rows.find((record: string[]) => record[1] === assetCode);
    expect(Object.fromEntries(report.header.map((field: string, index: number) => [field, row[index]]))).toMatchObject({
      itemsType: "Hardware", inventoryCategory: "Fixed Asset", subcategory: newCategory, model: "T14 Gen 2",
      itemIdentifier: "LAP-SERIAL-01", description: "Local description", poNumber: po.poNumber,
      identifierType: "Identifier",
      itemValue: "100.25", purchaseDate: "2024-02-29", location: "Temporary Branch",
    });
    await request(app).patch(assetPath).set(headers).send({ subcategory: "Cellphone" }).expect(200);
    const register = (await request(app).get(prefix + "/reports/asset-register").set(headers).expect(200)).body.data;
    const registerRow = register.rows.find((record: string[]) => record[0] === assetCode);
    expect(Object.fromEntries(register.header.map((field: string, index: number) => [field, registerRow[index]]))).toMatchObject({
      identifierType: "IMEI Number", itemIdentifier: "LAP-SERIAL-01",
    });
  });

  it("exports long inventory descriptions and identifier labels in Excel and the paginated PDF", async () => {
    const { app } = buildApplication();
    const headers = sessionRequestHeaders(await loginAsAdmin(app));
    const code = `PDF-DETAIL-${Date.now()}`;
    const description = `${"Inventory description with repeated words and a line break.\n".repeat(60)} ENDMARK`;
    await request(app).post(prefix + "/assets").set(headers).send({
      assetCode: code, assetName: "Long report fixture", subcategory: "Cellphone",
      serialNumber: "INVENTORY-PDF-IMEI", description,
    }).expect(201);
    const binary = (format: string) => request(app).get(`${prefix}/reports/inventory?format=${format}`).set(headers)
      .buffer(true).parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => done(null, Buffer.concat(chunks)));
      }).expect(200);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load((await binary("xlsx")).body);
    const sheet = workbook.worksheets[0]!;
    const row = sheet.getRows(1, sheet.rowCount)?.find((entry) => entry.getCell(2).value === code);
    expect(row?.values).toEqual(expect.arrayContaining([description, "INVENTORY-PDF-IMEI", "IMEI Number"]));

    const pdf = (await binary("pdf")).body as Buffer;
    const source = pdf.toString("latin1");
    expect(source.startsWith("%PDF")).toBe(true);
    expect([...source.matchAll(/\/Type \/Page\b/g)].length).toBeGreaterThan(1);
    const visible = [...source.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)].flatMap((match) => {
      let commands: string;
      try {
        commands = inflateSync(Buffer.from(match[1]!, "latin1")).toString("latin1");
      } catch {
        return [];
      }
      return [...commands.matchAll(/\[([^\]]+)\]\s*TJ/g)].map((line) =>
        [...line[1]!.matchAll(/<([\da-f]+)>/gi)].map((part) => Buffer.from(part[1]!, "hex").toString("latin1")).join(""),
      );
    }).join("").replace(/\s+/g, "");
    for (const value of ["identifierType", "IMEINumber", "INVENTORY-PDF-IMEI", "ENDMARK"]) {
      expect(visible).toContain(value);
    }
  });

  it("edits consumable details without altering its ledger or exposing price to IT Staff", async () => {
    const { app, prisma } = buildApplication();
    const admin = sessionRequestHeaders(await loginAsAdmin(app));
    const tag = String(Date.now());
    const stockCode = "DETAIL-STOCK-" + tag;
    const vendor = await prisma.vendor.create({ data: { vendorName: "Stock Details Vendor " + tag } });
    const lvo = await prisma.purchaseOrder.create({
      data: {
        vendorId: vendor.vendorId, poDate: new Date(), totalAmount: 10, currency: "USD", status: "APPROVED",
        poNumber: "DETAIL-STOCK-LVO-" + tag, orderType: "LVO",
      },
    });
    const added = await request(app).post(prefix + "/non-asset-stock-items").set(admin).send({
      stockCode, itemName: "Test cable", itemType: "Legacy Cable", quantityOnHand: 20, unitOfMeasure: "METER",
      subcategory: "Site Cables " + tag, make: "Belden", model: "CAT6", itemIdentifier: "CAT6-PART",
      notes: "Shielded", purchaseDate: "2026-06-01", purchaseCost: "0", currentLocation: "Spare Rack",
      purchaseOrderId: String(lvo.purchaseOrderId),
    }).expect(201);
    const id = added.body.data.stockItemId;
    const path = prefix + "/non-asset-stock-items/" + id;
    expect(added.body.data).toMatchObject({ itemType: "Legacy Cable", purchaseCost: "0" });
    const edited = await request(app).patch(path).set(admin).send({
      make: "Supplier A", model: "CAT6A", purchaseCost: "25.75", currentLocation: "Portable Bay 4",
    }).expect(200);
    expect(edited.body.data).toMatchObject({
      stockItemId: id, stockCode, quantityOnHand: 20, quantityAvailable: 20, unitOfMeasure: "METER",
      itemType: "Legacy Cable", notes: "Shielded", itemIdentifier: "CAT6-PART", purchaseCost: "25.75",
    });
    await request(app).patch(path).set(admin).send({ inventoryType: "Software", subcategory: "HP Toners" }).expect(200);
    const writeOff = { quantity: 3.5, referenceReason: "Damaged roll", idempotencyKey: "details-writeoff-" + tag };
    const write = await request(app).post(path + "/movements/write-off").set(admin).send(writeOff).expect(201);
    const replay = await request(app).post(path + "/movements/write-off").set(admin).send(writeOff).expect(201);
    expect(replay.body.data.movement.movementId).toBe(write.body.data.movement.movementId);
    expect(replay.body.data.movement.stockItem).not.toHaveProperty("purchaseCost");
    await request(app).post(path + "/movements/write-off").set(admin).send({ quantity: 17 }).expect(422);
    const saved = await request(app).get(path).set(admin).expect(200);
    expect(saved.body.data).toMatchObject({
      quantityAvailable: 16.5, quantityOnHand: 20, itemType: "Software", unitOfMeasure: "METER",
      model: "CAT6A", currentLocation: "Portable Bay 4", purchaseCost: "25.75",
      purchaseDate: "2026-06-01T00:00:00.000Z", category: { categoryName: "HP Toners" },
      purchaseOrder: { poNumber: lvo.poNumber, orderType: "LVO" },
    });
    expect(await prisma.auditLog.count({
      where: { action: "non_asset_stock.write_off", targetId: id },
    })).toBe(1);
    const itRole = await prisma.role.findUniqueOrThrow({ where: { roleKey: "it_staff" } });
    const password = "Test-Inventory-Only-" + tag;
    const user = await prisma.user.create({
      data: { username: "details.it." + tag, displayName: "Inventory Test IT",
        passwordHash: await AuthService.hashPasswordForStorage(password), userRoles: { create: { roleId: itRole.roleId } } },
    });
    const login = await request(app).post(prefix + "/auth/login").send({ username: user.username, password }).expect(200);
    const staff = sessionRequestHeaders(cookiePairFromSetCookie(login.headers["set-cookie"]));
    const restricted = await request(app).get(path).set(staff).expect(200);
    expect(restricted.body.data).not.toHaveProperty("purchaseCost");
    await request(app).patch(path).set(staff).send({ purchaseCost: "50" }).expect(403);
    const staffReport = await request(app).get(prefix + "/reports/inventory").set(staff).expect(200);
    expect(staffReport.body.data.header).not.toContain("itemValue");
    const report = (await request(app).get(prefix + "/reports/inventory").set(admin).expect(200)).body.data;
    const row: string[] = report.rows.find((record: string[]) => record[1] === stockCode);
    expect(Object.fromEntries(report.header.map((field: string, index: number) => [field, row[index]]))).toMatchObject({
      itemsType: "Software", inventoryCategory: "Consumable Items", makeBrand: "Supplier A",
      itemValue: "25.75", itemIdentifier: "CAT6-PART", purchaseDate: "2026-06-01",
      description: "Shielded", poNumber: lvo.poNumber,
      identifierType: "Part Number",
    });
  });
});
