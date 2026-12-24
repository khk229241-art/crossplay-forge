/**
 * modPrecheck.ts — 모드 변환기 v2 "변환 전 사전 판별" 분류기
 *
 * 변환(특히 AI 호출) 전에 모드 `.jar` 내부 파일 목록을 훑어 3단계로 나눈다.
 *  1) UNSUPPORTED_SKIP    — 즉시 건너뜀 (3D 모델 · 셰이더 · 네이티브 라이브러리) → 시간·AI 토큰 0
 *  2) PARTIAL_BEST_EFFORT — 되는 데까지 부분 변환 (Java 클래스/Mixin → 자산만 추출, 코드는 수동)
 *  3) SUPPORTED           — 전체 변환 가능 (텍스처·언어·사운드·레시피 등 순수 데이터/리소스)
 *
 * 외부 의존성 0 · 순수 함수.
 */

export type ModPrecheckTier = 'UNSUPPORTED_SKIP' | 'PARTIAL_BEST_EFFORT' | 'SUPPORTED';

export type ModPrecheckReason =
  | '3D_MODEL'
  | 'SHADER'
  | 'NATIVE_LIB'
  | 'JAVA_CODE'
  | 'MIXIN'
  | 'ASSET'
  | 'UNKNOWN';

export interface ModPrecheckRule {
  reason: ModPrecheckReason;
  tier: ModPrecheckTier;
  label: string;
  /** 사용자에게 보여 줄 짧은 설명 */
  detail: string;
}

export interface ModPrecheckResult {
  tier: ModPrecheckTier;
  reason: ModPrecheckReason;
  label: string;
  detail: string;
}

export interface ModPrecheckEntry {
  /** `.jar` 내부 경로 (예: assets/mod/textures/entity/dragon.gltf) */
  path: string;
  size?: number;
}

export interface ModPrecheckSummary {
  /** 전체 판정: SUPPORTED / PARTIAL_BEST_EFFORT / UNSUPPORTED_SKIP */
  tier: ModPrecheckTier;
  counts: Record<ModPrecheckTier, number>;
  totalFiles: number;
  /** 즉시 건너뛸 파일 (UNSUPPORTED_SKIP) */
  skipped: Array<ModPrecheckEntry & { result: ModPrecheckResult }>;
  /** 부분 변환 파일 */
  partial: Array<ModPrecheckEntry & { result: ModPrecheckResult }>;
  /** 전체 변환 가능 파일 */
  supported: Array<ModPrecheckEntry & { result: ModPrecheckResult }>;
  /** 즉시 건너뛰기로 아낀 파일 수 */
  savedFiles: number;
  /** 영문 1줄 요약 (예: "3D 12 · 셰이더 0 · 네이티브 2 → 14개 즉시 건너뜀") */
  line: string;
}

export const MOD_PRECHECK_TIERS: Record<
  ModPrecheckTier,
  { label: string; ko: string; tag: string; detail: string; color: 'red' | 'amber' | 'emerald' }
> = {
  UNSUPPORTED_SKIP: {
    label: 'UNSUPPORTED_SKIP',
    ko: '즉시 건너뜀',
    tag: '변환 시도 안 함 · 시간/AI 토큰 0',
    detail:
      '3D 모델(.obj/.gltf/.glb/.bbmodel/GeckoLib) · 셰이더(.fsh/.vsh/.glsl/Iris/Sodium) · 네이티브(.dll/.so)는 베드락으로 변환할 수 없어 시도 전에 건너뜁니다.',
    color: 'red',
  },
  PARTIAL_BEST_EFFORT: {
    label: 'PARTIAL_BEST_EFFORT',
    ko: '되는 데까지 부분 변환',
    tag: '자산은 추출 · 코드/모델은 수동',
    detail:
      'Java 클래스·Mixin 이 있는 무거운 모드는 텍스처·언어·레시피 등 자산만 추출하고, 코드 기능은 수동 재구현 대상으로 남깁니다.',
    color: 'amber',
  },
  SUPPORTED: {
    label: 'SUPPORTED',
    ko: '전체 변환 가능',
    tag: '자산형 · 순수 데이터/리소스',
    detail:
      '텍스처·언어·사운드·레시피 같은 순수 리소스/데이터만 있는 모드는 전체를 바로 변환합니다.',
    color: 'emerald',
  },
};

