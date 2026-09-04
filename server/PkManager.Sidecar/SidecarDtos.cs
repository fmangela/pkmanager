// Sidecar 请求包装类型：现有请求模型 + trainer 存档字节（sidecar 无 DB，
// 训练家信息由 Next.js 传入的存档字节派生，见 docs/SIDECAR-EXTRACTION.md §3-2）
// JSON 绑定走全局 snake_case 命名策略（Program.cs 配置），字段名即契约字段名。

using PkManager.Server.Models.Request;
using PkManager.Server.Models.Response;

namespace PkManager.Sidecar.Dtos;

/// <summary>apply 结果：新存档字节 + 最新解析 DTO + 区块 DTO</summary>
public class SaveApplyResult
{
    public string? DataB64 { get; set; }
    public SaveFileDetailDto? Dto { get; set; }
    public BagDto? Bag { get; set; }
    public TrainerInfoDto? Trainer { get; set; }
    public PokedexDto? Pokedex { get; set; }
    public GenToolsDto? GenTools { get; set; }
}

/// <summary>bank/extract 结果：PKM 二进制 + DTO</summary>
public class BankExtractResult
{
    public string? PkmB64 { get; set; }
    public PokemonDto? Pokemon { get; set; }
}

/// <summary>pkm/evolve 结果：新存档字节 + 解析 DTO + 进化结果</summary>
public class EvolveApplyResult
{
    public string? DataB64 { get; set; }
    public SaveFileDetailDto? Dto { get; set; }
    public EvolveResultDto? Result { get; set; }
}

/// <summary>遭遇库三件套包装（引擎侧不需要 SaveFileId，存档以字节传入）</summary>
public class EncounterSearchWrapper
{
    public EncounterSearchRequest? Request { get; set; }
    public string? SaveDataBase64 { get; set; }
    public string? Filename { get; set; }
}

public class EncounterApplyWrapper
{
    public EncounterApplyRequest? Request { get; set; }
    public string? SaveDataBase64 { get; set; }
    public string? Filename { get; set; }
}

public class EncounterGenerateWrapper
{
    public EncounterGenerateRequest? Request { get; set; }
    public string? SaveDataBase64 { get; set; }
    public string? Filename { get; set; }
}

/// <summary>generate-from-encounter 结果：新存档字节 + 解析 DTO + 生成结果</summary>
public class EncounterGenerateApplyResult
{
    public string? DataB64 { get; set; }
    public SaveFileDetailDto? Dto { get; set; }
    public EncounterGenerateResultDto? Result { get; set; }
}

/// <summary>合法化生成（含强制创建）包装</summary>
public class LegalizeWrapper
{
    public LegalizationRequest? Request { get; set; }
    public string? TrainerSaveDataBase64 { get; set; }
}

/// <summary>Showdown 导入生成包装</summary>
public class ShowdownImportWrapper
{
    public ShowdownImportRequest? Request { get; set; }
    public string? TrainerSaveDataBase64 { get; set; }
}

/// <summary>AutoFix 包装</summary>
public class AutoFixWrapper
{
    public AutoFixRequest? Request { get; set; }
    public string? TrainerSaveDataBase64 { get; set; }
}

/// <summary>单只字段级编辑请求包装（SIDECAR-API §2.2 pkm/edit）</summary>
public class PkmEditWrapper
{
    public string? PkmB64 { get; set; }
    public PokemonEditRequest? Edits { get; set; }
}

/// <summary>单只字段级编辑结果：修改后的 PKM 字节 + 最新解析 DTO</summary>
public class PkmEditResult
{
    public string? PkmB64 { get; set; }
    public PokemonDto? Pokemon { get; set; }
}
