import {test,expect,type APIRequestContext} from "@playwright/test";
import {PrismaClient} from "@prisma/client";
import {hash} from "bcryptjs";
import {createHash} from "node:crypto";

const db=new PrismaClient();
const stamp=String(Date.now());
const headers={"x-itdms-requested-with":"itdms"};
const username=`delivery-delegate-${stamp}`,password="DisposableDeliveryOnly!123";
test.beforeAll(async()=>{
  const u=new URL(process.env.DATABASE_URL??"");
  expect(`${u.hostname}:${u.port}${u.pathname}`).toBe("127.0.0.1:55448/itdms_e2e_utf8");
  const dir=await db.$queryRaw<{data_directory:string}[]>`SHOW data_directory`;
  expect(dir[0]?.data_directory.replaceAll("\\","/")).toBe("D:/ITDM-Sale-Management-safe-integration/.reference/acceptance-20261204-pg");
  const p=await db.permission.findUniqueOrThrow({where:{permissionKey:"users.manage"}});
  const role=await db.role.create({data:{roleKey:username,displayName:username,rolePermissions:{create:{permissionId:p.permissionId}}}});
  await db.user.create({data:{username,displayName:username,passwordHash:await hash(password,12),userRoles:{create:{roleId:role.roleId}}}});
});
test.afterAll(async()=>{await db.$disconnect();});
test("read-only finance and search permissions do not expose personal identifiers or permit writes; expired session redirects",async({page,browser})=>{
  const label=`SEC-${stamp}`,reader=`security-reader-${stamp}`,personalEmail=`private-${stamp}@example.test`,cnicNumber=`999${stamp.slice(-10)}`;
  const permissions=await db.permission.findMany({where:{permissionKey:{in:["employees.read","search.read","invoices.read","budgets.read"]}}});expect(permissions).toHaveLength(4);
  const role=await db.role.create({data:{roleKey:reader,displayName:reader,rolePermissions:{create:permissions.map(p=>({permissionId:p.permissionId}))}}});
  const user=await db.user.create({data:{username:reader,displayName:reader,passwordHash:await hash(password,12),userRoles:{create:{roleId:role.roleId}}}});
  const employee=await post(page.request,"/employees",{employeeNumber:label,fullName:label,personalEmail,cnicNumber});
  const {invoice}=await chain(page.request,"read-only");
  const context=await browser.newContext({baseURL:process.env.WEB_ORIGIN,storageState:{cookies:[],origins:[]}});
  try{
    expect((await context.request.post("/api/v1/auth/login",{headers,data:{username:reader,password}})).status()).toBe(200);
    for(const path of ["/invoices","/budget-allocations"])expect((await context.request.get(`/api/v1${path}`)).status()).toBe(200);
    for(const path of ["/invoices","/budget-allocations",`/invoices/${invoice.invoiceId}/payments`,`/invoices/${invoice.invoiceId}/post`])expect((await context.request.post(`/api/v1${path}`,{headers,data:{}})).status()).toBe(403);
    for(const term of [personalEmail,cnicNumber]){
      const r=await context.request.get(`/api/v1/search?scope=all&search=${encodeURIComponent(term)}`);expect(r.status()).toBe(200);expect((await r.json()).data).toHaveLength(0);
    }
    const result=await context.request.get(`/api/v1/search?scope=all&search=${label}`);expect(result.status()).toBe(200);
    const data=(await result.json()).data;expect(data.some((r:{id:string})=>r.id===String(employee.employeeId))).toBe(true);
    expect(JSON.stringify(data)).not.toContain(personalEmail);expect(JSON.stringify(data)).not.toContain(cnicNumber);
    expect(await db.invoicePayment.count({where:{invoiceId:BigInt(invoice.invoiceId)}})).toBe(0);
    await db.session.updateMany({where:{userId:user.userId},data:{expiresAt:new Date("2020-01-01T00:00:00Z")}});
    expect((await context.request.get("/api/v1/employees")).status()).toBe(401);
    const restricted=await context.newPage();await restricted.goto("/employees");await expect(restricted).toHaveURL(/\/login/);
  }finally{await context.close();}
});
test("malformed attachment encoding is rejected without a database document",async({page})=>{
  const {po}=await chain(page.request,"invalid-encoding");
  const data={ownerType:"purchase_order",ownerId:String(po.purchaseOrderId),originalFileName:`invalid-${stamp}.txt`,mimeType:"text/plain",contentBase64:"@@@not-base64@@@"};
  for(const encoded of [data.contentBase64,"YQ=","YR=="," "]){
    const response=await page.request.post("/api/v1/documents/uploads",{headers,data:{...data,contentBase64:encoded}});
    expect(response.status(),await response.text()).toBe(400);
    expect((await response.json()).error.message).toBe("Invalid base64 content; upload the file again");
  }
  for(const invalid of [{...data,contentBase64:""},{...data,originalFileName:""},{...data,ownerType:"unsupported"}]){
    const response=await page.request.post("/api/v1/documents/uploads",{headers,data:invalid});
    expect(response.status()).toBe(422);
  }
  expect(await db.documentLink.count({where:{ownerType:"purchase_order",ownerId:String(po.purchaseOrderId)}})).toBe(0);
});
async function post(api:APIRequestContext,path:string,data:Record<string,unknown>){
  const r=await api.post(`/api/v1${path}`,{headers,data}); expect(r.status(),await r.text()).toBe(201); return (await r.json()).data;
}
async function chain(api:APIRequestContext,suffix:string){
  const vendor=await post(api,"/vendors",{vendorName:`Delivery ${stamp}-${suffix}`});
  const contract=await post(api,"/contracts",{contractNumber:`DEL-C-${stamp}-${suffix}`,vendorId:vendor.vendorId,startDate:"2026-01-01",expiryDate:"2027-12-31",currency:"USD",contractValue:5000});
  const po=await post(api,"/purchase-orders",{orderType:"PO",poNumber:`DEL-PO-${stamp}-${suffix}`,vendorId:vendor.vendorId,contractId:contract.contractId,poDate:"2026-12-05",currency:"USD"});
  const invoice=await post(api,"/invoices",{invoiceNumber:`DEL-I-${stamp}-${suffix}`,purchaseOrderId:po.purchaseOrderId,invoiceDate:"2026-12-05",invoiceAmount:1000});
  return {vendor,contract,po,invoice};
}

