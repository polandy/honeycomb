<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Immich;

use OCA\Honeycomb\Service\Support\Pause;
use OCP\Http\Client\IClientService;
use OCP\Http\Client\IResponse;
use Psr\Log\LoggerInterface;

/** Calls one Immich connection's API with its key and maps every failure to one error code (IMMICH-001, ADR 0042). */
final class ImmichClient {
	private const string API = '/api';
	private const int CONNECT_TIMEOUT = 5;
	private const int TIMEOUT = 30;
	/** An original of a few hundred MB streams for minutes. */
	private const int DOWNLOAD_TIMEOUT = 900;
	private const string JSON = 'application/json';
	/** The bytes read from an answer's stream at a time. */
	public const int CHUNK = 64 * 1024;
	/** The most bytes of a JSON answer read (IMMICH-001.32). */
	private const int JSON_LIMIT = 10 * 1024 * 1024;
	/** The scope of a route that takes the key whatever scopes it holds. */
	private const string ANY_SCOPE = '';
	/** Immich's rate limit and its overload. */
	private const array BUSY = [429, 503];
	/** The pauses before each repeat of a call Immich answered busy, in milliseconds. */
	private const array RETRY_PAUSES = [500, 1_000];

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through DI. */
	public function __construct(
		private IClientService $clients,
		private LocalFiles $files,
		private LoggerInterface $logger,
		private Pause $pause,
	) {
	}

	/**
	 * One page of Immich's metadata search.
	 * @param array<string, mixed> $body
	 * @return array{items: list<mixed>, nextCursor: ?string}
	 */
	public function search(Connection $connection, array $body): array {
		$answer = $this->json($connection, 'POST', '/search/metadata', 'asset.read', ['body' => $body]);
		/** @var mixed $assets */
		$assets = $answer['assets'] ?? null;
		/** @var mixed $items */
		$items = is_array($assets) ? ($assets['items'] ?? null) : null;
		/** @var mixed $next */
		$next = is_array($assets) ? ($assets['nextCursor'] ?? null) : null;
		if (!is_array($items) || !array_is_list($items) || ($next !== null && !is_string($next))) {
			throw $this->failure($connection, ImmichError::Version, 'the search answer does not fit');
		}
		return ['items' => $items, 'nextCursor' => $next];
	}

	/**
	 * The number of assets the search filter matches.
	 * @param array<string, mixed> $filter
	 */
	public function statistics(Connection $connection, array $filter): int {
		/** @var mixed $total */
		$total = $this->json($connection, 'POST', '/search/statistics', 'asset.statistics', ['body' => ['filter' => $filter]])['total'] ?? null;
		return is_int($total) ? $total : throw $this->failure($connection, ImmichError::Version, 'the statistics answer does not fit');
	}

	/**
	 * The camera models of the key's assets, as Immich suggests them for a search.
	 * @return list<string>
	 */
	public function cameraModels(Connection $connection): array {
		$models = $this->json($connection, 'GET', '/search/suggestions', 'asset.read', ['query' => ['type' => 'camera-model']]);
		if (!array_is_list($models) || array_filter($models, static fn (mixed $model): bool => !is_string($model) && $model !== null) !== []) {
			throw $this->failure($connection, ImmichError::Version, 'the suggestions answer does not fit');
		}
		$named = [];
		/** @var list<?string> $models */
		foreach ($models as $model) {
			if (is_string($model)) {
				$named[] = $model;
			}
		}
		return $named;
	}

	/**
	 * The albums the asset is in, of whoever owns or shares them.
	 * @return list<mixed>
	 */
	public function albums(Connection $connection, string $assetId): array {
		$albums = $this->json($connection, 'GET', '/albums', 'album.read', ['query' => ['assetId' => $assetId]]);
		return array_is_list($albums) ? $albums : throw $this->failure($connection, ImmichError::Version, 'the albums answer does not fit');
	}

