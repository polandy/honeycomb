<?php

declare(strict_types=1);

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Honeycomb\Tests\Conventions;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** `lib/` and `templates/` name no private server class; psalm cannot tell, its stubs declare some for the tests (docs/dev/03-coding-standards.md §3.2). */
final class ServerClassUseTest extends TestCase {
	/** The uses that are needed, by file. */
	private const ALLOWED = [
		// Nextcloud's control flow, rethrown by name.
		'lib/Controller/ApiResponse.php' => ['OC\\AppFramework\\Middleware\\Security\\Exceptions\\SecurityException'],
		// A comment on why psalm is silenced for OCP\Image.
		'lib/Preview/OcpJpegDecoder.php' => ['OC\\Image'],
		// The trash bin's storage wrapper, asked for by name.
		'lib/SelectionFolders/NodeFolderTrasher.php' => ['OCA\\Files_Trashbin\\Storage'],
		// Object storage, asked for by name.
		'lib/Service/Files/StorageFreshness.php' => ['OC\\Files\\ObjectStore\\ObjectStoreStorage'],
		// The adapter of the trash bin's internal API (ADR 0091).
		'lib/Service/Trash/FilesTrashbinItems.php' => ['OCA\\Files_Trashbin\\Trash\\ITrashItem', 'OCA\\Files_Trashbin\\Trash\\ITrashManager'],
		'lib/Service/Trash/TrashBinGuard.php' => ['OCA\\Files_Trashbin\\Storage'],
	];

	/** `OC\…`, `OC::`, the legacy `OC_…` classes and the files_trashbin app, with single or escaped backslashes. */
	private const REFERENCE = '/(?<!\w)(?:OC(?:_\w+|(?=::)|(?:\\\\+\w+)+|(?=\\\\+\{))|OCA\\\\+(?:\{[^}]*?)?Files_Trashbin(?:\\\\+\w+)*)/i';

	public function testOnlyTheNamedFilesUseTheirServerClasses(): void {
		$uses = [];
		foreach ($this->sources() as $file => $code) {
			$found = $this->references($code);
			if ($found !== []) {
				$uses[$file] = $found;
			}
		}

		$this->assertSame(self::ALLOWED, $uses);
	}

	/** @return array<string, array{string, list<string>}> */
	public static function sourcesAndReferences(): array {
		return [
			'an import of a stubbed class' => ['use OC\\Files\\Storage\\Wrapper\\Wrapper;', ['OC\\Files\\Storage\\Wrapper\\Wrapper']],
			'a fully qualified stubbed class' => ['new \\OC\\Files\\Cache\\Wrapper\\CacheWrapper(null);', ['OC\\Files\\Cache\\Wrapper\\CacheWrapper']],
			'a class name in a string' => ["'OC\\\\Files\\\\View'", ['OC\\Files\\View']],
			'a type in a doc comment' => ['/** @var \\OC\\Server $server */', ['OC\\Server']],
			'the static server' => ['\\OC::$server->get($id);', ['OC']],
			'a legacy class' => ['\\OC_Util::setupFS();', ['OC_Util']],
			'a grouped import' => ['use OC\\{Server, Image};', ['OC']],
			'the trash bin app' => ['use OCA\\Files_Trashbin\\Trashbin;', ['OCA\\Files_Trashbin\\Trashbin']],
			'a grouped import of the trash bin app' => ['use OCA\\{Files_Trashbin\\Trashbin};', ['OCA\\{Files_Trashbin\\Trashbin']],
			'the public API and this app' => ['use OCP\\Files\\File; use OCA\\Honeycomb\\Domain\\Flag; OCP\\Util::addScript(); $a = OC.Files;', []],
		];
	}

	/** @param list<string> $expected */
	#[DataProvider('sourcesAndReferences')]
	public function testFindsThePrivateServerClasses(string $code, array $expected): void {
		$this->assertSame($expected, $this->references($code));
	}

	/** @return list<string> the private server classes `$code` names, sorted, without a leading backslash */
	private function references(string $code): array {
		preg_match_all(self::REFERENCE, $code, $matches);
		$names = array_values(array_unique(array_map(static fn (string $name): string => (string)preg_replace('/\\\\+/', '\\', $name), $matches[0])));
		sort($names);
		return $names;
	}

	/** @return array<string, string> the source of each PHP file under lib/ and templates/ by its relative path */
	private function sources(): array {
		$root = dirname(__DIR__, 3);
		$sources = [];
		foreach (['lib', 'templates'] as $directory) {
			/** @var iterable<\SplFileInfo> $files */
			$files = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator("$root/$directory", \FilesystemIterator::SKIP_DOTS));
			foreach ($files as $file) {
				if ($file->getExtension() === 'php') {
					$sources[substr($file->getPathname(), strlen("$root/"))] = (string)$file->openFile()->fread(max(1, (int)$file->getSize()));
				}
			}
		}
		ksort($sources);
		return $sources;
	}
}