test("finance corrections permissions, posted immutability and idempotent payment ledger persist",async({page,browser})=>{
  const {invoice,contract}=await chain(page.request,"finance"); const id=invoice.invoiceId;
  const linked=await db.invoice.findUniqueOrThrow({where:{invoiceId:BigInt(id)},include:{purchaseOrder:true}});
  expect(String(linked.purchaseOrder?.contractId)).toBe(String(contract.contractId));
  const context=await browser.newContext({baseURL:process.env.WEB_ORIGIN,storageState:{cookies:[],origins:[]}});
  try {
    expect((await context.request.post("/api/v1/auth/login",{headers,data:{username,password}})).status()).toBe(200);
    expect((await context.request.patch(`/api/v1/invoices/${id}/corrections`,{headers,data:{correctionReason:"Denied delegate",invoiceAmount:2}})).status()).toBe(403);
    expect((await db.invoice.findUniqueOrThrow({where:{invoiceId:BigInt(id)}})).invoiceAmount.toString()).toBe("1000");
    const correction=await page.request.patch(`/api/v1/invoices/${id}/corrections`,{headers,data:{correctionReason:"Acceptance draft correction",invoiceAmount:1050}});
    expect(correction.status()).toBe(200);
    expect(await db.auditLog.count({where:{targetType:"invoice",targetId:String(id),action:"financial.correction"}})).toBe(1);
    const year=await post(page.request,"/financial-years",{yearName:`DEL-FY-${stamp}`,startDate:"2026-01-01",endDate:"2026-12-31",status:"OPEN"});
    const budget=await post(page.request,"/budget-allocations",{financialYearId:year.financialYearId,budgetCategory:`Delivery ${stamp}`,allocatedAmount:10000,currency:"USD"});
    expect((await page.request.post(`/api/v1/invoices/${id}/post`,{headers,data:{budgetId:budget.budgetId}})).status()).toBe(200);
    expect((await page.request.patch(`/api/v1/invoices/${id}/corrections`,{headers,data:{correctionReason:"Posted must not change",invoiceAmount:50}})).status()).toBe(403);
    const payment={amount:250,idempotencyKey:`DEL-PAY-${stamp}`,paidAt:"2026-12-05T10:00:00.000Z"};
    for(let n=0;n<2;n++){const r=await page.request.post(`/api/v1/invoices/${id}/payments`,{headers,data:payment}); expect([200,201]).toContain(r.status());}
    expect(await db.invoicePayment.count({where:{invoiceId:BigInt(id)}})).toBe(1);
    const ledger=await db.budgetTransaction.findMany({where:{invoiceId:BigInt(id)}});
    expect(ledger.filter(x=>x.transactionType==="COMMITTED_INVOICE")).toHaveLength(1);
    expect(ledger.filter(x=>x.transactionType==="ACTUAL_PAYMENT")).toHaveLength(1);
    const before=ledger.length;
    expect((await page.request.post(`/api/v1/invoices/${id}/payments`,{headers,data:{amount:5000,idempotencyKey:`DEL-OVER-${stamp}`}})).status()).toBe(409);
    expect(await db.budgetTransaction.count({where:{invoiceId:BigInt(id)}})).toBe(before);
    const summary=await page.request.get(`/api/v1/budgets/${budget.budgetId}/summary`); expect(summary.status()).toBe(200);
    expect(Number((await summary.json()).data.utilizedUsd)).toBe(1050);
    await page.goto(`/invoices/${id}`); await page.reload();
    await expect(page.getByText(invoice.invoiceNumber,{exact:true}).first()).toBeVisible();
    expect((await db.invoice.findUniqueOrThrow({where:{invoiceId:BigInt(id)}})).invoiceAmount.toString()).toBe("1050");
  }finally{await context.close();}
});