	/** Fails with `unknown-album` unless the key's account sees the album (IMMICH-005.42). */
	public function requireAlbum(Connection $connection, string $albumId): void {
		$albums = $this->json($connection, 'GET', '/albums', 'album.read', ['query' => ['id' => $albumId]]);
		if (!array_is_list($albums)) {
			throw $this->failure($connection, ImmichError::Version, 'the albums answer does not fit');
		}
		$ids = array_map(static fn (mixed $album): mixed => is_array($album) ? $album['id'] ?? null : null, $albums);
		if (!in_array($albumId, $ids, true)) {
			throw new ImmichException(ImmichError::UnknownAlbum);
		}
	}

	/**
	 * The albums the key's account owns or that are shared with it, or only those it owns, with their last modified time in milliseconds (IMMICH-005.1).
	 * @return list<array{albumId: string, name: string, shared: bool, updatedAt: string, coverAssetId: ?string, at: int}>
	 */
	public function albumList(Connection $connection, bool $ownedOnly): array {
		$albums = $this->json($connection, 'GET', '/albums', 'album.read', $ownedOnly ? ['query' => ['isOwned' => 'true']] : []);
		if (!array_is_list($albums)) {
			throw $this->failure($connection, ImmichError::Version, 'the albums answer does not fit');
		}
		return array_map(function (mixed $album) use ($connection): array {
			$album = is_array($album) ? $album : [];
			['id' => $id, 'albumName' => $name, 'shared' => $shared, 'updatedAt' => $updatedAt] = $album + ['id' => null, 'albumName' => null, 'shared' => null, 'updatedAt' => null];
			$at = is_string($updatedAt) ? \DateTimeImmutable::createFromFormat(\DateTimeInterface::RFC3339_EXTENDED, $updatedAt) : false;
			if (!is_string($id) || !is_string($name) || !is_bool($shared) || !is_string($updatedAt) || $at === false) {
				throw $this->failure($connection, ImmichError::Version, 'an album does not fit');
			}
			$cover = $this->coverId($album);
			return ['albumId' => $id, 'name' => $name, 'shared' => $shared, 'updatedAt' => $updatedAt, 'coverAssetId' => $cover, 'at' => (int)$at->format('Uv')];
		}, $albums);
	}

	/** The album's cover asset id, null when it has none. */
	private function coverId(array $album): ?string {
		return isset($album['albumThumbnailAssetId']) && is_string($album['albumThumbnailAssetId']) && $album['albumThumbnailAssetId'] !== '' ? $album['albumThumbnailAssetId'] : null;
	}

	/**
	 * Whether the key's account has albums shared with or by it; the albums themselves are asked per asset.
	 * @return list<mixed>
	 */
	public function sharedAlbums(Connection $connection): array {
		$albums = $this->json($connection, 'GET', '/albums', 'album.read', ['query' => ['shared' => 'true']]);
		return array_is_list($albums) ? $albums : throw $this->failure($connection, ImmichError::Version, 'the albums answer does not fit');
	}

	/**
	 * Moves the assets to Immich's trash bin; `force` is always false, so Immich keeps them (ADR 0041).
	 * @param non-empty-list<string> $assetIds
	 */
	public function trash(Connection $connection, array $assetIds): void {
		$this->change($connection, 'DELETE', '/assets', 'asset.delete', ['ids' => $assetIds, 'force' => false]);
	}

	/**
	 * Takes the assets out of Immich's trash bin.
	 * @param non-empty-list<string> $assetIds
	 */
	public function restore(Connection $connection, array $assetIds): void {
		$this->change($connection, 'POST', '/trash/restore/assets', 'asset.delete', ['ids' => $assetIds]);
	}

	/**
	 * Sets the asset's fields, of `isFavorite`, `visibility` and `rating`.
	 * @param non-empty-array<string, bool|int|string|null> $fields
	 */
	public function update(Connection $connection, string $assetId, array $fields): void {
		$this->change($connection, 'PUT', '/assets/' . rawurlencode($assetId), 'asset.update', $fields);
	}

