import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET, HEAD, OPTIONS, POST } from "../src/app/api/v1/[...path]/route";

const context = { params: Promise.resolve({ path: ["test"] }) };
const proxyUrl = "http://127.0.0.1:3011/api/v1/test";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("same-origin API proxy", () => {
  it("returns an empty upstream preflight without throwing", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response(null, { status: 204, headers: { "allow": "GET, OPTIONS" } }),
    ));
    const response = await OPTIONS(new NextRequest(proxyUrl, { method: "OPTIONS" }), context);
    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");
    expect(response.headers.get("allow")).toBe("GET, OPTIONS");
  });

  it("preserves validators for an empty 304 response", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response(null, { status: 304, headers: { etag: '"unchanged"' } }),
    ));
    const response = await GET(new NextRequest(proxyUrl), context);
    expect(response.status).toBe(304);
    expect(response.headers.get("etag")).toBe('"unchanged"');
  });

  it("forwards HEAD without including a response body", async () => {
    const fetchUpstream = vi.fn().mockResolvedValue(new Response(null));
    vi.stubGlobal("fetch", fetchUpstream);
    const response = await HEAD(new NextRequest(proxyUrl, { method: "HEAD" }), context);
    expect(fetchUpstream).toHaveBeenCalledWith(expect.any(URL), expect.objectContaining({ method: "HEAD" }));
    expect(response.body).toBeNull();
  });

  it("rejects a foreign browser origin before contacting the API", async () => {
    const fetchUpstream = vi.fn();
    vi.stubGlobal("fetch", fetchUpstream);
    const response = await POST(new NextRequest(proxyUrl, {
      method: "POST",
      headers: { origin: "https://other.example", host: "127.0.0.1:3011" },
    }), context);
    expect(response.status).toBe(403);
    expect(fetchUpstream).not.toHaveBeenCalled();
  });

  it("accepts an application request behind the HTTPS proxy", async () => {
    const fetchUpstream = vi.fn().mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", fetchUpstream);
    const response = await POST(new NextRequest(proxyUrl, {
      method: "POST",
      headers: {
        origin: "https://itdms.example",
        host: "itdms.example",
        "x-forwarded-proto": "https",
        "x-itdms-requested-with": "itdms",
        cookie: "test-session=fixture",
      },
      body: '{"verified":true}',
    }), context);
    expect(response.status).toBe(200);
    expect(fetchUpstream).toHaveBeenCalledWith(expect.any(URL), expect.objectContaining({
      method: "POST",
      body: '{"verified":true}',
    }));
    const headers: Headers | undefined = fetchUpstream.mock.calls[0]?.[1].headers;
    expect(headers?.get("x-itdms-requested-with")).toBe("itdms");
    expect(headers?.get("cookie")).toBe("test-session=fixture");
  });
});
