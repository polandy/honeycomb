<?php

declare(strict_types=1);

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Honeycomb\Tests\Conventions;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** A photo, RAW or sidecar file changes only on the reviewed call sites (docs/dev/conventions.md §4). */
final class FileMutationSitesTest extends TestCase {
	/** Reviewed files that mutate files through OCP\Files, with the methods they call. */
	private const ALLOWED = [
		'lib/Service/Folder/FolderCreator.php' => ['newFolder'],
		'lib/Service/Move/CreatedFolders.php' => ['delete', 'newFolder'],
		'lib/Service/Move/MoveService.php' => ['delete', 'move'],
		'lib/Service/Sidecar/SidecarWriter.php' => ['newFile', 'putContent'],
		'lib/Service/Trash/OrphanedSidecarTrash.php' => ['delete'],
		'lib/Service/Trash/TrashService.php' => ['delete'],
	];

	/** Files and folders (trailing slash) whose same-named calls are not on files. */
	private const NOT_FILES = [
		'lib/Db/' => 'query builders and mappers, rows not files',
		'lib/Immich/ImmichClient.php' => 'HTTP client delete to the Immich API',
		'lib/Controller/MoveController.php' => 'calls MoveService, the reviewed site',
	];

	private const MUTATING_METHOD = '/->\s*(delete|move|putContent|newFile|newFolder|copy|touch)\s*\(/';

	private const WRITING_FOPEN = '/->\s*(fopen)\s*\((?!\s*[\'"]rb?[\'"])/';

	private const WRITING_FUNCTION = '/(?<![\w>:$])(?:unlink|rename|rmdir|copy|file_put_contents|fwrite|touch|mkdir|exec|shell_exec|proc_open|system|passthru)\s*\(/';

	public function testOnlyTheListedFilesMutateFiles(): void {
		$found = [];
		foreach ($this->sources() as $file => $code) {
			if ($this->isNotFiles($file)) {
				continue;
			}
			$methods = $this->mutatingMethods($code);
			if ($methods !== []) {
				$found[$file] = $methods;
			}
		}
		ksort($found);

		$this->assertSame(self::ALLOWED, $found, 'File-mutating calls differ from the reviewed list (docs/dev/conventions.md §4)');
	}

	public function testNoWritingFilesystemFunctionInLib(): void {
		$violations = [];
		foreach ($this->sources() as $file => $code) {
			foreach ($this->writingFunctions($code) as $call) {
				$violations[] = "$file: $call";
			}
		}

		$this->assertSame([], $violations);
	}

	/** @return array<string, array{string, list<string>}> */
	public static function mutatingSnippets(): array {
		return [
			'a delete' => ['$node->delete();', ['delete']],
			'a move' => ['$node->move($target);', ['move']],
			'a delete on the next line' => ["\$file\n\t->delete();", ['delete']],
			'a nullsafe call' => ['$folder?->newFolder($name);', ['newFolder']],
			'a write of content' => ['$file->putContent($bytes);', ['putContent']],
			'a new file' => ['$folder->newFile($name, $bytes);', ['newFile']],
			'a copy' => ['$node->copy($target);', ['copy']],
			'a touch' => ['$node->touch();', ['touch']],
			'a write stream' => ["\$file->fopen('w');", ['fopen']],
			'a stream without a mode' => ['$file->fopen($mode);', ['fopen']],
			'two methods sorted' => ['$a->move($t); $b->delete();', ['delete', 'move']],
		];
	}

	/** @param list<string> $expected */
	#[DataProvider('mutatingSnippets')]
	public function testAnInsertedMutationIsFound(string $code, array $expected): void {
		$this->assertSame($expected, $this->mutatingMethods($code));
	}

	/** @return array<string, array{string}> */
	public static function readingSnippets(): array {
		return [
			'a read stream' => ["\$file->fopen('r');"],
			'a binary read stream' => ["\$file->fopen('rb');"],
			'a read' => ['$file->getContent();'],
			'a method of another name' => ['$this->moves->removeAll();'],
		];
	}

	#[DataProvider('readingSnippets')]
	public function testAReadingCallIsAccepted(string $code): void {
		$this->assertSame([], $this->mutatingMethods($code));
	}

	/** @return array<string, array{string}> */
	public static function writingFunctionSnippets(): array {
		return [
			'unlink' => ['unlink($path);'],
			'rename' => ['rename($a, $b);'],
			'rmdir' => ['rmdir($dir);'],
			'copy' => ['copy($a, $b);'],
			'file_put_contents' => ['file_put_contents($p, $d);'],
			'fwrite' => ['fwrite($h, $d);'],
			'touch' => ['touch($p);'],
			'mkdir' => ['mkdir($p);'],
			'exec' => ['exec($cmd);'],
			'shell_exec' => ['shell_exec($cmd);'],
			'proc_open' => ['proc_open($cmd, $spec, $pipes);'],
			'system' => ['system($cmd);'],
			'passthru' => ['passthru($cmd);'],
			'a leading backslash' => ['\\unlink($path);'],
			'a space before the bracket' => ['unlink ($path);'],
		];
	}

	#[DataProvider('writingFunctionSnippets')]
	public function testAnInsertedWritingFunctionIsFound(string $code): void {
		$this->assertCount(1, $this->writingFunctions($code));
	}

	public function testACommentIsIgnored(): void {
		$code = "// the earlier copy (ADR 1)\n/** unlink(\$p) and \$a->delete() */";

		$this->assertSame([], $this->writingFunctions($code));
		$this->assertSame([], $this->mutatingMethods($code));
	}

	public function testAMethodNamedLikeAFunctionIsAccepted(): void {
		$this->assertSame([], $this->writingFunctions('$this->copy($a); self::touch(); $x->system($y);'));
	}

	/** @return list<string> */
	private function mutatingMethods(string $code): array {
		$code = $this->withoutComments($code);
		preg_match_all(self::MUTATING_METHOD, $code, $calls);
		preg_match_all(self::WRITING_FOPEN, $code, $streams);
		$methods = array_unique([...$calls[1], ...$streams[1]]);
		sort($methods);
		return $methods;
	}

	/** @return list<string> */
	private function writingFunctions(string $code): array {
		$code = $this->withoutComments($code);
		preg_match_all(self::WRITING_FUNCTION, $code, $calls);
		return $calls[0];
	}

	private function withoutComments(string $code): string {
		$kept = '';
		foreach (token_get_all('<?php ' . $code) as $token) {
			$isComment = is_array($token) && in_array($token[0], [T_COMMENT, T_DOC_COMMENT], true);
			$kept .= $isComment ? ' ' : (is_array($token) ? $token[1] : $token);
		}
		return $kept;
	}

	private function isNotFiles(string $file): bool {
		foreach (array_keys(self::NOT_FILES) as $entry) {
			if ($file === $entry || (str_ends_with($entry, '/') && str_starts_with($file, $entry))) {
				return true;
			}
		}
		return false;
	}

	/** @return array<string, string> repo-relative path => code */
	private function sources(): array {
		$root = (string)realpath(__DIR__ . '/../../..');
		$sources = [];
		/** @var iterable<\SplFileInfo> $files */
		$files = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($root . '/lib', \FilesystemIterator::SKIP_DOTS));
		foreach ($files as $file) {
			if ($file->getExtension() === 'php') {
				$sources[substr($file->getPathname(), strlen($root) + 1)] = (string)$file->openFile()->fread(max(1, (int)$file->getSize()));
			}
		}
		$this->assertNotSame([], $sources);
		return $sources;
	}
}
