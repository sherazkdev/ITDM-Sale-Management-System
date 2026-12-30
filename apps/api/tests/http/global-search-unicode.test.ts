import { expect, it } from "vitest";
import request from "supertest";
import { randomUUID } from "node:crypto";
import { buildApplication } from "../../src/server.js";
import { loginAsAdmin, sessionRequestHeaders } from "../helpers/auth-test.js";

it("returns Unicode matches on UTF-8 and an actionable response for unsupported legacy input", async () => {
  const { app, prisma } = buildApplication();
  const headers = sessionRequestHeaders(await loginAsAdmin(app));
  const [{ server_encoding: encoding } = { server_encoding: "" }] =
    await prisma.$queryRaw<{ server_encoding: string }[]>`SHOW server_encoding`;
  const tag = randomUUID();
  const search = (term: string) => request(app).get("/api/v1/search")
    .set(headers).query({ search: term, scope: "vendor", pageSize: 1 });
  const terms = ["\u0627\u0631\u062f\u0648", "\u{1F4BB}"];
  if (encoding === "WIN1252") {
    for (const term of terms) {
      const result = await search(term).expect(422);
      expect(result.body.error).toMatchObject({
        code: "VALIDATION_ERROR",
        message: "This database cannot represent one or more characters in the search term.",
      });
    }
    const term = `Caf\u00e9-${tag}`;
    const vendor = await prisma.vendor.create({ data: { vendorName: term } });
    const result = await search(term).expect(200);
    expect(result.body.data).toEqual([expect.objectContaining({ kind: "vendor", id: String(vendor.vendorId) })]);
    return;
  }
  expect(encoding).toBe("UTF8");
  for (const term of terms) {
    const name = `${term} ${tag}`;
    const vendor = await prisma.vendor.create({ data: { vendorName: name } });
    const result = await search(name).expect(200);
    expect(result.body.data).toEqual([expect.objectContaining({
      kind: "vendor", id: String(vendor.vendorId), label: name, href: `/vendors/${vendor.vendorId}`,
    })]);
    expect(result.body.meta.total).toBe(1);
  }
  const noMatch = await search(`${terms[0]} unrelated ${tag}`).expect(200);
  expect(noMatch.body.data).toEqual([]);
  expect(noMatch.body.meta.total).toBe(0);
});
