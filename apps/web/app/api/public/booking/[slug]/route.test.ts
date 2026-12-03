import { TRPCError } from "@trpc/server";
import { ZodError } from "zod";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  origins: vi.fn(async () => ["https://www.happypaws.test"]),
  getPage: vi.fn(async () => ({ practice: { name: "Happy Paws" }, types: [] })),
  availableSlots: vi.fn(async () => [{ time: "09:00", iso: "2027-01-04T09:00:00.000Z" }]),
  book: vi.fn(async () => ({ success: true, requiresConfirmation: true })),
}));

vi.mock("@vetclicklab/db/client", () => ({ db: {} }));
vi.mock("@/server/trpc", () => ({ createTRPCContext: vi.fn(async () => ({})) }));
vi.mock("@/server/routers/booking", () => ({
  publicBookingWebsiteOrigins: mocks.origins,
  bookingRouter: {
    createCaller: () => ({
      getPage: mocks.getPage,
      availableSlots: mocks.availableSlots,
      book: mocks.book,
    }),
  },
}));

import { GET as getPage, OPTIONS } from "./route";
import { GET as getSlots } from "./slots/route";
import { POST as postRequest } from "./requests/route";

const params = { params: Promise.resolve({ slug: "happy-paws" }) };
const base = "https://app.vetclicklab.test/api/public/booking/happy-paws";

function request(path: string, init: RequestInit & { origin?: string } = {}) {
  const headers = new Headers(init.headers);
  if (init.origin) headers.set("origin", init.origin);
  return new Request(`${base}${path}`, { ...init, headers });
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("public booking API", () => {
  it("serves an allowed website with CORS headers for that site only", async () => {
    const res = await getPage(request("", { origin: "https://www.happypaws.test" }), params);

    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("https://www.happypaws.test");
    expect(res.headers.get("vary")).toBe("Origin");
    expect(await res.json()).toMatchObject({ practice: { name: "Happy Paws" } });
    expect(mocks.getPage).toHaveBeenCalledWith({ slug: "happy-paws" });
  });

  it("refuses browsers on websites the clinic did not list", async () => {
    const res = await getPage(request("", { origin: "https://evil.test" }), params);

    expect(res.status).toBe(403);
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
    expect(mocks.getPage).not.toHaveBeenCalled();

    const preflight = await OPTIONS(
      request("", { method: "OPTIONS", origin: "https://evil.test" }),
      params,
    );
    expect(preflight.status).toBe(403);
  });

  it("answers the preflight for a listed website", async () => {
    const res = await OPTIONS(
      request("", { method: "OPTIONS", origin: "https://www.happypaws.test" }),
      params,
    );
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-methods")).toContain("POST");
    expect(res.headers.get("access-control-allow-headers")).toBe("Content-Type");
  });

  it("allows server-to-server calls without an Origin header", async () => {
    const res = await getSlots(
      request("/slots?date=2027-01-04&typeId=00000000-0000-0000-0000-0000000000aa"),
      params,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
    expect(mocks.origins).not.toHaveBeenCalled();
    expect(mocks.availableSlots).toHaveBeenCalledWith({
      slug: "happy-paws",
      date: "2027-01-04",
      typeId: "00000000-0000-0000-0000-0000000000aa",
    });
  });

  it("sends the request body to booking with the slug from the address", async () => {
    const body = { slug: "someone-else", typeId: "t", date: "2027-01-04", time: "09:00" };
    const res = await postRequest(
      request("/requests", {
        method: "POST",
        origin: "https://www.happypaws.test",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
      params,
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("https://www.happypaws.test");
    expect(mocks.book).toHaveBeenCalledWith({ ...body, slug: "happy-paws" });
  });

  it("returns readable errors with the right status", async () => {
    mocks.book.mockRejectedValueOnce(
      new TRPCError({ code: "CONFLICT", message: "That time was just taken." }),
    );
    const conflict = await postRequest(
      request("/requests", { method: "POST", body: "{}" }),
      params,
    );
    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toEqual({ error: "That time was just taken." });

    // tRPC input validation passes the ZodError through as the cause.
    const validation = new TRPCError({ code: "BAD_REQUEST", message: "invalid" });
    Object.defineProperty(validation, "cause", {
      value: new ZodError([
        { code: "custom", path: ["contact", "email"], message: "Invalid email" },
      ]),
    });
    mocks.book.mockRejectedValueOnce(validation);
    const invalid = await postRequest(
      request("/requests", { method: "POST", body: "{}" }),
      params,
    );
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toEqual({
      error: "Some details are missing or not valid.",
      fields: { contact: ["Invalid email"] },
    });

    const notJson = await postRequest(
      request("/requests", { method: "POST", body: "name=Rex" }),
      params,
    );
    expect(notJson.status).toBe(400);
  });

  it("refuses oversized bodies before booking runs", async () => {
    const res = await postRequest(
      request("/requests", { method: "POST", body: JSON.stringify({ reason: "x".repeat(40_000) }) }),
      params,
    );
    expect(res.status).toBe(413);
    expect(mocks.book).not.toHaveBeenCalled();
  });

  it("hides internal failures", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.getPage.mockRejectedValueOnce(new Error("db password=hunter2 failed"));
    const res = await getPage(request(""), params);
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("hunter2");
  });
});
