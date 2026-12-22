package com.geonhu.modconverter;

import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.command.TabExecutor;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.stream.Stream;

/** /modconvert (별칭 /mc) 명령어 + 자동완성. */
public final class ModConvertCommand implements TabExecutor {
    private final ModConverterPlugin plugin;
    private final ConversionService service;

    public ModConvertCommand(ModConverterPlugin plugin, ConversionService service) {
        this.plugin = plugin;
        this.service = service;
    }

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        if (!sender.hasPermission("modconverter.admin")) {
            service.send(sender, ConversionService.PREFIX + "&c권한이 없습니다 (필요 권한: modconverter.admin)");
            return true;
        }
        if (args.length == 0) {
            help(sender);
            return true;
        }
        String sub = args[0].toLowerCase(Locale.ROOT);
        switch (sub) {
            case "help":
            case "도움말":
                help(sender);
                return true;
            case "list":
                list(sender);
                return true;
            case "status":
                service.status(sender);
                return true;
            case "analyze":
                if (args.length < 2) {
                    service.send(sender, ConversionService.PREFIX + "&c사용법: /" + label + " analyze <파일명.jar>");
                    return true;
                }
                service.submitAnalyze(sender, args[1]);
                return true;
            case "convert":
                if (args.length < 2) {
                    service.send(sender, ConversionService.PREFIX + "&c사용법: /" + label + " convert <파일명.jar>");
                    return true;
                }
                service.submitConvert(sender, args[1]);
                return true;
            case "install":
                if (args.length < 2) {
                    service.send(sender, ConversionService.PREFIX + "&c사용법: /" + label + " install <모드ID>");
                    return true;
                }
                service.install(sender, args[1]);
                return true;
            case "ai-rebuild":
            case "airebuild":
                if (args.length < 2) {
                    service.send(sender, ConversionService.PREFIX + "&c사용법: /" + label + " ai-rebuild <파일명.jar> [provider] [model] [budget] [mode]");
                    service.send(sender, ConversionService.PREFIX + "&7provider: gemini | deepseek | openai | claude | ollama | lmstudio (생략 시 config ai.provider/로컬 ollama 자동)");
                    service.send(sender, ConversionService.PREFIX + "&7budget: auto | low | medium | high | adaptive | unlimited (auto: 로컬 LLM=unlimited, 유료 API=medium)");
                    service.send(sender, ConversionService.PREFIX + "&7mode: full | rp-mapping | bedrock-addon | paper-plugin | geyser-extension (출력 모드, 기본 full=A~E)");
                    return true;
                }
                String prov = args.length >= 3 ? args[2] : null;
                String mdl = args.length >= 4 ? args[3] : null;
                String budget = args.length >= 5 ? args[4] : null;
                String outMode = args.length >= 6 ? args[5] : null;
                service.submitAiRebuild(sender, args[1], prov, mdl, budget, outMode);
                return true;
            default:
                service.send(sender, ConversionService.PREFIX + "&c알 수 없는 하위 명령어: &f" + args[0]);
                help(sender);
                return true;
        }
    }

    private void help(CommandSender sender) {
        String p = ConversionService.PREFIX;
        service.send(sender, p + "&b&lModConverter &7v" + plugin.getDescription().getVersion() + " - Java 모드(.jar) 분석·Bedrock 초안 변환");
        service.send(sender, p + "&7Java 모드의 코드를 Bedrock으로 자동 실행/변환하지는 않습니다.");
        service.send(sender, p + "&7자산(텍스처/언어/사운드) + 레시피·Geyser 매핑 초안 + 호환성 리포트만 만듭니다.");
        service.send(sender, p + "&f/modconvert list &7- input 폴더의 .jar 목록 보기");
        service.send(sender, p + "&f/modconvert analyze <파일명.jar> &7- 분석 + 호환성 리포트 (비동기)");
        service.send(sender, p + "&f/modconvert convert <파일명.jar> &7- 분석 + RP/BP/매핑 초안 생성 (비동기)");
        service.send(sender, p + "&f/modconvert install <모드ID> &7- *_rp.zip 을 Geyser packs 로 복사(.bak 백업)");
        service.send(sender, p + "&f/modconvert ai-rebuild <파일명.jar> [provider] [model] [budget] [mode] &7- 5단계 AI 재구현 파이프라인 초안 생성(비동기)");
        service.send(sender, p + "&7· AI provider: gemini / deepseek / openai / claude / ollama / lmstudio (생략 시 config ai.provider 또는 로컬 ollama 자동)");
        service.send(sender, p + "&7· budget: auto(로컬=unlimited, 유료=medium) / low / medium / high / adaptive / unlimited");
        service.send(sender, p + "&7· model 자리에 &f-&7 를 쓰면 모델 자동 감지(예: /mc ai-rebuild mod.jar ollama - auto geyser-extension)");
        service.send(sender, p + "&7· mode: full(기본·A~E) / rp-mapping(리소스팩+매핑) / bedrock-addon(Bedrock JS) / paper-plugin(Paper 플러그인) / geyser-extension(Geyser Extension 스캐폴드)");
        service.send(sender, p + "&7· 5단계: Gate0 사전점검 → Stage1 설계도 → Stage2 청크(A~E)+게이트 → Stage3 조립 → Stage4 통합 2회 교차검증 → Stage5 리포트");
        service.send(sender, p + "&7· API 키는 환경 변수 GEMINI_API_KEY / DEEPSEEK_API_KEY / OPENAI_API_KEY / ANTHROPIC_API_KEY 에서만 읽습니다(config.yml 저장 금지).");
        service.send(sender, p + "&7· AI 결과는 검토·빌드 후 사용하는 '초안'이며 완전 자동 변환을 보장하지 않습니다.");
        service.send(sender, p + "&7· " + AiRebuildService.LICENSE_NOTICE);
        service.send(sender, p + "&f/modconvert status &7- 작업 상태와 폴더 경로");
        service.send(sender, p + "&7사용 순서: &fplugins/ModConverter/input/&7 에 모드 .jar 를 넣고 위 명령을 실행하세요.");
    }

    private void list(CommandSender sender) {
        Path inputDir = service.inputDir();
        try {
            Files.createDirectories(inputDir);
        } catch (IOException ex) {
            service.send(sender, ConversionService.PREFIX + "&cinput 폴더를 만들지 못했습니다: &f" + ex.getMessage());
            return;
        }
        List<Path> jars = new ArrayList<>();
        try (Stream<Path> list = Files.list(inputDir)) {
            list.filter(Files::isRegularFile)
                    .filter(p -> p.getFileName().toString().toLowerCase(Locale.ROOT).endsWith(".jar"))
                    .forEach(jars::add);
        } catch (IOException ex) {
            service.send(sender, ConversionService.PREFIX + "&cinput 폴더를 읽지 못했습니다: &f" + ex.getMessage());
            return;
        }
        jars.sort((a, b) -> a.getFileName().toString().compareToIgnoreCase(b.getFileName().toString()));
        String p = ConversionService.PREFIX;
        service.send(sender, p + "&binput 폴더: &f" + service.relToData(inputDir) + " &7(" + jars.size() + "개)");
        if (jars.isEmpty()) {
            service.send(sender, p + "&7이 폴더에 모드 .jar 파일을 넣은 뒤 /modconvert convert <파일명.jar> 를 실행하세요.");
            return;
        }
        for (Path j : jars) {
            long size = 0;
            try {
                size = Files.size(j);
            } catch (IOException ignored) {
            }
            service.send(sender, p + "· &f" + j.getFileName() + " &7(" + humanSize(size) + ")");
        }
    }

    private static String humanSize(long size) {
        if (size >= 1024L * 1024L) {
            return String.format("%.1f MB", size / (1024.0 * 1024.0));
        }
        if (size >= 1024L) {
            return String.format("%.1f KB", size / 1024.0);
        }
        return size + " B";
    }

    @Override
    public List<String> onTabComplete(CommandSender sender, Command command, String alias, String[] args) {
        List<String> out = new ArrayList<>();
        if (!sender.hasPermission("modconverter.admin")) {
            return out;
        }
        if (args.length == 1) {
            for (String s : new String[]{"help", "list", "analyze", "convert", "install", "status", "ai-rebuild"}) {
                if (s.startsWith(args[0].toLowerCase(Locale.ROOT))) {
                    out.add(s);
                }
            }
            return out;
        }
        if (args.length == 2) {
            String sub = args[0].toLowerCase(Locale.ROOT);
            if ("analyze".equals(sub) || "convert".equals(sub) || "ai-rebuild".equals(sub) || "airebuild".equals(sub)) {
                try (Stream<Path> list = Files.list(service.inputDir())) {
                    list.filter(Files::isRegularFile)
                            .map(p -> p.getFileName().toString())
                            .filter(n -> n.toLowerCase(Locale.ROOT).endsWith(".jar"))
                            .filter(n -> n.toLowerCase(Locale.ROOT).startsWith(args[1].toLowerCase(Locale.ROOT)))
                            .sorted()
                            .forEach(out::add);
                } catch (IOException | RuntimeException ignored) {
                }
            } else if ("install".equals(sub)) {
                try (Stream<Path> list = Files.list(service.outputDir())) {
                    list.filter(Files::isDirectory)
                            .map(p -> p.getFileName().toString())
                            .filter(PathSafety::isPlainDirName)
                            .filter(n -> n.toLowerCase(Locale.ROOT).startsWith(args[1].toLowerCase(Locale.ROOT)))
                            .sorted()
                            .forEach(out::add);
                } catch (IOException | RuntimeException ignored) {
                }
            }
        }
        if (args.length == 3) {
            String sub = args[0].toLowerCase(Locale.ROOT);
            if ("ai-rebuild".equals(sub) || "airebuild".equals(sub)) {
                for (String prov : AiOptions.SUPPORTED_PROVIDERS) {
                    if (prov.startsWith(args[2].toLowerCase(Locale.ROOT))) {
                        out.add(prov);
                    }
                }
            }
        }
        if (args.length == 5) {
            String sub = args[0].toLowerCase(Locale.ROOT);
            if ("ai-rebuild".equals(sub) || "airebuild".equals(sub)) {
                for (String b : new String[]{"auto", "low", "medium", "high", "adaptive", "unlimited"}) {
                    if (b.startsWith(args[4].toLowerCase(Locale.ROOT))) {
                        out.add(b);
                    }
                }
            }
        }
        if (args.length == 6) {
            String sub = args[0].toLowerCase(Locale.ROOT);
            if ("ai-rebuild".equals(sub) || "airebuild".equals(sub)) {
                for (String m : AiOptions.OUTPUT_MODES) {
                    if (m.startsWith(args[5].toLowerCase(Locale.ROOT))) {
                        out.add(m);
                    }
                }
            }
        }
        return out;
    }
}
