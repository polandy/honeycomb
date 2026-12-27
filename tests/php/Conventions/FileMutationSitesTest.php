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
		'lib/SelectionFolders/NodeFolderTrasher.php' => ['delete'],
		'lib/Service/Copy/CopyUndo.php' => ['delete'],
		'lib/Service/Copy/PhotoCopier.php' => ['copy', 'delete', 'newFile', 'putContent'],
		// Creates an empty file, writes into that one only and removes only it after a failed write.
		'lib/Service/Export/ExportService.php' => ['delete', 'newFile', 'putContent'],
		'lib/Service/Folder/FolderCreator.php' => ['newFolder'],
		'lib/Service/Folder/FolderTrash.php' => ['delete'],
		'lib/Service/ImmichCopy/PartFiles.php' => ['delete', 'move', 'newFile', 'putContent'],
		'lib/Service/Move/CreatedFolders.php' => ['delete', 'newFolder'],
		'lib/Service/Move/MoveService.php' => ['delete', 'move'],
		'lib/Service/Move/StrandedMoves.php' => ['move'],
		'lib/Service/Sidecar/SidecarWriter.php' => ['newFile', 'putContent'],
		'lib/Service/Trash/OrphanedSidecarTrash.php' => ['delete'],
		'lib/Service/Trash/TrashService.php' => ['delete'],
	];

	/** Reviewed files that mutate folders, not files: no file id to audit, no action in `AuditAction`. */
	private const NOT_AUDITED = [
		'lib/Service/Folder/FolderCreator.php' => 'creates a folder',
		'lib/Service/Folder/FolderTrash.php' => 'moves one folder to the trash bin in one call; a folder has no file id to audit (ADR 0118)',
		'lib/Service/Move/CreatedFolders.php' => 'creates and removes the folders of a move',
		'lib/SelectionFolders/NodeFolderTrasher.php' => 'moves one empty folder to the trash bin; a folder has no file id to audit',
	];

	private const SPACED_DELETE = '/->\s*spacing\s*->\s*trash\s*\(/';

	private const AUDIT_CALL = '/->\s*audit\s*->\s*record\s*\(/';

	/** Files and folders (trailing slash) whose same-named calls are not on files. */
	private const NOT_FILES = [
		'lib/Db/' => 'query builders and mappers, rows not files',
		'lib/SelectionFolders/SelectionFoldersMapper.php' => 'the selection-folders tables, rows not files (ADR 0104)',
		'lib/SelectionFolders/ServerRunMapper.php' => 'the selection-folders runs, rows not files (ADR 0133)',
		'lib/Immich/ImmichClient.php' => 'HTTP client delete to the Immich API',
		'lib/Controller/MoveController.php' => 'calls MoveService, the reviewed site',
		'lib/Service/Trash/AppDataUserJobs.php' => 'the server jobs\' state in the app data, no user file (ADR 0099, ADR 0108)',
		'lib/Service/Trash/OrphanedSidecarJob.php' => 'forgets a job through its store, no user file',
		'lib/Service/Trash/RejectsTrashJob.php' => 'forgets a run through its store, no user file',
	];

	private const MUTATING_METHOD = '/->\s*(delete|move|putContent|newFile|newFolder|copy|touch|unlink|rename|mkdir|rmdir|file_put_contents)\s*\(/';

	private const COMMENT = '#/\*.*?\*/|^\s*//[^\n]*#sm';

	private const WRITING_FOPEN = '/->\s*(fopen)\s*\((?!\s*[\'"]rb?[\'"])/';

	private const WRITING_FUNCTION = '/(?<![\w>:$])(?:unlink|rename|rmdir|copy|file_put_contents|fwrite|fputs|ftruncate|symlink|link|chmod|chown|chgrp|touch|mkdir|exec|shell_exec|proc_open|system|passthru)\s*\(|(?<![\w>:$])fopen\s*\((?![^)]*,\s*[\'"]rb?[\'"]\s*\))/';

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

	public function testEveryReviewedFileSiteRecordsAnAuditLine(): void {
		$sources = $this->sources();
		$unaudited = [];
		foreach (array_keys(self::ALLOWED) as $file) {
			if (!isset(self::NOT_AUDITED[$file]) && !$this->audits($sources[$file])) {
				$unaudited[] = $file;
			}
		}

		$this->assertSame([], $unaudited, 'These file-mutating sites record no audit line (FileAudit)');
	}

	// spec: DELETE-001.22
	public function testEveryReviewedDeleteKeepsTrashedNamesApart(): void {
		$sources = $this->sources();
		$unspaced = [];
		foreach (self::ALLOWED as $file => $methods) {
			if (in_array('delete', $methods, true) && !$this->spaces($sources[$file])) {
				$unspaced[] = $file;
			}
		}

		$this->assertSame([], $unspaced, 'These sites delete without TrashNameSpacing (ADR 0037)');
	}

	public function testASpacedDeleteIsFoundAndAMentionOfItIsNot(): void {
		$this->assertTrue($this->spaces("\$this->spacing\n\t->trash('alice', \$node, \$delete);"));
		$this->assertFalse($this->spaces('// $this->spacing->trash(...) later'));
		$this->assertFalse($this->spaces('$this->trash->trash($user, $pictures);'));
	}

	public function testEveryUnauditedFileIsAReviewedSite(): void {
		$this->assertSame([], array_diff(array_keys(self::NOT_AUDITED), array_keys(self::ALLOWED)));
	}

	public function testAnAuditCallIsFoundAndAMentionOfItIsNot(): void {
		$this->assertTrue($this->audits('$this->audit->record(AuditAction::Trash, $u, 1, "trashed");'));
		$this->assertTrue($this->audits("\$this\n\t->audit\n\t->record(AuditAction::Trash, \$u, 1, 'x');"));
		$this->assertFalse($this->audits('// $this->audit->record(...) later'));
		$this->assertFalse($this->audits('private FileAudit $audit;'));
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
			'a storage unlink' => ['$storage->unlink($path);', ['unlink']],
			'a storage rename' => ['$storage->rename($a, $b);', ['rename']],
			'a storage mkdir' => ['$storage->mkdir($path);', ['mkdir']],
			'a storage rmdir' => ['$storage->rmdir($path);', ['rmdir']],
			'a storage file_put_contents' => ['$storage->file_put_contents($p, $d);', ['file_put_contents']],
			'a storage call on the next line' => ["\$storage\n\t->unlink(\$p);", ['unlink']],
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
			'a storage read' => ['$storage->file_get_contents($p);'],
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
			'fputs' => ['fputs($h, $d);'],
			'ftruncate' => ['ftruncate($h, 0);'],
			'symlink' => ['symlink($target, $link);'],
			'link' => ['link($target, $link);'],
			'chmod' => ['chmod($p, 0644);'],
			'chown' => ['chown($p, $user);'],
			'chgrp' => ['chgrp($p, $group);'],
			'a plain fopen for writing' => ["fopen(\$p, 'w');"],
			'a plain fopen for appending' => ["fopen(\$p, 'a+');"],
			'a plain fopen read and write' => ["fopen(\$p, 'r+');"],
			'a plain fopen without a mode' => ['fopen($p, $mode);'],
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

	/** @return array<string, array{string}> */
	public static function readingFunctionSnippets(): array {
		return [
			'a plain read fopen' => ["fopen(\$p, 'r');"],
			'a plain binary read fopen' => ['fopen($p, "rb");'],
			'a method named fopen' => ["\$file->fopen('r');"],
			'a method named symlink' => ['$this->symlink($a); $x->chmod($y);'],
			'a name ending in link' => ['$a = hyperlink($b); $c = unlinkAll($d);'],
		];
	}

	#[DataProvider('readingFunctionSnippets')]
	public function testAReadingFunctionIsAccepted(string $code): void {
		$this->assertSame([], $this->writingFunctions($code));
	}

	private function spaces(string $code): bool {
		return preg_match(self::SPACED_DELETE, $this->withoutComments($code)) === 1;
	}

	private function audits(string $code): bool {
		return preg_match(self::AUDIT_CALL, $this->withoutComments($code)) === 1;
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
		return (string)preg_replace(self::COMMENT, ' ', $code);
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
