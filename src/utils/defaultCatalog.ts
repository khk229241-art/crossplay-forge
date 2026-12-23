import type { CatalogPayload, PaperVersionOption, PluginAssetInfo } from '../types/server';

/**
 * 내장 표준 카탈로그 (GitHub Pages 정적 배포용 폴백)
 *
 * - GitHub Pages 에서는 `/api/catalog` 백엔드가 없으므로, 브라우저가 PaperMC 공식 Fill v3 API 를
 *   직접 호출해 실시간 목록을 가져오고, 그것도 실패(타임아웃·CORS·오프라인)하면 이 내장 목록을 사용한다.
 * - 아래 PaperMC 버전·빌드 번호·다운로드 URL 은 2026-12-22(KST) Fill v3 API
 *   (`https://fill.papermc.io/v3/projects/paper/versions/{version}/builds`)에서 실제로 확인한
 *   STABLE 빌드만 담았다. (알파 채널뿐인 26.4.x 는 기본 목록에서 제외)
 * - 플러그인 메타데이터는 같은 날 GeyserMC API / Modrinth API 에서 확인한 최신 값이다.
 *   (spark 는 Modrinth 에 paper/spigot 로더 빌드가 없어 기존 server.ts 폴백 값을 그대로 둔다)
 * - TAB (NEZNAMY, Modrinth slug `tab-was-taken`, project id `gG7VFbG0`) 은 2026-12-23 Modrinth API 로
 *   실제 확인한 6.3.0 빌드 2종을 담았다. Paper 1.20.5~1.21.4 구간만 전용 jar(qR1tZ2Vf)를 쓰고,
 *   그 외(1.20.4 · 1.21.5~ · 26.x)는 통합 jar(mhcHVbI0)를 쓴다 — `resolveTabAsset()` 참고.
 */
const STATIC_FETCHED_AT = '2026-12-22T00:00:00.000Z';

const PAPER_VERSIONS: PaperVersionOption[] = [
  {
    version: '26.3',
    latestBuild: 277,
    downloadUrl:
      'https://fill-data.papermc.io/v1/objects/7b1ede07ecd07adea3b6fa1f6438a4e05c9ad7884306f9f91529e702be66c425/paper-26.3-277.jar',
    fileName: 'paper-26.3-277.jar',
    recommendedJava: 21,
  },
  {
    version: '26.2',
    latestBuild: 135,
    downloadUrl:
      'https://fill-data.papermc.io/v1/objects/ef3dbc68b013deafdbbee3bebf1ba351671ebcda94a8f136809b7532d5ba2fe1/paper-26.2-135.jar',
    fileName: 'paper-26.2-135.jar',
    recommendedJava: 21,
  },
  {
    version: '26.1.2',
    latestBuild: 74,
    downloadUrl:
      'https://fill-data.papermc.io/v1/objects/1d70b1dab9cf4a6de615209a536f3a45a2186240253c428213ce2188ab95e5f7/paper-26.1.2-74.jar',
    fileName: 'paper-26.1.2-74.jar',
    recommendedJava: 21,
  },
  {
    version: '1.21.11',
    latestBuild: 133,
    downloadUrl:
      'https://fill-data.papermc.io/v1/objects/2b1e11c038d4ea44d7932c3bbd00c41b120f7e5b7824dd008fdc4dd18e5e8db1/paper-1.21.11-133.jar',
    fileName: 'paper-1.21.11-133.jar',
    recommendedJava: 21,
  },
  {
    version: '1.21.8',
    latestBuild: 60,
    downloadUrl:
      'https://fill-data.papermc.io/v1/objects/8de7c52c3b02403503d16fac58003f1efef7dd7a0256786843927fa92ee57f1e/paper-1.21.8-60.jar',
    fileName: 'paper-1.21.8-60.jar',
    recommendedJava: 21,
  },
  {
    version: '1.21.4',
    latestBuild: 232,
    downloadUrl:
      'https://fill-data.papermc.io/v1/objects/5ee4f542f628a14c644410b08c94ea42e772ef4d29fe92973636b6813d4eaffc/paper-1.21.4-232.jar',
    fileName: 'paper-1.21.4-232.jar',
    recommendedJava: 21,
  },
  {
    version: '1.21.1',
    latestBuild: 133,
    downloadUrl:
      'https://fill-data.papermc.io/v1/objects/39bd8c00b9e18de91dcabd3cc3dcfa5328685a53b7187a2f63280c22e2d287b9/paper-1.21.1-133.jar',
    fileName: 'paper-1.21.1-133.jar',
    recommendedJava: 21,
  },
  {
    version: '1.20.4',
    latestBuild: 499,
    downloadUrl:
      'https://fill-data.papermc.io/v1/objects/cabed3ae77cf55deba7c7d8722bc9cfd5e991201c211665f9265616d9fe5c77b/paper-1.20.4-499.jar',
    fileName: 'paper-1.20.4-499.jar',
    recommendedJava: 17,
  },
];

