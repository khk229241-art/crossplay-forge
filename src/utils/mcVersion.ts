/**
 * 마인크래프트 Java 버전 문자열 공용 유틸 (웹앱 · ZIP 생성 · UI 공용 단일 출처)
 *
 * - 직접 입력 버전 검증: `^\d+\.\d+(?:\.\d+)?$` 만 허용 (예: 1.21.1, 1.21.2, 1.20.1,
 *   1.12.2, 1.7.10, 26.1.2). 셸 인젝션 문자(`;`, 공백, `|`, `&`, `$`, 따옴표 등)는 전부 차단.
 * - 권장 Java 자동 계산(resolveRecommendedJava):
 *     26.x · 1.20.5+ (1.21.x 포함) → Java 21
 *     1.18 ~ 1.20.4               → Java 17
 *     1.17 / 1.17.1               → Java 16 (Java 17 호환)
 *     1.12 ~ 1.16.5               → Java 11 (구형 모드팩은 Java 8 권장)
 *     1.8 ~ 1.11.x (1.7.10 포함)   → Java 8
 * - NeoForge 26.3 직접 연결 기준(ViaProxy 자동 브리지 대상)과 Geyser 구버전 브리지 안내도 여기서 판정한다.
 */

export type McVersionTuple = [number, number, number];

/** 직접 입력 칸에서 허용하는 유일한 형식 (major.minor[.patch]) */
export const MC_VERSION_INPUT_RE = /^(\d{1,4})\.(\d{1,4})(?:\.(\d{1,4}))?$/;

/** 버전 비교용 파서 — 형식이 맞지 않으면 null */
export function parseMcVersionTuple(raw: string): McVersionTuple | null {
  const text = String(raw ?? '').trim();
  if (!MC_VERSION_INPUT_RE.test(text)) return null;
  const m = MC_VERSION_INPUT_RE.exec(text);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3] ?? 0)];
}

/** 직접 입력 값이 안전한 버전 형식인지 */
export function isValidMcVersionInput(raw: string): boolean {
  return parseMcVersionTuple(raw) !== null;
}

/** 앞뒤 공백만 제거한다. 형식에 맞지 않으면 원문(trim)을 그대로 돌려준다. */
export function normalizeMcVersionInput(raw: string): string {
  return String(raw ?? '').trim();
}

export function compareMcVersions(a: string, b: string): number {
  const ta = parseMcVersionTuple(a);
  const tb = parseMcVersionTuple(b);
  if (!ta && !tb) return 0;
  if (!ta) return -1;
  if (!tb) return 1;
  for (let i = 0; i < 3; i += 1) {
    if (ta[i] !== tb[i]) return ta[i] - tb[i];
  }
  return 0;
}

/**
 * 선택한 마인크래프트 버전의 권장 Java 버전 (8 / 11 / 16 / 17 / 21).
 * 해석할 수 없는 문자열이면 최신 기준(21)을 돌려준다.
 */
export function resolveRecommendedJava(version: string): number {
  const t = parseMcVersionTuple(version);
  if (!t) return 21;
  const [major, minor, patch] = t;
  if (major >= 26) return 21;
  if (major !== 1) return 21;
  if (minor >= 21) return 21;
  if (minor === 20) return patch >= 5 ? 21 : 17;
  if (minor === 18 || minor === 19) return 17;
  if (minor === 17) return 16;
  if (minor >= 12) return 11;
  return 8;
}

/** 권장 Java 안내 문구 (UI · 문서 · 배치파일 주석 공용) */
export function describeRecommendedJava(version: string): string {
  const java = resolveRecommendedJava(version);
  const t = parseMcVersionTuple(version);
  if (java === 21) return 'Java 21 이상';
  if (java === 17) return 'Java 17 이상';
  if (java === 16) return 'Java 16 (Java 17도 호환)';
  if (java === 11) {
    if (t && t[0] === 1 && t[1] <= 16) return 'Java 11 이상 (구형 모드팩은 Java 8 권장)';
    return 'Java 11 이상';
  }
  return 'Java 8';
}

/** 1.12 ~ 1.16.5 구간 — 구형 모드팩은 Java 8 을 요구하는 경우가 많다 */
export function isLegacyJava8Era(version: string): boolean {
  const t = parseMcVersionTuple(version);
  if (!t) return false;
  return t[0] === 1 && t[1] >= 12 && t[1] <= 16;
}

