# GR Tours & Travels trip planner

Create itineraries in the admin panel and share private trip links with customers on WhatsApp. Each link has separate switches for viewing and customer editing.

- `/` links to the main business website.
- `/admin/` is the owner’s panel.
- `/t/#<token>` is the customer’s invitation.

Open [the setup guide](docs/SETUP.md) to connect Supabase and upload the website. There is no build step. For a local preview, run `python -m http.server 8040` in the website folder, then open `http://localhost:8040/admin/`.

## Database contract

The original setup SQL stores lifetime views and the last opened time. There is no per-view history, so the trip list shows real lifetime views and the last opened time instead of estimating weekly views. Days are inferred from stops. To keep a final day visible after a reload, add a stop such as a free day or return transfer to that day. Days between dated stops can be empty.

The cover uses the business website photo when available and shows the coastal illustration if it fails to load. Place files can be added later using the names in `assets/places/README.txt`.
