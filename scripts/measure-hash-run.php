<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

// Usage (in the e2e container): php measure-hash-run.php <user> photos <path> <pairs> <width> <height> | <user> walk|split <path>

use OCA\Honeycomb\Domain\DifferenceHash;
use OCA\Honeycomb\Preview\JpegDecoder;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Hash\GridPixels;
use OCA\Honeycomb\Service\Hash\MissingVisualHashes;
use OCA\Honeycomb\Service\Image\ImageService;
use OCP\IUserManager;
use OCP\IUserSession;
use OCP\Server;

require '/var/www/html/lib/base.php';

[, $userId, $action, $path] = $argv;
$user = Server::get(IUserManager::class)->get($userId) ?? throw new RuntimeException("No user $userId");
Server::get(IUserSession::class)->setUser($user);
\OC_Util::setupFS($userId);

/** A camera-sized JPEG with a gradient and shapes, different per `$seed`. */
function photo(int $width, int $height, int $seed): string {
	$image = imagecreatetruecolor($width, $height);
	for ($x = 0; $x < $width; $x += 8) {
		imagefilledrectangle($image, $x, 0, $x + 7, $height - 1, imagecolorallocate($image, ($x * 255 / $width + $seed * 37) % 256, 120, (255 - $x * 255 / $width) % 256));
	}
	mt_srand($seed);
	for ($i = 0; $i < 40; $i++) {
		imagefilledellipse($image, mt_rand(0, $width), mt_rand(0, $height), mt_rand(50, $width / 4), mt_rand(50, $height / 4), imagecolorallocate($image, mt_rand(0, 255), mt_rand(0, 255), mt_rand(0, 255)));
	}
	ob_start();
	imagejpeg($image, null, 90);
	return (string)ob_get_clean();
}

$started = hrtime(true);
$result = match ($action) {
	// RAW+JPEG pairs in folders of 100 pairs; the RAW embeds the JPEG as camera RAWs embed their preview.
	'photos' => (static function () use ($user, $path, $argv): string {
		[$pairs, $width, $height] = [(int)$argv[4], (int)$argv[5], (int)$argv[6]];
		$folder = Server::get(UserFolderResolver::class)->userFolder($user)->newFolder(trim($path, '/'));
		$bases = array_map(static fn (int $seed): string => photo($width, $height, $seed), range(1, 10));
		for ($pair = 1; $pair <= $pairs; $pair++) {
			$day = sprintf('d%03d', intdiv($pair - 1, 100));
			$target = $folder->nodeExists($day) ? $folder->get($day) : $folder->newFolder($day);
			$jpeg = $bases[$pair % 10] . pack('N', $pair);
			$target->newFile(sprintf('IMG_%05d.jpg', $pair), $jpeg);
			$target->newFile(sprintf('IMG_%05d.CR2', $pair), "II*\0" . str_repeat("\x11", 512) . $jpeg . str_repeat("\x22", 512));
		}
		return (2 * $pairs) . " photos of {$width} x {$height} px, " . round(strlen($bases[0]) / 1024) . ' KiB each JPEG';
	})(),
	// The listing of the photos without a hash, every page, as a run walks it.
	'walk' => (static function () use ($user, $path): string {
		$missing = Server::get(MissingVisualHashes::class);
		[$cursor, $pages, $photos] = ['', 0, 0];
		do {
			$page = $missing->page($user, $path, $cursor, 1);
			$photos += count($page['pictures']);
			$pages++;
			$cursor = $page['nextCursor'];
		} while ($cursor !== null);
		return "$photos photos without a hash in $pages pages";
	})(),
	// Render the 256 px tier, decode it and hash it, timed apart, for the first 40 photos without a hash.
	'split' => (static function () use ($user, $path): string {
		$images = Server::get(ImageService::class);
		$decoder = Server::get(JpegDecoder::class);
		$pictures = array_slice(Server::get(MissingVisualHashes::class)->page($user, $path, '', 1)['pictures'], 0, 40);
		$times = ['render jpg' => [], 'render raw' => [], 'decode + grid + hash' => []];
		foreach ($pictures as $picture) {
			$at = hrtime(true);
			$preview = $images->preview($images->find($user, $picture['fileId']), ImageService::TIERS[0]);
			$times[str_ends_with($picture['path'], '.jpg') ? 'render jpg' : 'render raw'][] = (hrtime(true) - $at) / 1e6;
			$at = hrtime(true);
			DifferenceHash::of(GridPixels::of($decoder->decode($preview->getContent()) ?? throw new RuntimeException('no decode')));
			$times['decode + grid + hash'][] = (hrtime(true) - $at) / 1e6;
		}
		return implode(', ', array_map(static fn (string $name, array $ms): string => sprintf('%s %.0f ms median of %d', $name, $ms === [] ? 0 : (sort($ms) ? $ms[intdiv(count($ms), 2)] : 0), count($ms)), array_keys($times), $times));
	})(),
};
printf("%s %s: %s in %.1f s\n", $action, $path, $result, (hrtime(true) - $started) / 1e9);