/**
 * 실제 PaperMC 버전 목록에서 지원 버전 범위 문구를 동적으로 만든다.
 *
 * - 1.x 계열: 가장 낮은 버전 ~ 가장 높은 마이너 버전의 `x` (예: 1.20.4–1.21.x)
 * - 26.x 처럼 1.x 가 아닌 주 버전: `${major}.x` (예: 26.x)
 * - 목록이 바뀌면 배지 문구도 자동으로 따라가므로 드롭다운과 항상 일치한다.
 *
 * 예) ['26.3','26.2','26.1.2','1.21.11','1.21.8','1.21.4','1.21.1','1.20.4']
 *   → 'PaperMC 1.20.4–1.21.x · 26.x'
 */
export function formatPaperVersionRange(versions: readonly string[]): string {
  const parsed = versions
    .map((raw) => String(raw || '').trim())
    .map((raw) => {
      const m = /^(\d+)\.(\d+)(?:\.(\d+))?/.exec(raw);
      if (!m) return null;
      return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3] ?? 0) };
    })
    .filter(
      (v): v is { major: number; minor: number; patch: number } => v !== null
    );
  if (parsed.length === 0) return 'PaperMC';

  const parts: string[] = [];
  const legacy = parsed.filter((v) => v.major === 1);
  if (legacy.length > 0) {
    const min = [...legacy].sort((a, b) => a.minor - b.minor || a.patch - b.patch)[0];
    const maxMinor = Math.max(...legacy.map((v) => v.minor));
    parts.push(
      min.minor === maxMinor
        ? `1.${maxMinor}.x`
        : `1.${min.minor}.${min.patch}–1.${maxMinor}.x`
    );
  }
  const modernMajors = Array.from(
    new Set(parsed.filter((v) => v.major !== 1).map((v) => v.major))
  ).sort((a, b) => a - b);
  for (const major of modernMajors) {
    parts.push(`${major}.x`);
  }
  return `PaperMC ${parts.join(' · ')}`;
}

/** 지원 버전 배지용 전체 문구 — 실제 PaperMC 버전 목록 + Bedrock NetherNet 안내 */
export function buildSupportedVersionLabel(versions: readonly string[]): string {
  return `${formatPaperVersionRange(versions)} · Bedrock 26.60+ (NetherNet)`;
}

/** 내장 표준 카탈로그의 실제 버전 목록에서 파생한 지원 버전 요약(정적 폴백·초기 배지용) */
export const SUPPORTED_VERSION_SUMMARY = buildSupportedVersionLabel(
  PAPER_VERSIONS.map((v) => v.version)
);

