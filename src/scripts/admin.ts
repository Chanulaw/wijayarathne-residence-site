type Obj = Record<string, any>;
type InquiryStatus = 'new' | 'confirmed' | 'declined';
type Inquiry = {
  id: string;
  createdAt: string;
  name: string;
  contact: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  guests: number;
  room: string;
  estimate: string;
  note: string;
  status: InquiryStatus;
};

type GuestReview = {
  id: string;
  createdAt: string;
  author: string;
  country: string;
  rating: number;
  date: string;
  quote: string;
};

const data: Obj = JSON.parse(document.getElementById('data')!.textContent!);
let availability: Record<string, string[]> = JSON.parse(document.getElementById('availability-data')!.textContent! || '{}');
let inquiries: Inquiry[] = JSON.parse(document.getElementById('inquiries-data')!.textContent! || '[]');
let guestReviews: GuestReview[] = JSON.parse(document.getElementById('reviews-data')?.textContent || '[]');
const adminMeta: { emailReady?: boolean } = JSON.parse(document.getElementById('admin-meta')?.textContent || '{}');

const editor = document.getElementById('editor')!;
const msg = document.getElementById('msg')!;
const saveBar = document.querySelector('.save') as HTMLElement;
let dirty = false;
let tab = 'Bookings';
let inboxFilter: 'all' | InquiryStatus = 'all';

const now = new Date();
let calYear = now.getFullYear();
let calMonth = now.getMonth();
let activeRoom = data.rooms?.[0]?.name || 'Room 1';

const LABELS: Record<string, string> = {
  name: 'Name', area: 'Address line', contactName: 'Booking contact', phone: 'Phone number',
  whatsapp: 'WhatsApp number (with 94, no spaces)', email: 'Email (also receives booking alerts)',
  mapUrl: 'Google Maps link', mapEmbedUrl: 'Google Maps embed URL (for map on Contact page)',
  reviewsUrl: 'External reviews link (Google Maps, Airbnb, Booking.com)',
  title: 'Main heading', intro: 'Introduction', heroImage: 'First top photo', heroImage2: 'Second top photo',
  riverImage: 'River photo', riverTitle: 'River heading', riverText: 'River text',
  doorsImage: 'Veranda photo', doorsTitle: 'Veranda heading', doorsText: 'Veranda text',
  beds: 'Beds', cooling: 'AC or fan', bathroom: 'Bathroom', price: 'Price per night', details: 'Description',
  image: 'Photo', alt: 'What the photo shows', safety: 'Safety note', distance: 'Distance', text: 'Description',
  credit: 'Photo credit (needed for photos that are not yours)', link: 'Photo source link',
  author: 'Guest name', country: 'Country or city (optional)', rating: 'Rating (1 to 5)', date: 'Month & year (e.g. Jan 2026)', quote: 'Review text',
  from: 'Starting point (e.g. Colombo Airport)', time: 'Travel time (e.g. About 2 hours)',
};
const LONG = /intro|Text|details|safety|^text$|^quote$/;
const IMAGE = /^(image|heroImage2?|riverImage|doorsImage)$/;

const tabs: Record<string, () => Node[]> = {
  'Bookings': () => renderBookings(),
  'Availability': () => renderAvailability(),
  'Booking details': () => [...fields(data.site), ...list(data.gettingHere ?? (data.gettingHere = []), 'route')],
  'Home page': () => fields(data.home),
  'Rooms': () => list(data.rooms, 'room'),
  'Reviews': () => renderReviewsModeration(),
  'Nearby places': () => [...fields({ ...data.explore, places: undefined }, data.explore), ...list(data.explore.places, 'place')],
  'Gallery': () => list(data.gallery, 'photo'),
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Obj = {}, ...kids: (Node | string)[]) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
}

function changed() { dirty = true; msg.textContent = 'You have unsaved changes.'; }

function roomNames(): string[] {
  return (data.rooms ?? []).map((r: Obj) => String(r.name || '').trim()).filter(Boolean);
}

