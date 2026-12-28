<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Export;

use OCA\Honeycomb\Domain\RelativePath;
use OCA\Honeycomb\Service\Export\ExportName;
use OCA\Honeycomb\Service\Export\RawNames;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCA\Honeycomb\Tests\Fixture;
use OCA\Honeycomb\Tests\Service\FakeFiles;
use OCP\Config\IUserConfig;
use OCP\Files\Folder;
use OCP\Files\Node;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class RawNamesTest extends TestCase {
	use FakeFiles;

	private const string SEPARATE = '{"folderMode":{"kind":"separate-subfolders","rawSubfolder":"RAW","renderedSubfolder":"JPG"}}';

	/**
	 * The names around a copy's folder, with alice's settings and the files below a tree.
	 * @param list<string> $files
	 * @param list<string> $unreadable
	 * @return list<string>
	 */
	private function namesAround(string $folder, array $files, string $settings = '{}', array $unreadable = []): array {
		$paths = [...$files, rtrim($folder, '/') . '/other.txt'];
		$top = $this->treeOf(array_map(fn (string $path, int $id): Node => $this->file($id + 1, $path), $paths, array_keys($paths)), '/', $unreadable);
		$nodes = ['/' => $top];
		$walk = function (Folder $parent) use (&$walk, &$nodes): void {
			foreach ($parent->getDirectoryListing() as $node) {
				if ($node instanceof Folder) {
					$nodes[$this->below($node)] = $node;
					$walk($node);
				}
			}
		};
		$walk($top);
		$target = $nodes[$folder];
		$this->assertInstanceOf(Folder::class, $target);
		$config = $this->createStub(IUserConfig::class);
		$config->method('getValueString')->willReturnCallback(static fn (string $userId, string $app, string $key, string $default = ''): string => [$userId, $key] === ['alice', 'settings'] ? $settings : $default);
		return (new RawNames(new SettingsService($config), new UserFolderResolver($this->rootWith($nodes))))->around($this->user(), RelativePath::fromFolderRequest($folder), $target->getDirectoryListing());
	}

	/** @return array<string, array{string, list<string>, string, bool}> */
	public static function vectors(): array {
		/** @var array{cases: list<array{name: string, copy: string, files: list<string>, settings?: array<string, mixed>, pairs: bool}>} $shared */
		$shared = json_decode(Fixture::read(__DIR__ . '/../../../fixtures/pairing/export-names.json'), true, 512, JSON_THROW_ON_ERROR);
		$cases = [];
		foreach ($shared['cases'] as $case) {
			$cases[$case['name']] = [$case['copy'], $case['files'], json_encode((object)($case['settings'] ?? []), JSON_THROW_ON_ERROR), $case['pairs']];
		}
		return $cases;
	}

	/** @param list<string> $files */
	// spec: EDIT-008.18
	#[DataProvider('vectors')]
	public function testACopyPairsAsTheSharedVectorSays(string $copy, array $files, string $settings, bool $pairs): void {
		$this->assertSame($pairs, ExportName::pairs(basename($copy), $this->namesAround(dirname($copy), $files, $settings)));
	}

	// spec: EDIT-008.18
	public function testAFolderNamedLikeARawIsNone(): void {
		$this->assertSame([], $this->namesAround('/P', ['/P/IMG_1.NEF/a.txt']));
	}

	// spec: EDIT-008.18
	public function testAnUnreadableSubfolderIsLeftOutAsItsFilesNeverPair(): void {
		$this->assertSame(['img_2'], $this->namesAround('/P/JPG', ['/P/RAW/IMG_1.NEF', '/P/IMG_2.NEF'], self::SEPARATE, ['/P/RAW']));
	}

	// spec: EDIT-008.18
	public function testAnUnreadableFolderAboveLeavesTheCopysOwnFolder(): void {
		$this->assertSame(['img_2'], $this->namesAround('/P/JPG', ['/P/IMG_1.NEF', '/P/JPG/IMG_2.NEF'], self::SEPARATE, ['/P']));
	}
}
