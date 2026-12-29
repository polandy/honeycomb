<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\SelectionFolders\FolderFiles;
use OCA\Honeycomb\SelectionFolders\NodePhotoSidecars;
use OCA\Honeycomb\SelectionFolders\PhotoNotTaggedException;
use OCA\Honeycomb\SelectionFolders\TagFailure;
use OCA\Honeycomb\SelectionFolders\Xmp\PacketTags;
use OCA\Honeycomb\SelectionFolders\Xmp\TagChange;
use OCA\Honeycomb\SelectionFolders\Xmp\XmpReader;
use OCA\Honeycomb\Service\Files\StorageFreshness;
use OCA\Honeycomb\Service\Files\UnlockedRead;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCA\Honeycomb\Service\Sidecar\SidecarLimits;
use OCA\Honeycomb\Service\Sidecar\SidecarReader;
use OCA\Honeycomb\Service\Xmp\EmbeddedXmpReader;
use OCA\Honeycomb\Service\Xmp\JpegXmp;
use OCA\Honeycomb\Tests\Service\FakeSidecarFolder;
use OCA\Honeycomb\Tests\Service\FakeStorageTimes;
use OCA\Honeycomb\Tests\Service\Settings\FakeRoots;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Config\IUserConfig;
use OCP\Constants;
use OCP\EventDispatcher\IEventDispatcher;
use OCP\Files\NotEnoughSpaceException;
use OCP\Files\NotPermittedException;
use OCP\Lock\LockedException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;

/** The failure paths of a tag write against a fake disk: whatever fails, the sidecar keeps its bytes and the photo its own (SELFOLDERS-004.9, 004.16). */
final class NodePhotoSidecarsTest extends TestCase {
	use FakeSidecarFolder;
	use FakeRoots;

	private const string SIDECAR = 'IMG_0001.NEF.xmp';
	private const string TAG = 'Selektion/trip-a-2010';

	#[\Override]
	protected function setUp(): void {
		$this->disk[self::SIDECAR] = self::tagged('Own/tag');
	}

	/** A digiKam sidecar with the tag. */
	private static function tagged(string $tag): string {
		return '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:digiKam="http://www.digikam.org/ns/1.0/"><digiKam:TagsList><rdf:Seq><rdf:li>' . $tag . '</rdf:li></rdf:Seq></digiKam:TagsList></rdf:Description></rdf:RDF></x:xmpmeta>';
	}

	/** A JPEG that embeds the packet. */
	private static function jpegWith(string $xmp): string {
		$packet = "http://ns.adobe.com/xap/1.0/\x00" . $xmp;
		return "\xFF\xD8\xFF\xE1" . pack('n', strlen($packet) + 2) . $packet . "\xFF\xD9";
	}

	/** Renames the RAW's sidecar to the shared form, which the folder then follows, and embeds a tag in the JPEG. */
	private function shareSidecars(): void {
		unset($this->disk[self::SIDECAR]);
		$this->ids['IMG_0001.xmp'] = 13;
		$this->disk['IMG_0001.xmp'] = self::tagged('Own/tag');
		$this->disk['IMG_0002.JPG'] = self::jpegWith(self::tagged('In/jpeg'));
	}

	/** @param list<string> $roots the library roots of the user */
	private function sidecars(array $roots = []): NodePhotoSidecars {
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturn(1_000);
		$writer = $this->writer();
		$photos = $this->userPhotos();
		return new NodePhotoSidecars($photos, $this->rootsGuard($roots), new SettingsService($this->createStub(IUserConfig::class)), new SidecarReader($photos, new NullLogger(), new StorageFreshness(), new UnlockedRead(new StorageFreshness(), $this->createStub(IEventDispatcher::class)), new FakeStorageTimes(1_700_000_000)), new EmbeddedXmpReader($photos, new JpegXmp(), new NullLogger()), $writer, $time);
	}

	/** Reads the photo and adds the tag as a run does. */
	private function tag(int $fileId = self::RAW_ID, ?NodePhotoSidecars $sidecars = null): void {
		$sidecars ??= $this->sidecars();
		$files = new FolderFiles();
		$sidecars->save($this->user(), $sidecars->open($this->user(), $fileId, $files), new TagChange([self::TAG], []), $files);
	}

	/** Asserts why the photo is left as it was, and that no file of the folder changed. */
	private function assertLeftAlone(TagFailure $expected, int $fileId = self::RAW_ID, ?NodePhotoSidecars $sidecars = null): void {
		$before = $this->disk;
		try {
			$this->tag($fileId, $sidecars);
			$this->fail('the photo was tagged');
		} catch (PhotoNotTaggedException $failure) {
			$this->assertSame($expected, $failure->failure);
		}
		$this->assertSame($before, $this->disk);
	}

