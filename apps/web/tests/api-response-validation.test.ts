import { afterEach, describe, expect, it, vi } from "vitest";
import { apiFetch, apiGetPage, ApiClientError } from "@/lib/api/client";

afterEach(() => vi.unstubAllGlobals());
function reply(body: unknown, status = 200) {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status })));
}
describe("API response validation", () => {
  for (const body of [null, {}, { success: false }, { success: true, data: [] }]) {
    it(`rejects malformed envelope ${JSON.stringify(body)} without a TypeError`, async () => {
      reply(body);
      await expect(apiFetch("/vendors")).rejects.toBeInstanceOf(ApiClientError);
    });
  }
  it("rejects a non-array list instead of treating it as an empty dataset", async () => {
    reply({ success: true, data: {}, meta: { requestId: "test" } });
    await expect(apiGetPage("/vendors")).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  });
  it("rejects a success envelope carried by an HTTP failure", async () => {
    reply({ success: true, data: [], meta: { requestId: "test" } }, 500);
    await expect(apiGetPage("/vendors")).rejects.toBeInstanceOf(ApiClientError);
  });
  it("preserves validation details and status", async () => {
    reply({ success: false, error: { code: "VALIDATION_ERROR", message: "Invalid date", details: { field: "date" } }, meta: { requestId: "test" } }, 422);
    await expect(apiFetch("/contracts")).rejects.toMatchObject({ status: 422, message: "Invalid date", details: { field: "date" } });
  });
  it("preserves valid empty lists and pagination", async () => {
    reply({ success: true, data: [], meta: { requestId: "test", page: 2, pageSize: 10, total: 0 } });
    await expect(apiGetPage("/vendors")).resolves.toMatchObject({ data: [], meta: { page: 2, pageSize: 10, total: 0 } });
  });
});