	/**
	 * The scopes the key holds, as Immich names them; `all` holds every scope.
	 * @return list<string>
	 */
	public function permissions(Connection $connection): array {
		/** @var mixed $permissions */
		$permissions = $this->json($connection, 'GET', '/api-keys/me', self::ANY_SCOPE, [])['permissions'] ?? null;
		if (!is_array($permissions) || !array_is_list($permissions) || array_filter($permissions, static fn (mixed $scope): bool => !is_string($scope)) !== []) {
			throw $this->failure($connection, ImmichError::Version, 'the key answer does not fit');
		}
		/** @var list<string> $permissions */
		return $permissions;
	}

	/** @return array{id: string, name: string} the key's Immich account */
	public function account(Connection $connection): array {
		$answer = $this->json($connection, 'GET', '/users/me', 'user.read', []);
		/** @var mixed $id */
		$id = $answer['id'] ?? null;
		/** @var mixed $name */
		$name = $answer['name'] ?? null;
		return is_string($id) && $id !== '' && is_string($name) ? ['id' => $id, 'name' => $name] : throw $this->failure($connection, ImmichError::Version, 'the account answer does not fit');
	}

	/**
	 * Immich's version; the route needs no key.
	 * @return array{major: int, minor: int, patch: int}
	 */
	public function version(Connection $connection): array {
		$answer = $this->json($connection, 'GET', '/server/version', null, []);
		$version = ['major' => $answer['major'] ?? null, 'minor' => $answer['minor'] ?? null, 'patch' => $answer['patch'] ?? null];
		if (!is_int($version['major']) || !is_int($version['minor']) || !is_int($version['patch'])) {
			throw $this->failure($connection, ImmichError::Version, 'the version answer does not fit');
		}
		return $version;
	}

	/**
	 * Immich's rendered image of the asset in the size; one Immich does not know is an unknown asset.
	 * @return array{body: string, type: string}
	 */
	public function thumbnail(Connection $connection, string $assetId, string $size): array {
		$response = $this->send($connection, 'GET', '/assets/' . rawurlencode($assetId) . '/thumbnail', 'asset.view', ['query' => ['size' => $size], 'stream' => true]);
		$status = $response->getStatusCode();
		if ($status === 400 || $status === 404) {
			$this->discard($response);
			throw $this->failure($connection, ImmichError::UnknownAsset, "the image of asset $assetId answered $status");
		}
		if ($status !== 200) {
			$this->discard($response);
			throw $this->failure($connection, ImmichError::Version, "the image of asset $assetId answered $status");
		}
		$body = $this->read($connection, $response, PreviewImage::LIMIT, "the image of asset $assetId");
		$type = PreviewImage::typeOf($response->getHeader('Content-Type'), $body);
		if ($type === null) {
			throw $this->failure($connection, ImmichError::Version, "the image of asset $assetId is no allowed image");
		}
		return ['body' => $body, 'type' => $type];
	}

	/**
	 * The asset's original bytes as a stream the caller reads and closes; one Immich does not know is an unknown asset (IMMICH-008).
	 * @return resource
	 */
	public function original(Connection $connection, string $assetId) {
		$response = $this->send($connection, 'GET', '/assets/' . rawurlencode($assetId) . '/original', 'asset.download', ['stream' => true, 'timeout' => self::DOWNLOAD_TIMEOUT, 'headers' => ['Accept' => 'application/octet-stream']]);
		$status = $response->getStatusCode();
		if ($status !== 200) {
			$this->discard($response);
			throw $this->failure($connection, $status === 400 || $status === 404 ? ImmichError::UnknownAsset : ImmichError::Version, "the original of asset $assetId answered $status");
		}
		$body = $response->getBody();
		return is_resource($body) ? $body : throw $this->failure($connection, ImmichError::Version, "the original of asset $assetId answered no body");
	}

