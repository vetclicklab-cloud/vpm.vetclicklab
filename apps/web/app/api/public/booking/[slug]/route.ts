import {
  handlePublicBooking,
  publicBookingPreflight,
} from "@/lib/booking/public-api";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ slug: string }> };

/** Clinic details, requestable visit types, locations and intake questions. */
export async function GET(req: Request, { params }: Params) {
  const { slug } = await params;
  return handlePublicBooking(req, slug, (caller) => caller.getPage({ slug }));
}

export async function OPTIONS(req: Request, { params }: Params) {
  const { slug } = await params;
  return publicBookingPreflight(req, slug);
}