test("all four document owners upload download hash link audit and restricted access",async({page,browser})=>{
  const {po,contract,invoice}=await chain(page.request,"docs");
  const maintenance=await post(page.request,"/maintenance-records",{purchaseOrderId:po.purchaseOrderId,maintenanceType:"Delivery attachment fixture",requestDate:"2026-12-05"});
  const owners=[["purchase_order",po.purchaseOrderId],["contract",contract.contractId],["invoice",invoice.invoiceId],["maintenance_record",maintenance.maintenanceId]];
  const context=await browser.newContext({baseURL:process.env.WEB_ORIGIN,storageState:{cookies:[],origins:[]}});
  try {
    expect((await context.request.post("/api/v1/auth/login",{headers,data:{username,password}})).status()).toBe(200);
    for(const [ownerType,ownerId] of owners){
      const content=Buffer.from(`Synthetic delivery attachment ${stamp} ${ownerType}`);
      const data={ownerType,ownerId:String(ownerId),originalFileName:`delivery-${stamp}-${ownerType}.txt`,mimeType:"text/plain",contentBase64:content.toString("base64")};
      expect((await context.request.post("/api/v1/documents/uploads",{headers,data})).status()).toBe(403);
      const doc=await post(page.request,"/documents/uploads",data); const id=doc.storedDocumentId;
      const saved=await db.storedDocument.findUniqueOrThrow({where:{storedDocumentId:BigInt(id)},include:{link:true}});
      expect(saved.link?.ownerId).toBe(String(ownerId)); expect(saved.link?.ownerType).toBe(ownerType);
      expect(saved.sha256).toBe(createHash("sha256").update(content).digest("hex"));
      const download=await page.request.get(`/api/v1/documents/${id}/download`); expect(download.status()).toBe(200); expect(await download.body()).toEqual(content);
      for(const action of ["metadata","download"]) expect((await context.request.get(`/api/v1/documents/${id}/${action}`)).status()).toBe(403);
      expect(await db.auditLog.count({where:{targetType:ownerType,targetId:String(ownerId),action:"document.upload"}})).toBe(1);
      expect(await db.auditLog.count({where:{targetType:ownerType,targetId:String(ownerId),action:"document.download"}})).toBe(1);
      const invalid=await page.request.post("/api/v1/documents/uploads",{headers,data:{...data,mimeType:"application/x-msdownload",originalFileName:"invalid.exe"}});
      expect(invalid.status()).toBe(422);
      expect(await db.documentLink.count({where:{ownerType,ownerId:String(ownerId)}})).toBe(1);
    }
  }finally{await context.close();}
});

for(const unitOfMeasure of ["EACH","FEET","KILOGRAM"]) test(`decimal stock ${unitOfMeasure} roundtrip and overissue preserve quantity`,async({page})=>{
  const code=`DEL-${unitOfMeasure}-${stamp}`;
  const stock=await post(page.request,"/non-asset-stock-items",{stockCode:code,itemName:code,quantityOnHand:10.75,unitOfMeasure});
  const id=stock.stockItemId;
  for(const action of ["issue","return"]){const r=await page.request.post(`/api/v1/non-asset-stock-items/${id}/movements/${action}`,{headers,data:{quantity:0.25,department:"Acceptance",referenceReason:"Decimal roundtrip",idempotencyKey:`${code}-${action}`}}); expect([200,201]).toContain(r.status());}
  const denied=await page.request.post(`/api/v1/non-asset-stock-items/${id}/movements/issue`,{headers,data:{quantity:100,department:"Acceptance",referenceReason:"Must fail"}});
  expect(denied.status()).toBe(422);
  expect((await denied.json()).error.message).toBe("Insufficient available stock");
  const saved=await db.nonAssetStockItem.findUniqueOrThrow({where:{stockItemId:BigInt(id)}});
  expect(saved.quantityOnHand.toString()).toBe("10.75"); expect(saved.categoryId).toBeNull();
});