/** NeoForge 직접(Geyser-NeoForge) 기준 26.3 미만 → ViaProxy + Geyser-ViaProxy 자동 브리지 대상 */
export function requiresViaProxyBridge(version: string): boolean {
  const t = parseMcVersionTuple(version);
  if (!t) return false;
  return t[0] === 1 || (t[0] === 26 && (t[1] < 3 || (t[1] === 3 && t[2] < 0)));
}

/** 26.3 보다 높은 버전 (26.4 등) — 직접 연결이지만 핀(26.3 기준) 호환 여부 수동 확인 필요 */
export function isAboveNeoForgeTarget(version: string): boolean {
  const t = parseMcVersionTuple(version);
  if (!t) return false;
  if (t[0] === 1) return false;
  return t[0] > 26 || (t[0] === 26 && (t[1] > 3 || (t[1] === 3 && t[2] > 0)));
}

/**
 * 1.16.5 이하 구버전 — 최신 Geyser-Spigot 직결은 제한적이라 ViaProxy + Geyser-ViaProxy 브리지가 필요하다.
 */
export function isLegacyGeyserBridgeRequired(version: string): boolean {
  const t = parseMcVersionTuple(version);
  if (!t) return false;
  if (t[0] !== 1) return false;
  if (t[1] < 16) return true;
  if (t[1] === 16) return t[2] <= 5;
  return false;
}

/** TAB 6.3.0 전용 빌드(Paper 1.20.5~1.21.4) 구간 */
export function isTabLegacyBuildVersion(version: string): boolean {
  const t = parseMcVersionTuple(version);
  if (!t) return false;
  if (t[0] !== 1) return false;
  if (t[1] === 20) return t[2] >= 5; // 1.20.5 · 1.20.6
  if (t[1] === 21) return t[2] <= 4; // 1.21 ~ 1.21.4
  return false;
}

/** Chunky 1.5.123 최신 빌드는 26.x 전용 — 구버전은 Modrinth 버전별 빌드를 따로 받아야 한다 */
export function isChunkyLatestCompatible(version: string): boolean {
  const t = parseMcVersionTuple(version);
  if (!t) return false;
  return t[0] >= 26;
}

export interface McVersionSupportInfo {
  /** 형식이 안전한 버전 문자열인지 */
  valid: boolean;
  version: string;
  recommendedJava: number;
  javaLabel: string;
  /** 26.3 미만 → ViaProxy + Geyser-ViaProxy 자동 브리지 대상 */
  viaProxyBridge: boolean;
  /** 1.16.5 이하 → Geyser 직결 제한, ViaProxy 브리지 필수 */
  legacyGeyserBridge: boolean;
  /** 1.12~1.16.5 구형 모드팩 Java 8 권장 구간 */
  legacyJava8Era: boolean;
  /** TAB 전용 빌드(1.20.5~1.21.4) 구간 */
  tabLegacyBuild: boolean;
  /** Chunky 최신 빌드(26.x 전용) 호환 여부 */
  chunkyLatestCompatible: boolean;
  /** 26.3 초과 — 핀 호환 수동 확인 필요 */
  aboveTarget: boolean;
}

export function getMcVersionSupportInfo(rawVersion: string): McVersionSupportInfo {
  const version = normalizeMcVersionInput(rawVersion);
  const valid = isValidMcVersionInput(version);
  return {
    valid,
    version,
    recommendedJava: resolveRecommendedJava(version),
    javaLabel: describeRecommendedJava(version),
    viaProxyBridge: requiresViaProxyBridge(version),
    legacyGeyserBridge: isLegacyGeyserBridgeRequired(version),
    legacyJava8Era: isLegacyJava8Era(version),
    tabLegacyBuild: isTabLegacyBuildVersion(version),
    chunkyLatestCompatible: isChunkyLatestCompatible(version),
    aboveTarget: isAboveNeoForgeTarget(version),
  };
}

/**
 * PaperMC Fill v3 에서 확인된, STABLE 빌드가 없는(ALPHA 만 있는) 버전 — 직접 입력 시 안내용.
 * 2026-12-24 KST Fill v3 실측: 26.4/26.4.1 · 26.1.1 · 1.21.5 · 1.21.9 는 ALPHA 전용.
 */
export const PAPER_ALPHA_ONLY_VERSIONS: readonly string[] = ['26.4', '26.4.1', '26.1.1', '1.21.5', '1.21.9'];

/** PaperMC Fill v3 에 버전 자체가 없는(404) 버전 — 2026-12-24 실측: 1.21.2 · 1.20.3 */
export const PAPER_UNAVAILABLE_VERSIONS: readonly string[] = ['1.21.2', '1.20.3'];
