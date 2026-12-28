import { createReadStream } from "node:fs";
import { stat, unlink } from "node:fs/promises";
import type { ConnectRow } from "@m5kdev/backend/modules/connect/connect.repository";
import type { FileService } from "@m5kdev/backend/modules/file/file.service";
import type {
  SocialMediaDescriptor,
  SocialMediaType,
  SocialPostPayload,
  SocialProvider,
} from "./social.types";

const LINKEDIN_API_BASE = "https://api.linkedin.com/rest";
const LINKEDIN_VERSION = "202601";

const IMAGES_URL = `${LINKEDIN_API_BASE}/images?action=initializeUpload`;
const VIDEOS_URL = `${LINKEDIN_API_BASE}/videos?action=initializeUpload`;
const VIDEOS_FINALIZE_URL = `${LINKEDIN_API_BASE}/videos?action=finalizeUpload`;
const DOCUMENTS_URL = `${LINKEDIN_API_BASE}/documents?action=initializeUpload`;
const POSTS_URL = `${LINKEDIN_API_BASE}/posts`;

const imageMimeTypes = new Map([
  ["jpg", "image/jpeg"],
  ["jpeg", "image/jpeg"],
  ["png", "image/png"],
  ["gif", "image/gif"],
  ["webp", "image/webp"],
]);
const documentMimeTypes = new Map([
  ["pdf", "application/pdf"],
  ["ppt", "application/vnd.ms-powerpoint"],
  ["pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation"],
  ["doc", "application/msword"],
  ["docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
]);
const videoExtensions = new Set(["mp4", "mov", "m4v", "avi", "mkv", "webm"]);

interface UploadedAsset {
  assetUrn: string;
  mediaType: SocialMediaType;
  title?: string;
  description?: string;
}

interface UploadParams {
  accessToken: string;
  personUrn: string;
  localPath: string;
}

interface VideoInitResponse {
  value: {
    uploadUrlsExpireAt: number;
    video: string;
    uploadInstructions: Array<{
      uploadUrl: string;
      lastByte: number;
      firstByte: number;
    }>;
    uploadToken: string;
  };
}

function getApiHeaders(accessToken: string): Record<string, string> {
  return {
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json",
    "Linkedin-Version": LINKEDIN_VERSION,
    "X-Restli-Protocol-Version": "2.0.0",
  };
}

export function createLinkedInSocialProvider(): SocialProvider {
  return {
    id: "linkedin",
    async post({ deps, context, payload }) {
      const personUrn = resolveAuthorUrn(context.connection);
      const mediaDescriptors = payload.media ?? [];

      let uploadedAssets: UploadedAsset[] = [];
      if (mediaDescriptors.length > 0) {
        uploadedAssets = await uploadMediaAssets({
          accessToken: context.accessToken,
          fileService: deps.fileService,
          mediaDescriptors,
          personUrn,
        });
      }

      const response = await publishPost({
        accessToken: context.accessToken,
        personUrn,
        payload,
        uploadedAssets,
      });

      return {
        shareUrn: response.postUrn,
        rawResponse: response.raw,
      };
    },
  };
}

function resolveAuthorUrn(connection: ConnectRow): string {
  const metadata = connection.metadataJson;
  if (metadata && typeof metadata === "object" && "linkedInUrn" in metadata) {
    const { linkedInUrn } = metadata;
    if (typeof linkedInUrn === "string" && linkedInUrn) return linkedInUrn;
  }

  if (connection.providerAccountId) {
    return `urn:li:person:${connection.providerAccountId}`;
  }

  throw new Error("LinkedIn connection is missing a person URN");
}

async function uploadMediaAssets(params: {
  accessToken: string;
  fileService: FileService;
  mediaDescriptors: readonly SocialMediaDescriptor[];
  personUrn: string;
}): Promise<UploadedAsset[]> {
  const results: UploadedAsset[] = [];

  for (const descriptor of params.mediaDescriptors) {
    const download = await params.fileService.downloadS3ToFile(descriptor.s3Path);
    if (download.isErr()) {
      throw download.error;
    }

    const localPath = download.value;
    try {
      const extension = localPath.split(".").pop()?.toLowerCase() ?? "";
      const mediaType = descriptor.mediaType ?? determineMediaType(extension);
      const upload = { accessToken: params.accessToken, personUrn: params.personUrn, localPath };
      const assetUrn =
        mediaType === "video"
          ? await uploadVideo(upload)
          : await uploadSinglePart(upload, mediaType, extension);

      results.push({
        assetUrn,
        mediaType,
        title: descriptor.title,
        description: descriptor.description,
      });
    } finally {
      await unlink(localPath).catch(() => undefined);
    }
  }

  return results;
}

function determineMediaType(extension: string): SocialMediaType {
  if (!extension) {
    throw new Error("Unable to determine media type from file extension");
  }
  if (imageMimeTypes.has(extension)) return "image";
  if (videoExtensions.has(extension)) return "video";
  if (documentMimeTypes.has(extension)) return "document";
  throw new Error(`Unsupported media extension: ${extension}`);
}

async function uploadSinglePart(
  params: UploadParams,
  kind: "image" | "document",
  extension: string
): Promise<string> {
  const initResponse = await fetch(kind === "image" ? IMAGES_URL : DOCUMENTS_URL, {
    method: "POST",
    headers: getApiHeaders(params.accessToken),
    body: JSON.stringify({ initializeUploadRequest: { owner: params.personUrn } }),
  });

  if (!initResponse.ok) {
    const errorText = await initResponse.text().catch(() => "");
    throw new Error(
      `LinkedIn ${kind} upload initialization failed: ${initResponse.status} ${errorText}`
    );
  }

  const { value } = (await initResponse.json()) as {
    value: { uploadUrl: string; image?: string; document?: string };
  };
  const assetUrn = value[kind];
  if (!value.uploadUrl || !assetUrn) {
    throw new Error(`LinkedIn ${kind} initialization response missing required fields`);
  }

  const mimeTypes = kind === "image" ? imageMimeTypes : documentMimeTypes;
  await uploadBinaryToLinkedIn({
    uploadUrl: value.uploadUrl,
    localPath: params.localPath,
    mimeType: mimeTypes.get(extension) ?? "application/octet-stream",
  });

  return assetUrn;
}

async function uploadVideo(params: UploadParams): Promise<string> {
  const { size: fileSizeBytes } = await stat(params.localPath);

  const initResponse = await fetch(VIDEOS_URL, {
    method: "POST",
    headers: getApiHeaders(params.accessToken),
    body: JSON.stringify({
      initializeUploadRequest: {
        owner: params.personUrn,
        fileSizeBytes,
        uploadCaptions: false,
        uploadThumbnail: false,
      },
    }),
  });

  if (!initResponse.ok) {
    const errorText = await initResponse.text().catch(() => "");
    throw new Error(
      `LinkedIn video upload initialization failed: ${initResponse.status} ${errorText}`
    );
  }

  const initJson = (await initResponse.json()) as VideoInitResponse;
  const { uploadInstructions, video, uploadToken } = initJson.value;

  if (!uploadInstructions || !video || !uploadToken) {
    throw new Error("LinkedIn video initialization response missing required fields");
  }

  const uploadedPartIds = await uploadVideoMultipart({
    localPath: params.localPath,
    uploadInstructions,
  });

  await finalizeVideoUpload({
    accessToken: params.accessToken,
    video,
    uploadToken,
    uploadedPartIds,
  });

  return video;
}

async function uploadVideoMultipart(params: {
  localPath: string;
  uploadInstructions: VideoInitResponse["value"]["uploadInstructions"];
}): Promise<string[]> {
  const uploadedPartIds: string[] = [];

  for (const instruction of params.uploadInstructions) {
    const chunkStream = createReadStream(params.localPath, {
      start: instruction.firstByte,
      end: instruction.lastByte,
    });

    const uploadResponse = await fetch(instruction.uploadUrl, {
      method: "PUT",
      headers: {
        "Content-Type": "application/octet-stream",
      },
      body: chunkStream,
      duplex: "half",
    });

    if (!uploadResponse.ok) {
      const errorText = await uploadResponse.text().catch(() => "");
      throw new Error(`LinkedIn video part upload failed: ${uploadResponse.status} ${errorText}`);
    }

    const etag = uploadResponse.headers.get("etag");
    if (!etag) {
      throw new Error("LinkedIn video part upload response missing ETag header");
    }

    uploadedPartIds.push(etag.replace(/"/g, ""));
  }

  return uploadedPartIds;
}

async function finalizeVideoUpload(params: {
  accessToken: string;
  video: string;
  uploadToken: string;
  uploadedPartIds: string[];
}): Promise<void> {
  const response = await fetch(VIDEOS_FINALIZE_URL, {
    method: "POST",
    headers: getApiHeaders(params.accessToken),
    body: JSON.stringify({
      finalizeUploadRequest: {
        video: params.video,
        uploadToken: params.uploadToken,
        uploadedPartIds: params.uploadedPartIds,
      },
    }),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    throw new Error(`LinkedIn video finalize failed: ${response.status} ${errorText}`);
  }
}

async function uploadBinaryToLinkedIn(params: {
  uploadUrl: string;
  localPath: string;
  mimeType: string;
}): Promise<void> {
  const uploadResponse = await fetch(params.uploadUrl, {
    method: "PUT",
    headers: {
      "Content-Type": params.mimeType,
    },
    body: createReadStream(params.localPath),
    duplex: "half",
  });

  if (!uploadResponse.ok) {
    const errorText = await uploadResponse.text().catch(() => "");
    throw new Error(`LinkedIn media upload failed: ${uploadResponse.status} ${errorText}`);
  }
}

async function publishPost(params: {
  accessToken: string;
  personUrn: string;
  payload: SocialPostPayload;
  uploadedAssets: UploadedAsset[];
}): Promise<{ postUrn?: string; raw: unknown }> {
  const body = buildPostBody(params);

  const response = await fetch(POSTS_URL, {
    method: "POST",
    headers: getApiHeaders(params.accessToken),
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    throw new Error(`LinkedIn post failed: ${response.status} ${errorText}`);
  }

  const postUrn = response.headers.get("x-restli-id") ?? undefined;
  const raw = await safeJson(response);

  return { postUrn, raw };
}

/**
 * Escapes special characters in text for LinkedIn's post commentary field.
 * LinkedIn requires certain characters to be backslash-escaped.
 * Preserves mentions (@[Name](urn:li:...)) and hashtag templates ({hashtag|#|tag}).
 * Converts simple hashtags (#tag) to the template format.
 * @see https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/little-text-format
 */
export function escapeLinkedInText(text: string): string {
  // MentionElement: @[FallbackText](urn:li:...)
  const mentionPattern = /@\[[^\]]*\]\(urn:li:[^)]+\)/g;
  // HashtagTemplate: {hashtag|#|text} or {hashtag|＃|text} (with optional escaped #)
  const hashtagTemplatePattern = /\{hashtag\|\\?[#＃]\|[^}]+\}/g;
  // Simple hashtag: #word (must start with a letter, not digit-only)
  const simpleHashtagPattern =
    /#([a-zA-Z\u00C0-\u024F\u1E00-\u1EFF][\w\u00C0-\u024F\u1E00-\u1EFF]*)/g;

  // Store matches in array, use index-based placeholders with null character delimiters
  const preserved: string[] = [];

  const createPlaceholder = (content: string): string => {
    const index = preserved.length;
    preserved.push(content);
    return `\x00${index}\x00`;
  };

  let result = text
    .replace(mentionPattern, createPlaceholder)
    .replace(hashtagTemplatePattern, createPlaceholder)
    .replace(simpleHashtagPattern, (_match, tag: string) =>
      createPlaceholder(`{hashtag|\\#|${tag}}`)
    );

  result = result.replace(/[\\|{}@[\]()<>#*_~]/g, (character) => `\\${character}`);

  // biome-ignore lint/suspicious/noControlCharactersInRegex: null chars are intentional placeholders
  result = result.replace(/\x00(\d+)\x00/g, (_match, index: string) => preserved[Number(index)]);

  return result;
}

function buildPostBody(params: {
  personUrn: string;
  payload: SocialPostPayload;
  uploadedAssets: UploadedAsset[];
}): Record<string, unknown> {
  const { personUrn, payload, uploadedAssets } = params;

  const basePost = {
    author: personUrn,
    commentary: escapeLinkedInText(payload.text),
    visibility: payload.visibility,
    distribution: {
      feedDistribution: "MAIN_FEED",
      targetEntities: [],
      thirdPartyDistributionChannels: [],
    },
    lifecycleState: "PUBLISHED",
    isReshareDisabledByAuthor: false,
  };

  if (uploadedAssets.length === 0) {
    return basePost;
  }

  if (uploadedAssets.length > 1) {
    throw new Error("LinkedIn Posts API currently supports only a single media asset per post");
  }

  const asset = uploadedAssets[0];

  const mediaContent: Record<string, unknown> = {
    id: asset.assetUrn,
  };

  if (asset.title) {
    mediaContent.title = asset.title;
  }

  if (asset.description && asset.mediaType === "image") {
    mediaContent.altText = asset.description;
  }

  return {
    ...basePost,
    content: {
      media: mediaContent,
    },
  };
}

async function safeJson(response: globalThis.Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}
