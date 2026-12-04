# Booking form on your own website

Use this when your clinic's website has its own appointment form and you want
requests to land on your VetClickLab schedule. The form reads free times live
from your calendar, so clients only see times that are still open. Each
request arrives on the schedule as a request for your team to confirm, plus an
inbox item, exactly like the hosted booking page.

## 1. Turn it on in VetClickLab

1. Go to **Settings → Online booking**.
2. Pick the visit types clients may request, set your request hours, and
   publish the page.
3. Under **Your own website form**, add each website address the form runs
   on, one per line, for example `https://www.yourclinic.com`. Add your
   preview or staging site too while you test.
4. Save, then copy the **booking address** shown there for your web developer.
   It looks like `https://app.vetclicklab.com/api/public/booking/your-clinic`.

Only listed websites can use the form from a visitor's browser. Every request
is rate limited and goes through the same spam checks as the hosted page.

## 2. For the web developer

All responses are JSON. Errors look like `{ "error": "Readable message" }`,
and invalid fields add `"fields": { "contact": ["…"] }`.

### Clinic details

`GET {booking address}`

Returns the clinic name and phone, its timezone, `types` (requestable visit
types: `id`, `name`, `durationMinutes`), `locations` (`id`, `name`, …),
`intakeFieldKeys` (optional questions the clinic turned on), `allowNewClients`,
`leadTimeMinutes` and `bookingWindowDays`.

### Free times

`GET {booking address}/slots?date=2027-01-04&typeId=<type id>&locationId=<location id>`

`locationId` is optional when the clinic has one location. Returns a list of
`{ "time": "09:00", "iso": "2027-01-04T14:00:00.000Z" }` in the clinic's
timezone. An empty list means nothing is free that day.

### Send a request

`POST {booking address}/requests` with `Content-Type: application/json`:

```json
{
  "typeId": "<type id>",
  "locationId": "<location id>",
  "date": "2027-01-04",
  "time": "09:00",
  "contact": {
    "firstName": "Sam",
    "lastName": "Rivera",
    "email": "sam@example.com",
    "phone": "555-0100"
  },
  "pet": { "name": "Biscuit", "species": "canine" },
  "reason": "Annual check-up",
  "intake": { "symptoms": "Scratching ears" },
  "website": ""
}
```

- `species` is one of `canine`, `feline`, `avian`, `rabbit`, `reptile`,
  `equine`, `bovine`, `ovine`, `caprine`, `porcine`, `poultry`, `camelid`,
  `other`.
- `intake` is optional and only accepts the keys listed in `intakeFieldKeys`.
- `website` is a spam trap. Render it as a hidden field and send whatever is
  in it. People leave it empty; bots fill it in and are quietly ignored.

A successful request returns
`{ "success": true, "requiresConfirmation": true, "message": "…" }`. Show the
message to the client. If someone takes the time first, you get `409` with
"That time is no longer available". Fetch the free times again and let the
client pick another.

### Example form

A complete form with no libraries. Replace `BOOKING_URL` with your booking
address.

```html
<form id="vcl-booking">
  <select name="typeId" required></select>
  <input name="date" type="date" required />
  <select name="time" required></select>
  <input name="firstName" placeholder="First name" required />
  <input name="lastName" placeholder="Last name" required />
  <input name="email" type="email" placeholder="Email" required />
  <input name="phone" placeholder="Phone" />
  <input name="petName" placeholder="Pet's name" required />
  <select name="species">
    <option value="canine">Dog</option>
    <option value="feline">Cat</option>
    <option value="other">Other</option>
  </select>
  <textarea name="reason" placeholder="Reason for visit" required></textarea>
  <input name="website" tabindex="-1" autocomplete="off" style="display:none" />
  <button type="submit">Request appointment</button>
  <p id="vcl-message" role="status"></p>
</form>
<script>
  const BOOKING_URL = "https://app.vetclicklab.com/api/public/booking/your-clinic";
  const form = document.getElementById("vcl-booking");
  const message = document.getElementById("vcl-message");
  let locationId;

  async function call(path, options) {
    const res = await fetch(BOOKING_URL + path, options);
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Please call the clinic.");
    return body;
  }

  async function loadTimes() {
    const { typeId, date, time } = form.elements;
    time.replaceChildren();
    if (!typeId.value || !date.value) return;
    const query = new URLSearchParams({ date: date.value, typeId: typeId.value });
    if (locationId) query.set("locationId", locationId);
    const slots = await call("/slots?" + query);
    time.replaceChildren(
      ...(slots.length
        ? slots.map((s) => new Option(s.time, s.time))
        : [new Option("No free times this day", "")]),
    );
  }

  call("").then((page) => {
    locationId = page.locations[0]?.id;
    form.elements.typeId.replaceChildren(
      ...page.types.map((t) => new Option(t.name, t.id)),
    );
  });
  form.elements.typeId.addEventListener("change", loadTimes);
  form.elements.date.addEventListener("change", loadTimes);

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const f = form.elements;
    try {
      const result = await call("/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          typeId: f.typeId.value,
          locationId,
          date: f.date.value,
          time: f.time.value,
          contact: {
            firstName: f.firstName.value,
            lastName: f.lastName.value,
            email: f.email.value,
            phone: f.phone.value || undefined,
          },
          pet: { name: f.petName.value, species: f.species.value },
          reason: f.reason.value,
          website: f.website.value,
        }),
      });
      message.textContent = result.message;
      form.reset();
    } catch (error) {
      message.textContent = error.message;
      loadTimes();
    }
  });
</script>
```

## Testing

Point the form at your test or staging workspace first and use made-up client
and pet details. The request should appear on the schedule and in the inbox
within a few seconds.