const RULES: Array<{ reason: ModPrecheckReason; tier: ModPrecheckTier; test: (low: string, base: string) => boolean }> = [
  {
    reason: 'NATIVE_LIB',
    tier: 'UNSUPPORTED_SKIP',
    test: (_low, base) => /\.(dll|so|dylib|jnilib|exe)$/.test(base) || /(^|\/)natives?\//.test(_low),
  },
  {
    reason: '3D_MODEL',
    tier: 'UNSUPPORTED_SKIP',
    test: (low, base) =>
      /\.(obj|gltf|glb|bbmodel|fbx|blend)$/.test(base) ||
      /\.geo\.json$/.test(base) ||
      low.includes('geckolib') ||
      (/(^|\/)geo\//.test(low) && base.endsWith('.json')),
  },
  {
    reason: 'SHADER',
    tier: 'UNSUPPORTED_SKIP',
    test: (low, base) =>
      /\.(fsh|vsh|glsl|vert|frag|glslv|glslf)$/.test(base) ||
      low.includes('/shaders/') ||
      low.includes('shaderpack') ||
      /(^|\/)(iris|sodium)[/.-]/.test(low) ||
      /(^|\/)(oculus|optifine)\.(jar|class)$/.test(low),
  },
  {
    reason: 'MIXIN',
    tier: 'PARTIAL_BEST_EFFORT',
    test: (low, base) => base.endsWith('.mixins.json') || low.includes('/mixin/') || /\.mixin\.json$/.test(base),
  },
  {
    reason: 'JAVA_CODE',
    tier: 'PARTIAL_BEST_EFFORT',
    test: (_low, base) => /\.(class|jar|java|kt|kts)$/.test(base),
  },
  {
    reason: 'ASSET',
    tier: 'SUPPORTED',
    test: (_low, base) =>
      /\.(png|jpg|jpeg|gif|tga|bmp|ogg|wav|mp3|fsb|lang|json|txt|mcmeta|nbt|snbt|toml|yml|yaml|properties|md|html|css|js|svg|ttf|otf|zip)$/.test(base),
  },
];

/**
 * `.jar` 내부 경로 하나를 사전 판별한다.
 * 우선순위: 네이티브 → 3D 모델 → 셰이더 → Mixin → Java 코드 → 자산 → 미분류
 */
export function classifyModPath(path: string): ModPrecheckResult {
  const low = String(path ?? '').replace(/\\/g, '/').toLowerCase();
  const base = low.split('/').pop() ?? low;
  for (const r of RULES) {
    if (r.test(low, base)) return makeResult(r.reason);
  }
  return makeResult('UNKNOWN');
}

const DETAILS: Record<ModPrecheckReason, { tier: ModPrecheckTier; label: string; detail: string }> = {
  NATIVE_LIB: {
    tier: 'UNSUPPORTED_SKIP',
    label: '네이티브 라이브러리(.dll/.so)',
    detail: 'Windows/Linux 바이너리는 Bedrock 리소스팩에서 실행할 수 없어 즉시 건너뜁니다.',
  },
  '3D_MODEL': {
    tier: 'UNSUPPORTED_SKIP',
    label: '3D 모델(.obj/.gltf/.bbmodel/GeckoLib)',
    detail: 'Bedrock 모델 형식으로 자동 변환할 수 없어 즉시 건너뜁니다(수동 제작 필요).',
  },
  SHADER: {
    tier: 'UNSUPPORTED_SKIP',
    label: '셰이더(.fsh/.vsh/.glsl · Iris/Sodium)',
    detail: 'Java 셰이더·렌더러 전용 파일은 Bedrock에서 동작하지 않아 즉시 건너뜁니다.',
  },
  MIXIN: {
    tier: 'PARTIAL_BEST_EFFORT',
    label: 'Mixin 패치',
    detail: 'Java 바이트코드 패치라 자산만 추출하고 기능은 수동 재구현 대상으로 남깁니다.',
  },
  JAVA_CODE: {
    tier: 'PARTIAL_BEST_EFFORT',
    label: 'Java 클래스(로직)',
    detail: '코드 로직은 자동 이식 불가 — 주변 텍스처·언어·레시피 등 자산만 부분 변환합니다.',
  },
  ASSET: {
    tier: 'SUPPORTED',
    label: '리소스/데이터 자산',
    detail: '텍스처·언어·사운드·레시피 등은 Bedrock 리소스팩으로 변환할 수 있습니다.',
  },
  UNKNOWN: {
    tier: 'SUPPORTED',
    label: '기타 파일',
    detail: '알려진 비지원 패턴이 없어 변환 시도 대상으로 둡니다.',
  },
};

function makeResult(reason: ModPrecheckReason): ModPrecheckResult {
  const d = DETAILS[reason];
  return { tier: d.tier, reason, label: d.label, detail: d.detail };
}

/** 파일 목록 전체를 사전 판별해 요약한다 (전체 tier = 가장 나쁜 항목 기준) */
export function summarizeModPrecheck(entries: ModPrecheckEntry[]): ModPrecheckSummary {
  const counts: Record<ModPrecheckTier, number> = { UNSUPPORTED_SKIP: 0, PARTIAL_BEST_EFFORT: 0, SUPPORTED: 0 };
  const skipped: ModPrecheckSummary['skipped'] = [];
  const partial: ModPrecheckSummary['partial'] = [];
  const supported: ModPrecheckSummary['supported'] = [];
  for (const e of entries) {
    const result = classifyModPath(e.path);
    counts[result.tier] += 1;
    if (result.tier === 'UNSUPPORTED_SKIP') skipped.push({ ...e, result });
    else if (result.tier === 'PARTIAL_BEST_EFFORT') partial.push({ ...e, result });
    else supported.push({ ...e, result });
  }
  const totalFiles = entries.length;
  let tier: ModPrecheckTier;
  if (totalFiles === 0) tier = 'UNSUPPORTED_SKIP';
  else if (skipped.length === totalFiles) tier = 'UNSUPPORTED_SKIP';
  else if (counts.UNSUPPORTED_SKIP > 0 || counts.PARTIAL_BEST_EFFORT > 0) tier = 'PARTIAL_BEST_EFFORT';
  else tier = 'SUPPORTED';
  const reasonCounts = {
    '3D': skipped.filter((s) => s.result.reason === '3D_MODEL').length,
    '셰이더': skipped.filter((s) => s.result.reason === 'SHADER').length,
    '네이티브': skipped.filter((s) => s.result.reason === 'NATIVE_LIB').length,
  };
  const line =
    skipped.length > 0
      ? `3D ${reasonCounts['3D']} · 셰이더 ${reasonCounts['셰이더']} · 네이티브 ${reasonCounts['네이티브']} → ${skipped.length}개 즉시 건너뜀(시간·AI 토큰 0)`
      : partial.length > 0
        ? `즉시 건너뜀 0 · 부분 변환 ${partial.length}개 · 전체 변환 가능 ${supported.length}개`
        : `전체 변환 가능 ${supported.length}개`;
  return {
    tier,
    counts,
    totalFiles,
    skipped,
    partial,
    supported,
    savedFiles: skipped.length,
    line,
  };
}

/** 사전 판별 파이프라인 5단계 (UI 요약용) */
export const MOD_PRECHECK_PIPELINE: Array<{ step: string; title: string; detail: string }> = [
  { step: '1', title: 'scan', detail: 'ZIP 헤더·mods.toml/fabric.mod.json·파일 목록·SHA-256 만 고속 스캔(전체 압축 해제 안 함)' },
  { step: '2', title: 'classify', detail: '3D·셰이더·네이티브는 UNSUPPORTED_SKIP, 코드/Mixin 은 PARTIAL_BEST_EFFORT, 리소스는 SUPPORTED 로 분류' },
  { step: '3', title: 'chunk', detail: '무거운 모드의 에셋 JSON 을 토큰/바이트 한도 안의 ordered 청크(chunk_001.json …)로 분할' },
  { step: '4', title: 'process', detail: '청크별 변환 + checkpoint.json 저장 → 중단돼도 --resume 으로 이어하기' },
  { step: '5', title: 'merge_verify', detail: '청크 병합·중복/깨진 JSON 검증 → parity_report.json + 한국어 요약' },
];