export const FALLBACK_CATALOG: CatalogPayload = {
  fetchedAt: STATIC_FETCHED_AT,
  source: 'fallback',
  paperVersions: PAPER_VERSIONS,
  geyser: {
    id: 'geyser',
    name: 'Geyser-Spigot',
    version: '2.12.2',
    build: 1351,
    downloadUrl:
      'https://download.geysermc.org/v2/projects/geyser/versions/latest/builds/latest/downloads/spigot',
    fileName: 'Geyser-Spigot.jar',
    summary: '최신 모바일(Bedrock) 패킷을 PC Java 서버로 실시간 변환',
  },
  floodgate: {
    id: 'floodgate',
    name: 'Floodgate-Spigot',
    version: '2.2.5',
    build: 143,
    downloadUrl:
      'https://download.geysermc.org/v2/projects/floodgate/versions/latest/builds/latest/downloads/spigot',
    fileName: 'floodgate-spigot.jar',
    summary: '모바일 유저가 Java 정품 계정 없이도 Xbox 계정만으로 바로 접속',
  },
  viaversion: {
    id: 'viaversion',
    name: 'ViaVersion',
    version: '5.13.3-SNAPSHOT+1172',
    downloadUrl: 'https://cdn.modrinth.com/data/P1OZGk5p/versions/UUpkFVSY/ViaVersion-5.13.3-SNAPSHOT.jar',
    fileName: 'ViaVersion-5.13.3-SNAPSHOT.jar',
    summary: '모바일·PC 클라이언트가 서버보다 신버전이어도 접속 허용',
  },
  viabackwards: {
    id: 'viabackwards',
    name: 'ViaBackwards',
    version: '5.13.2',
    downloadUrl: 'https://cdn.modrinth.com/data/NpvuJQoq/versions/dEwi3U1a/ViaBackwards-5.13.2.jar',
    fileName: 'ViaBackwards-5.13.2.jar',
    summary: '구버전 클라이언트도 최신 서버에 호환 접속',
  },
  skinsrestorer: {
    id: 'skinsrestorer',
    name: 'SkinsRestorer',
    version: '15.12.7',
    downloadUrl: 'https://cdn.modrinth.com/data/TsLS8Py5/versions/kDI5xf0m/SkinsRestorer.jar',
    fileName: 'SkinsRestorer.jar',
    summary: 'PC·모바일·반정품 유저 간 스킨 누락 없이 동기화',
  },
  chunky: {
    id: 'chunky',
    name: 'Chunky',
    version: '1.5.123',
    downloadUrl: 'https://cdn.modrinth.com/data/fALzjamp/versions/OHR5NWjD/Chunky-Paper-1.5.123.jar',
    fileName: 'Chunky-Paper-1.5.123.jar',
    summary: '월드 청크 사전 생성으로 모바일 접속 시 랙 최소화',
  },
  spark: {
    id: 'spark',
    name: 'spark',
    version: '1.10.124',
    downloadUrl: 'https://api.modrinth.com/v2/project/spark/version',
    fileName: 'spark.jar',
    summary: '실시간 TPS/메모리/네트워크 병목 진단 프로파일러',
  },
  tab: {
    id: 'tab',
    name: 'TAB (NEZNAMY)',
    version: '6.3.0',
    downloadUrl: 'https://cdn.modrinth.com/data/gG7VFbG0/versions/mhcHVbI0/TAB%20v6.3.0.jar',
    fileName: 'TAB v6.3.0.jar',
    summary: '접속자 수·핑·TPS·머리말/꼬리말·역할 색상 표시 (Java·Bedrock 공통, 기본 제공)',
  },
  tabLegacy: {
    id: 'tab',
    name: 'TAB (NEZNAMY) · Paper 1.20.5–1.21.4',
    version: '6.3.0',
    downloadUrl:
      'https://cdn.modrinth.com/data/gG7VFbG0/versions/qR1tZ2Vf/TAB%20v6.3.0%20-%20Paper%201.20.5%20-%201.21.4.jar',
    fileName: 'TAB v6.3.0 - Paper 1.20.5 - 1.21.4.jar',
    summary: 'Paper 1.20.5–1.21.4 전용 TAB 빌드 (이 구간만 jar가 따로 배포됨)',
  },
};

/**
 * TAB (NEZNAMY) 은 Paper 1.20.5~1.21.4 구간만 전용 jar를 따로 배포한다.
 * (1.20.4 · 1.21.5~ · 26.x 는 하나의 통합 jar가 해당 버전을 모두 지원한다)
 */
export function isTabLegacyMinecraftVersion(mcVersion: string): boolean {
  const m = /^(\d+)\.(\d+)(?:\.(\d+))?/.exec(String(mcVersion || '').trim());
  if (!m) return false;
  const major = Number(m[1]);
  const minor = Number(m[2]);
  const patch = Number(m[3] ?? 0);
  if (major !== 1) return false;
  // 1.20.5 → 20005, 1.21.4 → 21004 (1.21.5+ 는 통합 빌드가 지원)
  const n = minor * 1000 + patch;
  return n >= 20005 && n <= 21004;
}

/** 선택한 PaperMC 버전에 맞는 TAB (NEZNAMY) 배포본을 고른다. */
export function resolveTabAsset(mcVersion: string, catalog: CatalogPayload): PluginAssetInfo {
  if (isTabLegacyMinecraftVersion(mcVersion) && catalog.tabLegacy?.downloadUrl) {
    return catalog.tabLegacy;
  }
  return catalog.tab ?? catalog.tabLegacy;
}

// ---------------------------------------------------------------------------
// 브라우저 직접 호출 (GitHub Pages 정적 배포용)
// ---------------------------------------------------------------------------