	/**
	 * Sends a change; an asset Immich does not hold or lets the key change is an unknown asset, a body it rejects on an update is a rejected change.
	 * @param non-empty-array<string, mixed> $body
	 */
	private function change(Connection $connection, string $method, string $path, string $scope, array $body): void {
		$status = $this->send($connection, $method, $path, $scope, self::jsonBody($body))->getStatusCode();
		if ($status === 400 && $method === 'PUT') {
			throw $this->failure($connection, ImmichError::Rejected, "$method $path answered $status");
		}
		if ($status === 400 || $status === 404) {
			throw $this->failure($connection, ImmichError::UnknownAsset, "$method $path answered $status");
		}
		if ($status < 200 || $status > 299) {
			throw $this->failure($connection, ImmichError::Version, "$method $path answered $status");
		}
	}

	/**
	 * The options sending the body as JSON.
	 * @param array<string, mixed> $body
	 * @return array{body: string, headers: array{Content-Type: string}}
	 */
	private static function jsonBody(array $body): array {
		return ['body' => json_encode($body === [] ? new \stdClass() : $body, JSON_THROW_ON_ERROR), 'headers' => ['Content-Type' => self::JSON]];
	}

	/**
	 * The JSON object of a successful answer.
	 * @param array{body?: array<string, mixed>, query?: array<string, string>} $request
	 * @return array<array-key, mixed>
	 */
	private function json(Connection $connection, string $method, string $path, ?string $scope, array $request): array {
		$options = isset($request['query']) ? ['query' => $request['query'], 'stream' => true] : ['stream' => true];
		if (isset($request['body'])) {
			$options = [...$options, ...self::jsonBody($request['body'])];
		}
		$response = $this->send($connection, $method, $path, $scope, $options);
		$status = $response->getStatusCode();
		if ($status < 200 || $status > 299) {
			$this->discard($response);
			throw $this->failure($connection, ImmichError::Version, "$method $path answered $status");
		}
		$body = $this->read($connection, $response, self::JSON_LIMIT, "$method $path");
		try {
			/** @var mixed $answer */
			$answer = json_decode($body, true, 512, JSON_THROW_ON_ERROR);
		} catch (\JsonException) {
			throw $this->failure($connection, ImmichError::Version, "$method $path answered no JSON");
		}
		return is_array($answer) ? $answer : throw $this->failure($connection, ImmichError::Version, "$method $path answered no object");
	}

	/** The answer's body, read in chunks; one over the limit by its `Content-Length` or while reading fails, a stream that breaks is Immich not answering. */
	private function read(Connection $connection, IResponse $response, int $limit, string $what): string {
		$length = $response->getHeader('Content-Length');
		if (ctype_digit($length) && (int)$length > $limit) {
			$this->discard($response);
			throw $this->failure($connection, ImmichError::Version, "$what announces $length bytes, over the limit of $limit");
		}
		$body = $response->getBody();
		if (is_string($body)) {
			return strlen($body) > $limit ? throw $this->failure($connection, ImmichError::Version, "$what is over the limit of $limit bytes") : $body;
		}
		if (!is_resource($body)) {
			throw $this->failure($connection, ImmichError::Version, "$what answered no body");
		}
		$text = '';
		try {
			while (!feof($body)) {
				$chunk = fread($body, self::CHUNK);
				if ($chunk === false) {
					throw $this->failure($connection, ImmichError::Unreachable, "$what broke off while reading");
				}
				$text .= $chunk;
				if (strlen($text) > $limit) {
					throw $this->failure($connection, ImmichError::Version, "$what is over the limit of $limit bytes");
				}
			}
		} catch (ImmichException $failure) {
			throw $failure;
		} catch (\Exception $failure) {
			throw $this->failure($connection, ImmichError::Unreachable, "$what broke off while reading: " . $failure->getMessage());
		} finally {
			fclose($body);
		}
		return $text;
	}