	/** @return list<string> */
	private function tagsIn(string $name): array {
		return PacketTags::of([XmpReader::read($this->disk[$name])]);
	}

	// spec: SELFOLDERS-004.2, SELFOLDERS-004.3
	public function testAddsTheTagToTheSidecarAndCreatesAMissingOneAndLeavesThePhotosAlone(): void {
		$this->tag();
		$this->tag(self::JPEG_ID);

		$this->assertSame(['Own/tag', self::TAG], $this->tagsIn(self::SIDECAR));
		$this->assertSame([self::TAG], $this->tagsIn('IMG_0002.JPG.xmp'));
		$this->assertSame(['raw', 'jpeg'], [$this->disk['IMG_0001.NEF'], $this->disk['IMG_0002.JPG']]);
	}

	// spec: SELFOLDERS-004.15
	public function testAJpegsEmbeddedTagsGoIntoItsNewSidecar(): void {
		$jpeg = self::jpegWith(self::tagged('In/jpeg'));
		$this->disk['IMG_0002.JPG'] = $jpeg;

		$this->tag(self::JPEG_ID);

		$this->assertSame(['In/jpeg', self::TAG], $this->tagsIn('IMG_0002.JPG.xmp'));
		$this->assertSame($jpeg, $this->disk['IMG_0002.JPG']);
	}

	// spec: SELFOLDERS-004.9
	public function testASidecarChangedBetweenReadAndWriteIsReadAgainAndKeepsTheOtherTag(): void {
		$sidecars = $this->sidecars();
		$files = new FolderFiles();
		$photo = $sidecars->open($this->user(), self::RAW_ID, $files);
		$this->disk[self::SIDECAR] = self::tagged('Other/program');

		$sidecars->save($this->user(), $photo, new TagChange([self::TAG], []), $files);

		$this->assertSame(['Other/program', self::TAG], $this->tagsIn(self::SIDECAR));
	}

	// spec: SELFOLDERS-004.9
	public function testASidecarCreatedBetweenReadAndWriteIsReadAgainAndKeepsItsTag(): void {
		$sidecars = $this->sidecars();
		$files = new FolderFiles();
		$photo = $sidecars->open($this->user(), self::JPEG_ID, $files);
		$this->ids['IMG_0002.JPG.xmp'] = 12;
		$this->disk['IMG_0002.JPG.xmp'] = self::tagged('Other/program');

		$sidecars->save($this->user(), $photo, new TagChange([self::TAG], []), $files);

		$this->assertSame(['Other/program', self::TAG], $this->tagsIn('IMG_0002.JPG.xmp'));
	}

	// spec: XMP-003.52
	public function testAJpegsEmbeddedTagsGoIntoItsNewSharedSidecar(): void {
		$this->shareSidecars();
		$jpeg = $this->disk['IMG_0002.JPG'];

		$this->tag(self::JPEG_ID);

		$this->assertSame(['In/jpeg', self::TAG], $this->tagsIn('IMG_0002.xmp'));
		$this->assertArrayNotHasKey('IMG_0002.JPG.xmp', $this->disk);
		$this->assertSame($jpeg, $this->disk['IMG_0002.JPG']);
	}

	// spec: XMP-003.52
	public function testNoSharedSidecarIsCreatedWhileTheJpegCannotBeRead(): void {
		$this->shareSidecars();
		$this->failures = ['fopen' => new LockedException('jpeg')];

		$this->assertLeftAlone(TagFailure::ReadOnly, self::JPEG_ID);
	}

	// spec: XMP-003.52
	public function testASharedSidecarCreatedBetweenReadAndWriteKeepsItsTagAndTakesNoEmbeddedOne(): void {
		$this->shareSidecars();
		$sidecars = $this->sidecars();
		$files = new FolderFiles();
		$photo = $sidecars->open($this->user(), self::JPEG_ID, $files);
		$this->ids['IMG_0002.xmp'] = 12;
		$this->disk['IMG_0002.xmp'] = self::tagged('Other/program');

		$sidecars->save($this->user(), $photo, new TagChange([self::TAG], []), $files);

		$this->assertSame(['Other/program', self::TAG], $this->tagsIn('IMG_0002.xmp'));
	}

