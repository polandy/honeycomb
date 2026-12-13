<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\ImmichCopy;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Domain\RelativePath;

/** One picture of a copy: its subfolder below the target, its new name without extension, its members and its sidecar's extension (IMMICH-008). */
final readonly class CopyPicture {
	/** A pair with a motion part has three members at most. */
	public const int MAX_MEMBERS = 3;
	private const string EXTENSION = '/^[A-Za-z0-9]{1,10}$/';
	private const string SIDECAR_EXTENSION = '/^([A-Za-z0-9]{1,10}\.)?xmp$/i';

	/** @param non-empty-list<CopyMember> $members */
	public function __construct(
		public string $folder,
		public string $name,
		public array $members,
		public ?string $sidecar,
	) {
	}

	/**
	 * The picture of a request: `folder`, `name`, `files` (each with `extension` and, as `$member` reads it, the rest) and `sidecar`.
	 * @param \Closure(array<array-key, mixed>, string): CopyMember $member
	 * @throws InvalidRequestException
	 */
	public static function fromRequest(mixed $raw, \Closure $member): self {
		if (!is_array($raw)) {
			throw InvalidRequestException::because(Reason::NotAnObject, 'a picture must be an object');
		}
		$folder = RelativePath::fromFolderRequest($raw['folder'] ?? null)->value;
		$name = RelativePath::segment($raw['name'] ?? null);
		if (str_starts_with($name, '.')) {
			throw InvalidRequestException::because(Reason::BadPath, 'a new name must not be hidden');
		}
		$files = $raw['files'] ?? null;
		if (!is_array($files) || !array_is_list($files) || $files === [] || count($files) > self::MAX_MEMBERS) {
			throw InvalidRequestException::because(Reason::NotAList, 'files must list 1 to ' . self::MAX_MEMBERS . ' members');
		}
		$members = [];
		foreach ($files as $file) {
			$extension = is_array($file) ? ($file['extension'] ?? null) : null;
			if (!is_array($file) || !is_string($extension) || preg_match(self::EXTENSION, $extension) !== 1) {
				throw InvalidRequestException::because(Reason::BadValue, 'a member needs an extension of letters and digits');
			}
			$members[] = $member($file, $extension);
		}
		$extensions = array_map(static fn (CopyMember $each): string => strtolower($each->extension), $members);
		if (count(array_unique($extensions)) !== count($extensions)) {
			throw InvalidRequestException::because(Reason::Duplicate, 'two members share an extension');
		}
		$sidecar = $raw['sidecar'] ?? null;
		if ($sidecar !== null && (!is_string($sidecar) || preg_match(self::SIDECAR_EXTENSION, $sidecar) !== 1)) {
			throw InvalidRequestException::because(Reason::BadValue, 'a sidecar extension ends in xmp');
		}
		return new self($folder, $name, $members, $sidecar);
	}

	/** The file name of the member or sidecar extension at the collision suffix. */
	public function fileName(string $extension, ?int $suffix): string {
		return $this->name . ($suffix === null ? '' : "-$suffix") . '.' . $extension;
	}

	/**
	 * Every file name the picture takes at the suffix, its sidecar's last.
	 * @return non-empty-list<string>
	 */
	public function fileNames(?int $suffix): array {
		$names = array_map(fn (CopyMember $member): string => $this->fileName($member->extension, $suffix), $this->members);
		return $this->sidecar === null ? $names : [...$names, $this->fileName($this->sidecar, $suffix)];
	}
}
