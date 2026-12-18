<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

// Usage (in the e2e container): php measure-duplicates.php <user> seed|list|pairs <library root>

use OCA\Honeycomb\Domain\ContentHash;
use OCA\Honeycomb\Domain\DifferenceHash;
use OCA\Honeycomb\Domain\Store\ContentHashStore;
use OCA\Honeycomb\Domain\Store\VisualHashStore;
use OCA\Honeycomb\Domain\VisualHash;
use OCA\Honeycomb\Service\Duplicates\DuplicateFinder;
use OCA\Honeycomb\Service\Duplicates\FolderPairFinder;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCP\IDBConnection;
use OCP\IUserManager;
use OCP\IUserSession;
use OCP\Server;

require '/var/www/html/lib/base.php';

const QUERY_LOG = '/tmp/honeycomb-query.log';
// Every 100th photo is an exact copy of the one before, every 100th from the 50th a near copy (2 bits off).
const COPY_EVERY = 100;
const NEAR_FROM = 50;

[, $userId, $action, $root] = $argv;
$user = Server::get(IUserManager::class)->get($userId) ?? throw new RuntimeException("No user $userId");
Server::get(IUserSession::class)->setUser($user);
\OC_Util::setupFS($userId);

$run = match ($action) {
	'seed' => static function () use ($user, $root): string {
		Server::get(SettingsService::class)->saveList($user, 'libraryRoots', [$root]);
		$query = Server::get(IDBConnection::class)->getQueryBuilder();
		$query->select('fileid', 'etag')->from('filecache')
			->where($query->expr()->like('path', $query->createNamedParameter('files' . $root . '/%.jpg')))->orderBy('fileid');
		$rows = $query->executeQuery()->fetchAll();
		mt_srand(1);
		$contents = [];
		$visuals = [];
		$previous = null;
		foreach ($rows as $index => $row) {
			$visual = sprintf('%08x%08x', mt_rand(0, 0xffffffff), mt_rand(0, 0xffffffff));
			$sha = hash('sha256', (string)$index);
			if ($previous !== null && $index % COPY_EVERY === 0) {
				[$sha, $visual] = $previous;
			} elseif ($previous !== null && $index % COPY_EVERY === NEAR_FROM) {
				$visual = sprintf('%016x', hexdec(substr($previous[1], 0, 15)) << 4 | (hexdec($previous[1][15]) ^ 3));
			}
			$previous = [$sha, $visual];
			$contents[] = new ContentHash((int)$row['fileid'], (string)$row['etag'], 0, $sha);
			$visuals[] = new VisualHash((int)$row['fileid'], (string)$row['etag'], DifferenceHash::METHOD, $visual);
		}
		foreach (array_chunk($contents, 1000) as $chunk) {
			Server::get(ContentHashStore::class)->replace($chunk);
		}
		foreach (array_chunk($visuals, 1000) as $chunk) {
			Server::get(VisualHashStore::class)->replace($chunk);
		}
		return count($rows) . ' photos hashed';
	},
	'list' => static function () use ($user): string {
		return count(Server::get(DuplicateFinder::class)->groups($user, '')) . ' groups';
	},
	'pairs' => static function () use ($user): string {
		return count(Server::get(FolderPairFinder::class)->pairs($user, '')) . ' folder pairs';
	},
};

file_put_contents(QUERY_LOG, '');
$start = hrtime(true);
$result = $run();
printf("%s: %s in %.0f ms, %d queries, peak memory %.0f MB\n", $action, $result, (hrtime(true) - $start) / 1e6, count(file(QUERY_LOG)), memory_get_peak_usage(true) / 1048576);
