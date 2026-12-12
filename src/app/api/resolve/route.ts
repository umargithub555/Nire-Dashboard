import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const maxDuration = 10; // Free Vercel Hobby safe

const MOBILE_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, x-api-key',
};

interface MediaVariant {
  id: string;
  quality: string;
  label: string;
  url: string;
  type: 'video' | 'image';
  isHd?: boolean;
  sizeBytes?: number;
  headers?: Record<string, string>;
  filename: string;
}

interface MediaItem {
  id: string;
  type: 'video' | 'image';
  url: string;
  thumbnail?: string;
  quality: string;
  filename: string;
  headers?: Record<string, string>;
  variants?: MediaVariant[];
}

function isAuthorized(req: NextRequest): boolean {
  const expectedKey = process.env.SM_DOWNLOADER_API_KEY;
  if (!expectedKey) return true;
  return req.headers.get('x-api-key') === expectedKey;
}

function detectPlatform(url: string): 'instagram' | 'facebook' | 'tiktok' | 'unknown' {
  try {
    const parsed = new URL(url.startsWith('http') ? url : `https://${url}`);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'instagram.com' || host.endsWith('.instagram.com') || host === 'instagr.am') {
      return 'instagram';
    }
    if (
      host === 'facebook.com' ||
      host.endsWith('.facebook.com') ||
      host === 'fb.watch' ||
      host === 'fb.com' ||
      host === 'fb.gg'
    ) {
      return 'facebook';
    }
    if (
      host === 'tiktok.com' ||
      host.endsWith('.tiktok.com') ||
      host === 'vm.tiktok.com' ||
      host === 'vt.tiktok.com'
    ) {
      return 'tiktok';
    }
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

function unescapeJsonUrl(raw: string): string {
  return raw
    .replace(/\\\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\\\\//g, '/')
    .replace(/\\\//g, '/')
    .replace(/&amp;/g, '&')
    .trim();
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)));
}

function sanitizeFilename(raw: string, ext: string): string {
  const cleanBase = String(raw || 'media')
    .replace(/[^a-zA-Z0-9_\-\s]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 48);
  const suffix = Date.now().toString(36).slice(-5);
  return `${cleanBase || 'media'}_${suffix}.${ext}`;
}

