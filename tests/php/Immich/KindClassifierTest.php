<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Immich;

use OCA\Honeycomb\Immich\AssetFacets;
use OCA\Honeycomb\Immich\AssetKind;
use OCA\Honeycomb\Immich\ClassifiedAsset;
use OCA\Honeycomb\Immich\ImmichError;
use OCA\Honeycomb\Immich\KindClassifier;
use OCA\Honeycomb\Immich\KindRule;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** The classifier table over file names, camera data and Immich's own kinds (IMMICH-006). */
final class KindClassifierTest extends TestCase {
	use AssertsImmichFailure;

	private const array PIXEL = ['make' => 'Google', 'model' => 'Pixel 9 Pro'];

	/** @return array<string, array{string, array<string, ?string>, ?string}> the name, the camera data and the matched rule */
	public static function names(): array {
		return [
			'an Android screenshot' => ['Screenshot_20260101-101010.png', [], 'screenshot-name'],
			'a macOS screenshot' => ['Screen Shot 2026-01-01 at 10.10.10.png', [], 'screenshot-name'],
			'a German screenshot' => ['Bildschirmfoto 2026-01-01.png', [], 'screenshot-name'],
			'a screenshot named in lower case with camera data' => ['screenshot.jpg', self::PIXEL, 'screenshot-name'],
			'a word inside the name' => ['My Screenshot.jpg', [], null],
			'a PNG without camera data' => ['image.PNG', [], 'png-without-camera'],
			'a PNG with empty camera data' => ['image.png', ['make' => '', 'model' => null], 'png-without-camera'],
			'a PNG with a camera model' => ['scan.png', ['model' => 'ScanSnap'], null],
			'a PNG with a camera make only' => ['scan.png', ['make' => 'Fujitsu', 'model' => null], null],
			'a WhatsApp image' => ['IMG-20260101-WA0001.jpg', [], 'whatsapp-name'],
			'a WhatsApp name with camera data' => ['IMG-20260101-WA0002.jpg', self::PIXEL, null],
			'a camera name like a WhatsApp one' => ['IMG-20260101-0001.jpg', [], null],
			'a Signal image' => ['signal-2026-01-01-101010.jpeg', [], 'signal-name'],
			'a Signal PNG, a screenshot first' => ['signal-2026-01-01.png', [], 'png-without-camera'],
			'a Facebook image' => ['FB_IMG_1.jpg', [], 'facebook-name'],
			'a Telegram image' => ['photo_5@01-01-2026_10-10-10.jpg', [], 'telegram-name'],
			'a photo without the Telegram date' => ['photo_5.jpg', [], null],
			'a Messenger image' => ['received_1234567890.jpeg', [], 'messenger-name'],
			'a photo' => ['IMG_0001.jpg', self::PIXEL, null],
			'a photo without camera data' => ['IMG_0001.jpg', [], null],
			'an empty name' => ['', [], null],
		];
	}

	// spec: IMMICH-006.2, IMMICH-006.3
	/** @param array<string, ?string> $exif */
	#[DataProvider('names')]
	public function testTheTableNamesTheMatchedRule(string $name, array $exif, ?string $rule): void {
		$this->assertSame($rule, (new KindClassifier())->ruleFor(self::asset($name, $exif))?->name);
	}

	public function testEachRuleGivesItsKind(): void {
		$kinds = [];
		foreach (KindClassifier::table() as $rule) {
			$kinds[$rule->name] = $rule->kind;
		}

		$this->assertSame([
			'screenshot-name' => AssetKind::Screenshot,
			'png-without-camera' => AssetKind::Screenshot,
			'whatsapp-name' => AssetKind::Messenger,
			'signal-name' => AssetKind::Messenger,
			'facebook-name' => AssetKind::Messenger,
			'telegram-name' => AssetKind::Messenger,
			'messenger-name' => AssetKind::Messenger,
		], $kinds);
	}

	public function testAVideoOrALivePhotoIsNeverClassified(): void {
		$classifier = new KindClassifier();

		$this->assertNull($classifier->ruleFor(self::asset('Screenshot_1.mp4', [], ['type' => 'VIDEO'])));
		$this->assertNull($classifier->ruleFor(self::asset('IMG-20260101-WA0003.jpg', [], ['livePhotoVideoId' => 'motion'])));
	}

	// spec: IMMICH-006.12
	public function testOneMoreRowClassifiesItsNamesAndChangesNoEarlierResult(): void {
		$before = new KindClassifier();
		$after = new KindClassifier([...KindClassifier::table(), new KindRule('threema-name', AssetKind::Messenger, '/^threema-/i', true)]);

		$this->assertNull($before->ruleFor(self::asset('threema-20260101.jpg')));
		$this->assertSame('threema-name', $after->ruleFor(self::asset('threema-20260101.jpg'))?->name);
		foreach (self::names() as [$name, $exif, $rule]) {
			$this->assertSame($rule, $after->ruleFor(self::asset($name, $exif))?->name, $name);
		}
	}

	public function testTextsAreCutToTheirColumns(): void {
		$asset = ClassifiedAsset::of(self::asset('IMG_0001.jpg', ['model' => str_repeat('ü', 200)], ['updatedAt' => str_repeat('9', 40)]), null);

		$this->assertSame([str_repeat('ü', 128), str_repeat('9', 32)], [$asset->cameraModel, $asset->updatedAt]);
	}

	/** @return array<string, array{mixed}> */
	public static function unknownShapes(): array {
		$asset = self::item('IMG_0001.jpg');
		return [
			'no object' => ['asset'],
			'no id' => [['id' => null] + $asset],
			'no name' => [['originalFileName' => null] + $asset],
			'no change time' => [['updatedAt' => 7] + $asset],
			'a capture time of another shape' => [['fileCreatedAt' => 'yesterday'] + $asset],
			'a type honeycomb does not know' => [['type' => 'AUDIO'] + $asset],
			'a camera model that is no text' => [['exifInfo' => ['model' => 7]] + $asset],
		];
	}

	#[DataProvider('unknownShapes')]
	public function testAnAssetOfAnotherShapeIsTheVersionState(mixed $item): void {
		$this->assertFailsWith(ImmichError::Version, static fn (): AssetFacets => AssetFacets::of($item));
	}

	/**
	 * @param array<string, ?string> $exif
	 * @param array<string, mixed> $override
	 */
	private static function asset(string $name, array $exif = [], array $override = []): AssetFacets {
		return AssetFacets::of([...self::item($name), 'exifInfo' => $exif, ...$override]);
	}

	/** @return array<string, mixed> */
	private static function item(string $name): array {
		return ['id' => 'a', 'originalFileName' => $name, 'fileCreatedAt' => '2026-01-01T10:10:10.000Z', 'updatedAt' => '2026-01-01T10:10:11.000Z', 'type' => 'IMAGE', 'livePhotoVideoId' => null];
	}
}
