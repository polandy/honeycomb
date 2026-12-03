<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Domain;

use OCA\Honeycomb\Domain\PairingExtensions;
use OCA\Honeycomb\Domain\PictureTally;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** The shared pairing vectors, which `tests/js/logic/pairing.test.ts` runs through the TypeScript pairing. */
final class PairingVectorsTest extends TestCase {
	private const string VECTORS = __DIR__ . '/../../fixtures/pairing/vectors.json';

	private const string SHARED = __DIR__ . '/../../../lib/Domain/pairing-extensions.json';

	/** @return array<string, mixed> the decoded JSON file */
	private static function json(string $file): array {
		/** @psalm-suppress ForbiddenCode Reads a test fixture, not a user file. */
		$json = (string)file_get_contents($file);
		/** @var array<string, mixed> $decoded */
		$decoded = json_decode($json, true, 512, JSON_THROW_ON_ERROR);
		return $decoded;
	}

	/**
	 * @return array<string, array{array{name: string, files: list<string>, pictures: list<array{raw: ?string, rendered: ?string}>, settings: array<string, mixed>}}>
	 * @psalm-suppress PossiblyUnusedMethod PHPUnit calls the data provider.
	 */
	public static function cases(): array {
		/** @var array{cases: list<array{name: string, files: list<string>, pictures: list<array{raw: ?string, rendered: ?string}>, settings?: array<string, mixed>}>} $vectors */
		$vectors = self::json(self::VECTORS);
		$cases = [];
		foreach ($vectors['cases'] as $case) {
			$cases[$case['name']] = [$case + ['settings' => []]];
		}
		return $cases;
	}

	/** @param array{name: string, files: list<string>, pictures: list<array{raw: ?string, rendered: ?string}>, settings: array<string, mixed>} $case */
	#[DataProvider('cases')]
	// spec: LISTING-002.1
	public function testCountsAndGroupsAsTheVectorSays(array $case): void {
		$extensions = PairingExtensions::fromRequest($case['settings']['rawExtensions'] ?? null, $case['settings']['renderedExtensions'] ?? null);
		$byFolder = [];
		foreach ($case['files'] as $path) {
			$byFolder[dirname($path)][] = $path;
		}
		$pictures = [];
		foreach ($byFolder as $paths) {
			$names = array_map(basename(...), $paths);
			foreach (PictureTally::pictures($names, $extensions) as $members) {
				$pictures[] = array_map(static fn (int $index): string => $paths[$index], $members);
			}
		}
		$expected = array_map(
			static fn (array $picture): array => array_values(array_filter([$picture['rendered'], $picture['raw']])),
			$case['pictures'],
		);
		if (($case['settings']['folderMode']['kind'] ?? 'same-folder') === 'separate-subfolders') {
			// The server counts per folder and does not know the folder mode (ADR 0006), so subfolders count apart.
			$this->assertGreaterThanOrEqual(count($expected), count($pictures));
			return;
		}
		$this->assertEqualsCanonicalizing($expected, $pictures);
	}

	// spec: LISTING-002.8
	public function testTheDefaultListsAreTheVectorsDefaults(): void {
		/** @var array{defaults: array{rawExtensions: list<string>, renderedExtensions: list<string>}} $vectors */
		$vectors = self::json(self::VECTORS);
		$defaults = $vectors['defaults'];
		/** @var array{raw: list<string>, rendered: list<string>} $shared */
		$shared = self::json(self::SHARED);

		$this->assertSame($defaults['rawExtensions'], $shared['raw']);
		$this->assertSame($defaults['renderedExtensions'], $shared['rendered']);
		$this->assertSame('raw', PairingExtensions::defaults()->roleOf('NEF'));
		$this->assertSame('rendered', PairingExtensions::defaults()->roleOf('hif'));
	}
}