async function resolveTikTok(url: string) {
  const apiUrl = `https://www.tikwm.com/api/?url=${encodeURIComponent(url)}&hd=1`;
  const res = await fetch(apiUrl, {
    headers: { 'User-Agent': MOBILE_UA, Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`TikTok resolver HTTP ${res.status}`);

  const json = await res.json();
  if (json.code !== 0 || !json.data) {
    throw new Error(json.msg || 'Could not extract TikTok post.');
  }

  const d = json.data;
  const title = String(d.title || 'TikTok Video').trim().slice(0, 90);
  const author = d.author?.unique_id ? `@${d.author.unique_id}` : d.author?.nickname;
  const thumbnail: string | undefined = d.cover || d.origin_cover;

  if (Array.isArray(d.images) && d.images.length > 0) {
    const items: MediaItem[] = d.images.map((imgUrl: string, idx: number) => ({
      id: `tt_img_${idx}`,
      type: 'image',
      url: imgUrl,
      thumbnail: imgUrl,
      quality: 'Original',
      filename: sanitizeFilename(`tiktok_${idx + 1}_${title}`, 'jpg'),
    }));
    return { platform: 'tiktok', title, author, thumbnail: thumbnail || d.images[0], items };
  }

  const variants: MediaVariant[] = [];
  if (d.hdplay) {
    variants.push({
      id: 'tt_hd',
      quality: 'HD',
      label: 'HD (No Watermark)',
      url: d.hdplay,
      type: 'video',
      isHd: true,
      sizeBytes: typeof d.hd_size === 'number' ? d.hd_size : undefined,
      filename: sanitizeFilename(`tiktok_hd_${title}`, 'mp4'),
    });
  }
  if (d.play && d.play !== d.hdplay) {
    variants.push({
      id: 'tt_sd',
      quality: 'SD',
      label: 'Standard (No Watermark)',
      url: d.play,
      type: 'video',
      isHd: false,
      sizeBytes: typeof d.size === 'number' ? d.size : undefined,
      filename: sanitizeFilename(`tiktok_${title}`, 'mp4'),
    });
  }

  if (variants.length === 0) throw new Error('No downloadable TikTok video found.');

  return {
    platform: 'tiktok',
    title,
    author,
    thumbnail,
    duration: typeof d.duration === 'number' ? d.duration : undefined,
    items: [
      {
        id: 'tt_video_0',
        type: 'video',
        url: variants[0].url,
        thumbnail,
        quality: variants[0].quality,
        filename: variants[0].filename,
        variants: variants.length > 1 ? variants : undefined,
      },
    ],
  };
}

function extractIgShortcode(url: string): string | null {
  const match = url.match(/instagram\.com\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i);
  return match ? match[1] : null;
}

async function resolveInstagram(url: string) {
  let targetUrl = url;
  if (!extractIgShortcode(targetUrl)) {
    try {
      const redir = await fetch(targetUrl, {
        redirect: 'follow',
        headers: { 'User-Agent': MOBILE_UA },
      });
      if (redir.url) targetUrl = redir.url;
    } catch {
      // keep original url
    }
  }

  const shortcode = extractIgShortcode(targetUrl);
  const items: MediaItem[] = [];
  let title = 'Instagram Post';
  let author: string | undefined;
  let thumbnail: string | undefined;

  if (shortcode) {
    try {
      const gqlBody = new URLSearchParams({
        variables: JSON.stringify({ shortcode }),
        doc_id: '8845758582119845',
      }).toString();

      const gqlRes = await fetch('https://www.instagram.com/graphql/query', {
        method: 'POST',
        headers: {
          'User-Agent': DESKTOP_UA,
          'Content-Type': 'application/x-www-form-urlencoded',
          'X-IG-App-ID': '936619743392459',
          'X-ASBD-ID': '129477',
          'X-CSRFToken': 'missing',
          Origin: 'https://www.instagram.com',
          Referer: `https://www.instagram.com/p/${shortcode}/`,
        },
        body: gqlBody,
      });

      if (gqlRes.ok) {
        const gqlJson = await gqlRes.json().catch(() => null);
        const media = gqlJson?.data?.xdt_shortcode_media;
        if (media) {
          author = media.owner?.username ? `@${media.owner.username}` : undefined;
          const caption = media.edge_media_to_caption?.edges?.[0]?.node?.text || '';
          if (caption) title = String(caption).trim().slice(0, 90);
          thumbnail = media.display_url || media.thumbnail_src;

          const sidecar = media.edge_sidecar_to_children?.edges;
          if (Array.isArray(sidecar) && sidecar.length > 0) {
            sidecar.forEach((edge: any, idx: number) => {
              const node = edge?.node;
              if (!node) return;
              if (node.is_video && node.video_url) {
                items.push({
                  id: `ig_sc_${idx}`,
                  type: 'video',
                  url: unescapeJsonUrl(node.video_url),
                  thumbnail: node.display_url || thumbnail,
                  quality: 'HD',
                  filename: sanitizeFilename(`instagram_${idx + 1}_${title}`, 'mp4'),
                  headers: { Referer: 'https://www.instagram.com/' },
                });
              } else if (node.display_url) {
                items.push({
                  id: `ig_sc_${idx}`,
                  type: 'image',
                  url: unescapeJsonUrl(node.display_url),
                  thumbnail: node.display_url,
                  quality: 'Original',
                  filename: sanitizeFilename(`instagram_${idx + 1}_${title}`, 'jpg'),
                });
              }
            });
          } else if (media.is_video && media.video_url) {
            items.push({
              id: 'ig_vid_0',
              type: 'video',
              url: unescapeJsonUrl(media.video_url),
              thumbnail,
              quality: 'HD',
              filename: sanitizeFilename(`instagram_${title}`, 'mp4'),
              headers: { Referer: 'https://www.instagram.com/' },
            });
          } else if (media.display_url) {
            items.push({
              id: 'ig_img_0',
              type: 'image',
              url: unescapeJsonUrl(media.display_url),
              thumbnail: media.display_url,
              quality: 'Original',
              filename: sanitizeFilename(`instagram_${title}`, 'jpg'),
            });
          }
        }
      }
    } catch {
      // Fall through to embed parser
    }
  }

  if (items.length === 0 && shortcode) {
    try {
      const embedRes = await fetch(
        `https://www.instagram.com/p/${shortcode}/embed/captioned/`,
        {
          headers: {
            'User-Agent': DESKTOP_UA,
            Accept: 'text/html,application/xhtml+xml',
            'Accept-Language': 'en-US,en;q=0.9',
          },
        }
      );
      if (embedRes.ok) {
        const html = await embedRes.text();
        const videoMatch = html.match(/"video_url":"([^"]+)"/);
        const displayMatch = html.match(/"display_url":"([^"]+)"/);
        const imgTagMatch = html.match(
          /<img[^>]+class="EmbeddedMediaImage"[^>]+src="([^"]+)"/i
        );
        const userMatch = html.match(/"username":"([^"]+)"/);
        if (userMatch && !author) author = `@${userMatch[1]}`;

        if (videoMatch) {
          thumbnail = displayMatch ? unescapeJsonUrl(displayMatch[1]) : undefined;
          items.push({
            id: 'ig_embed_vid',
            type: 'video',
            url: unescapeJsonUrl(videoMatch[1]),
            thumbnail,
            quality: 'HD',
            filename: sanitizeFilename(`instagram_${shortcode}`, 'mp4'),
            headers: { Referer: 'https://www.instagram.com/' },
          });
        } else if (displayMatch || imgTagMatch) {
          const imgUrl = decodeHtmlEntities(
            unescapeJsonUrl((displayMatch || imgTagMatch)![1])
          );
          thumbnail = imgUrl;
          items.push({
            id: 'ig_embed_img',
            type: 'image',
            url: imgUrl,
            thumbnail: imgUrl,
            quality: 'Original',
            filename: sanitizeFilename(`instagram_${shortcode}`, 'jpg'),
          });
        }
      }
    } catch {
      // Fall through
    }
  }

  if (items.length === 0) {
    throw new Error('Could not extract Instagram media (ensure post is public).');
  }

  return { platform: 'instagram', title, author, thumbnail: thumbnail || items[0].thumbnail, items };
}