const FILL_API_ROOT = 'https://fill.papermc.io/v3';
const GEYSER_API_ROOT = 'https://download.geysermc.org/v2';
const MODRINTH_API_ROOT = 'https://api.modrinth.com/v2';

const PAPER_PROJECT_TIMEOUT_MS = 6000;
const PAPER_BUILDS_TIMEOUT_MS = 6500;
const PLUGIN_TIMEOUT_MS = 5500;
/** 실시간 목록에서 확인할 후보 버전 수(rc/pre 제외) — 알파 전용 버전은 건너뛰고 STABLE 이 있는 버전만 채택 */
const MAX_PAPER_CANDIDATES = 10;
const MAX_PAPER_VERSIONS = 8;

async function fetchJsonWithTimeout(url: string, timeoutMs: number): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
      // Fill v3 / GeyserMC / Modrinth 모두 `Access-Control-Allow-Origin: *` 를 응답한다(실측).
      mode: 'cors',
      credentials: 'omit',
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return (await res.json()) as unknown;
  } finally {
    clearTimeout(timer);
  }
}

interface FillBuild {
  id?: number;
  channel?: string;
  downloads?: Record<string, { name?: string; url?: string } | undefined>;
}

interface ModrinthVersion {
  version_number?: string;
  files?: Array<{ url?: string; filename?: string; primary?: boolean }>;
}

function flattenPaperVersions(versionsObj: Record<string, string[]> | undefined): string[] {
  const out: string[] = [];
  for (const group of Object.values(versionsObj || {})) {
    if (!Array.isArray(group)) continue;
    for (const version of group) {
      if (typeof version !== 'string') continue;
      if (/-(rc|pre|snapshot)/i.test(version)) continue;
      if (!out.includes(version)) out.push(version);
    }
  }
  return out;
}

async function fetchBrowserPaperVersions(candidates: string[]): Promise<PaperVersionOption[]> {
  const results = await Promise.allSettled(
    candidates.map((ver) =>
      fetchJsonWithTimeout(
        `${FILL_API_ROOT}/projects/paper/versions/${encodeURIComponent(ver)}/builds`,
        PAPER_BUILDS_TIMEOUT_MS
      )
    )
  );

  const versions: PaperVersionOption[] = [];
  let latestAnyChannel: PaperVersionOption | null = null;

  results.forEach((result, idx) => {
    if (result.status !== 'fulfilled' || !Array.isArray(result.value)) return;
    const builds = result.value as FillBuild[];
    if (builds.length === 0) return;

    const buildOption = (build: FillBuild): PaperVersionOption | null => {
      const dl = build.downloads?.['server:default'] ?? build.downloads?.['server:mojang'];
      if (!dl?.url || !dl?.name) return null;
      const ver = candidates[idx];
      return {
        version: ver,
        latestBuild: build.id || 1,
        downloadUrl: dl.url,
        fileName: dl.name,
        recommendedJava: ver.startsWith('1.20.4') || ver.startsWith('1.20.1') || ver.startsWith('1.19') ? 17 : 21,
      };
    };

    // 안정(STABLE) 빌드 우선. 알파 채널만 있는 버전은 기본 목록에 넣지 않는다.
    const stable = builds.find((b) => !b.channel || String(b.channel).toUpperCase() === 'STABLE');
    if (stable && versions.length < MAX_PAPER_VERSIONS) {
      const opt = buildOption(stable);
      if (opt) versions.push(opt);
    }
    if (!latestAnyChannel) {
      latestAnyChannel = buildOption(builds[0]);
    }
  });

  if (versions.length > 0) return versions;
  return latestAnyChannel ? [latestAnyChannel] : [];
}

async function fetchBrowserGeyserPlugin(
  project: 'geyser' | 'floodgate',
  fallback: PluginAssetInfo
): Promise<PluginAssetInfo> {
  try {
    const data = await fetchJsonWithTimeout(
      `${GEYSER_API_ROOT}/projects/${project}/versions/latest/builds/latest`,
      PLUGIN_TIMEOUT_MS
    );
    if (!data || typeof data !== 'object') return fallback;
    const latest = data as {
      version?: string;
      build?: number;
      downloads?: { spigot?: { name?: string } };
    };
    return {
      ...fallback,
      version: latest.version || fallback.version,
      build: latest.build || fallback.build,
      fileName: latest.downloads?.spigot?.name || fallback.fileName,
    };
  } catch {
    return fallback;
  }
}

