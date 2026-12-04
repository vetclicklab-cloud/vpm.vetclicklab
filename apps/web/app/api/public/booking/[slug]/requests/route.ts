import {
  handlePublicBooking,
  publicBookingPreflight,
  readJsonBody,
} from "@/lib/booking/public-api";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ slug: string }> };

/**
 * Send an appointment request. It lands on the clinic's schedule as a request
 * for staff to confirm; the body matches the hosted booking page's fields.
 */
export async function POST(req: Request, { params }: Params) {
  const { slug } = await params;
  return handlePublicBooking(req, slug, async (caller) => {
    const body = await readJsonBody(req);
    return caller.book({ ...(body as object), slug } as Parameters<
      typeof caller.book
    >[0]);
  });
}

export async function OPTIONS(req: Request, { params }: Params) {
  const { slug } = await params;
  return publicBookingPreflight(req, slug);
}
