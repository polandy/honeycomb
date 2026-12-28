<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders\Xmp;

use OCA\Honeycomb\Domain\PairingExtensions;
use OCA\Honeycomb\SelectionFolders\Xmp\PictureFiles;
use OCA\Honeycomb\SelectionFolders\Xmp\SidecarSource;
use OCA\Honeycomb\SelectionFolders\Xmp\TagChange;
use OCA\Honeycomb\SelectionFolders\Xmp\TagPlan;
use OCA\Honeycomb\SelectionFolders\Xmp\XmpNames;
use OCA\Honeycomb\SelectionFolders\Xmp\XmpReader;
use OCA\Honeycomb\SelectionFolders\Xmp\XmpRefusedException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * Holds the PHP tag writer against what the TypeScript one wrote (`tests/js/selection-folders/tag-writer.test.ts`).
 * @psalm-type Photo = array{photos: list<string>, sidecars?: array<string, array{fixture: string, mtime: int}>, embedded?: string, added: list<string>, removed: list<string>}
 * @psalm-type Golden = array{change: list<string>, time: string, prefixes: array<string, string>, sidecars: array<string, array<string, array<string, string>>>, pictures: array<string, array<string, string>>}
 */
final class TagWriterParityTest extends TestCase {
	private const string FIXTURES = __DIR__ . '/../../../fixtures/tag-writer/';
	private const string XMP = __DIR__ . '/../../../fixtures/xmp/';
	private const string FOLDER = '/p';
	private const string PATH = '/p/IMG_1.jpg.xmp';

	/** @psalm-suppress ForbiddenCode Reads a fixture, not a user file. */
	private static function read(string $path): string {
		return (string)file_get_contents($path);
	}

	/** @return Golden */
	private static function golden(): array {
		/** @var Golden $golden */
		$golden = json_decode(self::read(self::FIXTURES . 'written.json'), true, 512, JSON_THROW_ON_ERROR);
		return $golden;
	}

	/** @return array<string, Photo> */
	private static function photos(): array {
		/** @var array<string, Photo> $photos */
		$photos = json_decode(self::read(self::FIXTURES . 'pictures.json'), true, 512, JSON_THROW_ON_ERROR);
		return $photos;
	}

	/** @return \Generator<string, array{string}> */
	public static function sidecars(): \Generator {
		foreach (array_keys(self::golden()['sidecars']) as $name) {
			yield $name => [$name];
		}
	}

	/** @return \Generator<string, array{string}> */
	public static function pictures(): \Generator {
		foreach (array_keys(self::photos()) as $name) {
			yield $name => [$name];
		}
	}

	/**
	 * What the writer makes of the first photo of the folder.
	 * @param list<string> $photos
	 * @param array<string, array{bytes: string, mtime: int}> $sidecars by name
	 * @return array<string, string> the text of each sidecar written, and the reason of a refused one, by path
	 */
	private static function written(array $photos, array $sidecars, ?string $embedded, TagChange $change): array {
		$golden = self::golden();
		$paths = [];
		foreach ([...$photos, ...array_keys($sidecars)] as $index => $name) {
			$paths[$index + 1] = self::FOLDER . "/$name";
		}
		$files = PictureFiles::of($paths, 1, PairingExtensions::defaults());
		$sources = [];
		foreach ($files->sidecars as $fileId => $path) {
			['bytes' => $bytes, 'mtime' => $mtime] = $sidecars[basename($path)];
			$sources[] = new SidecarSource($path, $fileId, "etag-$fileId", strlen($bytes), $mtime, $bytes);
		}
		$time = (new \DateTimeImmutable($golden['time']))->setTimezone(new \DateTimeZone('+01:00'));
		try {
			$plan = TagPlan::of($files, $sources, $embedded, 7);
			$saves = $plan->saves($change, $time);
		} catch (XmpRefusedException $refused) {
			return [$refused->path ?? '' => "refused: {$refused->reason}"];
		}
		return array_column(array_map(static fn (array $save): array => ['path' => $save['path'], 'bytes' => $save['bytes']], $saves), 'bytes', 'path');
	}

	/** @return array<string, string> */
	private static function onSidecar(string $bytes, TagChange $change): array {
		return self::written(['IMG_1.jpg'], ['IMG_1.jpg.xmp' => ['bytes' => $bytes, 'mtime' => 5]], null, $change);
	}

	/** spec: SELFOLDERS-004.15 */
	#[DataProvider('sidecars')]
	public function testAnExistingSidecarBecomesWhatTheTypeScriptWriterMakesOfIt(string $name): void {
		$golden = self::golden();
		$expected = $golden['sidecars'][$name];
		$added = new TagChange($golden['change'], []);
		$removed = new TagChange([], $golden['change']);
		$bytes = self::read(self::XMP . $name);

		$this->assertSame($expected['add'], self::onSidecar($bytes, $added));
		$this->assertSame($expected['removeMissing'], self::onSidecar($bytes, $removed));
		$tagged = $expected['add'][self::PATH];
		if (!str_starts_with($tagged, 'refused: ')) {
			$this->assertSame([], self::onSidecar($tagged, $added));
			$this->assertSame($expected['remove'], self::onSidecar($tagged, $removed));
		}
	}

	/** spec: SELFOLDERS-004.15 */
	#[DataProvider('pictures')]
	public function testAPicturesSidecarsBecomeWhatTheTypeScriptWriterMakesOfThem(string $name): void {
		$photo = self::photos()[$name];
		$sidecars = array_map(static fn (array $sidecar): array => ['bytes' => self::read(self::XMP . $sidecar['fixture']), 'mtime' => $sidecar['mtime']], $photo['sidecars'] ?? []);
		$embedded = isset($photo['embedded']) ? self::read(self::XMP . $photo['embedded']) : null;

		$this->assertSame(self::golden()['pictures'][$name], self::written($photo['photos'], $sidecars, $embedded, new TagChange($photo['added'], $photo['removed'])));
	}

	/** spec: SELFOLDERS-004.15 */
	public function testEveryFixtureIsInTheGoldenFile(): void {
		$names = [];
		/** @var mixed $file */
		foreach (new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator(self::XMP, \FilesystemIterator::SKIP_DOTS)) as $file) {
			if ($file instanceof \SplFileInfo && $file->getExtension() === 'xmp') {
				$names[] = substr($file->getPathname(), strlen(self::XMP));
			}
		}
		$this->assertGreaterThan(20, count($names));
		$this->assertSame([], array_values(array_diff($names, array_keys(self::golden()['sidecars']))));
	}

	/** spec: SELFOLDERS-004.15 */
	public function testBothWritersKnowTheSamePrefixes(): void {
		$this->assertSame(self::golden()['prefixes'], XmpNames::PREFIXES);
	}

	/** spec: SELFOLDERS-004.16 */
	public function testAnExternalEntityIsNeverRead(): void {
		$this->expectExceptionObject(new XmpRefusedException('doctype'));

		XmpReader::read(self::read(self::FIXTURES . 'sidecars/refused-external-entity.xmp'));
	}
}