async function resolveFacebook(url: string) {
  const res = await fetch(url, {
    redirect: 'follow',
    headers: {
      'User-Agent': DESKTOP_UA,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
      'Sec-Fetch-Mode': 'navigate',
    },
  });

  if (!res.ok) throw new Error(`Facebook HTTP ${res.status}`);
  const html = await res.text();

  const titleMatch =
    html.match(/<meta[^>]+property="og:title"[^>]+content="([^"]+)"/i) ||
    html.match(/<title>([^<]+)<\/title>/i);
  const title = titleMatch
    ? decodeHtmlEntities(titleMatch[1]).replace(/\s*\|\s*Facebook$/i, '').trim().slice(0, 90)
    : 'Facebook Video';

  const thumbMatch = html.match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i);
  const thumbnail = thumbMatch ? decodeHtmlEntities(thumbMatch[1]) : undefined;

  const hdPatterns = [
    /"browser_native_hd_url":"(https:[^"]+)"/,
    /"playable_url_quality_hd":"(https:[^"]+)"/,
    /"hd_src":"(https:[^"]+)"/,
    /"hd_src_no_ratelimit":"(https:[^"]+)"/,
    /"progressive_url":"(https:[^"]+)"[^}]*"metadata":\{"quality":"HD"/,
  ];
  const sdPatterns = [
    /"browser_native_sd_url":"(https:[^"]+)"/,
    /"playable_url":"(https:[^"]+)"/,
    /"sd_src":"(https:[^"]+)"/,
    /"sd_src_no_ratelimit":"(https:[^"]+)"/,
    /"progressive_url":"(https:[^"]+)"/,
  ];

  let hdUrl: string | null = null;
  let sdUrl: string | null = null;
  for (const rx of hdPatterns) {
    const m = html.match(rx);
    if (m?.[1]) {
      const candidate = unescapeJsonUrl(m[1]);
      if (candidate.startsWith('http')) { hdUrl = candidate; break; }
    }
  }
  for (const rx of sdPatterns) {
    const m = html.match(rx);
    if (m?.[1]) {
      const candidate = unescapeJsonUrl(m[1]);
      if (candidate.startsWith('http')) { sdUrl = candidate; break; }
    }
  }

  const fbHeaders = {
    'User-Agent': DESKTOP_UA,
    Referer: 'https://www.facebook.com/',
    Accept: '*/*',
  };

  const variants: MediaVariant[] = [];
  if (hdUrl) {
    variants.push({
      id: 'fb_hd',
      quality: 'HD',
      label: 'HD Video',
      url: hdUrl,
      type: 'video',
      isHd: true,
      headers: fbHeaders,
      filename: sanitizeFilename(`facebook_hd_${title}`, 'mp4'),
    });
  }
  if (sdUrl && sdUrl !== hdUrl) {
    variants.push({
      id: 'fb_sd',
      quality: 'SD',
      label: 'SD Video',
      url: sdUrl,
      type: 'video',
      isHd: false,
      headers: fbHeaders,
      filename: sanitizeFilename(`facebook_sd_${title}`, 'mp4'),
    });
  }

  if (variants.length > 0) {
    return {
      platform: 'facebook',
      title,
      thumbnail,
      items: [
        {
          id: 'fb_video_0',
          type: 'video',
          url: variants[0].url,
          thumbnail,
          quality: variants[0].quality,
          headers: fbHeaders,
          filename: variants[0].filename,
          variants: variants.length > 1 ? variants : undefined,
        },
      ],
    };
  }

  const photoMatch =
    html.match(/"image":\{"uri":"(https:\\\/\\\/scontent[^"]+)"/) ||
    html.match(/<meta[^>]+property="og:image"[^>]+content="(https:\/\/scontent[^"]+)"/i);

  if (photoMatch?.[1]) {
    const photoUrl = decodeHtmlEntities(unescapeJsonUrl(photoMatch[1]));
    return {
      platform: 'facebook',
      title,
      thumbnail: photoUrl,
      items: [
        {
          id: 'fb_img_0',
          type: 'image',
          url: photoUrl,
          thumbnail: photoUrl,
          quality: 'Original',
          filename: sanitizeFilename(`facebook_${title}`, 'jpg'),
        },
      ],
    };
  }

  throw new Error('Could not extract Facebook media (ensure post is public).');
}

