<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

// The stub Immich: the routes honeycomb calls, answered by the fixtures its contract tests check against the pinned schema.

require __DIR__ . '/stub.php';
require __DIR__ . '/immich-state.php';

const FIXTURES = __DIR__ . '/../../fixtures/immich';
/** The one key the stub takes, from `e2e/family-key.txt`; it refuses every other key as Immich does. */
const KEY = 'e2e-key-family';
/** The stub library's uploads, as many as `statistics.json` counts. */
const LIBRARY_SIZE = 3660;
/** The newest upload's capture time; each older one is a minute before the one after it. */
const NEWEST_TAKEN = 1795023912;
const SECONDS_PER_UPLOAD = 60;
const ASSET_ID = '00000000-0000-4000-8000-%012d';
const THUMBNAIL = __DIR__ . '/../../fixtures/images/landscape-600x400.jpg';
/** The search fixture's live photo, video and stack, which the second to fourth upload copy for the tile pills. */
const KINDS_FROM = 1;
const KINDS_TO = 3;
const LIVE_INDEX = 1;
const VIDEO_INDEX = 2;
/** The upload whose rating the write's check finds changed in Immich, as `PXL_E2E_0007`, with that rating and `updatedAt`. */
const CHANGED_INDEX = 6;
const CHANGED_RATING = 2;
const CHANGED_AT = '2026-11-29T10:00:00.000Z';
/** The upload whose original embeds XMP, a title and tags among it (IMMICH-008.28). */
const EMBEDDING_INDEX = 8;
const EMBEDDED_XMP = __DIR__ . '/../../fixtures/tag-writer/sidecars/embedded-everything.xmp';
/** The fixture's own album, which holds the newest uploads; its shared album holds those the control route put in one. */
const OWN_ALBUM = '8e3f5d7b-9a1c-4d4e-8f6a-8b0c2d4e6f8a';
const OWN_ALBUM_SIZE = 12;
const SHARED_ALBUM = '9f4a6e8c-0b2d-4e5f-9a7b-9c1d3e5f7a9b';

/**
 * The answer for a request with the stub's key, else Immich's 401.
 * @param \Closure(string): StubAnswer $answer the answer by request path
 * @return \Closure(array<string, string>, string): StubAnswer
 */
function keyed(\Closure $answer): \Closure {
	return static fn (array $headers, string $path): StubAnswer => ($headers['x-api-key'] ?? '') === KEY
		? stateError(stateRead()) ?? $answer($path)
		: StubAnswer::json(['message' => 'Invalid API key', 'statusCode' => 401, 'error' => 'Unauthorized'], 401);
}

/** The stub's library page at the offset cursor, honouring the capture time bounds, asked ids, `visibility` and `trashedAt`, and what was trashed, archived or favourited; the write check finds one rating changed. */
function searchPage(): StubAnswer {
	$body = stubBody();
	$offset = (int)($body['cursor'] ?? 0);
	$size = (int)($body['size'] ?? 100);
	/** @var array{assets: array{items: list<array<string, mixed>>}} $fixture */
	$fixture = json_decode((string)file_get_contents(FIXTURES . '/search-page.json'), true, 512, JSON_THROW_ON_ERROR);
	$assets = $fixture['assets']['items'];
	$state = stateRead();
	$indexes = matching($body['filter'] ?? [], $state);
	if (($body['orderBy']['direction'] ?? 'desc') === 'asc') {
		$indexes = array_reverse($indexes);
	}
	$checked = askedIds($body['filter']['or'] ?? []) !== null && !isset($body['filter']['visibility']) && ($body['withStacked'] ?? false) === true;
	$items = array_map(static fn (int $index): array => withState(changed(named(upload($assets[$index >= KINDS_FROM && $index <= KINDS_TO ? $index : 0], $index), $index, $state), $checked && $index === CHANGED_INDEX), $index, $state), array_slice($indexes, $offset, $size));
	$next = $offset + $size < count($indexes) ? (string)($offset + $size) : null;
	return StubAnswer::json(['assets' => ['total' => count($items), 'count' => count($items), 'items' => $items, 'facets' => [], 'nextPage' => $next, 'nextCursor' => $next]]);
}

/**
 * The library's upload indexes the filter matches, newest first.
 * @param mixed $filter
 * @param array<string, mixed> $state
 * @return list<int>
 */
