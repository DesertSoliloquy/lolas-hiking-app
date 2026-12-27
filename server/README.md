# Sync server: install it on cPanel

This server is optional. It holds accounts and copies of people's waypoints and tracks, so the
website and the phone apps can sync. It is plain PHP (8.1 or newer) and MySQL, with no framework.
The app talks to it only when someone taps a button on the Sync tab.

Allow about 30 minutes. Each step says where to click in cPanel. Menu names can differ a little
between hosting companies. Every page has a search box at the top of cPanel, so type the name there.

## 1. Check that the site has HTTPS

Open `https://wherethefuckarewe.com` in a browser. You should see a padlock. If you don't, go to
cPanel > **SSL/TLS Status** and click **Run AutoSSL**. This can take a few minutes.

## 2. Create the database

1. Open cPanel > **MySQL Databases** (sometimes called **Manage My Databases**).
2. Under **Create New Database**, type `lolas` and click **Create Database**.
   cPanel adds your account name in front, so it becomes something like `dave_lolas`.
   Write the full name down.
3. Under **Add New User**, type `lolas` as the username. Click **Password Generator**, copy the
   password somewhere safe, and click **Create User**. The full username is also something like
   `dave_lolas`.
4. Under **Add User To Database**, pick the user and the database, then click **Add**.
   Tick **ALL PRIVILEGES** and click **Make Changes**.

## 3. Create the sending address

1. Open cPanel > **Email Accounts** > **Create**. Make `noreply@wherethefuckarewe.com` and give it
   any strong password. You will never need to log in to it.
2. Open cPanel > **Email Deliverability**. If it shows a problem for wherethefuckarewe.com, click
   **Repair**. Without this, the confirmation emails tend to land in spam folders.

## 4. Choose PHP 8.1

Open cPanel > **Select PHP Version** (or **MultiPHP Manager**). Choose 8.1 or newer.
In the **Extensions** list, make sure **pdo_mysql** is ticked.

## 5. Upload the files

1. On GitHub, open the repository, click the green **Code** button, then **Download ZIP**.
   Unzip it, then open `server/api` inside it.
2. Open cPanel > **File Manager**, then open `public_html`.
3. Click **+ Folder**, name it `api`, and open it.
4. Click **Upload** and choose every file in `server/api`: `index.php`, `lib.php`, `install.php`,
   `schema.sql` and `config.sample.php`. Also upload `.htaccess` if you can see it. Mac Finder hides it,
   but step 7 creates it if it's missing.

## 6. Fill in config.php

1. In File Manager, right-click `config.sample.php`, choose **Copy**, and name the copy `config.php`.
2. Right-click `config.php` and choose **Edit**. Change these lines:
   - `db_name` and `db_user`: the full names from step 2 (for example `dave_lolas`).
   - `db_pass`: the database password from step 2.
   - `secret`: any long random text. Typing nonsense on the keyboard is fine, for example `k39fj2-wq0x-blue-mesa-77ze`.
   - Leave the rest as it is.
3. Click **Save Changes**.

`config.php` holds the database password. It stays on the server only and is never added to GitHub.

## 7. Run the installer

Open `https://wherethefuckarewe.com/api/install.php`.
Every line should show ✅. A ❌ line says what to fix. Fix it, then reload the page.
The installer creates the database tables. Running it again is harmless.

Then open `https://wherethefuckarewe.com/api/`. It should show
`{"ok":true,"app":"Lola's Hiking App sync server","version":"1"}`.

## 8. Try it

1. Open the website, go to the **Sync** tab, choose **Create account**, and use your own email.
2. Open the email, which may be in spam, and click the link.
3. Back on the Sync tab, sign in and tap **Sync now**.

## 9. Put the website on your domain (optional)

The website on GitHub Pages works with your server. To also serve it from
`https://wherethefuckarewe.com`, upload the **built** website. The files in the `app` folder on
GitHub are the source code. Browsers can't run them directly, and you'll see a blank page and an error
about `main.ts`.

1. On GitHub, open **Releases** (right side of the repository page), then **Website files**, and
   download `website.zip`. It's rebuilt every time the app changes.
2. In cPanel > **File Manager** > `public_html`, delete any app files you uploaded before
   (`index.html`, `src`, `package.json` and so on). **Keep the `api` folder.**
3. Click **Upload** and choose `website.zip`. Then right-click it, choose **Extract**, and extract it
   into `public_html`. Delete `website.zip` afterwards.
4. Open `https://wherethefuckarewe.com`. The map should appear.

To update the website later, repeat steps 1 and 3. The website zip does **not** contain the US
trails; they have their own zip (step 10).

## 10. Put the US trails on your domain

The phone apps download trails from `https://wherethefuckarewe.com/trails/`, and the website on your
domain reads them from there too. All states together are about 420 MB, in about 2,700 files.

1. In cPanel's left or right column, check **Disk Usage**: you need about 1 GB free (the zip and
   the unzipped files both exist for a moment).
2. On GitHub, open **Releases**, then **US trails data**, and download `trails.zip`.
3. In cPanel > **File Manager** > `public_html`, delete the old `trails` folder if there is one.
4. Click **Upload** and choose `trails.zip`. Then right-click it, choose **Extract**, and extract it
   into `public_html`. This makes `public_html/trails`. Delete `trails.zip` afterwards.
5. Open `https://wherethefuckarewe.com/trails/states.json`. You should see a list of states.

The folder includes a hidden file, `.htaccess`, that lets the phone apps read the trails. File
Manager hides such files unless you tick **Show Hidden Files** in its **Settings**. Don't delete it.

Repeat this only when the trails are rebuilt (USGS updates its data a few times a year).

## 11. Put the public land map on your domain

The map of who manages the land (and wilderness) comes from USGS PAD-US. The phone apps read it from
`https://wherethefuckarewe.com/publicland/`, and so does the website on your domain.

1. On GitHub, open **Releases**, then **Public land data**, and download `publicland.zip`.
2. In cPanel > **File Manager** > `public_html`, delete the old `publicland` folder if there is one.
3. Upload `publicland.zip`, right-click it, choose **Extract**, and extract it into `public_html`.
   This makes `public_html/publicland`. Delete `publicland.zip` afterwards.
4. Open `https://wherethefuckarewe.com/publicland/publicland.json`. You should see a list of states.

Like the trails folder, it has a hidden `.htaccess` file that lets the phone apps read it. Don't delete it.

## What the server keeps

- Each account's email address, and a scrambled (bcrypt) copy of its password. The password itself is never stored.
- The waypoints, tracks and categories that people sync. Track points are stored compressed.
- A scrambled form of the IP address for each sign-in attempt, kept for one day, to slow down password guessing.

Nothing else. There are no analytics, no logs of where anyone hiked, and nothing is shared or sold.
Deleting an account (Sync tab > Server and account settings) deletes everything stored with it.

## Limits you can change

- `max_track_mb` in config.php: the largest compressed track someone can upload (32 MB by default).
  A 1.7-million-point track is about 15 to 20 MB compressed. Your PHP `post_max_size`
  (Select PHP Version > Options) must be at least this big. The installer checks it.
- Sign-in attempts: 10 per 15 minutes per address. Sign-ups: 5 per hour. Both are in `index.php`.
