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

	/** @return array<string, array{array<string, mixed>}> */
	public static function cases(): array {
		$vectors = json_decode(file_get_contents(self::VECTORS) ?: '', true, flags: JSON_THROW_ON_ERROR);
		$cases = [];
		foreach ($vectors['cases'] as $case) {
			$cases[$case['name']] = [$case + ['settings' => []]];
		}
		return $cases;
	}

	/** @param array{files: list<string>, pictures: list<array{raw: ?string, rendered: ?string}>, settings: array<string, mixed>} $case */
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
		$defaults = json_decode(file_get_contents(self::VECTORS) ?: '', true, flags: JSON_THROW_ON_ERROR)['defaults'];
		$shared = json_decode(file_get_contents(__DIR__ . '/../../../lib/Domain/pairing-extensions.json') ?: '', true, flags: JSON_THROW_ON_ERROR);

		$this->assertSame($defaults['rawExtensions'], $shared['raw']);
		$this->assertSame($defaults['renderedExtensions'], $shared['rendered']);
		$this->assertSame('raw', PairingExtensions::defaults()->roleOf('NEF'));
		$this->assertSame('rendered', PairingExtensions::defaults()->roleOf('hif'));
	}
}