function matching(mixed $filter, array $state): array {
	$filter = is_array($filter) ? $filter : [];
	$ids = askedIds($filter['or'] ?? []);
	$bounds = takenBounds($filter['takenAt'] ?? []);
	$trashedHidden = is_array($filter['trashedAt'] ?? null) && array_key_exists('eq', $filter['trashedAt']) && $filter['trashedAt']['eq'] === null;
	$visibility = $filter['visibility']['eq'] ?? null;
	$albums = is_array($filter['albumIds']['any'] ?? null) ? $filter['albumIds']['any'] : null;
	$kinds = askedKinds($filter['or'] ?? []);
	$indexes = [];
	for ($index = 0; $index < LIBRARY_SIZE; $index++) {
		if (takenWithin($bounds, NEWEST_TAKEN - $index * SECONDS_PER_UPLOAD)
			&& ($ids === null || in_array(sprintf(ASSET_ID, $index), $ids, true))
			&& !($trashedHidden && stateHas($state, 'trashed', $index))
			&& ($kinds === null || in_array(match ($index) {
				LIVE_INDEX => 'live', VIDEO_INDEX => 'video', default => 'photo'
			}, $kinds, true))
			&& ($visibility === null || $visibility === visibilityOf($state, $index))
			&& ($albums === null || array_intersect($albums, albumsHolding($state, $index)) !== [])) {
			$indexes[] = $index;
		}
	}
	return $indexes;
}

/**
 * The kinds the filter's `or` branches ask for, or null when one asks for none.
 * @param mixed $branches
 * @return ?list<string>
 */
function askedKinds(mixed $branches): ?array {
	$kinds = array_map(static fn (mixed $branch): ?string => match (is_array($branch) ? [$branch['type']['eq'] ?? null, $branch['isMotion']['eq'] ?? null] : null) {
		['VIDEO', null] => 'video',
		['IMAGE', true] => 'live',
		['IMAGE', false] => 'photo',
		default => null,
	}, is_array($branches) ? array_values($branches) : []);
	return $kinds === [] || in_array(null, $kinds, true) ? null : $kinds;
}

/**
 * The upload named as a screenshot or a messenger image without camera data, when the control route says so.
 * @param array<string, mixed> $asset
 * @param array<string, mixed> $state
 * @return array<string, mixed>
 */
function named(array $asset, int $index, array $state): array {
	$name = stateHas($state, 'screenshots', $index) ? 'Screenshot_E2E_%04d.png' : (stateHas($state, 'messenger', $index) ? 'IMG-20261119-WA%04d.jpg' : null);
	/** @var array<string, mixed> $exif */
	$exif = $asset['exifInfo'];
	return $name === null ? $asset : array_merge($asset, ['originalFileName' => sprintf($name, $index + 1), 'exifInfo' => array_merge($exif, ['make' => null, 'model' => null])]);
}

/**
 * The ids of the albums holding the upload.
 * @param array<string, mixed> $state
 * @return list<string>
 */
function albumsHolding(array $state, int $index): array {
	return [...$index < OWN_ALBUM_SIZE ? [OWN_ALBUM] : [], ...in_array($index, (array)($state['albums'] ?? []), true) ? [SHARED_ALBUM] : []];
}

/**
 * Immich's visibility of the upload.
 * @param array<string, mixed> $state
 */
function visibilityOf(array $state, int $index): string {
	return stateHas($state, 'archived', $index) ? 'archive' : 'timeline';
}

/**
 * The upload with what was trashed, archived or favourited in Immich.
 * @param array<string, mixed> $asset
 * @param array<string, mixed> $state
 * @return array<string, mixed>
 */
function withState(array $asset, int $index, array $state): array {
	$trashed = stateHas($state, 'trashed', $index);
	return array_merge($asset, [
		'isTrashed' => $trashed,
		'deletedAt' => $trashed ? CHANGED_AT : null,
		'isFavorite' => stateHas($state, 'favourite', $index),
		'visibility' => visibilityOf($state, $index),
		'isArchived' => stateHas($state, 'archived', $index),
	]);
}

/**
 * The ids the filter's `or` branches ask for, or null when it asks for none.
 * @param mixed $branches
 * @return ?list<string>
 */
function askedIds(mixed $branches): ?array {
	$ids = is_array($branches) ? array_values(array_filter(array_map(static fn (mixed $branch): mixed => is_array($branch) ? ($branch['id']['eq'] ?? null) : null, $branches), 'is_string')) : [];
	return $ids === [] ? null : $ids;
}

/**
 * The capture time bounds `gte`, `lt` and `lte` of the filter as Unix seconds, null when absent.
 * @param mixed $bounds
 * @return array{gte: ?int, lt: ?int, lte: ?int}
 */
