# Wijayarathne Residence website

Astro site hosted on Cloudflare Workers, with an admin page at `/admin`.

## Run on your computer
1. Install Node.js 22 or newer, then run `npm install`.
2. Create a file named `.dev.vars` containing `ADMIN_PASSWORD="your-long-password"`.
3. Run `npm run dev` and open the address it prints. The admin page is `/admin`.

## Put it online (Cloudflare free account)
1. `npx wrangler login`
2. `npx wrangler kv namespace create CONTENT`, then paste the id into `wrangler.jsonc`.
3. `npm run deploy`
4. `npx wrangler secret put ADMIN_PASSWORD` (10 characters or more, not used anywhere else).

## Admin page
Edit booking details, home page text and photos, rooms, nearby places and the gallery.
Press **Save changes**. It can take about a minute for a change to show everywhere.
Text and uploaded photos are stored in Cloudflare KV. `src/data/content.json` holds the starting content.

## Photos from the internet
Hikkaduwa Beach, Galle Fort and Seenigama temple photos come from Wikimedia Commons.
Keep the credit line under each one. You can replace them with your own photos in the admin page.
