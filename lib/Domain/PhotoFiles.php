<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

use OCP\Files\File;
use OCP\Files\FileInfo;

/** Which files honeycomb lists: photos, videos and their XMP sidecars. */
final class PhotoFiles {
	/** Whether the listing lists a file of this type: a photo, a video or an XMP sidecar. */
	public static function isListedType(File $file): bool {
		return self::isMedia($file) || self::isSidecar($file);
	}

	/** Whether the file is a photo or a video, the files a decision, a move or the trash acts on (ADR 0125). */
	public static function isMedia(File $file): bool {
		return self::isMediaNamed($file->getName(), $file->getMimetype());
	}

	/** Whether the file is a video; no pixel work (hashes, quality) runs on one. */
	public static function isVideo(File $file): bool {
		return str_starts_with($file->getMimetype(), 'video/');
	}

	/** Whether the file is an image, including RAW files Nextcloud does not type. */
	public static function isPhoto(File $file): bool {
		return self::isImageType($file->getMimetype()) || UntypedRaw::isNamed($file->getName());
	}

	/** Whether a file of this name and mime type is a photo or a video; a folder is neither. */
	public static function isMediaNamed(string $name, string $mimetype): bool {
		return self::isMediaType($mimetype) || ($mimetype !== FileInfo::MIMETYPE_FOLDER && UntypedRaw::isNamed($name));
	}

	/** Whether the mime type is an image type. */
	public static function isImageType(string $mimetype): bool {
		return str_starts_with($mimetype, 'image/');
	}

	/** Whether the mime type is an image or a video type. */
	public static function isMediaType(string $mimetype): bool {
		return self::isImageType($mimetype) || str_starts_with($mimetype, 'video/');
	}

	/** Whether the file is an XMP sidecar. */
	public static function isSidecar(File $file): bool {
		return str_ends_with(strtolower($file->getName()), '.xmp');
	}
}