	// spec: SELFOLDERS-004.9
	public function testASidecarThatChangesAtEveryWriteIsReported(): void {
		$sidecars = $this->sidecars();
		$files = new FolderFiles();
		$photo = $sidecars->open($this->user(), self::RAW_ID, $files);
		$this->disk[self::SIDECAR] = self::tagged('First/change');
		$this->afterRead = function (): void {
			$this->disk[self::SIDECAR] = self::tagged('Second/change');
		};

		try {
			$sidecars->save($this->user(), $photo, new TagChange([self::TAG], []), $files);
			$this->fail('the sidecar was overwritten');
		} catch (PhotoNotTaggedException $failure) {
			$this->assertSame([TagFailure::Changed, '/Photos/IMG_0001.NEF'], [$failure->failure, $failure->path]);
		}
		$this->assertSame(['Second/change'], $this->tagsIn(self::SIDECAR));
	}

	/** @return iterable<string, array{string}> */
	public static function unsafePackets(): iterable {
		yield 'broken XML' => ['<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF>'];
		yield 'no XMP' => ['not a packet'];
		yield 'empty' => [''];
		yield 'an external entity' => ['<!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/hostname">]>' . self::tagged('&e;')];
		yield 'an internal entity' => ['<!DOCTYPE x [<!ENTITY e "Own/tag">]>' . self::tagged('&e;')];
		yield 'over a megabyte' => [self::tagged(str_repeat('a', SidecarLimits::MAX_BYTES))];
	}

	// spec: SELFOLDERS-004.16
	#[DataProvider('unsafePackets')]
	public function testASidecarThatCannotBeReadSafelyIsNotTouched(string $bytes): void {
		$this->disk[self::SIDECAR] = $bytes;

		$this->assertLeftAlone(TagFailure::Unsafe);
	}

	/** @return iterable<string, array{\Throwable, TagFailure}> */
	public static function writeFailures(): iterable {
		yield 'locked' => [new LockedException('sidecar'), TagFailure::ReadOnly];
		yield 'not permitted' => [new NotPermittedException(), TagFailure::ReadOnly];
		yield 'the storage is full' => [new NotEnoughSpaceException(), TagFailure::Unsaved];
	}

	// spec: SELFOLDERS-004.9
	#[DataProvider('writeFailures')]
	public function testAWriteTheStorageRefusesIsReported(\Throwable $refusal, TagFailure $expected): void {
		$this->failures = ['putContent' => $refusal, 'newFile' => $refusal];

		$this->assertLeftAlone($expected);
		$this->assertLeftAlone($expected, self::JPEG_ID);
	}

	// spec: SELFOLDERS-004.9
	public function testAFullStorageIsFoundBeforeTheWrite(): void {
		$this->freeSpace = 0;

		$this->assertLeftAlone(TagFailure::Unsaved, self::JPEG_ID);
		$this->assertSame([], $this->events);
	}

	// spec: SELFOLDERS-004.9
	public function testAReadOnlyPhotoSidecarOrFolderIsReported(): void {
		$this->readOnly = ['IMG_0001.NEF', 'IMG_0002.JPG'];
		$this->assertLeftAlone(TagFailure::ReadOnly);
		$this->assertLeftAlone(TagFailure::ReadOnly, self::JPEG_ID);

		$this->readOnly = [self::SIDECAR];
		$this->assertLeftAlone(TagFailure::ReadOnly);

		$this->readOnly = [];
		$this->folderPermissions = Constants::PERMISSION_READ;
		$this->assertLeftAlone(TagFailure::ReadOnly);
	}

	// spec: SELFOLDERS-004.9, SELFOLDERS-004.13
	public function testAPhotoThatIsGoneOrLiesOutsideTheLibraryRootsIsReported(): void {
		$this->assertLeftAlone(TagFailure::Missing, 77);
		$this->assertLeftAlone(TagFailure::Unlisted, self::RAW_ID, $this->sidecars(['/Elsewhere']));
	}

	// spec: SELFOLDERS-004.13
	public function testAFolderIsListedOnceForAllItsPhotosAlsoAfterASidecarWasCreated(): void {
		$sidecars = $this->sidecars();
		$files = new FolderFiles();
		$sidecars->open($this->user(), self::RAW_ID, $files);
		$listings = $this->listings;
		$sidecars->save($this->user(), $sidecars->open($this->user(), self::JPEG_ID, $files), new TagChange([self::TAG], []), $files);
		$written = $this->listings;

		$this->assertSame([self::TAG], $sidecars->open($this->user(), self::JPEG_ID, $files)->plan->tags());
		$this->assertSame([1, $written], [$listings, $this->listings]);
	}
}
