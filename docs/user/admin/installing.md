# Installing honeycomb

For Nextcloud admins. Nothing is released yet; this is how honeycomb will be installed. It needs
Nextcloud 35 and PHP 8.3 or newer.

## How much memory it needs

Nextcloud recommends a PHP `memory_limit` of 512 MB. That is enough up to about 100,000 photos
kept as JPEG only, and about 50,000 kept as RAW, JPEG and sidecar. **With 100,000 such photos,
scanning in *Selection folders* fails at 512 MB.** The limit applies to web requests and to
background jobs (cron), so set both:

| Photos in one user's library | JPEG only: used at most | Set | RAW, JPEG and sidecar: used at most | Set |
|---|---|---|---|---|
| 50,000 | about 200 MB | 512 MB | about 400 MB | 512 MB |
| 100,000 | about 300 MB | 512 MB | about 800 MB | 1 GB |
| 300,000 | about 900 MB | 1.5 GB | about 2.3 GB | 3 GB |

"Used at most" is measured on test libraries and rounded; "Set" adds room on top. Sizes in between
and RAW and JPEG without sidecars fall in between (estimate). Each request can use up to the limit,
so several users at once need that much more server memory.

What needs the most:

- **A scan in *Selection folders*** goes through the whole library, both when it starts (a web
  request) and while it goes on (web or cron). The figures above are for the worst case, a copy
  whose original is found nowhere.
- **Duplicates:** opening the groups (web) needs up to as much as a scan, and the background job
  that compares the photos (cron) up to half (about 600 MB at 300,000 RAW, JPEG and sidecar).

The rest stays within 512 MB: reading ahead for *Selection folders* (about 100 MB, with very large
selection folders an estimated 500 MB; while it compares the pixels of a photo, up to 250 MB and the
size of the file more for a JPEG of 60 megapixels or a PNG of 30), opening a large folder (about 200
MB) and previews of RAW files up to 45 megapixels (about 250 MB).

*Selection folders* compares the pixels of a photo only when the memory left is enough for it: about
5 MB per megapixel of a JPEG, 10 MB of a PNG, WebP or any other type, and the size of the file.
Otherwise the copy counts as edited and stays, with the reason "could not compare the pixels". Raise
the limit and scan again. Above 60 megapixels, or 360 MB by that sum (a PNG from about 35
megapixels), a photo is never compared, whatever the limit.

It also needs **room in PHP's temporary directory** (`sys_temp_dir`, usually `/tmp`): up to about 240
MB per photo being compared, 4 MB per megapixel, removed right after. With too little room the photo
is not compared, its copy stays, and the log says `GD delivered … of … bytes; the temporary directory
may be full`. Make room and scan again.

After an update that changes how pixels are compared, a re-encoded copy found by an earlier scan
counts as edited, with the reason "could not compare the pixels", and is not moved to the trash bin.
Scan again before you tag or trash; the new scan compares it. The background job prepares this by
itself, a part at each cron run, so that scan is faster.

### Raise the limit

- **Web:** set `memory_limit` in the `php.ini` or PHP-FPM pool your web server uses. The official
  Nextcloud Docker image takes `PHP_MEMORY_LIMIT`, for web and cron alike.
- **Cron:** set it in the `php.ini` of the command-line PHP, or in the cron line:

  ```sh
  php -d memory_limit=3G -f /path/to/nextcloud/cron.php
  ```

### When it was too little

`nextcloud.log` (and the PHP error log) has `Allowed memory size of … bytes exhausted`; from cron
also `Uncaught error when running job`. A web request's line names the address, under
`apps/honeycomb` for honeycomb, and the file that asked for the last piece of memory, which need not
be one of honeycomb's. Your photos and sidecars are not touched.

- **A scan that cannot start:** the page shows an error and no scan starts. After raising the limit,
  wait five minutes before starting it again.
- **A scan that runs out later:** it is tried again; after three failures in a row it shows as
  failed. Raise the limit, then click *Resume*.
- **In cron:** that cron run ends there, so the jobs after it, of any app, wait for the next run.

The warning `The process ended while a photo of the selection-folders scan was decoded` names, by its
file id, a photo an earlier run stopped at (`https://<your Nextcloud>/f/<file id>` opens it). That run
goes on without it, and its copy stays; a new scan tries it once more.

The warning `The library is too large to read ahead for the selection folders` is different: there
are more photos and sidecars than the reading ahead takes: more than 1,000,000 in all, or more than
120,000 in the copies, their possible originals and the folders it lists at one time (about 5,000
files, or one larger folder) together. More memory does not change it; scans still work and read
the files themselves.

## Recommended apps

Both are optional, and honeycomb works without them.

- [`camerarawpreviews`](https://apps.nextcloud.com/apps/camerarawpreviews) shows the embedded
  preview of RAW files, so a picture that has no JPEG still has an image.
- [Preview Generator](https://apps.nextcloud.com/apps/previewgenerator) renders the previews of
  photos written before a user first opened honeycomb. Once a user has opened it, honeycomb
  renders their new photos with a background job of its own, so Nextcloud's background jobs
  should run by cron; it also warms the previews of an opened folder.

## RAW previews are global

honeycomb registers a Nextcloud preview provider for RAW files (`image/x-dcraw`, and untyped
`application/octet-stream` files named like RAW files). It is not limited to honeycomb:
while the app is enabled, Files, Photos and every other app of every user get the embedded JPEG
as the preview of a RAW file. Removing honeycomb ends that; what happens to the previews is in
[removing](removing.md#raw-previews-after-removing).

## From the App Store

As an admin, open *Apps*, search for honeycomb and click *Download and enable*, or run
`occ app:install honeycomb`.

## Manually

Download the release tarball `honeycomb-<version>.tar.gz` from the [GitHub
releases](https://github.com/polandy/honeycomb/releases), unpack it into the server's
`custom_apps/` folder (or another app folder listed in `apps_paths` in `config.php`), make it
owned by the web server user and enable it:

```sh
tar -xzf honeycomb-<version>.tar.gz -C /var/www/nextcloud/custom_apps/
chown -R www-data:www-data /var/www/nextcloud/custom_apps/honeycomb
sudo -u www-data php /var/www/nextcloud/occ app:enable honeycomb
```

A Git checkout needs a build first (`composer install --no-dev`, `npm ci`, `npm run build`).

## Updating

Every release needs `occ app:update honeycomb` (App Store) or `occ upgrade` (after unpacking a
tarball), so its database migrations run. An instance installed from a Git checkout before tag
storage (#119) also needs `occ migrations:migrate honeycomb` once, in debug mode. Use Redis for
file locking. Details: [updating](updating.md).

## Removing

`occ app:remove honeycomb` keeps honeycomb's tables and settings, so a new install shows the old
decisions and tags again. What stays and how to delete it: [removing](removing.md).

## Signing

Once the app's App Store certificate exists, release tarballs carry `appinfo/signature.json`,
made with it (`occ integrity:sign-app`); until then they are unsigned and on GitHub only.
Nextcloud's code integrity check verifies it and warns in
*Administration settings → Overview* when a file was changed, added or removed; do not edit an
installed release. A Git checkout has no signature and is not checked.