async function fetchBrowserModrinthPlugin(
  slug: string,
  fallback: PluginAssetInfo,
  gameVersion?: string
): Promise<PluginAssetInfo> {
  try {
    const gameFilter = gameVersion
      ? `&game_versions=${encodeURIComponent(JSON.stringify([gameVersion]))}`
      : '';
    const data = await fetchJsonWithTimeout(
      `${MODRINTH_API_ROOT}/project/${slug}/version?loaders=%5B%22paper%22%2C%22spigot%22%5D${gameFilter}`,
      PLUGIN_TIMEOUT_MS
    );
    if (Array.isArray(data) && data.length > 0) {
      const latest = data[0] as ModrinthVersion;
      const file = latest.files?.find((f) => f.primary) ?? latest.files?.[0];
      if (file?.url && file?.filename) {
        return {
          ...fallback,
          // TAB 처럼 한 버전 번호에 여러 빌드가 있으면 `6.3.0,1.20.5-1.21.4` 형태 → 표시용은 `6.3.0`
          version: (latest.version_number || fallback.version).split(',')[0],
          downloadUrl: file.url,
          fileName: file.filename,
        };
      }
    }
  } catch {
    // 내장 값 유지
  }
  return fallback;
}

/**
 * GitHub Pages(정적 배포)에서 브라우저가 공식 API 들을 직접 호출해 카탈로그를 만든다.
 * - PaperMC Fill v3: 프로젝트 버전 목록 → 상위 후보들의 최신 STABLE 빌드
 * - GeyserMC API: Geyser / Floodgate 최신 빌드
 * - Modrinth API: ViaVersion / ViaBackwards / SkinsRestorer / Chunky / spark / TAB (통합 + 1.20.5~1.21.4)
 * 하나라도 실패하면 해당 항목은 내장 표준 카탈로그 값으로 채우고,
 * PaperMC 버전 목록 자체를 얻지 못하면 null 을 돌려준다(호출부가 내장 카탈로그 유지).
 */
export async function fetchBrowserCatalog(): Promise<CatalogPayload | null> {
  let candidates: string[];
  try {
    const paperProject = await fetchJsonWithTimeout(
      `${FILL_API_ROOT}/projects/paper`,
      PAPER_PROJECT_TIMEOUT_MS
    );
    const versionsObj = (paperProject as { versions?: Record<string, string[]> } | null)?.versions;
    candidates = flattenPaperVersions(versionsObj).slice(0, MAX_PAPER_CANDIDATES);
  } catch {
    return null;
  }
  if (candidates.length === 0) return null;

  const [paperVersions, geyser, floodgate, viaversion, viabackwards, skinsrestorer, chunky, spark, tab, tabLegacy] =
    await Promise.all([
      fetchBrowserPaperVersions(candidates).catch(() => [] as PaperVersionOption[]),
      fetchBrowserGeyserPlugin('geyser', FALLBACK_CATALOG.geyser),
      fetchBrowserGeyserPlugin('floodgate', FALLBACK_CATALOG.floodgate),
      fetchBrowserModrinthPlugin('viaversion', FALLBACK_CATALOG.viaversion),
      fetchBrowserModrinthPlugin('viabackwards', FALLBACK_CATALOG.viabackwards),
      fetchBrowserModrinthPlugin('skinsrestorer', FALLBACK_CATALOG.skinsrestorer),
      fetchBrowserModrinthPlugin('chunky', FALLBACK_CATALOG.chunky),
      fetchBrowserModrinthPlugin('spark', FALLBACK_CATALOG.spark),
      // TAB 은 버전 구간별로 jar가 달라서 두 구간을 각각 조회한다 (기본 버전 1.21.11 / 구간 1.20.5~1.21.4)
      fetchBrowserModrinthPlugin('tab-was-taken', FALLBACK_CATALOG.tab, '1.21.11'),
      fetchBrowserModrinthPlugin('tab-was-taken', FALLBACK_CATALOG.tabLegacy, '1.21.4'),
    ]);

  if (paperVersions.length === 0) return null;

  return {
    fetchedAt: new Date().toISOString(),
    source: 'live',
    paperVersions,
    geyser,
    floodgate,
    viaversion,
    viabackwards,
    skinsrestorer,
    chunky,
    spark,
    tab,
    tabLegacy,
  };
}