function iso(y: number, m: number, d: number) {
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function expandNights(start: string, end: string): string[] {
  if (!start || !end || end <= start) return [];
  const res: string[] = [];
  const a = new Date(`${start}T00:00:00Z`).getTime();
  const b = new Date(`${end}T00:00:00Z`).getTime();
  for (let t = a; t < b && res.length < 90; t += 86_400_000) res.push(new Date(t).toISOString().slice(0, 10));
  return res;
}

async function saveAvailabilityNow(statusNote = 'Availability saved.') {
  msg.textContent = 'Saving availability…';
  try {
    const res = await fetch('/admin/availability', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(availability),
    });
    if (!res.ok) throw new Error(await res.text());
    const out = await res.json();
    availability = out.availability ?? availability;
    msg.textContent = statusNote;
  } catch (e) {
    msg.textContent = `Could not save availability. ${(e as Error).message}`;
  }
}

async function updateInquiry(payload: Obj, doneMsg: string) {
  msg.textContent = 'Updating booking…';
  try {
    const res = await fetch('/admin/inquiries', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(await res.text());
    const out = await res.json();
    if (out.inquiries) inquiries = out.inquiries;
    if (out.availability) availability = out.availability;
    msg.textContent = doneMsg;
    render();
  } catch (e) {
    msg.textContent = `Update failed. ${(e as Error).message}`;
  }
}

async function deleteReview(id: string) {
  msg.textContent = 'Removing review…';
  try {
    const res = await fetch('/admin/reviews', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete', id }),
    });
    if (!res.ok) throw new Error(await res.text());
    const out = await res.json();
    guestReviews = out.reviews ?? guestReviews;
    msg.textContent = 'Review removed.';
    render();
  } catch (e) {
    msg.textContent = `Could not remove review. ${(e as Error).message}`;
  }
}

function renderReviewsModeration(): Node[] {
  const intro = el('p', {
    className: 'inbox-meta',
    textContent: 'Guests can write reviews directly on the home page. Use this tab to remove any unwanted or spam reviews.',
  });
  if (!guestReviews.length) {
    return [intro, el('fieldset', {}, el('p', { textContent: 'No guest reviews submitted yet.' }))];
  }
  const cards = guestReviews.map((r) => {
    const stars = '★'.repeat(Math.max(1, Math.min(5, r.rating || 5))) + '☆'.repeat(5 - Math.max(1, Math.min(5, r.rating || 5)));
    return el('fieldset', { className: 'inbox-card' },
      el('div', { className: 'inbox-head' },
        el('strong', { textContent: r.author }),
        el('span', { style: 'color:var(--turmeric)', textContent: stars }),
        el('span', { className: 'muted', textContent: [r.country, r.date].filter(Boolean).join(' · ') }),
      ),
      el('p', { className: 'inbox-note', textContent: r.quote }),
      el('div', { className: 'row inbox-actions' },
        el('button', {
          type: 'button',
          className: 'plain danger',
          textContent: 'Remove review',
          onclick: () => { if (confirm(`Remove review by ${r.author}?`)) deleteReview(r.id); },
        }),
      ),
    );
  });
  return [intro, ...cards];
}