async function resolveUrl(url: string) {
  const platform = detectPlatform(url);
  if (platform === 'tiktok') return resolveTikTok(url);
  if (platform === 'instagram') return resolveInstagram(url);
  if (platform === 'facebook') return resolveFacebook(url);
  throw new Error('Unsupported URL. Supported: Instagram, Facebook, TikTok.');
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: 'Invalid API key' }, { status: 401, headers: CORS_HEADERS });
  }

  const url = req.nextUrl.searchParams.get('url')?.trim() || '';
  if (url) {
    try {
      const result = await resolveUrl(url);
      return NextResponse.json(result, { status: 200, headers: CORS_HEADERS });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to resolve media URL';
      return NextResponse.json({ error: message }, { status: 422, headers: CORS_HEADERS });
    }
  }

  return NextResponse.json(
    { ok: true, service: 'sm-downloader-resolver', version: '1.0.1' },
    { status: 200, headers: CORS_HEADERS }
  );
}

export async function POST(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: 'Invalid API key' }, { status: 401, headers: CORS_HEADERS });
  }

  try {
    const body = await req.json();
    const url = typeof body?.url === 'string' ? body.url.trim() : '';
    if (!url) {
      return NextResponse.json({ error: 'Missing "url" field' }, { status: 400, headers: CORS_HEADERS });
    }

    const result = await resolveUrl(url);
    return NextResponse.json(result, { status: 200, headers: CORS_HEADERS });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to resolve media URL';
    return NextResponse.json({ error: message }, { status: 422, headers: CORS_HEADERS });
  }
}