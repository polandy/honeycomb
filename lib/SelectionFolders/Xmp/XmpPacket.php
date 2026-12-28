<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders\Xmp;

/** What a sidecar holds, and how it wrote it. */
final readonly class XmpPacket {
	/**
	 * @param array<string, XmpNode> $properties by key
	 * @param array<string, string> $prefixes the file's prefix of each namespace
	 * @param bool $conflicting whether the file gives a property two values
	 * @param ?array{string, string} $wrapper its `<?xpacket?>` instructions
	 * @param ?string $toolkit its `x:xmptk`
	 */
	public function __construct(
		public array $properties = [],
		public array $prefixes = [],
		public bool $conflicting = false,
		public ?array $wrapper = null,
		public ?string $toolkit = null,
	) {
	}

	/** @param array<string, XmpNode> $properties */
	public function with(array $properties): self {
		return new self($properties, $this->prefixes, $this->conflicting, $this->wrapper, $this->toolkit);
	}

	/** The text of a simple property, null when it is absent or none. */
	public function text(string $key): ?string {
		$node = $this->properties[$key] ?? null;
		return $node?->kind === XmpNode::TEXT ? $node->text : null;
	}

	/** Whether digiKam or darktable wrote into it (STATS-001.38). */
	public function isForeign(): bool {
		return array_filter(array_keys($this->properties), XmpNames::isForeign(...)) !== [];
	}
}