function takenBounds(mixed $bounds): array {
	$bound = static fn (string $key): ?int => is_array($bounds) && is_string($bounds[$key] ?? null) ? (int)strtotime($bounds[$key]) : null;
	return ['gte' => $bound('gte'), 'lt' => $bound('lt'), 'lte' => $bound('lte')];
}

/**
 * Whether the capture time passes the bounds.
 * @param array{gte: ?int, lt: ?int, lte: ?int} $bounds
 */
function takenWithin(array $bounds, int $taken): bool {
	return !(($bounds['gte'] ?? $taken) > $taken || ($bounds['lt'] ?? $taken + 1) <= $taken || ($bounds['lte'] ?? $taken) < $taken);
}

/** The original of the upload at the index: the thumbnail fixture with the index appended, so each upload's checksum differs; one embeds XMP right after its start of image. */
function originalBytes(int $index): string {
	static $thumbnail = null;
	$thumbnail ??= (string)file_get_contents(THUMBNAIL);
	if ($index === EMBEDDING_INDEX) {
		$xmp = "http://ns.adobe.com/xap/1.0/\0" . (string)file_get_contents(EMBEDDED_XMP);
		return substr($thumbnail, 0, 2) . "\xFF\xE1" . pack('n', strlen($xmp) + 2) . $xmp . substr($thumbnail, 2) . sprintf('E2E%04d', $index);
	}
	return $thumbnail . sprintf('E2E%04d', $index);
}

/** The original of an upload, one byte off for an index the control route lists as corrupt, else Immich's 400. */
function original(string $path): StubAnswer {
	$index = sscanf(basename(dirname($path)), ASSET_ID);
	if (!isset($index[0]) || $index[0] >= LIBRARY_SIZE) {
		return StubAnswer::json(['message' => 'Not found or no asset.download access', 'statusCode' => 400, 'error' => 'Bad Request'], 400);
	}
	$bytes = originalBytes($index[0]);
	return new StubAnswer(200, 'application/octet-stream', stateHas(stateRead(), 'corrupt', $index[0]) ? substr($bytes, 0, -1) . 'X' : $bytes);
}

/**
 * The library's upload at the index, newest first, named `PXL_E2E_<index + 1>`, with its original's size and checksum.
 * @param array<string, mixed> $photo
 * @return array<string, mixed>
 */
function upload(array $photo, int $index): array {
	$taken = gmdate('Y-m-d\\TH:i:s.000\\Z', NEWEST_TAKEN - $index * SECONDS_PER_UPLOAD);
	$name = sprintf('PXL_E2E_%04d.jpg', $index + 1);
	/** @var array<string, mixed> $exif */
	$exif = $photo['exifInfo'];
	$id = sprintf(ASSET_ID, $index);
	return array_merge($photo, [
		'id' => $id,
		'stack' => is_array($photo['stack']) ? array_merge($photo['stack'], ['primaryAssetId' => $id]) : null,
		'originalFileName' => $name,
		'deviceAssetId' => $name,
		'fileCreatedAt' => $taken,
		'localDateTime' => substr($taken, 0, -1),
		'checksum' => base64_encode(sha1(originalBytes($index), true)),
		'exifInfo' => array_merge($exif, ['dateTimeOriginal' => $taken, 'fileSizeInByte' => strlen(originalBytes($index))]),
	]);
}

/**
 * The upload, with its rating changed in Immich when asked.
 * @param array<string, mixed> $asset
 * @return array<string, mixed>
 */
function changed(array $asset, bool $changed): array {
	/** @var array<string, mixed> $exif */
	$exif = $asset['exifInfo'];
	return $changed ? array_merge($asset, ['updatedAt' => CHANGED_AT, 'exifInfo' => array_merge($exif, ['rating' => CHANGED_RATING])]) : $asset;
}

/** The thumbnail fixture for an asset of the library, else Immich's 404. */
function thumbnail(string $path): StubAnswer {
	$index = sscanf(basename(dirname($path)), ASSET_ID);
	return isset($index[0]) && $index[0] < LIBRARY_SIZE
		? StubAnswer::file(THUMBNAIL, 'image/jpeg')
		: StubAnswer::json(['message' => 'Not found or no asset.view access', 'statusCode' => 400, 'error' => 'Bad Request'], 400);
}

