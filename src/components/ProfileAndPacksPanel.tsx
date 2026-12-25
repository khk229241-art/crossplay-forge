import { useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  Download,
  FileJson,
  Info,
  LayoutGrid,
  ListChecks,
  Lock,
  Save,
  Server,
  ShieldCheck,
  Sparkles,
  Upload,
  Wrench,
  Zap,
} from 'lucide-react';
import type { CatalogPayload, ServerConfig } from '../types/server';
import {
  DEFAULT_AI_SETTINGS,
  MAX_PROFILE_BYTES,
  PROFILE_SCHEMA,
  applyProfileToConfig,
  buildPluginEntries,
  exportProfileToJson,
  formatBytes,
  importProfileFromFile,
  type ProfileAiSettings,
  type ProfileImportResult,
} from '../utils/profileIO';
import {
  DEFAULT_PACK_PRESETS,
  PRESET_FAQ,
  type AchievementStatus,
  type DefaultPackPreset,
  type PresetCategory,
} from '../data/defaultPacks';
import {
  APPLY_MODE_GROUPS,
  APPLY_MODE_LABELS,
  CATEGORY_LABELS,
  RELOAD_CAVEAT,
  RUNTIME_COMMAND_GROUPS,
  type ApplyModeEntry,
} from '../utils/applyModeInfo';
import { copyTextToClipboard } from '../utils/clipboard';

const EXTRAS_STORAGE_KEY = 'crossplay_forge_profile_extras_v1';
const AI_SETTINGS_STORAGE_KEY = 'crossplay_forge_ai_settings_v1';

interface ProfileAndPacksPanelProps {
  config: ServerConfig;
  onChange: (updater: (prev: ServerConfig) => ServerConfig) => void;
  catalog: CatalogPayload | null;
  /** AI 변환기 설정(선택). 없으면 localStorage 스냅샷을 사용하고, 그것도 없으면 기본값. */
  aiSettings?: Partial<ProfileAiSettings> & Record<string, unknown>;
  /** 프로필에서 AI 설정을 불러왔을 때 알림(선택) */
  onImportAiSettings?: (settings: ProfileAiSettings) => void;
}

type StatusState = {
  tone: 'success' | 'error';
  text: string;
  details?: string[];
} | null;

type ApplyTab = 'realtime' | 'restart' | 'commands';

const CATEGORY_CHIP: Record<PresetCategory, { label: string; className: string }> = {
  brightness: { label: '밝기 · 감마', className: 'border-amber-200 bg-amber-50 text-amber-800' },
  engineering: { label: '공학 · 자동화', className: 'border-sky-200 bg-sky-50 text-sky-800' },
  ui: { label: 'UI · 최적화', className: 'border-emerald-200 bg-emerald-50 text-emerald-800' },
};

function readStoredPresetIds(): string[] {
  try {
    if (typeof window === 'undefined') return [];
    const raw = window.localStorage.getItem(EXTRAS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { presetIds?: unknown };
    if (Array.isArray(parsed.presetIds)) {
      return parsed.presetIds.filter((id): id is string => typeof id === 'string');
    }
  } catch {
    // 저장소를 읽지 못하면 선택 없음으로 시작
  }
  return [];
}

function writeStoredPresetIds(presetIds: string[]) {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(EXTRAS_STORAGE_KEY, JSON.stringify({ presetIds }));
  } catch {
    // 저장소를 쓸 수 없어도 이번 세션 선택은 유지된다
  }
}

function readStoredAiSettings(): Partial<ProfileAiSettings> & Record<string, unknown> {
  try {
    if (typeof window === 'undefined') return {};
    const raw = window.localStorage.getItem(AI_SETTINGS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Partial<ProfileAiSettings> & Record<string, unknown>;
    }
  } catch {
    // 무시하고 기본값 사용
  }
  return {};
}

function writeStoredAiSettings(settings: ProfileAiSettings) {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(AI_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // 무시
  }
}

function achievementTone(status: AchievementStatus): string {
  if (status === 'kept') return 'border-emerald-200 bg-emerald-50 text-emerald-800';
  if (status === 'conditional') return 'border-amber-200 bg-amber-50 text-amber-800';
  return 'border-red-200 bg-red-50 text-red-700';
}

