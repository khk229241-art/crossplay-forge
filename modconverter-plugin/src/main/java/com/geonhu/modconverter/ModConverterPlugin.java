package com.geonhu.modconverter;

import org.bukkit.command.PluginCommand;
import org.bukkit.plugin.java.JavaPlugin;

/** ModConverter - PaperMC용 Java 모드(.jar) 분석·Bedrock 초안 변환 플러그인. */
public final class ModConverterPlugin extends JavaPlugin {
    private ConversionService service;

    @Override
    public void onEnable() {
        saveDefaultConfig();
        service = new ConversionService(this);
        service.ensureDirs();
        PluginCommand cmd = getCommand("modconvert");
        if (cmd != null) {
            ModConvertCommand exec = new ModConvertCommand(this, service);
            cmd.setExecutor(exec);
            cmd.setTabCompleter(exec);
        } else {
            getLogger().severe("plugin.yml 의 modconvert 명령어를 찾지 못했습니다!");
        }
        getLogger().info("ModConverter v" + getDescription().getVersion() + " 활성화됨 - /modconvert help");
        getLogger().info("input: " + service.inputDir());
        getLogger().info("output: " + service.outputDir());
    }

    @Override
    public void onDisable() {
        getLogger().info("ModConverter 비활성화됨");
    }

    public ConversionService service() {
        return service;
    }
}
