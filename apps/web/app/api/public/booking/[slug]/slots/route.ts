import {
  handlePublicBooking,
  publicBookingPreflight,
} from "@/lib/booking/public-api";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ slug: string }> };

/** Free times for ?date=YYYY-MM-DD&typeId=…[&locationId=…], read live from the calendar. */
export async function GET(req: Request, { params }: Params) {
  const { slug } = await params;
  const query = new URL(req.url).searchParams;
  return handlePublicBooking(req, slug, (caller) =>
    caller.availableSlots({
      slug,
      date: query.get("date") ?? "",
      typeId: query.get("typeId") ?? "",
      ...(query.get("locationId")
        ? { locationId: query.get("locationId")! }
        : {}),
    }),
  );
}

export async function OPTIONS(req: Request, { params }: Params) {
  const { slug } = await params;
  return publicBookingPreflight(req, slug);
}