/** The library's upload an asset path names, as Immich answers a change of it, else Immich's 400. */
function updated(string $path): StubAnswer {
	$index = sscanf(basename($path), ASSET_ID);
	/** @var array{assets: array{items: list<array<string, mixed>>}} $fixture */
	$fixture = json_decode((string)file_get_contents(FIXTURES . '/search-page.json'), true, 512, JSON_THROW_ON_ERROR);
	if (isset($index[0]) && $index[0] < LIBRARY_SIZE) {
		$body = stubBody();
		stateChange(static function (array $state) use ($body, $index): array {
			if (isset($body['isFavorite'])) {
				$state = stateSet($state, 'favourite', $index[0], $body['isFavorite'] === true);
			}
			if (isset($body['visibility'])) {
				$state = stateSet($state, 'archived', $index[0], $body['visibility'] === 'archive');
			}
			return $state;
		});
		return StubAnswer::json(withState(upload($fixture['assets']['items'][0], $index[0]), $index[0], stateRead()));
	}
	return StubAnswer::json(['message' => 'Not found or no asset.update access', 'statusCode' => 400, 'error' => 'Bad Request'], 400);
}

/** The asked ids moved to Immich's trash, or restored from it, as Immich answers; an id the library lacks is Immich's 400. Each trash request's body is recorded. */
function trash(bool $trashed): StubAnswer {
	$body = stubBody();
	if ($trashed) {
		stateChange(static function (array $state) use ($body): array {
			$state['trashCalls'] = [...(array)($state['trashCalls'] ?? []), $body];
			return $state;
		});
	}
	$indexes = array_map(static fn (mixed $id): ?int => is_string($id) ? (sscanf($id, ASSET_ID)[0] ?? null) : null, (array)($body['ids'] ?? []));
	if (in_array(null, $indexes, true) || max([-1, ...$indexes]) >= LIBRARY_SIZE) {
		return StubAnswer::json(['message' => 'Not found or no asset.delete access', 'statusCode' => 400, 'error' => 'Bad Request'], 400);
	}
	stateChange(static function (array $state) use ($indexes, $trashed): array {
		foreach ($indexes as $index) {
			$state = stateSet($state, 'trashed', (int)$index, $trashed);
		}
		return $state;
	});
	return $trashed ? new StubAnswer(204, 'application/json', '') : StubAnswer::json(['count' => count($indexes)]);
}

/** The albums holding the asked asset: the fixture's album for an upload the control route put in one, else none. */
function albumsOfAsset(): StubAnswer {
	$index = sscanf((string)($_GET['assetId'] ?? ''), ASSET_ID)[0] ?? null;
	return $index !== null && in_array($index, (array)(stateRead()['albums'] ?? []), true)
		? StubAnswer::jsonFile(FIXTURES . '/albums-of-asset.json')
		: StubAnswer::json([]);
}

/** The album list: by `id` the album the key reads or none, else every album; the write's `assetId` and `shared` asks keep their answer. */
function albums(): StubAnswer {
	if (isset($_GET['assetId']) || isset($_GET['shared'])) {
		return albumsOfAsset();
	}
	/** @var list<array{id: string}> $all */
	$all = json_decode((string)file_get_contents(FIXTURES . '/albums-of-asset.json'), true, 512, JSON_THROW_ON_ERROR);
	$id = $_GET['id'] ?? null;
	return StubAnswer::json(array_values(array_filter($all, static fn (array $album): bool => $id === null || $album['id'] === $id)));
}

stateControl() || stubServe(FIXTURES . '/openapi.json', '/api', [
	['get', '/server/version', static fn (): StubAnswer => StubAnswer::jsonFile(FIXTURES . '/version.json')],
	['get', '/users/me', keyed(static fn (): StubAnswer => StubAnswer::jsonFile(FIXTURES . '/me.json'))],
	['post', '/search/metadata', keyed(static fn (): StubAnswer => searchPage())],
	['get', '/assets/{id}/thumbnail', keyed(thumbnail(...))],
	['get', '/assets/{id}/original', keyed(original(...))],
	['post', '/search/statistics', keyed(static fn (): StubAnswer => StubAnswer::json(['total' => count(matching(stubBody()['filter'] ?? [], stateRead()))]))],
	['get', '/search/suggestions', keyed(static fn (): StubAnswer => StubAnswer::jsonFile(FIXTURES . '/suggestions.json'))],
	// The write: an upload is in the shared album only when the control route says so; the other changes are kept.
	['get', '/albums', keyed(static fn (): StubAnswer => albums())],
	['get', '/api-keys/me', keyed(static fn (): StubAnswer => StubAnswer::jsonFile(FIXTURES . '/api-key-me.json'))],
	['delete', '/assets', keyed(static fn (): StubAnswer => trash(true))],
	['post', '/trash/restore/assets', keyed(static fn (): StubAnswer => trash(false))],
	['put', '/assets/{id}', keyed(updated(...))],
]);
