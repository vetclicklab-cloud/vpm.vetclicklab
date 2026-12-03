import { TRPCError } from "@trpc/server";
import { getHTTPStatusCodeFromError } from "@trpc/server/http";
import { db } from "@vetclicklab/db/client";
import {
  bookingRouter,
  publicBookingWebsiteOrigins,
} from "@/server/routers/booking";
import { createTRPCContext } from "@/server/trpc";

/**
 * Public booking API for a clinic's own website form. Every call runs the same
 * booking procedures as the hosted /book page (rate limits, spam trap, slot
 * locking), so this file only adds HTTP, JSON and cross-site rules.
 *
 * Browsers may call it only from websites the clinic listed in its booking
 * settings. Requests without an Origin header (a website's own server) are
 * allowed and still rate limited.
 */

export const PUBLIC_BOOKING_MAX_BODY_BYTES = 32 * 1024;

type BookingCaller = ReturnType<typeof bookingRouter.createCaller>;

function corsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    "Cache-Control": "no-store",
    Vary: "Origin",
  };
  if (origin) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Content-Type";
    headers["Access-Control-Max-Age"] = "600";
  }
  return headers;
}

function json(body: unknown, status: number, origin: string | null): Response {
  return Response.json(body, { status, headers: corsHeaders(origin) });
}

function originNotAllowed(): Response {
  return json(
    {
      error:
        "This website is not allowed to use this clinic's booking form. Add it in VetClickLab under Settings → Online booking.",
    },
    403,
    null,
  );
}

/** The request's Origin when allowed, null when absent; false when refused. */
async function checkOrigin(
  req: Request,
  slug: string,
): Promise<string | null | false> {
  const origin = req.headers.get("origin");
  if (!origin) return null;
  const allowed = await publicBookingWebsiteOrigins(db, slug);
  return allowed.includes(origin) ? origin : false;
}

function errorResponse(error: unknown, origin: string | null): Response {
  if (error instanceof TRPCError) {
    const status = getHTTPStatusCodeFromError(error);
    const cause = error.cause as
      | { name?: string; flatten?: () => { fieldErrors: unknown } }
      | undefined;
    if (cause?.name === "ZodError" && typeof cause.flatten === "function") {
      return json(
        {
          error: "Some details are missing or not valid.",
          fields: cause.flatten().fieldErrors,
        },
        status,
        origin,
      );
    }
    if (status >= 500) {
      console.error("[public-booking] procedure failed:", error.code);
      return json({ error: "Something went wrong. Please call the clinic." }, 500, origin);
    }
    return json({ error: error.message }, status, origin);
  }
  console.error("[public-booking] unexpected failure");
  return json({ error: "Something went wrong. Please call the clinic." }, 500, origin);
}

export async function handlePublicBooking(
  req: Request,
  slug: string,
  run: (caller: BookingCaller) => Promise<unknown>,
): Promise<Response> {
  let origin: string | null = null;
  try {
    const checked = await checkOrigin(req, slug);
    if (checked === false) return originNotAllowed();
    origin = checked;
    const caller = bookingRouter.createCaller(await createTRPCContext({ req }));
    return json(await run(caller), 200, origin);
  } catch (error) {
    return errorResponse(error, origin);
  }
}

/** CORS preflight: only listed websites get the go-ahead. */
export async function publicBookingPreflight(
  req: Request,
  slug: string,
): Promise<Response> {
  try {
    const checked = await checkOrigin(req, slug);
    if (!checked) return originNotAllowed();
    return new Response(null, { status: 204, headers: corsHeaders(checked) });
  } catch {
    return originNotAllowed();
  }
}

/** Read a JSON body with a size cap. Throws a 400/413 TRPCError otherwise. */
export async function readJsonBody(req: Request): Promise<Record<string, unknown>> {
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > PUBLIC_BOOKING_MAX_BODY_BYTES) {
    throw new TRPCError({ code: "PAYLOAD_TOO_LARGE", message: "The request is too large." });
  }
  const text = await req.text();
  if (new TextEncoder().encode(text).length > PUBLIC_BOOKING_MAX_BODY_BYTES) {
    throw new TRPCError({ code: "PAYLOAD_TOO_LARGE", message: "The request is too large." });
  }
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new TRPCError({ code: "BAD_REQUEST", message: "The request body must be JSON." });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "The request body must be a JSON object." });
  }
  return body as Record<string, unknown>;
}
