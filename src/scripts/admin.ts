type Obj = Record<string, any>;
const data: Obj = JSON.parse(document.getElementById('data')!.textContent!);
const editor = document.getElementById('editor')!;
const msg = document.getElementById('msg')!;
let dirty = false;
let tab = 'Booking details';

const LABELS: Record<string, string> = {
  name: 'Name', area: 'Address line', contactName: 'Booking contact', phone: 'Phone number',
  whatsapp: 'WhatsApp number (with 94, no spaces)', email: 'Email', mapUrl: 'Google Maps link',
  title: 'Main heading', intro: 'Introduction', heroImage: 'First top photo', heroImage2: 'Second top photo',
  riverImage: 'River photo', riverTitle: 'River heading', riverText: 'River text',
  doorsImage: 'Veranda photo', doorsTitle: 'Veranda heading', doorsText: 'Veranda text',
  beds: 'Beds', cooling: 'AC or fan', bathroom: 'Bathroom', price: 'Price per night', details: 'Description',
  image: 'Photo', alt: 'What the photo shows', safety: 'Safety note', distance: 'Distance', text: 'Description',
  credit: 'Photo credit (needed for photos that are not yours)', link: 'Photo source link',
};
const LONG = /intro|Text|details|safety|^text$/;
const IMAGE = /^(image|heroImage2?|riverImage|doorsImage)$/;

const tabs: Record<string, () => Node[]> = {
  'Booking details': () => fields(data.site),
  'Home page': () => fields(data.home),
  'Rooms': () => list(data.rooms, 'room'),
  'Nearby places': () => [...fields({ ...data.explore, places: undefined }, data.explore), ...list(data.explore.places, 'place')],
  'Gallery': () => list(data.gallery, 'photo'),
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Obj = {}, ...kids: (Node | string)[]) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
}

function changed() { dirty = true; msg.textContent = 'You have unsaved changes.'; }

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
    : noun === 'place' ? ['name', 'distance', 'text', 'image', 'credit', 'link'] : ['image', 'alt'];
  const move = (i: number, by: number) => { const [x] = items.splice(i, 1); items.splice(i + by, 0, x); changed(); render(); };
  const button = (text: string, run: () => void, disabled = false) => el('button', { type: 'button', className: 'plain', textContent: text, onclick: run, disabled });
  const cards = items.map((item, i) => el('fieldset', {},
    el('legend', {}, item.name || item.alt || `New ${noun}`),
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
  nav.replaceChildren(...Object.keys(tabs).map((name) => el('button', { type: 'button', textContent: name, ariaPressed: String(name === tab), onclick: () => { tab = name; render(); } })));
  editor.replaceChildren(...tabs[tab]());
}
render();

document.getElementById('save')!.addEventListener('click', async () => {
  msg.textContent = 'Saving…';
  try {
    const res = await fetch('/admin/save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    if (!res.ok) throw new Error(await res.text());
    dirty = false;
    msg.textContent = 'Saved. The website is updated.';
  } catch (e) { msg.textContent = `Not saved. ${(e as Error).message}`; }
});
addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault(); });
