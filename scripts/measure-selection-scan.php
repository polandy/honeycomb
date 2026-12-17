<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

// Usage (in the e2e container): php measure-selection-scan.php <user> photos <data dir> <fixture> <trips> | <user> scan <fixture> <folders> [fresh]

use OCA\Honeycomb\Domain\Store\VisualHashStore;
use OCA\Honeycomb\SelectionFolders\FileRow;
use OCA\Honeycomb\SelectionFolders\NodePhotoReader;
use OCA\Honeycomb\SelectionFolders\PhotoReader;
use OCA\Honeycomb\SelectionFolders\ScanListing;
use OCA\Honeycomb\SelectionFolders\ScanService;
use OCA\Honeycomb\SelectionFolders\ScanStore;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\IUser;
use OCP\IUserManager;
use OCP\IUserSession;
use OCP\Security\ISecureRandom;
use OCP\Server;

require '/var/www/html/lib/base.php';

[, $userId, $action] = $argv;
$user = Server::get(IUserManager::class)->get($userId) ?? throw new RuntimeException("No user $userId");
Server::get(IUserSession::class)->setUser($user);
\OC_Util::setupFS($userId);

const DAYS = 4;
const PER_DAY = 20;
const COPIES = 10;
const FILE_BYTES = 1_200_000;

/** A JPEG whose XMP packet carries the ids; padded after EOI to a camera-like size. */
function jpeg(string $body, string $xmp, int $bytes, int $seed): string {
	$packet = "http://ns.adobe.com/xap/1.0/\0<x:xmpmeta xmlns:x=\"adobe:ns:meta/\"><rdf:RDF xmlns:rdf=\"http://www.w3.org/1999/02/22-rdf-syntax-ns#\"><rdf:Description xmlns:xmpMM=\"http://ns.adobe.com/xap/1.0/mm/\" xmlns:stRef=\"http://ns.adobe.com/xap/1.0/sType/ResourceRef#\" $xmp/></rdf:RDF></x:xmpmeta>";
	$file = "\xFF\xD8\xFF\xE1" . pack('n', strlen($packet) + 2) . $packet . substr($body, 2) . pack('N', $seed);
	return $file . str_repeat("\0", max(0, $bytes - strlen($file)));
}

/** Trip `$trip`: day folders of originals and a Selektion beside them, every fifth one level deeper; the last copy of each has no original. */
function trip(string $root, int $trip, string $body): int {
	$dir = sprintf('%s/%04d/%04d-%02d Trip %03d', $root, 2000 + intdiv($trip, 25), 2000 + intdiv($trip, 25), $trip % 12 + 1, $trip);
	$selection = $trip % 5 === 0 ? "$dir/Auswahl/Selektion" : "$dir/Selektion";
	@mkdir($selection, 0o770, true);
	for ($day = 1; $day <= DAYS; $day++) {
		@mkdir("$dir/Day $day", 0o770, true);
		for ($i = 1; $i <= PER_DAY; $i++) {
			$seed = $trip * 1000 + $day * 100 + $i;
			file_put_contents(sprintf('%s/Day %d/IMG_%05d.jpg', $dir, $day, $seed), jpeg($body, "xmpMM:DocumentID=\"did:o$seed\"", FILE_BYTES, $seed));
		}
	}
	for ($c = 1; $c <= COPIES; $c++) {
		$seed = $trip * 1000 + 100 + $c;
		$source = $c === COPIES ? 'did:none' : "did:o$seed";
		file_put_contents(sprintf('%s/%03d-IMG_%05d.jpg', $selection, $c, $seed), jpeg($body, "xmpMM:DocumentID=\"did:c$seed\"><xmpMM:DerivedFrom stRef:documentID=\"$source\"/></rdf:Description><rdf:Description", FILE_BYTES - 1000 - $c, -$seed));
	}
	return DAYS * PER_DAY;
}

/** Counts the files the scan reads. */
final class CountingReader implements PhotoReader {
	public array $reads = [FileRow::LIBRARY => 0, FileRow::COPY => 0, 'pixels' => 0];

	public function __construct(
		private readonly PhotoReader $inner,
	) {
	}

	public function read(IUser $user, FileRow $row, bool $hash): FileRow {
		$this->reads[$row->kind]++;
		return $this->inner->read($user, $row, $hash);
	}

	public function withPixelHash(IUser $user, FileRow $row): FileRow {
		$this->reads['pixels']++;
		return $this->inner->withPixelHash($user, $row);
	}
}

$started = hrtime(true);
$result = match ($action) {
	'photos' => (static function () use ($argv): string {
		[$dataDir, $fixture, $trips] = [$argv[3], $argv[4], (int)$argv[5]];
		$image = imagecreatetruecolor(800, 600);
		imagefilledellipse($image, 400, 300, 500, 300, imagecolorallocate($image, 200, 120, 40));
		ob_start();
		imagejpeg($image, null, 90);
		$body = (string)ob_get_clean();
		$originals = 0;
		for ($trip = 0; $trip < $trips; $trip++) {
			$originals += trip("$dataDir/$fixture", $trip, $body);
		}
		return "$originals originals and " . ($trips * COPIES) . " copies in $trips trips";
	})(),
	'scan' => (static function () use ($user, $argv): string {
		[$fixture, $count] = [$argv[3], (int)$argv[4]];
		$home = Server::get(UserFolderResolver::class)->userFolder($user);
		$folders = [];
		foreach (glob(sprintf('/var/www/html/data/%s/files/%s/*/*/{Selektion,Auswahl/Selektion}', $user->getUID(), $fixture), GLOB_BRACE) ?: [] as $path) {
			$relative = substr($path, strlen('/var/www/html/data/' . $user->getUID() . '/files'));
			$folders[$relative] = $home->get(ltrim($relative, '/'))->getId();
		}
		ksort($folders);
		if (($argv[5] ?? '') === 'fresh') {
			Server::get(ScanStore::class)->forgetUser($user->getUID());
		}
		$reader = new CountingReader(Server::get(NodePhotoReader::class));
		$service = new ScanService(Server::get(ScanStore::class), Server::get(ScanListing::class), $reader, Server::get(ITimeFactory::class), Server::get(ISecureRandom::class), Server::get(VisualHashStore::class));
		$at = hrtime(true);
		$status = $service->start($user, array_slice(array_values($folders), 0, $count));
		$lines = [sprintf('start: %d copies, %.1f s', $status['copies'], (hrtime(true) - $at) / 1e9)];
		$runs = [];
		do {
			$at = hrtime(true);
			$status = $service->run($user, $status['scanId']);
			$runs[] = (hrtime(true) - $at) / 1e9;
		} while (!$status['done']);
		sort($runs);
		$lines[] = sprintf('%d runs, %.1f s in all, median %.2f s, longest %.2f s', count($runs), array_sum($runs), $runs[intdiv(count($runs), 2)], end($runs));
		$lines[] = 'files read: ' . json_encode($reader->reads) . ', counts: ' . json_encode($status['counts']);
		return implode("\n", $lines);
	})(),
};
printf("%s\n(%.1f s)\n", $result, (hrtime(true) - $started) / 1e9);
