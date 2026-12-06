import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import {PrismaClient} from "@prisma/client";
import {request} from "@playwright/test";
import {writeFileSync} from "node:fs";
const db=new PrismaClient();
const u=new URL(process.env.DATABASE_URL??"");assert.equal(`${u.hostname}:${u.port}${u.pathname}`,"127.0.0.1:55448/itdms_e2e_utf8");
const results=[];let api;
try{
  const dir=await db.$queryRaw`SHOW data_directory`;assert.equal(dir[0].data_directory.replaceAll("\\","/"),"D:/ITDM-Sale-Management-safe-integration/.reference/acceptance-20261204-pg");
  api=await request.newContext({baseURL:"http://127.0.0.1:3041"});
  assert.equal((await api.post("/api/v1/auth/login",{headers:{"x-itdms-requested-with":"itdms"},data:{username:"admin.dev",password:process.env.ITDMS_E2E_PASSWORD??"ChangeMe_DevOnly!"}})).status(),200);
  for(const [kind,file,route] of [["ISSUANCE","ITDMS_Issuance.xlsx","asset-issuances"],["RETURN","ITDMS_Return.xlsx","asset-returns"]]){
    const doc=await db.assetMovementDocument.findFirstOrThrow({where:{documentType:kind},orderBy:{documentId:"desc"},include:{employee:true,processedByUser:true,lines:{include:{asset:true}}}});
    const original=new ExcelJS.Workbook();await original.xlsx.readFile(`D:/ITDMS-Client-References/${file}`);
    let bytes;
    if(process.argv.includes("--source")){
      const {AssetMovementOfficialExportService}=await import("../../apps/api/src/modules/asset-movements/asset-movement-official-export.ts");
      const service=new AssetMovementOfficialExportService(db,{ITDMS_ISSUANCE_TEMPLATE_PATH:"D:/ITDMS-Client-References/ITDMS_Issuance.xlsx",ITDMS_RETURN_TEMPLATE_PATH:"D:/ITDMS-Client-References/ITDMS_Return.xlsx"});
      bytes=(await service.generateWorkbook(doc.documentId)).buffer;
    }else{const response=await api.get(`/api/v1/${route}/${doc.documentId}/official-xlsx`);assert.equal(response.status(),200);bytes=await response.body();}
    const generated=new ExcelJS.Workbook();await generated.xlsx.load(bytes);
    const a=original.worksheets[0],b=generated.worksheets[0];assert.equal(generated.worksheets.length,original.worksheets.length);
    assert.equal(b.name,a.name);assert.equal(b.rowCount,a.rowCount);assert.equal(b.columnCount,a.columnCount);
    assert.deepEqual(b.model.merges,a.model.merges);assert.deepEqual(b.pageSetup,a.pageSetup);
    const editable=new Set([9,11,13,15,17,19,21,23,25]);let formulas=0;
    for(let row=1;row<=a.rowCount;row++){assert.equal(b.getRow(row).height,a.getRow(row).height);for(let col=1;col<=a.columnCount;col++){const x=a.getCell(row,col),y=b.getCell(row,col);if(x.formula)formulas++;assert.deepEqual(y.style,x.style);if(!(col===4&&editable.has(row)))assert.deepEqual(y.value,x.value);}}
    for(let col=1;col<=a.columnCount;col++)assert.equal(b.getColumn(col).width,a.getColumn(col).width);
    assert.equal(formulas,0,"Original form unexpectedly contains calculations requiring separate validation");
    assert.equal(b.getCell("D17").text,doc.lines.map(l=>l.asset.assetCode).join("; "));
    assert.equal(b.getCell("D15").text,doc.lines.map(l=>l.asset.assetName).join("; "));
    assert.equal(b.getCell("D21").text,kind==="RETURN"?doc.employee?.fullName??"":doc.processedByUser?.displayName??"");
    assert.equal(b.getCell("D23").text,kind==="RETURN"?doc.processedByUser?.displayName??"":doc.employee?.fullName??"");
    assert.equal(b.getCell("D25").text,doc.occurredAt.toISOString().slice(0,10));
    results.push({kind,status:"PASS",rows:a.rowCount,columns:a.columnCount,formulaCells:formulas,labelsStylesMergesPrintSetupPreserved:true,storedCodesNamesDateSenderReceiverVerified:true,desktopFidelity:"NOT RUN"});
  }
  const mode=process.argv.includes("--source")?"source":"http";
  writeFileSync(`.reference/official-workbook-${mode}-gates.json`,JSON.stringify(results,null,2));console.log(JSON.stringify({mode,passed:results.length,failed:0,results}));
}finally{await db.$disconnect();await api?.dispose();}
