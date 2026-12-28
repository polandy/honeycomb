<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

// Usage (in the e2e container): php measure-lookalikes.php <user> seed|plain|exact|near <library root>

use OCA\Honeycomb\Domain\ContentHash;
use OCA\Honeycomb\Domain\DifferenceHash;
use OCA\Honeycomb\Domain\LookalikeScope;
use OCA\Honeycomb\Domain\Store\ContentHashStore;
use OCA\Honeycomb\Domain\Store\VisualHashStore;
use OCA\Honeycomb\Domain\VisualHash;
use OCA\Honeycomb\Service\Duplicates\Lookalikes;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\Files\File;
use OCP\Files\IRootFolder;
use OCP\IDBConnection;
use OCP\IUserManager;
use OCP\IUserSession;
use OCP\Server;

require '/var/www/html/lib/base.php';

const QUERY_LOG = '/tmp/honeycomb-query.log';
// Every 100th photo is an exact copy of the one before, every 100th from the 50th a near copy (2 bits off).
const COPY_EVERY = 100;
const NEAR_FROM = 50;
const FIRST_SIZE = 1_000_000;
// The index of the photo each measurement looks up.
const SHOWN = ['plain' => 20_010, 'exact' => 20_000, 'near' => 20_050];

[, $userId, $action, $root] = $argv;
$user = Server::get(IUserManager::class)->get($userId) ?? throw new RuntimeException("No user $userId");
Server::get(IUserSession::class)->setUser($user);
\OC_Util::setupFS($userId);
$db = Server::get(IDBConnection::class);
$query = $db->getQueryBuilder();
$query->select('fileid', 'etag')->from('filecache')
	->where($query->expr()->like('path', $query->createNamedParameter('files' . $root . '/%.jpg')))->orderBy('fileid');
$rows = $query->executeQuery()->fetchAll();

if ($action === 'seed') {
	Server::get(SettingsService::class)->saveList($user, 'libraryRoots', [$root]);
	mt_srand(1);
	$contents = [];
	$visuals = [];
	$previous = '';
	$db->beginTransaction();
	foreach ($rows as $index => $row) {
		$exact = $index > 0 && $index % COPY_EVERY === 0;
		$visual = sprintf('%08x%08x', mt_rand(0, 0xffffffff), mt_rand(0, 0xffffffff));
		if ($exact) {
			$visual = $previous;
		} elseif ($index % COPY_EVERY === NEAR_FROM) {
			$visual = substr($previous, 0, 15) . dechex((int)hexdec($previous[15]) ^ 3);
		}
		$previous = $visual;
		$size = FIRST_SIZE + ($exact ? $index - 1 : $index);
		$update = $db->getQueryBuilder();
		$update->update('filecache')->set('size', $update->createNamedParameter($size, IQueryBuilder::PARAM_INT))
			->where($update->expr()->eq('fileid', $update->createNamedParameter((int)$row['fileid'], IQueryBuilder::PARAM_INT)))->executeStatement();
		$visuals[] = new VisualHash((int)$row['fileid'], (string)$row['etag'], DifferenceHash::METHOD, $visual);
		// As the background job does, only the photos that share a size have a content hash (DUPLICATES-001).
		if ($exact || ($index + 1) % COPY_EVERY === 0) {
			$contents[] = new ContentHash((int)$row['fileid'], (string)$row['etag'], $size, hash('sha256', (string)$size));
		}
	}
	$db->commit();
	foreach (array_chunk($contents, 1000) as $chunk) {
		Server::get(ContentHashStore::class)->replace($chunk);
	}
	foreach (array_chunk($visuals, 1000) as $chunk) {
		Server::get(VisualHashStore::class)->replace($chunk);
	}
	echo count($rows), " photos hashed\n";
	exit;
}

$fileId = (int)$rows[SHOWN[$action]]['fileid'];
unset($rows);
$photo = Server::get(IRootFolder::class)->getUserFolder($userId)->getFirstNodeById($fileId);
$photo instanceof File || throw new RuntimeException("No photo $fileId");
$lookalikes = Server::get(Lookalikes::class);
gc_collect_cycles();
memory_reset_peak_usage();
$before = memory_get_usage();
file_put_contents(QUERY_LOG, '');
$start = hrtime(true);
$answer = $lookalikes->of($user, $photo, LookalikeScope::fromRequest(null), static function (): void {
});
$took = (hrtime(true) - $start) / 1e6;
$answer['copies'] === null || $answer['copies'] = array_column($answer['copies']['copies'], 'lead');
printf(
	"%s: %.0f ms, %d queries, peak memory %.1f MB above the start; answer %s\n",
	$action,
	$took,
	count(file(QUERY_LOG)),
	(memory_get_peak_usage() - $before) / 1048576,
	substr(hash('sha256', json_encode($answer, JSON_THROW_ON_ERROR)), 0, 12) . ' ' . count($answer['copies'] ?? []) . ' copies, ' . count($answer['similar']) . ' similar',
);
