<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Domain;

use OCA\Honeycomb\Domain\ClientErrorScrubber;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class ClientErrorScrubberTest extends TestCase {
	/** @return array<string, array{string, string}> the text an error carries and what reaches the log */
	public static function texts(): array {
		return [
			'plain text stays' => ['Cannot read properties of undefined (reading \'etag\')', 'Cannot read properties of undefined (reading \'etag\')'],
			'empty text' => ['', ''],
			'absolute path of the user' => ['Could not write /Photos/Trip/IMG_0001.jpg.xmp', 'Could not write <path>'],
			'path with a space, unquoted' => ['open /Photos/Summer 2024/IMG_1.jpg failed', 'open <path> <path> failed'],
			'quoted path with spaces' => ['Could not read "Photos/A B/x.jpg": gone', 'Could not read "<path>": gone'],
			'single quoted path' => ["ENOENT: no such file, open '/home/alice/Photos/x.CR3'", "ENOENT: no such file, open '<path>'"],
			'windows path' => ['Cannot open C:\\Users\\alice\\x.jpg now', 'Cannot open <path> now'],
			'url with a query' => ['Failed to fetch https://cloud.example/index.php/apps/honeycomb/api/v1/entries?path=%2FPhotos', 'Failed to fetch <url>'],
			'url with a fragment' => ['at https://cloud.example/apps/honeycomb/#open=similarity', 'at <url>'],
			'relative url with a query' => ['GET /index.php/apps/honeycomb/api/v1/folders?path=/Photos/Trip 404', 'GET <path> 404'],
			'query without a path' => ['entries?path=Photos failed', 'entries<query> failed'],
			'quoted url' => ['load "https://cloud.example/remote.php/dav/files/alice/x.jpg" failed', 'load "<url>" failed'],
			'chrome frame of the app script' => ['    at loadEntries (https://cloud.example/apps/honeycomb/js/honeycomb-main-Ab1_cD2e.mjs?v=0f3a:12:345)', '    at loadEntries (honeycomb/js/honeycomb-main-Ab1_cD2e.mjs:12:345)'],
			'firefox frame of the app script' => ['loadEntries@https://cloud.example/custom_apps/honeycomb/js/hash-worker-9Zx.mjs:3:7', 'loadEntries@honeycomb/js/hash-worker-9Zx.mjs:3:7'],
			'frame of another script' => ['    at x (https://cloud.example/dist/core-main.js?v=1:2:3)', '    at x (<url>)'],
			'app script below a user path keeps only its name' => ['at https://cloud.example/remote.php/dav/files/alice/Private/honeycomb/js/x.mjs:1:2', 'at honeycomb/js/x.mjs:1:2'],
			'blob url of a worker' => ['at blob:https://cloud.example/5d1c-11ef:1:9', 'at blob:<url>'],
			'several on one line' => ['move /A/b.jpg to /C/d.jpg failed at https://x.example/y?z=1', 'move <path> to <path> failed at <url>'],
			'multi-line stack' => ["Error: boom\n    at f (https://c.example/apps/honeycomb/js/honeycomb-main-A.mjs:1:2)\n    at g (/Photos/x)", "Error: boom\n    at f (honeycomb/js/honeycomb-main-A.mjs:1:2)\n    at g (<path>)"],
		];
	}

	// spec: APP-004.14
	#[DataProvider('texts')]
	public function testRemovesEveryUserPathAndQuery(string $text, string $logged): void {
		$this->assertSame($logged, ClientErrorScrubber::scrub($text));
	}

	/** @return array<string, array{string}> the text an error carries, without what reaches the log */
	public static function rawTexts(): array {
		return array_map(static fn (array $row): array => [$row[0]], self::texts());
	}

	// spec: APP-004.14
	#[DataProvider('rawTexts')]
	public function testLeavesNoSlashOutsideTheAppScripts(string $text): void {
		$left = preg_replace('~honeycomb/js/[\w.\-]+\.m?js~', '', ClientErrorScrubber::scrub($text));

		$this->assertDoesNotMatchRegularExpression('~[/\\\\?=]~', (string)$left);
	}
}
