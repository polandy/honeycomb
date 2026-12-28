<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Settings;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Service\Settings\ViewStateService;
use OCP\Config\IUserConfig;
use OCP\IUser;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class ViewStateServiceTest extends TestCase {
	private const string ALBUM = 'a1b2c3d4-0000-4000-8000-000000000001';

	/** @var array<string, mixed> */
	private array $stored = [];

	private function service(): ViewStateService {
		$config = $this->createStub(IUserConfig::class);
		$config->method('hasKey')->willReturnCallback(
			fn (string $userId, string $app, string $key): bool => isset($this->stored["$userId/$app/$key"]),
		);
		$config->method('getValueBool')->willReturnCallback(
			fn (string $userId, string $app, string $key, bool $default = false): bool => (bool)($this->stored["$userId/$app/$key"] ?? $default),
		);
		$config->method('getValueInt')->willReturnCallback(
			fn (string $userId, string $app, string $key, int $default = 0): int => (int)($this->stored["$userId/$app/$key"] ?? $default),
		);
		$config->method('getValueArray')->willReturnCallback(
			fn (string $userId, string $app, string $key, array $default = []): array => (array)($this->stored["$userId/$app/$key"] ?? $default),
		);
		$config->method('setValueArray')->willReturnCallback(
			function (string $userId, string $app, string $key, array $value): bool {
				$this->stored["$userId/$app/$key"] = $value;
				return true;
			},
		);
		$config->method('getValueString')->willReturnCallback(
			fn (string $userId, string $app, string $key, string $default = ''): string => (string)($this->stored["$userId/$app/$key"] ?? $default),
		);
		$config->method('setValueString')->willReturnCallback(
			function (string $userId, string $app, string $key, string $value): bool {
				$this->stored["$userId/$app/$key"] = $value;
				return true;
			},
		);
		$config->method('setValueInt')->willReturnCallback(
			function (string $userId, string $app, string $key, int $value): bool {
				$this->stored["$userId/$app/$key"] = $value;
				return true;
			},
		);
		$config->method('setValueBool')->willReturnCallback(
			function (string $userId, string $app, string $key, bool $value): bool {
				$this->stored["$userId/$app/$key"] = $value;
				return true;
			},
		);
		$config->method('deleteUserConfig')->willReturnCallback(
			function (string $userId, string $app, string $key): void {
				unset($this->stored["$userId/$app/$key"]);
			},
		);
		return new ViewStateService($config);
	}

	private function user(): IUser {
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn('alice');
		return $user;
	}

	// spec: LOUPE-003.1
	public function testAKeyNeverStoredIsNull(): void {
		$this->assertSame(['info_panel_open' => null, 'gesture_guide_seen' => null, 'series_hint_seen' => null, 'reject_hint_seen' => null, 'xmp_setup_seen' => null, 'year_review_hint_closed' => null, 'immich_filters' => null, 'immich_album_filters' => null, 'browse_position' => null, 'edit_copy_selection' => null, 'info_overlay' => null, 'export_folder' => null, 'whats_new_seen' => null], $this->service()->get($this->user()));
	}

	// spec: LOUPE-003.1
	public function testReadsEachStoredBoolean(): void {
		$this->stored['alice/honeycomb/info_panel_open'] = false;
		$this->stored['alice/honeycomb/gesture_guide_seen'] = true;

		$this->assertSame(['info_panel_open' => false, 'gesture_guide_seen' => true, 'series_hint_seen' => null, 'reject_hint_seen' => null, 'xmp_setup_seen' => null, 'year_review_hint_closed' => null, 'immich_filters' => null, 'immich_album_filters' => null, 'browse_position' => null, 'edit_copy_selection' => null, 'info_overlay' => null, 'export_folder' => null, 'whats_new_seen' => null], $this->service()->get($this->user()));
	}

	// spec: LOUPE-003.2
	public function testStoresOnlyTheKeysGivenAndAnswersTheFullViewState(): void {
		$this->stored['alice/honeycomb/info_panel_open'] = true;

		$answer = $this->service()->save($this->user(), ['gesture_guide_seen' => false]);

		$this->assertSame(['info_panel_open' => true, 'gesture_guide_seen' => false, 'series_hint_seen' => null, 'reject_hint_seen' => null, 'xmp_setup_seen' => null, 'year_review_hint_closed' => null, 'immich_filters' => null, 'immich_album_filters' => null, 'browse_position' => null, 'edit_copy_selection' => null, 'info_overlay' => null, 'export_folder' => null, 'whats_new_seen' => null], $answer);
		$this->assertSame(['alice/honeycomb/info_panel_open' => true, 'alice/honeycomb/gesture_guide_seen' => false], $this->stored);
	}

	// spec: LOUPE-003.2
	public function testStoresEveryKey(): void {
		$answer = $this->service()->save($this->user(), ['info_panel_open' => true, 'gesture_guide_seen' => true, 'series_hint_seen' => true, 'reject_hint_seen' => true, 'xmp_setup_seen' => true, 'year_review_hint_closed' => 2026, 'immich_filters' => ['phone' => ['time' => 'all']], 'immich_album_filters' => ['phone/a1b2c3d4-0000-4000-8000-000000000001' => ['time' => 'all']], 'browse_position' => ['path' => 'Photos/B', 'subfolders' => false, 'fileId' => null], 'edit_copy_selection' => ['exposure' => true, 'crop' => false], 'info_overlay' => 'details', 'export_folder' => '/Photos/Copies', 'whats_new_seen' => '0.22.0']);

		$this->assertEquals(['info_panel_open' => true, 'gesture_guide_seen' => true, 'series_hint_seen' => true, 'reject_hint_seen' => true, 'xmp_setup_seen' => true, 'year_review_hint_closed' => 2026, 'immich_filters' => (object)['phone' => ['time' => 'all']], 'immich_album_filters' => (object)['phone/a1b2c3d4-0000-4000-8000-000000000001' => ['time' => 'all']], 'browse_position' => (object)['path' => '/Photos/B', 'subfolders' => false, 'fileId' => null], 'edit_copy_selection' => (object)['exposure' => true, 'crop' => false], 'info_overlay' => 'details', 'export_folder' => '/Photos/Copies', 'whats_new_seen' => '0.22.0'], $answer);
	}

	// spec: LOUPE-003.1
	public function testReadsTheYearOfTheClosedHint(): void {
		$this->stored['alice/honeycomb/year_review_hint_closed'] = 2025;

		$this->assertSame(2025, $this->service()->get($this->user())['year_review_hint_closed']);
	}

	/** @return array<string, array{mixed}> */
	public static function invalidViewStates(): array {
		return [
			'null' => [null],
			'a string' => ['info_panel_open'],
			'a list' => [[true]],
			'an empty object' => [[]],
			'an unknown key' => [['info_panel_open' => true, 'tileSize' => true]],
			'a string value' => [['info_panel_open' => 'true']],
			'a number value' => [['gesture_guide_seen' => 1]],
			'a null value' => [['gesture_guide_seen' => null]],
			'a boolean year' => [['year_review_hint_closed' => true]],
			'a year as text' => [['year_review_hint_closed' => '2026']],
			'a year before 1970' => [['year_review_hint_closed' => 1969]],
			'a year after 9999' => [['year_review_hint_closed' => 10000]],
			'a seen version of two numbers' => [['whats_new_seen' => '0.22']],
			'a seen version with a suffix' => [['whats_new_seen' => '0.22.0-beta.1']],
			'a seen version with a line break' => [['whats_new_seen' => "0.22.0\n"]],
			'a seen version with a leading zero' => [['whats_new_seen' => '0.022.0']],
			'a seen version of too many digits' => [['whats_new_seen' => '0.1234567.0']],
			'a seen version as a number' => [['whats_new_seen' => 22]],
			'an empty seen version' => [['whats_new_seen' => '']],
			'a cleared seen version' => [['whats_new_seen' => null]],
			'a flag with a year' => [['info_panel_open' => 2026]],
			'Immich filters of a connection id outside the connections file\'s' => [['immich_filters' => ['Phone 1' => ['time' => 'all']]]],
			'Immich filters without a connection' => [['immich_filters' => []]],
			'Immich filters as text' => [['immich_filters' => 'all']],
			'Immich filters of a list' => [['immich_filters' => ['phone' => ['all']]]],
			'Immich filters as text per connection' => [['immich_filters' => ['phone' => 'all']]],
			'Immich filters of a too long connection id' => [['immich_filters' => [str_repeat('a', 65) => ['time' => 'all']]]],
			'Immich filters over 4096 bytes' => [['immich_filters' => ['phone' => ['devices' => [str_repeat('a', 4096)]]]]],
			'album filters without the album' => [['immich_album_filters' => ['phone' => ['time' => 'all']]]],
			'album filters of a malformed album id' => [['immich_album_filters' => ['phone/Iceland' => ['time' => 'all']]]],
			'album filters of a connection id outside the connections file\'s' => [['immich_album_filters' => ['Phone 1/' . self::ALBUM => ['time' => 'all']]]],
			'album filters without an album' => [['immich_album_filters' => []]],
			'album filters of a list' => [['immich_album_filters' => ['phone/' . self::ALBUM => ['all']]]],
			'album filters over 4096 bytes' => [['immich_album_filters' => ['phone/' . self::ALBUM => ['devices' => [str_repeat('a', 4096)]]]]],
			'a Browse position as text' => [['browse_position' => 'Photos/B']],
			'a Browse position without its path' => [['browse_position' => ['subfolders' => false, 'fileId' => null]]],
			'a Browse position of an empty path' => [['browse_position' => ['path' => '', 'subfolders' => false, 'fileId' => null]]],
			'a Browse position of a path over 4096 bytes' => [['browse_position' => ['path' => str_repeat('a', 4097), 'subfolders' => false, 'fileId' => null]]],
			'a Browse position with subfolders as text' => [['browse_position' => ['path' => 'Photos/B', 'subfolders' => 'no', 'fileId' => null]]],
			'a Browse position of a file id as text' => [['browse_position' => ['path' => 'Photos/B', 'subfolders' => false, 'fileId' => '4711']]],
			'a Browse position of a file id below 1' => [['browse_position' => ['path' => 'Photos/B', 'subfolders' => false, 'fileId' => 0]]],
			'a Browse position of false' => [['browse_position' => false]],
			'a Browse position of an empty object' => [['browse_position' => []]],
			'a Browse position with another key' => [['browse_position' => ['path' => 'Photos/B', 'subfolders' => false, 'fileId' => null, 'view' => 'cull']]],
			'an unknown state of the info overlay' => [['info_overlay' => 'curves']],
			'an empty state of the info overlay' => [['info_overlay' => '']],
			'a state of the info overlay in capitals' => [['info_overlay' => 'Details']],
			'the info overlay as a boolean' => [['info_overlay' => true]],
			'the info overlay as null' => [['info_overlay' => null]],
			'an export folder that is no text' => [['export_folder' => 5]],
			'an export folder of false' => [['export_folder' => false]],
			'an export folder as an object' => [['export_folder' => ['path' => '/Photos']]],
			'an empty export folder' => [['export_folder' => '']],
			'an export folder over 4096 bytes' => [['export_folder' => str_repeat('a', 4097)]],
			'a valid key beside an export folder that is no text' => [['info_panel_open' => true, 'export_folder' => 5]],
			'a word for a boolean key' => [['info_panel_open' => 'details']],
			'a valid key beside an unknown state of the info overlay' => [['info_panel_open' => true, 'info_overlay' => 'curves']],
			'a copy selection as text' => [['edit_copy_selection' => 'exposure']],
			'a copy selection of false' => [['edit_copy_selection' => false]],
			'a copy selection as a list' => [['edit_copy_selection' => [true, false]]],
			'a copy selection with a number' => [['edit_copy_selection' => ['exposure' => 1]]],
			'a copy selection with null' => [['edit_copy_selection' => ['exposure' => null]]],
			'a copy selection of an id with a capital first' => [['edit_copy_selection' => ['Exposure' => true]]],
			'a copy selection of an id with a space' => [['edit_copy_selection' => ['white balance' => true]]],
			'a copy selection of an id that ends in a line break' => [['edit_copy_selection' => ["exposure\n" => true]]],
			'a copy selection of an empty id' => [['edit_copy_selection' => ['' => true]]],
			'a copy selection of an id of 41 characters' => [['edit_copy_selection' => [str_repeat('a', 41) => true]]],
			'a copy selection of 61 settings' => [['edit_copy_selection' => self::settings(61)]],
			'a valid key beside a copy selection with text' => [['info_panel_open' => true, 'edit_copy_selection' => ['exposure' => 'yes']]],
		];
	}

	/** @return array<string, bool> */
	private static function settings(int $count): array {
		$ids = array_map(static fn (int $index): string => 'setting-' . $index, range(1, $count));
		return array_fill_keys($ids, true);
	}

	// spec: LOUPE-003.12
	public function testStoresTheLargestCopySelectionAndAnswersItAsAnObject(): void {
		$selection = [str_repeat('a', 40) => false] + self::settings(59);

		$answer = $this->service()->save($this->user(), ['edit_copy_selection' => $selection]);

		$this->assertEquals((object)$selection, $answer['edit_copy_selection']);
		$this->assertSame($selection, $this->stored['alice/honeycomb/edit_copy_selection']);
	}

	// spec: LOUPE-003.12
	public function testReplacesTheCopySelectionAsAWhole(): void {
		$this->service()->save($this->user(), ['edit_copy_selection' => ['exposure' => true, 'crop' => true]]);

		$this->service()->save($this->user(), ['edit_copy_selection' => ['exposure' => false]]);

		$this->assertSame(['alice/honeycomb/edit_copy_selection' => ['exposure' => false]], $this->stored);
	}

	// spec: LOUPE-003.12
	public function testClearsTheCopySelectionOnNull(): void {
		$this->service()->save($this->user(), ['edit_copy_selection' => ['exposure' => true], 'info_panel_open' => true]);

		$answer = $this->service()->save($this->user(), ['edit_copy_selection' => null]);

		$this->assertNull($answer['edit_copy_selection']);
		$this->assertSame(['alice/honeycomb/info_panel_open' => true], $this->stored);
	}

	// spec: LOUPE-003.14
	public function testStoresTheLongestExportFolderAndClearsItOnNull(): void {
		$path = '/' . str_repeat('a', 4095);
		$answer = $this->service()->save($this->user(), ['export_folder' => $path, 'info_panel_open' => true]);
		$this->assertSame([$path, $path], [$answer['export_folder'], $this->service()->get($this->user())['export_folder']]);

		$cleared = $this->service()->save($this->user(), ['export_folder' => null]);

		$this->assertNull($cleared['export_folder']);
		$this->assertSame(['alice/honeycomb/info_panel_open' => true], $this->stored);
	}

	// spec: LOUPE-003.15
	public function testStoresTheSeenVersionBesideTheOtherKeysAndReplacesIt(): void {
		$this->service()->save($this->user(), ['info_panel_open' => true, 'whats_new_seen' => '0.9.0']);

		$answer = $this->service()->save($this->user(), ['whats_new_seen' => '10.21.304']);

		$this->assertSame(['10.21.304', true], [$answer['whats_new_seen'], $answer['info_panel_open']]);
		$this->assertSame('10.21.304', $this->service()->get($this->user())['whats_new_seen']);
	}

	// spec: LOUPE-003.3, LOUPE-003.12, LOUPE-003.14, LOUPE-003.15
	#[DataProvider('invalidViewStates')]
	public function testRefusesAnythingButAnObjectOfKnownBooleans(mixed $viewState): void {
		$service = $this->service();

		try {
			$service->save($this->user(), $viewState);
			$this->fail('expected InvalidRequestException');
		} catch (InvalidRequestException $refused) {
			$this->assertSame(is_array($viewState) && $viewState !== [] ? Reason::BadValue : Reason::NotAnObject, $refused->reason);
			$this->assertSame([], $this->stored);
		}
	}

	// spec: BROWSE-004.1
	public function testStoresTheBrowsePositionAndAnswersItAsAnObject(): void {
		$position = ['path' => '/Photos/2026/B', 'subfolders' => true, 'fileId' => 4711];

		$answer = $this->service()->save($this->user(), ['browse_position' => $position]);

		$this->assertEquals((object)$position, $answer['browse_position']);
		$this->assertSame($position, $this->stored['alice/honeycomb/browse_position']);
	}

	// spec: BROWSE-004.9
	public function testStoresTheBrowsePositionPathWithOneLeadingSlash(): void {
		$this->service()->save($this->user(), ['browse_position' => ['path' => 'Photos//2025/', 'subfolders' => false, 'fileId' => null]]);

		$this->assertSame(['path' => '/Photos/2025', 'subfolders' => false, 'fileId' => null], $this->stored['alice/honeycomb/browse_position']);
	}

	// spec: BROWSE-004.1
	public function testReplacesTheBrowsePositionWithOneWithoutAPhoto(): void {
		$this->service()->save($this->user(), ['browse_position' => ['path' => 'Photos/A', 'subfolders' => true, 'fileId' => 12]]);

		$this->service()->save($this->user(), ['browse_position' => ['path' => 'Photos/B', 'subfolders' => false, 'fileId' => null]]);

		$this->assertSame(['path' => '/Photos/B', 'subfolders' => false, 'fileId' => null], $this->stored['alice/honeycomb/browse_position']);
	}

	// spec: LOUPE-003.11
	public function testClearsTheBrowsePositionOnNull(): void {
		$this->service()->save($this->user(), ['browse_position' => ['path' => 'Photos/A', 'subfolders' => true, 'fileId' => 12], 'info_panel_open' => true]);

		$answer = $this->service()->save($this->user(), ['browse_position' => null]);

		$this->assertNull($answer['browse_position']);
		$this->assertSame(['alice/honeycomb/info_panel_open' => true], $this->stored);
	}

	// spec: LOUPE-003.11
	public function testClearingANeverStoredBrowsePositionStoresNothing(): void {
		$answer = $this->service()->save($this->user(), ['browse_position' => null]);

		$this->assertNull($answer['browse_position']);
		$this->assertSame([], $this->stored);
	}

	// spec: LOUPE-003.10
	public function testMergesTheImmichFiltersOfTheConnectionsGiven(): void {
		$this->storeImmichFilters(['phone' => ['time' => 'all'], 'tablet' => ['kinds' => ['video']]]);

		$answer = $this->service()->save($this->user(), ['immich_filters' => ['tablet' => ['time' => 'current'], 'camera' => []]]);

		$expected = ['phone' => ['time' => 'all'], 'tablet' => ['time' => 'current'], 'camera' => []];
		$this->assertEquals((object)$expected, $answer['immich_filters']);
		$this->assertSame($expected, $this->stored['alice/honeycomb/immich_filters']);
	}

	/** Seeds alice's stored Immich filters outside the test, so psalm does not narrow the store to them. */
	private function storeImmichFilters(array $filters): void {
		$this->stored['alice/honeycomb/immich_filters'] = $filters;
	}

	// spec: LOUPE-003.10
	public function testKeepsTheFiltersOfANumericConnectionIdAndAnswersThemAsAnObject(): void {
		$answer = $this->service()->save($this->user(), ['immich_filters' => ['0' => ['time' => 'all']]]);

		$this->assertSame('{"0":{"time":"all"}}', json_encode($answer['immich_filters']));
	}

	// spec: LOUPE-003.10
	public function testRefusesImmichFiltersOfMoreThanFiftyConnections(): void {
		$this->stored['alice/honeycomb/immich_filters'] = array_fill_keys(array_map(fn (int $at): string => "c$at", range(1, 50)), []);
		$stored = $this->stored;

		try {
			$this->service()->save($this->user(), ['immich_filters' => ['c51' => []]]);
			$this->fail('expected InvalidRequestException');
		} catch (InvalidRequestException) {
			$this->assertSame($stored, $this->stored);
		}
	}

	// spec: IMMICH-005.24
	public function testMergesTheFiltersOfTheAlbumsGivenPerConnectionAndAlbum(): void {
		$this->stored['alice/honeycomb/immich_album_filters'] = ['phone/' . self::ALBUM => ['time' => 'all'], 'tablet/' . self::ALBUM => ['kinds' => ['video']]];

		$answer = $this->service()->save($this->user(), ['immich_album_filters' => ['phone/' . self::ALBUM => ['time' => 'current']]]);

		$expected = ['tablet/' . self::ALBUM => ['kinds' => ['video']], 'phone/' . self::ALBUM => ['time' => 'current']];
		$this->assertEquals((object)$expected, $answer['immich_album_filters']);
		/** @var mixed $stored */
		$stored = $this->stored['alice/honeycomb/immich_album_filters'];
		$this->assertSame($expected, $stored);
	}

	// spec: IMMICH-005.24
	public function testKeepsTheTwoHundredAlbumsSavedLastDroppingTheOldest(): void {
		$albums = array_map(static fn (int $at): string => sprintf('phone/a1b2c3d4-0000-4000-8000-%012d', $at), range(1, 200));
		$this->stored['alice/honeycomb/immich_album_filters'] = array_fill_keys($albums, []);

		$this->service()->save($this->user(), ['immich_album_filters' => ['tablet/' . self::ALBUM => ['time' => 'all']]]);

		/** @var array<string, mixed> $kept */
		$kept = $this->stored['alice/honeycomb/immich_album_filters'];
		$this->assertCount(200, $kept);
		$this->assertArrayNotHasKey($albums[0], $kept);
		$this->assertSame(['time' => 'all'], $kept['tablet/' . self::ALBUM]);
	}

	// spec: LOUPE-003.13
	#[DataProvider('infoOverlayStates')]
	public function testStoresAStateOfTheInfoOverlayAndAnswersIt(string $state): void {
		$answer = $this->service()->save($this->user(), ['info_overlay' => $state]);

		$this->assertSame($state, $answer['info_overlay']);
		$this->assertSame(['alice/honeycomb/info_overlay' => $state], $this->stored);
		$this->assertSame($state, $this->service()->get($this->user())['info_overlay']);
	}

	/** @return iterable<string, array{string}> */
	public static function infoOverlayStates(): iterable {
		foreach (['off', 'histogram', 'details'] as $state) {
			yield $state => [$state];
		}
	}
}
