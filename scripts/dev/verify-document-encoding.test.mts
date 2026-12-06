import {test} from "node:test";
import assert from "node:assert/strict";
import {decodeDocumentContent} from "../../apps/api/src/modules/documents/decode-document-content.js";
import {AppError} from "../../apps/api/src/shared/errors/app-error.js";
const rejected=(input:string)=>assert.throws(()=>decodeDocumentContent(input),(e)=>e instanceof AppError && e.statusCode===400);
test("preserves valid text and arbitrary binary bytes",()=>{
  for(const bytes of [Buffer.from("Synthetic Urdu اردو"),Buffer.from([0,1,254,255]),Buffer.from("a"),Buffer.from("ab"),Buffer.from("abc")]) assert.deepEqual(decodeDocumentContent(bytes.toString("base64")),bytes);
});
test("rejects the exact malformed upload reproduction",()=>rejected("@@@not-base64@@@"));
test("rejects empty and whitespace-only documents",()=>{rejected("");rejected("  \n");});
test("rejects invalid padding and noncanonical trailing bits",()=>{for(const x of ["YQ=","YQ===","YR==","YQ==garbage"])rejected(x);});