	/** Closes the stream of a body that is not read. */
	private function discard(IResponse $response): void {
		$body = $response->getBody();
		if (is_resource($body)) {
			fclose($body);
		}
	}

	/**
	 * Sends the request with the key when the route has a scope; a busy Immich is asked again after short pauses, then a refused key, a missing scope or a server failure throws.
	 * @param array<string, mixed> $options
	 */
	private function send(Connection $connection, string $method, string $path, ?string $scope, array $options): IResponse {
		$headers = ['Accept' => self::JSON, ...(array)($options['headers'] ?? [])];
		if ($scope !== null) {
			$headers['x-api-key'] = $this->key($connection);
		}
		$options = [...$options, 'headers' => $headers, 'connect_timeout' => self::CONNECT_TIMEOUT, 'timeout' => is_int($options['timeout'] ?? null) ? $options['timeout'] : self::TIMEOUT, 'http_errors' => false, 'allow_redirects' => false, 'nextcloud' => ['allow_local_address' => true]];
		$url = rtrim($connection->url, '/') . self::API . $path;
		foreach (self::RETRY_PAUSES as $pause) {
			$response = $this->dispatch($connection, $method, $path, $url, $options);
			if (!in_array($response->getStatusCode(), self::BUSY, true)) {
				return $this->checked($connection, $method, $path, $scope, $response);
			}
			$this->pause->forMilliseconds($pause);
		}
		$response = $this->dispatch($connection, $method, $path, $url, $options);
		return in_array($response->getStatusCode(), self::BUSY, true)
			? throw $this->failure($connection, ImmichError::Busy, "$method $path answered " . $response->getStatusCode() . ' after ' . (count(self::RETRY_PAUSES) + 1) . ' calls')
			: $this->checked($connection, $method, $path, $scope, $response);
	}

	/**
	 * One call of the HTTP client; a transport failure is Immich not answering.
	 * @param array<string, mixed> $options
	 */
	private function dispatch(Connection $connection, string $method, string $path, string $url, array $options): IResponse {
		try {
			$client = $this->clients->newClient();
			return match ($method) {
				'POST' => $client->post($url, $options),
				'PUT' => $client->put($url, $options),
				'DELETE' => $client->delete($url, $options),
				default => $client->get($url, $options),
			};
		} catch (\Exception $failure) {
			throw $this->failure($connection, ImmichError::Unreachable, "$method $path failed: " . $failure->getMessage());
		}
	}

	/** The answer, or the failure of a refused key, a missing scope or a server failure. */
	private function checked(Connection $connection, string $method, string $path, ?string $scope, IResponse $response): IResponse {
		$status = $response->getStatusCode();
		return match (true) {
			$status === 401, $status === 403 && $scope === self::ANY_SCOPE => throw $this->failure($connection, ImmichError::Refused, "$method $path refused the key"),
			$status === 403 => throw $this->failure($connection, ImmichError::Scope, "$method $path needs the scope $scope", $scope),
			$status >= 500 => throw $this->failure($connection, ImmichError::Unreachable, "$method $path answered $status"),
			default => $response,
		};
	}

	/** The connection's key, read from its key file for this call only. */
	private function key(Connection $connection): string {
		$key = trim($this->files->read($connection->keyFile) ?? '');
		if ($key === '') {
			$this->logger->error('The key file of the Immich connection {connection} is missing or empty', ['connection' => $connection->id]);
			throw new ImmichException(ImmichError::Key);
		}
		return $key;
	}

	private function failure(Connection $connection, ImmichError $error, string $reason, ?string $scope = null): ImmichException {
		$this->logger->warning('The Immich connection {connection}: {reason}', ['connection' => $connection->id, 'reason' => $reason]);
		return new ImmichException($error, $scope);
	}
}
