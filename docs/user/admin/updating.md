# Updating honeycomb

For Nextcloud admins. Installation: [installing](installing.md).

## Every release

honeycomb keeps its data in its own database tables. A release can add or change them, and
Nextcloud only runs the app's migrations when it updates the app. After every new release, run
one of these as the web server user:

```sh
# Update from the App Store and migrate honeycomb only
sudo -u www-data php /var/www/nextcloud/occ app:update honeycomb

# After unpacking a release tarball by hand: migrate every app whose version changed
sudo -u www-data php /var/www/nextcloud/occ upgrade
```

Clicking *Update* in *Apps* does the same as `occ app:update`. Until the update has run, the
new code may read tables that do not exist yet, and saving a flag, a rating or a tag fails.

The update to 0.1.3 drops the folder summaries written without the days their photos were shot,
so *Photos added* on the statistics page fills in as the next folder scan writes them again.

The update to 0.1.5 drops the folder summaries without previews, so a folder of RAW files alone shows
its RAW's picture as its cover once the next folder scan writes them again.

The update after 0.2.0 adds the table `honeycomb_album_done`, which keeps for each user the Immich
albums they marked done. Nothing else changes and no data moves.

The update after 0.10.0 adds the table `honeycomb_content_hashes`, which keeps the SHA-256 of the
photos whose size another photo shares, for finding duplicates. After each library scan of a root,
a background job hashes that root's new and changed photos and takes the visual hash of photos
without one; the first run on a large library reads many previews and can take hours. Nothing else
changes and no data moves.

The same update adds the table `honeycomb_duplicate_dismissals`, which keeps for each user the
duplicate groups they marked *Not duplicates*. Nothing else changes and no data moves.

The same update adds the table `honeycomb_immich_copies`, which keeps for each user the Immich
photos *Move to Nextcloud* copied and verified, with the size and checksum of each copy, so they
can be removed from Immich later. Copies made before the update are not in it; copy them again to
remove them. Nothing else changes and no data moves.

The update after 0.11.0 adds four tables named `honeycomb_selfolders_…`, which keep each user's last
*Selection folders* scan: the folders, the facts read from each photo, the matched pairs with the
user's choices, and a log for the later steps. Nothing else changes and no data moves; a later
release removes them together with the tool.

The update after 0.13.0 adds the table `honeycomb_hash_failures`, which keeps the photos a hash run
could not hash (no preview, a preview that does not decode, a file that cannot be read) with the
version that failed, so no run reads them again until they change. It starts empty: each such file
is tried once more after the update. Nothing else changes and no data moves.

The update after 0.14.0 adds the tables `honeycomb_copy_jobs` and `honeycomb_copy_items`, which keep
each user's *Copy…* jobs and their photos, so a copy goes on in the background job runner after
the page is closed. Nothing else changes and no data moves.

The update after 0.16.0 adds the column `raws_kept_at` to `honeycomb_folder_done`, which records
that a user kept every RAW of a done folder (*Keep all RAWs*). It is empty for every folder marked
done before; nothing else changes and no data moves.
It also adds the table `honeycomb_save_order`, which keeps for an hour the page and number of the
last flag save of each photo, so a slow save that reaches the server late never overwrites a newer
decision of the same page. It starts empty; nothing else changes and no data moves.
It also adds the column `kind` to `honeycomb_selfolders_folders`, which keeps whether the user
switched a scanned selection folder to a slideshow folder or back. It is empty for every folder
scanned before; nothing else changes and no data moves.

The update after 0.17.0 adds the table `honeycomb_folder_kinds`, which keeps for each user the
folder kinds (trip, backup, export …) they set by hand on a folder for *Duplicates*. It starts
empty, so every folder keeps the kind its name gives; nothing else changes and no data moves.

The same update adds the table `honeycomb_pair_rules`, which keeps each user's rule per folder pair
for *Duplicates*. A user's **Preferred folders** list from the settings moves into it the first time
that user opens *Duplicates*: each folder still wins over every other, in the same order, and the
list leaves the settings. A folder that no longer exists is dropped.

The same update adds the table `honeycomb_cleanup_log`, which notes for each user the files a
*Duplicates* cleanup moved to the trash bin, so **Restore** works after a reload. It starts empty and
keeps an entry for 30 days; nothing else changes and no data moves.

The update after 0.21.0 adds the table `honeycomb_selfolders_runs`, which keeps for each user the
state of their *Selection folders* scan, so it goes on in Nextcloud's background jobs after the page
is closed. It starts empty; a scan left unfinished before the update waits for **Resume**. Nothing
else changes and no data moves.

