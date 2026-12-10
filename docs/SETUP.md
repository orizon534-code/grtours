# Set up the GR Tours trip planner

## 1. Create the database

1. Open [Supabase](https://supabase.com/dashboard), choose **New project** and select a new free project for GR Tours. Choose **South Asia (Mumbai)**. Save the database password somewhere private.
2. If the project form offers these settings, enable **Data API** and **Enable RLS on new tables automatically**. Leave **Grant API access to new tables automatically** off.
3. Open **SQL Editor → New query**. Copy the full contents of `supabase/setup.sql`, paste them into the query and select **Run**.
4. Go to **Authentication → Users → Add user → Create new user**. Enter the owner’s email and password and enable **Auto Confirm User**. Create this account first. The SQL makes the first account the admin.
5. In **Authentication → Sign In / Providers**, turn off **Allow new users to sign up** and save the change.
6. Open **Connect** to find the **Project URL**. Open **Settings → API Keys → Legacy API Keys** for the public `anon` key. The browser also accepts the newer public publishable key. Paste the URL and the public key into `config.js`. Keep privileged keys private.

## 2. Upload the website

1. Open the [Cloudflare dashboard](https://dash.cloudflare.com), go to **Workers & Pages → Create application → Pages** and choose **Upload assets** or the drag-and-drop Direct Upload option. [Cloudflare Direct Upload instructions](https://developers.cloudflare.com/pages/get-started/direct-upload/)
2. Name the Pages project. Upload the website files and folders with `index.html` at the top level. You can keep the supplied SQL and owner guides in your private source copy. The website only needs `index.html`, `_headers`, `config.js`, `admin`, `t`, `css`, `js`, and `assets`.
3. Click **Deploy**. Open the `.pages.dev` address followed by `/admin/`. Sign in, create a test trip, and open its copied link in a private browser window.
4. Switch customer editing on and try moving a stop. Check the admin activity and restore the plan. Switch the link off and check that the customer page becomes inactive.

If you use a custom Supabase domain, add its HTTPS and WebSocket origins to `connect-src` in `_headers` as well as using it in `config.js`.

## 3. Connect your own address (optional)

1. Open the Pages project and choose **Custom domains → Set up a custom domain**. Enter `trips.<your domain>` and continue.
2. Add a **CNAME** with the DNS provider. Set the name to `trips` and the value to the project’s `.pages.dev` address. Add it after starting custom-domain setup in Pages.
3. Wait for the domain to become active. Paste the full HTTPS address into `PUBLIC_URL` in `config.js`. In Pages, choose **Create a new deployment** and upload the updated website.

## 4. Maintain your trips

Open the admin panel at least once a week. If the Supabase free project pauses, use **Resume project** on the Supabase dashboard. On the first of each month, use **Account → Download a backup**. Store that JSON file privately because it contains contact details and private links. Keep a separate copy of the website folder in Google Drive.