function CopyChip({ text }: { text: string }) {
  const [state, setState] = useState<'idle' | 'ok' | 'fail'>('idle');
  const onCopy = async () => {
    const ok = await copyTextToClipboard(text);
    setState(ok ? 'ok' : 'fail');
    window.setTimeout(() => setState('idle'), 1600);
  };
  return (
    <button
      type="button"
      onClick={onCopy}
      aria-label="명령어·설정 복사"
      className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-md border border-emerald-200 bg-white px-2 text-[11px] font-semibold text-emerald-800 transition-colors hover:bg-emerald-50"
    >
      {state === 'ok' ? (
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
      ) : state === 'fail' ? (
        <AlertTriangle className="h-3.5 w-3.5 text-red-500" aria-hidden="true" />
      ) : (
        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      <span>{state === 'ok' ? '복사됨' : state === 'fail' ? '복사 실패' : '복사'}</span>
    </button>
  );
}

function PanelTitle({
  step,
  title,
  description,
  icon,
}: {
  step: string;
  title: string;
  description: string;
  icon?: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-hairline pb-4">
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-emerald-200/70 bg-emerald-50 font-mono text-[11px] font-semibold tabular-nums text-emerald-700"
        >
          {step}
        </span>
        <div>
          <h2 className="font-display text-[17px] font-semibold tracking-tight text-slate-900">{title}</h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">{description}</p>
        </div>
      </div>
      {icon}
    </div>
  );
}

function PresetCard({
  preset,
  selected,
  onToggle,
}: {
  preset: DefaultPackPreset;
  selected: boolean;
  onToggle: () => void;
}) {
  const categoryChip = CATEGORY_CHIP[preset.category];
  const isRealtime = preset.applyMode.kind === 'realtime';
  return (
    <article
      className={`flex flex-col rounded-2xl border p-4 transition-colors sm:p-5 ${
        selected ? 'border-emerald-400/70 bg-emerald-50/30 shadow-card' : 'border-hairline bg-white shadow-card'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`rounded-md border px-1.5 py-0.5 text-[10.5px] font-semibold ${categoryChip.className}`}>
              {categoryChip.label}
            </span>
            {preset.recommended && (
              <span className="rounded-md border border-emerald-300/70 bg-emerald-700 px-1.5 py-0.5 text-[10.5px] font-semibold text-white">
                기본 추천
              </span>
            )}
          </div>
          <h3 className="mt-2 font-display text-[15px] font-semibold leading-snug tracking-tight text-slate-900">
            {preset.name}
          </h3>
        </div>
        <label className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
          <input
            type="checkbox"
            checked={selected}
            onChange={onToggle}
            className="h-[18px] w-[18px] cursor-pointer rounded-md border-slate-300 accent-emerald-600 focus:ring-emerald-500"
          />
          <span>프로필에 포함</span>
        </label>
      </div>

      <p className="mt-2 text-[13px] leading-relaxed text-slate-600">{preset.summary}</p>

      <div className="mt-3 flex flex-wrap gap-2">
        <span
          className={`inline-flex items-start gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-semibold leading-snug ${achievementTone(
            preset.achievement.status
          )}`}
          title={preset.achievement.reason}
        >
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>도전과제: {preset.achievement.label}</span>
        </span>
        <span
          className={`inline-flex items-start gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-semibold leading-snug ${
            isRealtime
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-amber-200 bg-amber-50 text-amber-800'
          }`}
        >
          {isRealtime ? (
            <Zap className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>적용: {preset.applyMode.label}</span>
        </span>
      </div>

      {preset.applyMode.command && (
        <div className="mt-2 flex items-center gap-2 rounded-lg border border-hairline bg-slate-50 px-2.5 py-1.5">
          <code className="min-w-0 flex-1 break-all font-mono text-[11.5px] leading-relaxed text-slate-700">
            {preset.applyMode.command}
          </code>
          <CopyChip text={preset.applyMode.command} />
        </div>
      )}

      <details className="group mt-3 rounded-xl border border-hairline bg-white/80 open:bg-white">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-xs font-semibold text-slate-700 [&::-webkit-details-marker]:hidden">
          <span className="inline-flex items-center gap-1.5">
            <Info className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            자세히 · 솔직 안내 (Java vs Bedrock, 서버 차원 대안)
          </span>
          <ChevronDown className="h-4 w-4 shrink-0 text-slate-500 transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="space-y-3 border-t border-hairline px-3 py-3 text-xs leading-relaxed text-slate-600">
          <div>
            <p className="font-semibold text-slate-800">무엇이 바뀌나요?</p>
            <p className="mt-0.5">{preset.whatItChanges}</p>
          </div>
          <div className="rounded-lg border border-emerald-200/70 bg-emerald-50/60 p-2.5">
            <p className="font-semibold text-emerald-900">도전과제: {preset.achievement.label}</p>
            <p className="mt-0.5 text-emerald-900/80">{preset.achievement.reason}</p>
          </div>
          <div>
            <p className="font-semibold text-slate-800">솔직한 기술 해설</p>
            <p className="mt-0.5 whitespace-pre-line">{preset.honestNote}</p>
          </div>
          {preset.serverSideAlternative && (
            <div className="rounded-lg border border-sky-200/70 bg-sky-50/60 p-2.5 text-sky-900">
              <p className="font-semibold">서버 차원 대안</p>
              <p className="mt-0.5">{preset.serverSideAlternative}</p>
            </div>
          )}
          {preset.steps.server && preset.steps.server.length > 0 && (
            <div>
              <p className="font-semibold text-slate-800">서버 적용 순서</p>
              <ol className="mt-1 list-decimal space-y-1 pl-4">
                {preset.steps.server.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ol>
            </div>
          )}
          {preset.steps.java && preset.steps.java.length > 0 && (
            <div>
              <p className="font-semibold text-slate-800">Java 클라이언트</p>
              <ul className="mt-1 list-disc space-y-1 pl-4">
                {preset.steps.java.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          )}
          {preset.steps.bedrock && preset.steps.bedrock.length > 0 && (
            <div>
              <p className="font-semibold text-slate-800">모바일(Bedrock) 클라이언트</p>
              <ul className="mt-1 list-disc space-y-1 pl-4">
                {preset.steps.bedrock.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          )}
          {preset.snippets && preset.snippets.length > 0 && (
            <div className="space-y-2">
              <p className="font-semibold text-slate-800">복사해 쓰는 설정·명령</p>
              {preset.snippets.map((snippet) => (
                <div key={snippet.label} className="overflow-hidden rounded-xl border border-hairline bg-[#0F172A]">
                  <div className="flex items-center justify-between gap-2 border-b border-white/10 px-2.5 py-1.5">
                    <span className="font-mono text-[10.5px] uppercase tracking-wider text-emerald-300/80">
                      {snippet.label}
                    </span>
                    <CopyChip text={snippet.content} />
                  </div>
                  <pre className="cf-code-scroll overflow-x-auto p-2.5 font-mono text-[11.5px] leading-relaxed text-slate-100">
                    <code>{snippet.content}</code>
                  </pre>
                </div>
              ))}
            </div>
          )}
          {preset.caveats.length > 0 && (
            <div>
              <p className="font-semibold text-slate-800">주의할 점</p>
              <ul className="mt-1 list-disc space-y-1 pl-4">
                {preset.caveats.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          )}
          {preset.links && preset.links.length > 0 && (
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              {preset.links.map((link) => (
                <a
                  key={link.url}
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11.5px] font-semibold text-emerald-700 underline underline-offset-2 hover:text-emerald-800"
                >
                  {link.label} ↗
                </a>
              ))}
            </div>
          )}
        </div>
      </details>
    </article>
  );
}

function ApplyEntryRow({ entry }: { entry: ApplyModeEntry }) {
  const isRealtime = entry.mode === 'realtime';
  return (
    <li className="rounded-xl border border-hairline bg-white px-3 py-2.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-slate-900">{entry.label}</p>
          <p className="mt-0.5 text-[10.5px] font-medium uppercase tracking-wide text-slate-500">
            {CATEGORY_LABELS[entry.category]}
          </p>
        </div>
        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10.5px] font-semibold ${
            isRealtime
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-amber-200 bg-amber-50 text-amber-800'
          }`}
        >
          {isRealtime ? (
            <Zap className="h-3 w-3" aria-hidden="true" />
          ) : (
            <Clock className="h-3 w-3" aria-hidden="true" />
          )}
          {APPLY_MODE_LABELS[entry.mode]}
        </span>
      </div>
      <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{entry.detail}</p>
      {entry.commands && entry.commands.length > 0 && (
        <div className="mt-2 space-y-1">
          {entry.commands.map((command) => (
            <div key={command} className="flex items-center gap-2 rounded-lg border border-hairline bg-slate-50 px-2 py-1">
              <code className="min-w-0 flex-1 break-all font-mono text-[11.5px] text-slate-800">{command}</code>
              <CopyChip text={command} />
            </div>
          ))}
        </div>
      )}
      {entry.realtimeAlternative && (
        <p className="mt-2 rounded-lg border border-sky-200/70 bg-sky-50/60 px-2 py-1.5 text-[11.5px] leading-relaxed text-sky-900">
          <span className="font-semibold">실시간 대안: </span>
          {entry.realtimeAlternative}
        </p>
      )}
    </li>
  );
}

export function ProfileAndPacksPanel({
  config,
  onChange,
  catalog,
  aiSettings,
  onImportAiSettings,
}: ProfileAndPacksPanelProps) {
  const [presetIds, setPresetIds] = useState<string[]>(() => readStoredPresetIds());
  const [status, setStatus] = useState<StatusState>(null);
  const [importing, setImporting] = useState(false);
  const [applyTab, setApplyTab] = useState<ApplyTab>('realtime');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputId = 'crossplay-profile-import-input';

  const currentPlugins = useMemo(() => buildPluginEntries(config, catalog), [config, catalog]);
  const enabledPlugins = currentPlugins.filter((plugin) => plugin.enabled);

  const togglePreset = (id: string) => {
    setPresetIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      writeStoredPresetIds(next);
      return next;
    });
  };

  const handleExport = () => {
    try {
      const result = exportProfileToJson(config, {
        catalog,
        presetIds,
        aiSettings: aiSettings ?? readStoredAiSettings(),
      });
      setStatus({
        tone: 'success',
        text: `${result.fileName} 파일을 저장했습니다 (${formatBytes(result.bytes)}). 포함된 플러그인 ${
          result.profile.plugins.filter((p) => p.enabled).length
        }개 · 프리셋 ${result.profile.presets.length}개 · API 키·비밀번호는 저장하지 않았습니다.`,
      });
    } catch {
      setStatus({
        tone: 'error',
        text: '프로필 파일을 만들지 못했습니다. 브라우저의 다운로드가 차단되어 있는지 확인해 주세요.',
      });
    }
  };

  const handleImportFile = async (file: File | null | undefined) => {
    if (!file) return;
    setImporting(true);
    try {
      const result: ProfileImportResult = await importProfileFromFile(file, {
        catalog,
        currentConfig: config,
      });
      if (!result.ok) {
        setStatus({
          tone: 'error',
          text: result.error,
          details: [`오류 코드: ${result.code}`],
        });
        return;
      }
      onChange((prev) => applyProfileToConfig(prev, result));
      setPresetIds(result.presetIds);
      writeStoredPresetIds(result.presetIds);
      writeStoredAiSettings(result.aiConverter);
      onImportAiSettings?.(result.aiConverter);
      setStatus({
        tone: 'success',
        text: result.notice,
        details: result.warnings.length > 0 ? result.warnings : undefined,
      });
    } catch {
      setStatus({
        tone: 'error',
        text: '프로필 파일을 불러오는 중 예기치 않은 오류가 났습니다. 파일을 다시 선택해 주세요.',
      });
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const applyTabs: Array<{ id: ApplyTab; label: string; count?: number }> = [
    { id: 'realtime', label: '실시간 가능', count: APPLY_MODE_GROUPS.realtime.length },
    { id: 'restart', label: '재시작 필요', count: APPLY_MODE_GROUPS.restart.length },
    { id: 'commands', label: '운영 명령 치트시트' },
  ];

  return (
    <section className="space-y-5 rounded-2xl border border-hairline bg-white p-5 shadow-card sm:p-6">
      <PanelTitle
        step="4"
        title="프로필 저장·불러오기 · 기본 프리셋 · 실시간 적용 표기"
        description="현재 서버 설정과 플러그인 선택, 기본 프리셋을 .crossplay-profile.json 파일로 저장하고 나중에 그대로 불러옵니다. 감마(밝기)·공학/자동화·UI/최적화 프리셋과, 무엇이 실시간으로 바뀌고 무엇이 서버 재시작을 필요로 하는지 함께 안내합니다."
        icon={<Sparkles className="mt-1 h-5 w-5 shrink-0 text-slate-500" aria-hidden="true" />}
      />

      {/* ── 1. 프로필 저장 / 불러오기 ─────────────────────────────── */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="flex flex-col rounded-2xl border border-hairline bg-slate-50/60 p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-lg border border-emerald-200/70 bg-white text-emerald-700">
              <Save className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">프로필 저장 (.crossplay-profile.json)</h3>
              <p className="text-[11px] text-slate-500">스키마 {PROFILE_SCHEMA} · UTF-8 JSON</p>
            </div>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-slate-600">
            서버 이름·MOTD·마인크래프트 버전·포트·게임모드·난이도·최대 인원·시야 거리 같은 서버 설정과, 선택한
            플러그인 목록(이름·버전·포함 여부), 기본 프리셋 선택, AI 변환기 설정을 한 파일에 담습니다.
          </p>
          <ul className="mt-2 space-y-1 text-[11.5px] leading-relaxed text-slate-600">
            <li className="flex items-start gap-1.5">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
              <span>
                <b className="text-slate-800">저장하지 않음:</b> API 키·비밀번호·토큰 같은 비밀값, Minecraft EULA 동의,
                플러그인 JAR 파일 자체. JAR 는 서버 팩을 만들 때 공식 배포처에서 새로 내려받습니다.
              </span>
            </li>
          </ul>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {currentPlugins.map((plugin) => (
              <span
                key={plugin.id}
                className={`rounded-md border px-1.5 py-0.5 font-mono text-[10.5px] ${
                  plugin.enabled
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-slate-200 bg-white text-slate-500'
                }`}
                title={`${plugin.name}${plugin.version ? ` ${plugin.version}` : ''} · ${plugin.enabled ? '포함' : '제외'}`}
              >
                {plugin.name}
                {plugin.version ? ` ${plugin.version}` : ''}
              </span>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-slate-500">
            현재 포함 플러그인 {enabledPlugins.length}개 · 선택한 프리셋 {presetIds.length}개
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white shadow-primary transition-all hover:bg-emerald-800 active:translate-y-px"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>프로필 파일 저장</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col rounded-2xl border border-hairline bg-slate-50/60 p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-lg border border-emerald-200/70 bg-white text-emerald-700">
              <FileJson className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">프로필 불러오기</h3>
              <p className="text-[11px] text-slate-500">최대 {formatBytes(MAX_PROFILE_BYTES)} · strict schema 검증</p>
            </div>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-slate-600">
            저장해 둔 <code className="font-mono text-[11px]">.crossplay-profile.json</code> 파일을 고르면 서버 설정과
            플러그인 선택, 프리셋 선택을 한 번에 되돌립니다. 형식이 잘못되었거나 필수 항목이 빠졌거나{' '}
            {formatBytes(MAX_PROFILE_BYTES)}를 넘으면 무엇이 문제인지 한국어로 알려 주고 불러오지 않습니다.
          </p>
          <ul className="mt-2 space-y-1 text-[11.5px] leading-relaxed text-slate-600">
            <li className="flex items-start gap-1.5">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" aria-hidden="true" />
              <span>
                불러올 때 서버 이름·MOTD 는 이 앱의 비속어·가족 지칭(패드립) 필터를 다시 통과해야 합니다. 걸리면
                불러오지 않고 감지된 표현을 알려 줍니다.
              </span>
            </li>
            <li className="flex items-start gap-1.5">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
              <span>
                파일에 없거나 범위를 벗어난 값은 안전한 기본값으로 채우고, 조정된 내용은 결과 상자에 목록으로
                보여 줍니다. EULA 동의·JAR 포함 여부는 파일로 바뀌지 않습니다.
              </span>
            </li>
          </ul>
          <input
            ref={fileInputRef}
            id={fileInputId}
            type="file"
            accept=".json,application/json,.crossplay-profile.json"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files && e.target.files[0];
              void handleImportFile(file);
            }}
          />
          <div className="mt-3 flex flex-wrap gap-2">
            <label
              htmlFor={fileInputId}
              aria-disabled={importing}
              className={`inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-white px-4 text-sm font-semibold text-emerald-800 transition-colors hover:bg-emerald-50 ${
                importing ? 'pointer-events-none opacity-60' : ''
              }`}
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>{importing ? '불러오는 중…' : '프로필 파일 선택'}</span>
            </label>
          </div>
        </div>
      </div>

      {/* 결과·오류 안내 */}
      {status && (
        <div
          role={status.tone === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          data-profile-status={status.tone}
          className={`rounded-xl border px-3.5 py-3 text-xs leading-relaxed ${
            status.tone === 'error'
              ? 'border-red-200 bg-red-50 text-red-900'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900'
          }`}
        >
          <div className="flex items-start gap-2">
            {status.tone === 'error' ? (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
            )}
            <div className="min-w-0">
              <p className="font-semibold">{status.text}</p>
              {status.details && status.details.length > 0 && (
                <ul className="mt-1 list-disc space-y-0.5 pl-4">
                  {status.details.map((detail) => (
                    <li key={detail}>{detail}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── 2. 사용자 질문에 대한 솔직한 답 (도전과제·적용 위치) ────── */}
      <div className="rounded-2xl border border-hairline bg-slate-50/60 p-4 sm:p-5">
        <div className="flex items-center gap-2">
          <Info className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          <h3 className="font-display text-[15px] font-semibold tracking-tight text-slate-900">
            먼저 알아 두면 좋은 것 — 도전과제와 리소스팩
          </h3>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-2.5 lg:grid-cols-3">
          {PRESET_FAQ.map((item, index) => (
            <details
              key={item.id}
              open={index === 0}
              className="group rounded-xl border border-hairline bg-white px-3 py-2.5"
            >
              <summary className="flex cursor-pointer list-none items-start justify-between gap-2 text-[12.5px] font-semibold leading-snug text-slate-800 [&::-webkit-details-marker]:hidden">
                <span>{item.question}</span>
                <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-slate-500 transition-transform group-open:rotate-180" aria-hidden="true" />
              </summary>
              <p className="mt-2 border-t border-hairline pt-2 text-xs leading-relaxed text-slate-600">{item.answer}</p>
            </details>
          ))}
        </div>
      </div>

      {/* ── 3. 기본 제공 프리셋 ──────────────────────────────────── */}
      <div>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h3 className="font-display text-[15px] font-semibold tracking-tight text-slate-900">기본 제공 프리셋</h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              프로필에 포함할 프리셋을 고르세요. 프리셋은 적용 방법·명령·솔직한 제약을 함께 안내하며, 제3자 팩·플러그인
              파일 자체는 자동 포함하지 않습니다.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-600">
            <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
            {DEFAULT_PACK_PRESETS.length}개 중 {presetIds.length}개 선택
          </span>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
          {DEFAULT_PACK_PRESETS.map((preset) => (
            <PresetCard
              key={preset.id}
              preset={preset}
              selected={presetIds.includes(preset.id)}
              onToggle={() => togglePreset(preset.id)}
            />
          ))}
        </div>
      </div>

      {/* ── 4. 적용 방식: 실시간 vs 재시작 ─────────────────────────── */}
      <div>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h3 className="font-display text-[15px] font-semibold tracking-tight text-slate-900">
              실시간 적용 vs 서버 재시작 — 무엇이 바로 바뀌나요?
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              서버 설정·플러그인·리소스팩을 하나씩 "재시작 없이 명령으로 바로" 되는지, "서버 재시작이 필요한지"로
              표시했습니다. 명령은 인게임(OP) 또는 서버 콘솔에 그대로 입력할 수 있습니다.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-600">
            <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
            실시간 {APPLY_MODE_GROUPS.realtime.length} · 재시작 {APPLY_MODE_GROUPS.restart.length}
          </span>
        </div>

        <div
          role="alert"
          className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs leading-relaxed text-amber-900"
        >
          <p className="flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
            {RELOAD_CAVEAT.title}
          </p>
          <p className="mt-1">{RELOAD_CAVEAT.body}</p>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5" role="tablist" aria-label="적용 방식 분류">
          {applyTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={applyTab === tab.id}
              onClick={() => setApplyTab(tab.id)}
              className={`inline-flex h-10 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border px-3.5 text-[12.5px] font-semibold transition-colors ${
                applyTab === tab.id
                  ? 'border-emerald-500/60 bg-emerald-50 text-emerald-800'
                  : 'border-hairline bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
              }`}
            >
              {tab.id === 'realtime' && <Zap className="h-3.5 w-3.5" aria-hidden="true" />}
              {tab.id === 'restart' && <Clock className="h-3.5 w-3.5" aria-hidden="true" />}
              {tab.id === 'commands' && <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />}
              <span>{tab.label}</span>
              {typeof tab.count === 'number' && (
                <span className="rounded-md bg-white/80 px-1.5 font-mono text-[10.5px] tabular-nums text-slate-500">
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {applyTab === 'realtime' && (
          <div className="mt-3">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
              <Zap className="h-3.5 w-3.5" aria-hidden="true" />
              {APPLY_MODE_LABELS.realtime} — 아래 명령으로 재시작 없이 바로 바뀝니다.
            </p>
            <ul className="mt-2 grid grid-cols-1 gap-2 lg:grid-cols-2">
              {APPLY_MODE_GROUPS.realtime.map((entry) => (
                <ApplyEntryRow key={entry.id} entry={entry} />
              ))}
            </ul>
          </div>
        )}

        {applyTab === 'restart' && (
          <div className="mt-3">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-800">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              {APPLY_MODE_LABELS.restart} — server.properties·새 플러그인 jar·Geyser/Floodgate 설정·리소스팩 교체.
            </p>
            <ul className="mt-2 grid grid-cols-1 gap-2 lg:grid-cols-2">
              {APPLY_MODE_GROUPS.restart.map((entry) => (
                <ApplyEntryRow key={entry.id} entry={entry} />
              ))}
            </ul>
          </div>
        )}

        {applyTab === 'commands' && (
          <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
            {RUNTIME_COMMAND_GROUPS.map((group) => (
              <div key={group.id} className="rounded-2xl border border-hairline bg-white p-3.5 shadow-card">
                <div className="flex items-center gap-1.5">
                  <Server className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  <h4 className="text-[13px] font-semibold text-slate-900">{group.title}</h4>
                </div>
                <p className="mt-0.5 text-[11.5px] leading-relaxed text-slate-500">{group.description}</p>
                <ul className="mt-2 space-y-1">
                  {group.commands.map((item) => (
                    <li
                      key={item.command}
                      className="flex items-center gap-2 rounded-lg border border-hairline bg-slate-50 px-2 py-1"
                    >
                      <span className="w-[42%] shrink-0 text-[11.5px] leading-snug text-slate-600">{item.label}</span>
                      <code className="min-w-0 flex-1 break-all font-mono text-[11.5px] text-slate-800">
                        {item.command}
                      </code>
                      <CopyChip text={item.command} />
                    </li>
                  ))}
                </ul>
                {group.caveat && (
                  <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11.5px] leading-relaxed text-amber-900">
                    {group.caveat}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <p className="flex items-start gap-1.5 border-t border-hairline pt-3 text-[11px] leading-relaxed text-slate-500">
        <Wrench className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
        <span>
          AI 변환기 설정은 프로바이더·모델·모드·예산 같은 선택값만 프로필에 저장하며(기본값 사용 시{' '}
          <code className="font-mono">{DEFAULT_AI_SETTINGS.provider}</code>), API 키는 환경 변수에서만 읽고 프로필·로그·
          리포트 어디에도 저장하지 않습니다.
        </span>
      </p>
    </section>
  );
}

export default ProfileAndPacksPanel;
