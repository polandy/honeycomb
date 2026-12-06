<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Sidecar;

use OCA\Honeycomb\Tests\Service\FakeSidecarFolder;
use OCP\Files\NotPermittedException;
use PHPUnit\Framework\TestCase;

/** One audit line per sidecar written, for a success and a failure of the write. */
final class SidecarWriterAuditTest extends TestCase {
	use FakeSidecarFolder;

	public function testACreatedAndAReplacedSidecarEachLogOneLineWithoutAPath(): void {
		$this->writer()->save($this->user(), [$this->created('fresh'), $this->existing('new')]);

		$this->assertSame([
			['action' => 'sidecar-create', 'user' => 'alice', 'fileId' => self::NEW_ID, 'result' => 'saved'],
			['action' => 'sidecar-replace', 'user' => 'alice', 'fileId' => 9, 'result' => 'saved'],
		], $this->recorder()->lines());
	}

	public function testAFailedReplaceLogsItsResult(): void {
		$this->failures['putContent'] = new NotPermittedException('read-only');

		$this->writer()->save($this->user(), [$this->existing('new')]);

		$this->assertSame([['action' => 'sidecar-replace', 'user' => 'alice', 'fileId' => 9, 'result' => 'notPermitted']], $this->recorder()->lines());
	}

	public function testAFailedCreateLogsFileIdZeroForTheFileThatDoesNotExistYet(): void {
		$this->failures['newFile'] = new NotPermittedException('read-only');

		$this->writer()->save($this->user(), [$this->created('fresh')]);

		$this->assertSame([['action' => 'sidecar-create', 'user' => 'alice', 'fileId' => 0, 'result' => 'notPermitted']], $this->recorder()->lines());
	}

	public function testASidecarThatIsNotWrittenLogsNothing(): void {
		$this->writer()->save($this->user(), [$this->created('lost', '/Photos/IMG_0009.JPG.xmp')]);

		$this->assertSame([], $this->recorder()->lines());
	}

	public function testNoLineWhenTheAuditIsOff(): void {
		$this->auditLog = 'no';

		$results = $this->writer()->save($this->user(), [$this->existing('new')]);

		$this->assertSame([], $this->recorder()->lines());
		$this->assertSame('saved', $results[0]['result']->value);
	}

	public function testALoggerThatThrowsLeavesTheSaveAsItIs(): void {
		$this->recorder()->failure = new \RuntimeException('log full');

		$results = $this->writer()->save($this->user(), [$this->existing('new')]);

		$this->assertSame('saved', $results[0]['result']->value);
		$this->assertSame(self::packet('new'), $this->disk['IMG_0001.NEF.xmp']);
	}
}