The same update adds the table `honeycomb_selfolders_ahead`, which keeps for each user what
a background job read ahead for *Selection folders* from the photos and sidecars of their library,
and the column `worked_at` of `honeycomb_selfolders_folders`, the time a scan last worked. Both
start empty; the job fills the table over the next cron runs ([background
job](apps-and-commands.md#background-job)). Nothing else changes and no data moves.

The same update adds the table `honeycomb_selfolders_queue`, which keeps for each user the photos of
their last tag run of the *Selection folders*, so the tags are written after the page is closed. It
starts empty, and nothing else changes.

## Installed before 0.2.0: install again

0.2.0 replaces the migrations of 0.1.0 and of every Git checkout before 2026-11-23 with one
migration that creates all tables at once. Such an instance cannot update: the migration stops
before it creates a table, names the honeycomb tables
that exist already and points to this section. Install honeycomb again instead. This deletes what
the tables hold: the flags and *Keep RAW*, the tag lists, series, resume positions, statistics,
folder summaries, done statuses and Immich decisions. The photos, the XMP sidecars with their
ratings, colour labels and tags, the users' honeycomb settings and the app config, such as the
Immich `connections_file` path, stay.

Back up the database, put the new release into `custom_apps/honeycomb`, then allow the reinstall
and update as usual, or run `occ upgrade` again after a failed one:

```sh
sudo -u www-data php /var/www/nextcloud/occ config:app:set honeycomb reinstall --value=yes
sudo -u www-data php /var/www/nextcloud/occ upgrade
```

Before the migrations, a repair step drops the honeycomb tables, also those of older releases,
and honeycomb's rows in `oc_migrations`, so the update creates the tables empty. It then deletes
the `reinstall` value; on 0.2.0 or later the value drops nothing. After a failed update Nextcloud
keeps the maintenance mode on; turn it off with `occ maintenance:mode --off`.

An instance of the release 0.2.0 updates as usual: the migrations after 0.2.0 only add to its
schema. A Git checkout between 2026-11-23 and the release 0.2.0 no longer has the migrations that
repaired its first form of the baseline, and cannot use the `reinstall` value, since it is already at
0.2.0. Drop everything with `occ honeycomb:cleanup --all --drop` and install honeycomb fresh with
`occ app:enable honeycomb`.

## Supported Nextcloud versions

Each release names the Nextcloud versions it runs on in `appinfo/info.xml`, today Nextcloud 35
only. After the first release honeycomb supports two Nextcloud majors: the current one (N) and
the next (N+1), once its nightly check passes. Its tests run on the first release of that range and
a recent one, and a nightly check runs on the next major before it is listed. When Nextcloud
updates to a major the installed honeycomb does not list, Nextcloud disables honeycomb; the saved
data stays in its tables and is used again once a honeycomb release for that major is installed.

## Downgrade not supported

Going back to an older honeycomb release is not supported. Updates mostly add tables and
columns. The older code does not know what a newer release wrote, and
Nextcloud does not undo a migration. To go back, restore the database and the
`custom_apps/honeycomb` folder from the backup taken before the update.

## Installed from a Git checkout

A migration merged without raising the app version does not run on the commands above, since
Nextcloud only migrates an app whose version changed. After pulling such a change, run the
app's missing migrations; the `migrations:` commands exist only in debug mode, so turn it on
for this one run:

```sh
sudo -u www-data php /var/www/nextcloud/occ config:system:set debug --value=true --type=boolean
sudo -u www-data php /var/www/nextcloud/occ migrations:migrate honeycomb
sudo -u www-data php /var/www/nextcloud/occ config:system:set debug --value=false --type=boolean
```

It only creates what is missing and is safe to repeat. `occ migrations:status honeycomb`, also
in debug mode, lists the migrations and which of them have run.

A new build reaches the browser on the next page load even without a version change, since its
script names carry a hash of their content. Builds before 2026-11-16 had fixed names that
Nextcloud lets the browser cache for six months: after updating from one of them, reload the
page once without the cache (`Ctrl+Shift+R`, on a tablet clear the website data).

## File locking

Moving, renaming and trashing a picture takes Nextcloud's file locks, one per file. Without a
memory cache for locks they live in the database, which adds queries to every bulk action and
can make it wait on other users' locks. Configure Redis for file locking in `config.php`, as
the [Nextcloud admin manual](https://docs.nextcloud.com/server/latest/admin_manual/configuration_files/files_locking_transactional.html)
describes:

```php
'memcache.locking' => '\OC\Memcache\Redis',
'redis' => [
    'host' => '/run/redis/redis-server.sock',
    'port' => 0,
],
```

## Before changing the storage or rebuilding the file cache

Before you move the data directory, change the primary storage or rebuild the file cache, have
each user run *Write picks/rejects to XMP* in the ⋯ menu. honeycomb keeps picks and rejects in
its database, and its daily sweep deletes a row whose file has no entry in the file cache at
once, without a grace period; the XMP sidecars are then the only copy
([Sidecars](../sidecars.md)).
