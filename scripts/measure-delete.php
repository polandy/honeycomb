<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

// Usage (in the e2e container): php measure-delete.php <user> orphans|orphan-steps|orphan-job|rejects <fixture path> <count>

use OCA\Honeycomb\Domain\OrphanedSidecarRule;
use OCA\Honeycomb\Service\Decision\FlagService;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Trash\OrphanedSidecarJob;
use OCA\Honeycomb\Service\Trash\OrphanedSidecarTrash;
use OCA\Honeycomb\Service\Trash\TrashBinGuard;
use OCA\Honeycomb\Service\Trash\TrashService;
use OCP\Files\File;
use OCP\Files\IRootFolder;
use OCP\IUserManager;
use OCP\IUserSession;
use OCP\Server;

require '/var/www/html/lib/base.php';

const BATCH = 100;
const PICTURES_PER_REQUEST = 10;

[, $userId, $action, $path, $count] = $argv;
$count = (int)$count;
$user = Server::get(IUserManager::class)->get($userId) ?? throw new RuntimeException("No user $userId");
Server::get(IUserSession::class)->setUser($user);
\OC_Util::setupFS($userId);
$userFolder = Server::get(IRootFolder::class)->getUserFolder($userId);

/** The files below `$path` whose name matches `$pattern`, in path order, at most `$count`. */
function filesBelow(\OCP\Files\Folder $folder, string $pattern, int $count): array {
	$found = [];
	foreach ($folder->getDirectoryListing() as $node) {
		if ($node instanceof \OCP\Files\Folder) {
			array_push($found, ...filesBelow($node, $pattern, $count - count($found)));
		} elseif (preg_match($pattern, $node->getName()) === 1) {
			$found[] = $node;
		}
		if (count($found) >= $count) {
			return array_slice($found, 0, $count);
		}
	}
	return $found;
}

/** @var array<string, float> $spent milliseconds per step */
$spent = [];
$timed = static function (string $step, callable $run) use (&$spent): mixed {
	$start = hrtime(true);
	try {
		return $run();
	} finally {
		$spent[$step] = ($spent[$step] ?? 0) + (hrtime(true) - $start) / 1e6;
	}
};

$base = $userFolder->get($path);
$start = hrtime(true);
$items = 0;
switch ($action) {
	case 'orphans':
		$sidecars = array_map(static fn (File $file): array => ['fileId' => $file->getId(), 'etag' => $file->getEtag()], filesBelow($base, '/^ORPHAN_.*\.xmp$/', $count));
		$start = hrtime(true);
		foreach (array_chunk($sidecars, BATCH) as $batch) {
			$results = Server::get(OrphanedSidecarTrash::class)->trash($user, $batch);
			$items += count(array_filter($results, static fn (array $each): bool => $each['result']->value === 'trashed'));
		}
		break;
	case 'orphan-job':
		$sidecars = array_map(static fn (File $file): array => ['fileId' => $file->getId(), 'etag' => $file->getEtag(), 'path' => (string)$userFolder->getRelativePath($file->getPath()), 'size' => (int)$file->getSize()], filesBelow($base, '/^ORPHAN_.*\.xmp$/', $count));
		$job = Server::get(OrphanedSidecarJob::class);
		$start = hrtime(true);
		$timed('start', static fn () => $job->start($user, $path, $sidecars));
		do {
			$status = $timed('run slices of 10 s', static fn () => $job->step($user, 10));
		} while (!in_array($status['job']['state'] ?? 'done', ['done', 'stopped', 'failed'], true));
		$items = (int)$status['job']['trashed'];
		$job->dismiss($user);
		break;
	case 'orphan-steps':
		$photos = Server::get(UserPhotos::class);
		$guard = Server::get(TrashBinGuard::class);
		$ids = array_map(static fn (File $file): int => $file->getId(), filesBelow($base, '/^ORPHAN_.*\.xmp$/', $count));
		$start = hrtime(true);
		foreach ($ids as $id) {
			$file = $timed('lookup by id', static fn () => $photos->sidecar($userFolder, $id));
			$timed('orphan check (folder listing)', static fn () => OrphanedSidecarRule::isOrphan($file, $file->getParent()->getDirectoryListing()));
			$timed('trash bin guard', static fn () => $guard->refusal($userId, $file));
			$timed('File::delete', static fn () => $file->delete());
			$items++;
		}
		break;
	case 'rejects':
		$jpegs = filesBelow($base, '/^REJECT_.*\.jpg$/', $count);
		$members = array_map(static function (File $jpeg): array {
			$stem = pathinfo($jpeg->getName(), PATHINFO_FILENAME);
			return [$jpeg, $jpeg->getParent()->get("$stem.cr2"), $jpeg->getParent()->get("$stem.xmp")];
		}, $jpegs);
		$photos = array_merge(...array_map(static fn (array $picture): array => array_slice($picture, 0, 2), $members));
		$timed('flag as rejected', static fn () => Server::get(FlagService::class)->save($user, array_map(static fn (File $photo): array => ['fileId' => $photo->getId(), 'flag' => 'rejected', 'keepRaw' => false], $photos)));
		$pictures = array_map(static fn (array $picture): array => array_map(static fn (File $file): array => ['fileId' => $file->getId(), 'etag' => $file->getEtag(), 'permanent' => false], $picture), $members);
		$start = hrtime(true);
		foreach (array_chunk($pictures, PICTURES_PER_REQUEST) as $request) {
			$results = $timed('TrashService::trash', static fn () => Server::get(TrashService::class)->trash($user, $request, 'rejected'));
			$items += count(array_filter(array_merge(...$results), static fn (array $each): bool => $each['result']->value === 'trashed'));
		}
		break;
	default:
		throw new InvalidArgumentException("Unknown action $action");
}
$total = (hrtime(true) - $start) / 1e6;
printf("%s %s: %d files trashed in %.0f ms, %.1f ms a file\n", $action, $path, $items, $total, $items === 0 ? 0 : $total / $items);
foreach ($spent as $step => $ms) {
	printf("  %-32s %8.0f ms  %6.1f ms a file\n", $step, $ms, $items === 0 ? 0 : $ms / $items);
}