function renderBookings(): Node[] {
  const counts = {
    all: inquiries.length,
    new: inquiries.filter((i) => i.status === 'new').length,
    confirmed: inquiries.filter((i) => i.status === 'confirmed').length,
    declined: inquiries.filter((i) => i.status === 'declined').length,
  };

  const filterBar = el('div', { className: 'cal-rooms' },
    ...(['all', 'new', 'confirmed', 'declined'] as const).map((f) =>
      el('button', {
        type: 'button',
        className: 'cal-pill',
        textContent: `${f[0].toUpperCase()}${f.slice(1)} (${counts[f]})`,
        onclick: () => { inboxFilter = f; render(); },
      }, ...[]),
    ),
  );
  [...filterBar.children].forEach((b, idx) => {
    const key = (['all', 'new', 'confirmed', 'declined'] as const)[idx];
    b.setAttribute('aria-pressed', String(inboxFilter === key));
  });

  const emailNote = el('p', {
    className: adminMeta.emailReady ? 'inbox-meta' : 'todo',
    textContent: adminMeta.emailReady
      ? 'Email alerts are active for new booking enquiries.'
      : 'Email alerts are off. Add RESEND_API_KEY in Cloudflare secrets (or .dev.vars) and set your Email in Booking details (or NOTIFY_EMAIL) to receive instant email alerts.',
  });

  const shown = inboxFilter === 'all' ? inquiries : inquiries.filter((i) => i.status === inboxFilter);
  if (!shown.length) {
    return [
      emailNote,
      filterBar,
      el('fieldset', {}, el('p', { textContent: inboxFilter === 'all' ? 'No booking inquiries yet. When guests submit the Contact form, they will appear here.' : `No ${inboxFilter} inquiries.` })),
    ];
  }

  const names = roomNames();
  const cards = shown.map((inq) => {
    const when = new Date(inq.createdAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
    const badge = el('span', { className: `badge ${inq.status}`, textContent: inq.status });
    const head = el('div', { className: 'inbox-head' },
      el('strong', { textContent: inq.name }),
      badge,
      el('span', { className: 'muted', textContent: when }),
    );

    const meta = el('p', { className: 'inbox-meta' },
      `${inq.checkIn} → ${inq.checkOut} (${inq.nights} ${inq.nights === 1 ? 'night' : 'nights'}) · ${inq.guests} guest(s) · ${inq.room}`,
      inq.estimate ? ` · ${inq.estimate}` : '',
    );

    const extras: Node[] = [];
    if (inq.contact) extras.push(el('p', { className: 'inbox-meta', textContent: `Contact: ${inq.contact}` }));
    if (inq.note) extras.push(el('p', { className: 'inbox-note', textContent: inq.note }));

    const actions = el('div', { className: 'row inbox-actions' });
    if (inq.status !== 'confirmed') {
      const roomPick = inq.room === 'Any room' && names.length
        ? el('select', { className: 'inline-select', ariaLabel: 'Room to block' }, ...names.map((n) => el('option', { value: n, textContent: n })), el('option', { value: 'All rooms', textContent: 'All rooms' })) as HTMLSelectElement
        : null;
      if (roomPick) actions.append(roomPick);
      actions.append(
        el('button', {
          type: 'button',
          className: 'button small',
          textContent: 'Confirm & block dates',
          onclick: () => updateInquiry({
            action: 'status',
            id: inq.id,
            status: 'confirmed',
            blockDates: true,
            room: roomPick ? roomPick.value : inq.room,
          }, `Confirmed ${inq.name} and blocked dates.`),
        }),
        el('button', {
          type: 'button',
          className: 'plain',
          textContent: 'Confirm only',
          onclick: () => updateInquiry({ action: 'status', id: inq.id, status: 'confirmed' }, `Confirmed ${inq.name}.`),
        }),
      );
    }
    if (inq.status !== 'declined') {
      actions.append(el('button', {
        type: 'button',
        className: 'plain',
        textContent: 'Decline',
        onclick: () => updateInquiry({ action: 'status', id: inq.id, status: 'declined' }, `Declined ${inq.name}.`),
      }));
    }
    if (inq.status !== 'new') {
      actions.append(el('button', {
        type: 'button',
        className: 'plain',
        textContent: 'Mark new',
        onclick: () => updateInquiry({ action: 'status', id: inq.id, status: 'new' }, `Marked ${inq.name} as new.`),
      }));
    }
    actions.append(el('button', {
      type: 'button',
      className: 'plain danger',
      textContent: 'Delete',
      onclick: () => {
        if (confirm(`Delete booking inquiry from ${inq.name}?`)) {
          updateInquiry({ action: 'delete', id: inq.id }, 'Inquiry deleted.');
        }
      },
    }));

    return el('fieldset', { className: 'inbox-card' }, head, meta, ...extras, actions);
  });

  return [emailNote, filterBar, ...cards];
}

function renderAvailability(): Node[] {
  const names = roomNames();
  if (names.length && activeRoom !== 'All rooms' && !names.includes(activeRoom)) activeRoom = names[0];
  const targets = activeRoom === 'All rooms' ? names : [activeRoom];

  const isDateBlocked = (d: string) =>
    targets.length > 0 && targets.every((r) => (availability[r] ?? []).includes(d));

  const setDates = async (dates: string[], block: boolean) => {
    for (const r of targets) {
      const set = new Set(availability[r] ?? []);
      for (const d of dates) {
        if (block) set.add(d);
        else set.delete(d);
      }
      availability[r] = [...set].sort();
    }
    render();
    await saveAvailabilityNow(block ? `Blocked ${dates.length} night(s) for ${activeRoom}.` : `Unblocked ${dates.length} night(s) for ${activeRoom}.`);
  };

  const pills = el('div', { className: 'cal-rooms' },
    ...[...names, 'All rooms'].map((r) => {
      const b = el('button', {
        type: 'button',
        className: 'cal-pill',
        textContent: r,
        onclick: () => { activeRoom = r; render(); },
      });
      b.setAttribute('aria-pressed', String(activeRoom === r));
      return b;
    }),
  );

  // Quick range blocker
  const fromIn = el('input', { type: 'date' }) as HTMLInputElement;
  const toIn = el('input', { type: 'date' }) as HTMLInputElement;
  const rangeBox = el('fieldset', {},
    el('legend', {}, `Block or unblock a date range (${activeRoom})`),
    el('div', { className: 'date-row' },
      el('label', {}, 'Check-in (inclusive)', fromIn),
      el('label', {}, 'Check-out (exclusive)', toIn),
    ),
    el('div', { className: 'row' },
      el('button', {
        type: 'button',
        className: 'button small',
        textContent: 'Block range',
        onclick: () => {
          const nights = expandNights(fromIn.value, toIn.value);
          if (!nights.length) { msg.textContent = 'Pick a check-out date after check-in.'; return; }
          setDates(nights, true);
        },
      }),
      el('button', {
        type: 'button',
        className: 'plain',
        textContent: 'Unblock range',
        onclick: () => {
          const nights = expandNights(fromIn.value, toIn.value);
          if (!nights.length) { msg.textContent = 'Pick a check-out date after check-in.'; return; }
          setDates(nights, false);
        },
      }),
    ),
  );

  // Monthly click-to-toggle calendar
  const first = new Date(calYear, calMonth, 1);
  const monthLabel = first.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const startOffset = first.getDay();
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const todayIso = new Date().toISOString().slice(0, 10);

  const cells: Node[] = [];
  for (let i = 0; i < startOffset; i++) cells.push(el('span', { className: 'cal-empty' }));
  for (let day = 1; day <= daysInMonth; day++) {
    const d = iso(calYear, calMonth, day);
    const blocked = isDateBlocked(d);
    const partial = activeRoom === 'All rooms' && !blocked && targets.some((r) => (availability[r] ?? []).includes(d));
    const btn = el('button', {
      type: 'button',
      className: `cal-day${blocked ? ' booked' : ''}${partial ? ' partial' : ''}${d === todayIso ? ' today' : ''}`,
      textContent: String(day),
      title: blocked ? `${d}: Booked (click to free)` : `${d}: Free (click to block)`,
      onclick: () => setDates([d], !blocked),
    });
    cells.push(btn);
  }

  const calBox = el('div', { className: 'cal-box' },
    el('div', { className: 'cal-top' },
      el('h2', { textContent: activeRoom }),
      el('div', { className: 'cal-nav' },
        el('button', { type: 'button', className: 'cal-btn', textContent: '←', onclick: () => { calMonth--; if (calMonth < 0) { calMonth = 11; calYear--; } render(); } }),
        el('strong', { textContent: monthLabel }),
        el('button', { type: 'button', className: 'cal-btn', textContent: '→', onclick: () => { calMonth++; if (calMonth > 11) { calMonth = 0; calYear++; } render(); } }),
      ),
    ),
    el('div', { className: 'cal-days-head' }, ...['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => el('span', { textContent: d }))),
    el('div', { className: 'cal-grid' }, ...cells),
    el('div', { className: 'cal-legend' },
      el('span', {}, el('i', { className: 'swatch free' }), 'Available'),
      el('span', {}, el('i', { className: 'swatch booked' }), 'Booked (click any day to toggle)'),
    ),
  );

  return [pills, calBox, rangeBox];
}

function fields(view: Obj, target: Obj = view): Node[] {
  return Object.keys(view).filter((k) => view[k] !== undefined).map((k) => {
    const input = el(LONG.test(k) ? 'textarea' : 'input', { value: target[k] ?? '' }) as HTMLInputElement;
    input.addEventListener('input', () => { target[k] = input.value; changed(); });
    const label = el('label', {}, LABELS[k] ?? k, input);
    if (!IMAGE.test(k)) return label;
    const preview = el('img', { alt: '', src: target[k] || '', hidden: !target[k] });
    const file = el('input', { type: 'file', accept: 'image/*' });
    input.addEventListener('input', () => { preview.src = input.value; preview.hidden = !input.value; });
    file.addEventListener('change', async () => {
      const f = file.files?.[0];
      if (!f) return;
      msg.textContent = 'Uploading photo…';
      try {
        const blob = await shrink(f);
        const res = await fetch('/admin/upload', { method: 'POST', headers: { 'Content-Type': blob.type }, body: blob });
        if (!res.ok) throw new Error(await res.text());
        const { url } = await res.json();
        target[k] = input.value = preview.src = url;
        preview.hidden = false;
        changed();
      } catch (e) { msg.textContent = `Upload failed. ${(e as Error).message}`; }
    });
    return el('div', { className: 'photo' }, preview, el('div', {}, label, el('label', {}, 'Upload a new photo', file)));
  });
}

/** Resize large camera photos in the browser so pages stay fast but sharp. */
async function shrink(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
  const c = el('canvas', { width: Math.round(bmp.width * scale), height: Math.round(bmp.height * scale) });
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  const to = (type: string) => new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Could not read that photo.'))), type, 0.9));
  const webp = await to('image/webp');
  return webp.type === 'image/webp' ? webp : to('image/jpeg');
}

function list(items: Obj[], noun: string): Node[] {
  const keys = noun === 'room' ? ['name', 'beds', 'cooling', 'bathroom', 'price', 'details', 'image', 'alt']
    : noun === 'place' ? ['name', 'distance', 'text', 'image', 'credit', 'link']
    : noun === 'review' ? ['author', 'country', 'rating', 'date', 'quote']
    : noun === 'route' ? ['from', 'time', 'details']
    : ['image', 'alt'];
  const move = (i: number, by: number) => { const [x] = items.splice(i, 1); items.splice(i + by, 0, x); changed(); render(); };
  const button = (text: string, run: () => void, disabled = false) => el('button', { type: 'button', className: 'plain', textContent: text, onclick: run, disabled });
  const cards = items.map((item, i) => el('fieldset', {},
    el('legend', {}, item.name || item.author || item.from || item.alt || `New ${noun}`),
    ...fields(item),
    el('div', { className: 'row' },
      button('Move up', () => move(i, -1), i === 0),
      button('Move down', () => move(i, 1), i === items.length - 1),
      button(`Remove ${noun}`, () => { if (confirm(`Remove this ${noun}?`)) { items.splice(i, 1); changed(); render(); } }, items.length === 1),
    ),
  ));
  const add = el('button', { type: 'button', className: 'button', textContent: `Add a ${noun}`, onclick: () => { items.push(Object.fromEntries(keys.map((k) => [k, '']))); changed(); render(); } });
  return [...cards, add];
}

const nav = document.querySelector('.tabs')!;
function render() {
  const newCount = inquiries.filter((i) => i.status === 'new').length;
  nav.replaceChildren(...Object.keys(tabs).map((name) => {
    const label = name === 'Bookings' && newCount ? `Bookings (${newCount})` : name;
    const b = el('button', { type: 'button', textContent: label, onclick: () => { tab = name; render(); } });
    b.setAttribute('aria-pressed', String(name === tab));
    return b;
  }));
  editor.replaceChildren(...tabs[tab]());
  const isContentTab = tab !== 'Bookings' && tab !== 'Availability' && tab !== 'Reviews';
  const saveBtn = document.getElementById('save') as HTMLButtonElement;
  saveBtn.hidden = !isContentTab && !dirty;
  saveBar.dataset.mode = isContentTab ? 'content' : 'live';
}
render();

document.getElementById('save')!.addEventListener('click', async () => {
  msg.textContent = 'Saving…';
  try {
    const res = await fetch('/admin/save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    if (!res.ok) throw new Error(await res.text());
    dirty = false;
    msg.textContent = 'Saved. The website is updated.';
    render();
  } catch (e) { msg.textContent = `Not saved. ${(e as Error).message}`; }
});
addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault(); });
