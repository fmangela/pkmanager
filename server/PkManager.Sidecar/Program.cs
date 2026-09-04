using System.Text.Json;
using System.Text.Json.Serialization;
using PKHeX.Core;
using PkManager.Server.Controllers; // ResourceItem（Shims.cs 提供，原在控制器文件）
using PkManager.Server.Helpers;
using PkManager.Server.Localization;
using PkManager.Server.Models.Request;
using PkManager.Server.Models.Response;
using PkManager.Server.Services;
using PkManager.Sidecar.Dtos;

// PKHeX Sidecar — 无状态、无 DB、无鉴权的引擎微服务（契约见 docs/SIDECAR-API.md）
// 只做 PKM/存档二进制运算：收 bytes/DTO，还 bytes/DTO。
// 数据所有者仍是 Prisma（Next.js 侧）；本服务不持有任何持久化句柄。

var builder = WebApplication.CreateBuilder(new WebApplicationOptions
{
    Args = args,
    ContentRootPath = AppContext.BaseDirectory, // Resources/ 随输出复制，定位本地化资源
});

// 契约统一 snake_case（与 SIDECAR-API.md 一致）；绑定对 PascalCase 模型自动映射
builder.Services.ConfigureHttpJsonOptions(options =>
    options.SerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower);

builder.Services.AddHttpContextAccessor();
builder.Services.AddSingleton<ILanguageResolver, LanguageResolver>();
builder.Services.AddSingleton<IPkhexStringProvider, PkhexStringProvider>();
builder.Services.AddSingleton<IGeoDataProvider, GeoDataProvider>();
builder.Services.AddSingleton<IBackendMessageLocalizer, JsonMessageLocalizer>();
builder.Services.AddSingleton<ParseService>();
builder.Services.AddSingleton<PokemonEditService>();
builder.Services.AddSingleton<LegalizationService>();
builder.Services.AddSingleton<EvolutionService>();
builder.Services.AddSingleton<LegalityCacheService>();

var app = builder.Build();

app.MapGet("/health", () => Results.Ok(new { status = "ok", service = "pkhex-sidecar" }));

// ── 训练家信息解析（sidecar 无 DB：从传入存档字节派生，退化用目标版本）──
static ITrainerInfo ResolveTrainerInfo(string? trainerSaveDataBase64, GameVersion targetVersion, ParseService parse)
{
    if (!string.IsNullOrWhiteSpace(trainerSaveDataBase64))
    {
        try
        {
            var data = Convert.FromBase64String(trainerSaveDataBase64);
            var sav = ParseService.OpenSaveFile(data, "trainer.sav");
            return new SimpleTrainerInfo(sav, targetVersion);
        }
        catch
        {
            // 字节损坏时退化，不阻断请求
        }
    }
    return new SimpleTrainerInfo(targetVersion);
}

// ── /v1/saves/parse — 存档解析（SIDECAR-API §2.1）──
app.MapPost("/v1/saves/parse", (ParseService parse, SaveParseRequest req) =>
{
    if (string.IsNullOrEmpty(req.DataB64))
        return Results.BadRequest(ApiResponse<SaveFileDetailDto>.Error(400, "save.dataRequired"));
    try
    {
        var data = Convert.FromBase64String(req.DataB64);
        var dto = parse.ParseSaveFile(data, req.Filename ?? "save.sav");
        return Results.Ok(ApiResponse<SaveFileDetailDto>.Ok(dto));
    }
    catch (Exception ex)
    {
        return Results.BadRequest(ApiResponse<SaveFileDetailDto>.Error(400, "save.parseFailed", ex.Message));
    }
});

// ── /v1/pkm/parse — 单只宝可梦解析（SIDECAR-API §2.2）──
app.MapPost("/v1/pkm/parse", (ParseService parse, PkmParseRequest req) =>
{
    if (string.IsNullOrEmpty(req.PkmB64))
        return Results.BadRequest(ApiResponse<PokemonDto>.Error(400, "pkm.missingPokemonData"));
    try
    {
        var pkm = parse.RebuildPkm(req.PkmB64);
        return Results.Ok(ApiResponse<PokemonDto>.Ok(parse.MapToPokemonDto(pkm)));
    }
    catch (Exception ex)
    {
        return Results.BadRequest(ApiResponse<PokemonDto>.Error(400, "common.unexpectedError", ex.Message));
    }
});

// ── /v1/pkm/validate — 单只三态合法性（SIDECAR-API §2.2）──
app.MapPost("/v1/pkm/validate", (ParseService parse, PokemonEditService edit, PkmParseRequest req) =>
{
    if (string.IsNullOrEmpty(req.PkmB64))
        return Results.BadRequest(ApiResponse<LegalityReportDto>.Error(400, "pkm.missingPokemonData"));
    try
    {
        var pkm = parse.RebuildPkm(req.PkmB64);
        var report = edit.ValidateOnly(pkm);
        return Results.Ok(ApiResponse<LegalityReportDto>.Ok(report));
    }
    catch (Exception ex)
    {
        return Results.BadRequest(ApiResponse<LegalityReportDto>.Error(400, "common.unexpectedError", ex.Message));
    }
});

// ── /v1/pkm/edit — 单只字段级编辑（纯引擎：移植老 PokemonEditService.ApplyEditsToPkm；SIDECAR-API §2.2）──
app.MapPost("/v1/pkm/edit", (ParseService parse, PokemonEditService edit, PkmEditWrapper w) =>
{
    if (string.IsNullOrEmpty(w?.PkmB64))
        return Results.BadRequest(ApiResponse<PkmEditResult>.Error(400, "pkm.missingPokemonData"));
    if (w?.Edits == null)
        return Results.BadRequest(ApiResponse<PkmEditResult>.Error(400, "pkm.missingEdits"));
    try
    {
        var pkm = parse.RebuildPkm(w.PkmB64);
        edit.ApplyEditsToPkm(pkm, w.Edits);
        var newB64 = ParseService.GetPkmBase64(pkm);
        return Results.Ok(ApiResponse<PkmEditResult>.Ok(
            new PkmEditResult { PkmB64 = newB64, Pokemon = parse.MapToPokemonDto(pkm) },
            "pokemon.editSuccess"));
    }
    catch (BusinessException ex)
    {
        return Results.BadRequest(ApiResponse<PkmEditResult>.Error(400, ex.MessageKey ?? "business.exception", ex.Message));
    }
    catch (Exception ex)
    {
        return Results.BadRequest(ApiResponse<PkmEditResult>.Error(400, "common.unexpectedError", ex.Message));
    }
});

// ── /v1/pkm/legalize — 模板生成合法 PKM（含强制创建）──
app.MapPost("/v1/pkm/legalize", (LegalizationService legalize, ParseService parse, LegalizeWrapper w) =>
{
    if (w.Request == null || w.Request.Species < 1 || w.Request.Species > 1025)
        return Results.BadRequest(ApiResponse<LegalizationResultDto>.Error(400, "pokemon.invalidSpecies"));
    try
    {
        var trainerInfo = ResolveTrainerInfo(w.TrainerSaveDataBase64, (GameVersion)w.Request.TargetGameVersion, parse);
        var (pkm, error, changes) = w.Request.ForceCreate
            ? legalize.GenerateForcedTemplate(w.Request, trainerInfo)
            : legalize.GenerateFromTemplate(w.Request, trainerInfo);

        if (pkm == null)
            return Results.Ok(ApiResponse<LegalizationResultDto>.Ok(
                new LegalizationResultDto { Success = false, Error = error },
                "pokemon.legalizeGenerateFailed", error ?? "pokemon.legalizeGenerateFailed"));

        var dto = parse.MapToPokemonDto(pkm);
        var base64 = new byte[pkm.SIZE_PARTY];
        pkm.WriteDecryptedDataParty(base64);

        return Results.Ok(ApiResponse<LegalizationResultDto>.Ok(
            new LegalizationResultDto { Success = true, Pokemon = dto, PkmDataBase64 = Convert.ToBase64String(base64), Changes = changes },
            "pokemon.legalizeGenerated"));
    }
    catch (BusinessException ex)
    {
        return Results.BadRequest(ApiResponse<LegalizationResultDto>.Error(400, ex.MessageKey ?? "business.exception", ex.Message));
    }
    catch (Exception ex)
    {
        return Results.BadRequest(ApiResponse<LegalizationResultDto>.Error(400, "common.unexpectedError", ex.Message));
    }
});

// ── /v1/pkm/legalize-showdown — Showdown 文本导入生成 ──
app.MapPost("/v1/pkm/legalize-showdown", (LegalizationService legalize, ParseService parse, ShowdownImportWrapper w) =>
{
    if (w.Request == null || string.IsNullOrWhiteSpace(w.Request.ShowdownText))
        return Results.BadRequest(ApiResponse<LegalizationResultDto>.Error(400, "pokemon.showdownTextRequired"));
    try
    {
        var trainerInfo = ResolveTrainerInfo(w.TrainerSaveDataBase64, (GameVersion)w.Request.TargetGameVersion, parse);
        var (pkm, error, encounterType) = legalize.GenerateFromShowdown(w.Request, trainerInfo);

        if (pkm == null)
            return Results.Ok(ApiResponse<LegalizationResultDto>.Ok(
                new LegalizationResultDto { Success = false, Error = error },
                "pokemon.showdownImportFailed", error ?? "pokemon.showdownImportFailed"));

        var dto = parse.MapToPokemonDto(pkm);
        var base64 = new byte[pkm.SIZE_PARTY];
        pkm.WriteDecryptedDataParty(base64);

        return Results.Ok(ApiResponse<LegalizationResultDto>.Ok(
            new LegalizationResultDto { Success = true, Pokemon = dto, PkmDataBase64 = Convert.ToBase64String(base64), EncounterType = encounterType, Changes = { "Generated from Showdown" } },
            "pokemon.showdownImportSuccess"));
    }
    catch (BusinessException ex)
    {
        return Results.BadRequest(ApiResponse<LegalizationResultDto>.Error(400, ex.MessageKey ?? "business.exception", ex.Message));
    }
    catch (Exception ex)
    {
        return Results.BadRequest(ApiResponse<LegalizationResultDto>.Error(400, "common.unexpectedError", ex.Message));
    }
});

// ── /v1/pkm/parse-showdown — Showdown 文本预览解析 ──
app.MapPost("/v1/pkm/parse-showdown", (LegalizationService legalize, ShowdownParseRequest req) =>
{
    if (string.IsNullOrWhiteSpace(req.ShowdownText))
        return Results.BadRequest(ApiResponse<ShowdownParseResultDto>.Error(400, "pokemon.showdownTextRequired"));
    try
    {
        var sets = legalize.ParseShowdownText(req.ShowdownText);
        return Results.Ok(ApiResponse<ShowdownParseResultDto>.Ok(
            new ShowdownParseResultDto { Success = true, Sets = sets }, "pokemon.showdownParseSuccess"));
    }
    catch (Exception ex)
    {
        return Results.BadRequest(ApiResponse<ShowdownParseResultDto>.Error(400, "common.unexpectedError", ex.Message));
    }
});

// ── /v1/pkm/auto-fix — 非法 PKM 自动修复（不持久化）──
app.MapPost("/v1/pkm/auto-fix", (LegalizationService legalize, ParseService parse, AutoFixWrapper w) =>
{
    if (w.Request == null || string.IsNullOrEmpty(w.Request.PkmDataBase64))
        return Results.BadRequest(ApiResponse<AutoFixResultDto>.Error(400, "pokemon.missingPokemonData"));
    try
    {
        var pkm = parse.RebuildPkm(w.Request.PkmDataBase64);
        var targetVersion = w.Request.TargetGameVersion.HasValue
            ? (GameVersion)w.Request.TargetGameVersion.Value
            : pkm.Version;
        var trainerInfo = ResolveTrainerInfo(w.TrainerSaveDataBase64, targetVersion, parse);

        var result = legalize.AutoFix(pkm, w.Request.EditSnapshot, w.Request.FixActions, trainerInfo);
        return Results.Ok(ApiResponse<AutoFixResultDto>.Ok(result,
            result.Fixed ? "pokemon.autoFixCompleted" : "pokemon.autoFixNotNeeded",
            string.Join(", ", result.AppliedFixes)));
    }
    catch (BusinessException ex)
    {
        return Results.BadRequest(ApiResponse<AutoFixResultDto>.Error(400, ex.MessageKey ?? "business.exception", ex.Message));
    }
    catch (Exception ex)
    {
        return Results.BadRequest(ApiResponse<AutoFixResultDto>.Error(400, "common.unexpectedError", ex.Message));
    }
});

// ── /v1/pkm/evolutions — 进化路径发现 ──
app.MapPost("/v1/pkm/evolutions", (EvolutionService evolution, ParseService parse, GetEvolutionsRequest req) =>
{
    if (string.IsNullOrEmpty(req.PkmDataBase64))
        return Results.BadRequest(ApiResponse<EvolutionPathDto>.Error(400, "pokemon.missingPokemonData"));
    try
    {
        var pkm = parse.RebuildPkm(req.PkmDataBase64);
        var paths = evolution.GetEvolutionPaths(pkm, req.EditSnapshot);
        return Results.Ok(ApiResponse<EvolutionPathDto>.Ok(paths));
    }
    catch (BusinessException ex)
    {
        return Results.BadRequest(ApiResponse<EvolutionPathDto>.Error(400, ex.MessageKey ?? "business.exception", ex.Message));
    }
    catch (Exception ex)
    {
        return Results.BadRequest(ApiResponse<EvolutionPathDto>.Error(400, "common.unexpectedError", ex.Message));
    }
});

// ── /v1/saves/apply — 存档字节编辑（SIDECAR-API §2.1；引擎核心=SaveFileEngine）──
app.MapPost("/v1/saves/apply", (ParseService parse, IPkhexStringProvider strings, IBackendMessageLocalizer messages, SaveApplyRequest req) =>
{
    if (string.IsNullOrEmpty(req.DataB64))
        return Results.BadRequest(ApiResponse<SaveApplyResult>.Error(400, "save.dataRequired"));
    if (req.Edit == null || string.IsNullOrEmpty(req.Edit.Type))
        return Results.BadRequest(ApiResponse<SaveApplyResult>.Error(400, "save.editRequired"));
    try
    {
        var data = Convert.FromBase64String(req.DataB64);
        var sav = ParseService.OpenSaveFile(data, req.Filename ?? "save.sav");
        PokedexDto? pendingPokedex = null; // batch_pokedex 的中间结果

        switch (req.Edit.Type)
        {
            case "swap_boxes":
                SaveFileEngine.SwapBoxes(sav, req.Edit.BoxA ?? 0, req.Edit.BoxB ?? 0);
                break;
            case "sort_boxes":
                SaveFileEngine.SortAllBoxes(sav, req.Edit.SortBy, strings);
                break;
            case "sort_box":
                SaveFileEngine.SortBox(sav, req.Edit.BoxIndex ?? 0, req.Edit.SortBy, strings);
                break;
            case "write_slot":
                if (string.IsNullOrEmpty(req.Edit.PkmB64))
                    return Results.BadRequest(ApiResponse<SaveApplyResult>.Error(400, "pkm.missingPokemonData"));
                var pkm = parse.RebuildPkm(req.Edit.PkmB64);
                SaveFileEngine.WriteBoxSlot(sav, req.Edit.BoxIndex ?? 0, req.Edit.SlotIndex ?? 0, pkm);
                break;
            case "clear_slot":
                SaveFileEngine.ClearBoxSlot(sav, req.Edit.BoxIndex ?? 0, req.Edit.SlotIndex ?? 0);
                break;
            case "write_party":
                // 写 PKM 到队伍槽位（0-5），字节编辑后落盘
                if (string.IsNullOrEmpty(req.Edit.PkmB64))
                    return Results.BadRequest(ApiResponse<SaveApplyResult>.Error(400, "pkm.missingPokemonData"));
                var partyPkm = parse.RebuildPkm(req.Edit.PkmB64);
                var partyCompat = sav.GetCompatiblePKM(partyPkm);
                if (partyCompat == null)
                    return Results.BadRequest(ApiResponse<SaveApplyResult>.Error(400, "save.pkmIncompatible"));
                var partySlot = req.Edit.SlotIndex ?? 0;
                if (partySlot < 0 || partySlot >= 6) // 队伍容量恒为 6（与旧 PersistPartyEdit 一致）
                    return Results.BadRequest(ApiResponse<SaveApplyResult>.Error(400, "save.partySlotInvalid"));
                sav.SetPartySlotAtIndex(partyCompat, partySlot);
                break;
            case "get_bag":
                // 只读：返回背包 DTO，不修改存档字节
                return Results.Ok(ApiResponse<SaveApplyResult>.Ok(
                    new SaveApplyResult { Bag = SaveFileEngine.GetBag(sav) }, "save.bagLoaded"));
            case "save_bag":
                if (req.Edit.Bag == null)
                    return Results.BadRequest(ApiResponse<SaveApplyResult>.Error(400, "save.bagRequired"));
                SaveFileEngine.SaveBag(sav, req.Edit.Bag);
                break;
            case "get_trainer":
                // 只读：返回训练家 DTO
                return Results.Ok(ApiResponse<SaveApplyResult>.Ok(
                    new SaveApplyResult { Trainer = SaveFileEngine.GetTrainerInfo(sav, messages) }, "save.trainerLoaded"));
            case "save_trainer":
                if (req.Edit.Trainer == null)
                    return Results.BadRequest(ApiResponse<SaveApplyResult>.Error(400, "save.trainerRequired"));
                SaveFileEngine.SaveTrainerInfo(sav, req.Edit.Trainer);
                break;
            case "get_pokedex":
                // 只读：返回图鉴 DTO
                return Results.Ok(ApiResponse<SaveApplyResult>.Ok(
                    new SaveApplyResult { Pokedex = SaveFileEngine.GetPokedex(sav, messages) }, "save.pokedexLoaded"));
            case "save_pokedex":
                if (req.Edit.Pokedex == null)
                    return Results.BadRequest(ApiResponse<SaveApplyResult>.Error(400, "save.pokedexRequired"));
                SaveFileEngine.SavePokedex(sav, req.Edit.Pokedex);
                break;
            case "batch_pokedex":
                if (string.IsNullOrWhiteSpace(req.Edit.Action))
                    return Results.BadRequest(ApiResponse<SaveApplyResult>.Error(400, "save.batchActionRequired"));
                pendingPokedex = SaveFileEngine.BatchPokedex(sav, req.Edit.Action, messages);
                break;
            case "get_gen_tools":
                // 只读：返回世代工具 DTO
                return Results.Ok(ApiResponse<SaveApplyResult>.Ok(
                    new SaveApplyResult { GenTools = SaveFileEngine.GetGenTools(sav, messages) }, "save.genToolsLoaded"));
            case "save_gen_tools":
                if (req.Edit.GenTools == null)
                    return Results.BadRequest(ApiResponse<SaveApplyResult>.Error(400, "save.genToolsRequired"));
                SaveFileEngine.SaveGenTools(sav, req.Edit.GenTools, messages);
                break;
            default:
                return Results.BadRequest(ApiResponse<SaveApplyResult>.Error(400, "save.editTypeUnsupported", req.Edit.Type));
        }

        var newData = ParseService.FinalizeSaveBytes(sav, data);
        ParseService.OpenSaveFile(newData, req.Filename ?? "save.sav"); // 写后重解析校验
        var dto = parse.ParseSaveFile(newData, req.Filename ?? "save.sav");

        // 按编辑类型回读区块 DTO（响应反映实际落盘状态）
        var applyResult = new SaveApplyResult { DataB64 = Convert.ToBase64String(newData), Dto = dto };
        switch (req.Edit.Type)
        {
            case "save_bag":
                applyResult.Bag = SaveFileEngine.GetBag(sav);
                break;
            case "save_trainer":
                applyResult.Trainer = SaveFileEngine.GetTrainerInfo(sav, messages);
                break;
            case "save_pokedex":
                applyResult.Pokedex = SaveFileEngine.GetPokedex(sav, messages);
                break;
            case "batch_pokedex":
                applyResult.Pokedex = pendingPokedex; // 已在 switch 内计算
                break;
            case "save_gen_tools":
                applyResult.GenTools = SaveFileEngine.GetGenTools(sav, messages);
                break;
        }

        return Results.Ok(ApiResponse<SaveApplyResult>.Ok(applyResult, "save.applySuccess"));
    }
    catch (BusinessException ex)
    {
        return Results.BadRequest(ApiResponse<SaveApplyResult>.Error(400, ex.MessageKey ?? "business.exception", ex.Message));
    }
    catch (Exception ex)
    {
        return Results.BadRequest(ApiResponse<SaveApplyResult>.Error(400, "common.unexpectedError", ex.Message));
    }
});

// ── /v1/bank/extract — 从存档槽位提取 PKM（SIDECAR-API §2.3；不负责清槽，由 Next.js 编排 apply(clear_slot)）──
app.MapPost("/v1/bank/extract", (ParseService parse, BankExtractRequest req) =>
{
    if (string.IsNullOrEmpty(req.SaveB64))
        return Results.BadRequest(ApiResponse<BankExtractResult>.Error(400, "save.dataRequired"));
    try
    {
        var data = Convert.FromBase64String(req.SaveB64);
        var sav = ParseService.OpenSaveFile(data, req.Filename ?? "save.sav");
        var boxData = sav.GetBoxData(req.BoxIndex ?? 0);
        if (req.SlotIndex == null || (uint)req.SlotIndex >= boxData.Length || boxData[req.SlotIndex.Value].Species == 0)
            return Results.BadRequest(ApiResponse<BankExtractResult>.Error(400, "bank.slotEmpty"));

        var pkm = boxData[req.SlotIndex.Value];
        var buf = new byte[pkm.SIZE_PARTY];
        pkm.WriteDecryptedDataParty(buf);

        return Results.Ok(ApiResponse<BankExtractResult>.Ok(
            new BankExtractResult { PkmB64 = Convert.ToBase64String(buf), Pokemon = parse.MapToPokemonDto(pkm) },
            "bank.extractSuccess"));
    }
    catch (BusinessException ex)
    {
        return Results.BadRequest(ApiResponse<BankExtractResult>.Error(400, ex.MessageKey ?? "business.exception", ex.Message));
    }
    catch (Exception ex)
    {
        return Results.BadRequest(ApiResponse<BankExtractResult>.Error(400, "common.unexpectedError", ex.Message));
    }
});

// ── /v1/pkm/evolve — 进化并写回存档字节（SIDECAR-API §2.2；引擎=EvolutionService.ExecuteEvolve，纯）──
app.MapPost("/v1/pkm/evolve", (EvolutionService evolution, ParseService parse, EvolveSidecarRequest req) =>
{
    if (string.IsNullOrEmpty(req.PkmB64) || string.IsNullOrEmpty(req.SaveB64))
        return Results.BadRequest(ApiResponse<EvolveApplyResult>.Error(400, "save.dataRequired"));
    if (req.TargetSpecies == null || req.TargetSpecies < 1 || req.TargetSpecies > 1025)
        return Results.BadRequest(ApiResponse<EvolveApplyResult>.Error(400, "pokemon.invalidTargetSpecies"));
    try
    {
        var saveData = Convert.FromBase64String(req.SaveB64);
        var sav = ParseService.OpenSaveFile(saveData, req.Filename ?? "save.sav");
        var pkm = parse.RebuildPkm(req.PkmB64);

        var evolveRequest = new EvolveRequest
        {
            PkmDataBase64 = req.PkmB64,
            BoxIndex = req.BoxIndex ?? 0,
            SlotIndex = req.SlotIndex ?? 0,
            IsParty = req.IsParty ?? false,
            EditSnapshot = req.EditSnapshot,
            TargetSpecies = req.TargetSpecies.Value,
            TargetForm = req.TargetForm ?? 0,
            AlsoCreateShedinja = req.AlsoCreateShedinja ?? false,
        };

        var result = evolution.ExecuteEvolve(pkm, sav, evolveRequest);
        if (!result.Success)
            return Results.Ok(ApiResponse<EvolveApplyResult>.Ok(
                new EvolveApplyResult { Result = result },
                "pokemon.evolutionFailed", result.Error ?? "pokemon.evolutionFailed"));

        var newData = ParseService.FinalizeSaveBytes(sav, saveData);
        ParseService.OpenSaveFile(newData, req.Filename ?? "save.sav");
        var dto = parse.ParseSaveFile(newData, req.Filename ?? "save.sav");

        return Results.Ok(ApiResponse<EvolveApplyResult>.Ok(
            new EvolveApplyResult { DataB64 = Convert.ToBase64String(newData), Dto = dto, Result = result },
            "pokemon.evolutionSuccess"));
    }
    catch (BusinessException ex)
    {
        return Results.BadRequest(ApiResponse<EvolveApplyResult>.Error(400, ex.MessageKey ?? "business.exception", ex.Message));
    }
    catch (Exception ex)
    {
        return Results.BadRequest(ApiResponse<EvolveApplyResult>.Error(400, "common.unexpectedError", ex.Message));
    }
});

// ── /v1/pkm/encounters/search — 遭遇库搜索（SIDECAR-API §2.2）──
app.MapPost("/v1/pkm/encounters/search", (LegalizationService legalize, ParseService parse, EncounterSearchWrapper w) =>
{
    if (w.Request == null || w.Request.Species < 1 || w.Request.Species > 1025)
        return Results.BadRequest(ApiResponse<EncounterSearchResultDto>.Error(400, "pokemon.invalidSpecies"));
    if (string.IsNullOrEmpty(w.SaveDataBase64))
        return Results.BadRequest(ApiResponse<EncounterSearchResultDto>.Error(400, "save.dataRequired"));
    try
    {
        var data = Convert.FromBase64String(w.SaveDataBase64);
        var sav = ParseService.OpenSaveFile(data, w.Filename ?? "save.sav");
        var targetVersion = sav.Version;
        var trainerInfo = new SimpleTrainerInfo(sav, targetVersion);
        var result = legalize.SearchEncounters(w.Request, trainerInfo);
        return Results.Ok(ApiResponse<EncounterSearchResultDto>.Ok(result, "pokemon.encounterSearchCompleted", result.TotalCount.ToString()));
    }
    catch (BusinessException ex)
    {
        return Results.BadRequest(ApiResponse<EncounterSearchResultDto>.Error(400, ex.MessageKey ?? "business.exception", ex.Message));
    }
    catch (Exception ex)
    {
        return Results.BadRequest(ApiResponse<EncounterSearchResultDto>.Error(400, "common.unexpectedError", ex.Message));
    }
});

// ── /v1/pkm/encounters/apply — 遭遇约束应用到编辑中 PKM（不写盘）──
app.MapPost("/v1/pkm/encounters/apply", (LegalizationService legalize, ParseService parse, EncounterApplyWrapper w) =>
{
    if (w.Request == null || string.IsNullOrEmpty(w.Request.PkmDataBase64))
        return Results.BadRequest(ApiResponse<EncounterApplyResultDto>.Error(400, "pokemon.missingPokemonData"));
    if (string.IsNullOrEmpty(w.SaveDataBase64))
        return Results.BadRequest(ApiResponse<EncounterApplyResultDto>.Error(400, "save.dataRequired"));
    try
    {
        var data = Convert.FromBase64String(w.SaveDataBase64);
        var sav = ParseService.OpenSaveFile(data, w.Filename ?? "save.sav");
        var trainerInfo = new SimpleTrainerInfo(sav, sav.Version);
        var result = legalize.ApplyEncounter(w.Request, trainerInfo, sav);
        if (!result.Success)
            return Results.Ok(ApiResponse<EncounterApplyResultDto>.Ok(result, "pokemon.encounterApplyFailed", result.Error ?? "pokemon.encounterApplyFailed"));
        return Results.Ok(ApiResponse<EncounterApplyResultDto>.Ok(result, "pokemon.encounterApplied", string.Join(", ", result.AppliedFields)));
    }
    catch (BusinessException ex)
    {
        return Results.BadRequest(ApiResponse<EncounterApplyResultDto>.Error(400, ex.MessageKey ?? "business.exception", ex.Message));
    }
    catch (Exception ex)
    {
        return Results.BadRequest(ApiResponse<EncounterApplyResultDto>.Error(400, "common.unexpectedError", ex.Message));
    }
});

// ── /v1/pkm/encounters/generate — 从遭遇模板生成并写入存档槽位（SIDECAR-API §2.2）──
app.MapPost("/v1/pkm/encounters/generate", (LegalizationService legalize, ParseService parse, EncounterGenerateWrapper w) =>
{
    if (w.Request == null || string.IsNullOrEmpty(w.Request.RecomputeToken))
        return Results.BadRequest(ApiResponse<EncounterGenerateApplyResult>.Error(400, "pokemon.encounterTokenRequired"));
    if (string.IsNullOrEmpty(w.SaveDataBase64))
        return Results.BadRequest(ApiResponse<EncounterGenerateApplyResult>.Error(400, "save.dataRequired"));
    try
    {
        var data = Convert.FromBase64String(w.SaveDataBase64);
        var sav = ParseService.OpenSaveFile(data, w.Filename ?? "save.sav");
        var trainerInfo = new SimpleTrainerInfo(sav, sav.Version);

        var (pkm, error) = legalize.GenerateFromEncounter(w.Request, trainerInfo);
        if (pkm == null)
            return Results.Ok(ApiResponse<EncounterGenerateApplyResult>.Ok(
                new EncounterGenerateApplyResult { Result = new EncounterGenerateResultDto { Success = false, Error = error } },
                "pokemon.encounterGenerateFailed", error ?? "pokemon.encounterGenerateFailed"));

        var compat = sav.GetCompatiblePKM(pkm);
        if (compat == null)
            return Results.Ok(ApiResponse<EncounterGenerateApplyResult>.Ok(
                new EncounterGenerateApplyResult { Result = new EncounterGenerateResultDto { Success = false, Error = "pokemon.encounterPkmIncompatible" } },
                "pokemon.encounterGenerateFailed"));

        var la = new LegalityAnalysis(compat);
        var isLegal = la.Valid;
        if (!isLegal)
        {
            var dto = parse.MapToPokemonDto(compat);
            var buf = new byte[compat.SIZE_PARTY];
            compat.WriteDecryptedDataParty(buf);
            return Results.Ok(ApiResponse<EncounterGenerateApplyResult>.Ok(
                new EncounterGenerateApplyResult
                {
                    Result = new EncounterGenerateResultDto
                    {
                        Success = false, Error = "pokemon.encounterIllegalResult",
                        Pokemon = dto, PkmDataBase64 = Convert.ToBase64String(buf),
                        IsLegal = false, LegalityReport = la.Report()
                    }
                },
                "pokemon.encounterIllegalGenerateFailed", "pokemon.encounterIllegalGenerateFailed"));
        }

        try
        {
            SaveFileEngine.WritePkmToBoxSlot(sav, w.Request.BoxIndex, w.Request.SlotIndex, pkm, allowOverwrite: w.Request.AllowOverwrite);
        }
        catch (BusinessException ex)
        {
            return Results.Ok(ApiResponse<EncounterGenerateApplyResult>.Ok(
                new EncounterGenerateApplyResult { Result = new EncounterGenerateResultDto { Success = false, Error = ex.Message } },
                ex.MessageKey ?? "common.unexpectedError", ex.Message));
        }

        var newData = ParseService.FinalizeSaveBytes(sav, data);
        ParseService.OpenSaveFile(newData, w.Filename ?? "save.sav");
        var saveDto = parse.ParseSaveFile(newData, w.Filename ?? "save.sav");

        var result = new EncounterGenerateResultDto
        {
            Success = true,
            Pokemon = parse.MapToPokemonDto(compat),
            PkmDataBase64 = ParseService.GetPkmBase64(compat),
            IsLegal = isLegal,
            LegalityReport = null
        };
        return Results.Ok(ApiResponse<EncounterGenerateApplyResult>.Ok(
            new EncounterGenerateApplyResult { DataB64 = Convert.ToBase64String(newData), Dto = saveDto, Result = result },
            "pokemon.encounterGenerated"));
    }
    catch (BusinessException ex)
    {
        return Results.BadRequest(ApiResponse<EncounterGenerateApplyResult>.Error(400, ex.MessageKey ?? "business.exception", ex.Message));
    }
    catch (Exception ex)
    {
        return Results.BadRequest(ApiResponse<EncounterGenerateApplyResult>.Error(400, "common.unexpectedError", ex.Message));
    }
});

// ── /v1/resource/* — 资源引擎侧（SIDECAR-API §2.6）
// [P0] 项目内复用：ResourceEngine（从 ResourceController 提取的查表引擎）+ GeoDataProvider（原 Helpers）
// [P4] 组合封装：引擎查表结果 + PKHeX 名称本地化 → ResourceItem 列表（逻辑与旧 ResourceController 一致）

app.MapGet("/v1/resource/games", (IPkhexStringProvider strings, string? lang) =>
    Results.Ok(ApiResponse<List<ResourceItem>>.Ok(ResourceEngine.GetGameList(strings, lang))));

app.MapGet("/v1/resource/species/{speciesId:int}/abilities", (int speciesId, IPkhexStringProvider strings, int generation = 7, int form = 0, string? lang = null) =>
{
    try
    {
        var abilities = ResourceEngine.GetValidAbilities((ushort)speciesId, (byte)Math.Max(0, form), generation);
        var strs = strings.GetStrings(lang);
        var slotLabels = new[] { " (1)", " (2)", " (H)" };
        var names = abilities.Select((id, _) => id > 0 && id < strs.Ability.Count ? strs.Ability[id] : $"Ability {id}").ToArray();
        var hasDuplicates = names.Distinct().Count() < names.Length;
        var items = new List<ResourceItem>();
        for (int i = 0; i < abilities.Length; i++)
        {
            var label = hasDuplicates ? $"{names[i]}{slotLabels[i]}" : i >= 2 ? $"{names[i]}{slotLabels[i]}" : names[i];
            items.Add(new ResourceItem { Id = abilities[i], Name = label, Slot = i });
        }
        return Results.Ok(ApiResponse<List<ResourceItem>>.Ok(items));
    }
    catch
    {
        return Results.Ok(ApiResponse<List<ResourceItem>>.Ok(new List<ResourceItem>()));
    }
});

app.MapGet("/v1/resource/species/{speciesId:int}/moves", (int speciesId, IPkhexStringProvider strings, int generation = 7, int form = 0, int? gameVersion = null, string? lang = null) =>
{
    try
    {
        var moveIds = ResourceEngine.GetLearnableMoves((ushort)speciesId, (byte)Math.Max(0, form), generation, gameVersion);
        var strs = strings.GetStrings(lang);
        var items = moveIds
            .Select(moveId => new ResourceItem { Id = moveId, Name = moveId > 0 && moveId < strs.Move.Count ? strs.Move[moveId] : $"Move {moveId}" })
            .ToList();
        return Results.Ok(ApiResponse<List<ResourceItem>>.Ok(items));
    }
    catch
    {
        return Results.Ok(ApiResponse<List<ResourceItem>>.Ok(new List<ResourceItem>()));
    }
});

app.MapGet("/v1/resource/species/{speciesId:int}/experience", (int speciesId, int generation = 7, int form = 0) =>
{
    try
    {
        var (growth, table) = ResourceEngine.GetExperienceTable((ushort)speciesId, (byte)Math.Max(0, form), generation);
        return Results.Ok(ApiResponse<object>.Ok(new { growthRate = growth, expTable = table }));
    }
    catch
    {
        return Results.Ok(ApiResponse<object>.Ok(new { growthRate = 0, expTable = Array.Empty<uint>() }));
    }
});

app.MapGet("/v1/resource/geo/countries", (IGeoDataProvider geo, string? lang) =>
    Results.Ok(ApiResponse<List<ResourceItem>>.Ok(geo.GetCountries(lang))));

app.MapGet("/v1/resource/geo/regions/{countryId:int}", (IGeoDataProvider geo, int countryId, string? lang) =>
    Results.Ok(ApiResponse<List<ResourceItem>>.Ok(geo.GetRegions(countryId, lang))));

// ── /v1/pkm/showdown-export — PKM 导出为 Showdown 文本（SIDECAR-API §2.2）──
app.MapPost("/v1/pkm/showdown-export", (LegalizationService legalize, ParseService parse, ShowdownExportSidecarRequest req) =>
{
    if (string.IsNullOrEmpty(req.PkmB64))
        return Results.BadRequest(ApiResponse<string>.Error(400, "pokemon.missingPokemonData"));
    try
    {
        var pkm = parse.RebuildPkm(req.PkmB64);
        var text = legalize.ExportShowdown(pkm, req.EditSnapshot);
        return Results.Ok(ApiResponse<string>.Ok(text, "pokemon.showdownExportSuccess"));
    }
    catch (Exception ex)
    {
        return Results.BadRequest(ApiResponse<string>.Error(400, "pokemon.exportFailed", ex.Message));
    }
});

// ── /v1/pkm/qr — 生成实体 3DS 扫码注入 QR 文本（引擎=PKHeX.Core QRMessageUtil，P4）──
// 旧实现：PokemonController.GenerateQR → QRMessageUtil.GetMessage(pkm)（纯引擎，无 DB）
app.MapPost("/v1/pkm/qr", (ParseService parse, QrGenerateSidecarRequest req) =>
{
    if (string.IsNullOrEmpty(req.PkmDataBase64))
        return Results.BadRequest(ApiResponse<string>.Error(400, "pokemon.missingPokemonData"));
    try
    {
        var pkm = parse.RebuildPkm(req.PkmDataBase64);
        var qrMessage = QRMessageUtil.GetMessage(pkm);
        return Results.Ok(ApiResponse<string>.Ok(qrMessage, "pokemon.qrGenerated"));
    }
    catch (Exception ex)
    {
        return Results.BadRequest(ApiResponse<string>.Error(400, "pokemon.qrFailed", ex.Message));
    }
});

// ── /v1/wc/parse — Wonder Card 元数据解析（SIDECAR-API §2.4；引擎=MysteryGiftEngine.Parse，P0）──
app.MapPost("/v1/wc/parse", (WcParseSidecarRequest req) =>
{
    if (string.IsNullOrEmpty(req.WcRawB64) || string.IsNullOrEmpty(req.CardType))
        return Results.BadRequest(ApiResponse<object>.Error(400, "mysteryGift.dataRequired"));
    try
    {
        var bytes = Convert.FromBase64String(req.WcRawB64);
        var r = MysteryGiftEngine.Parse(bytes, req.CardType);
        return Results.Ok(ApiResponse<object>.Ok(new
        {
            card_id = r.CardId, title = r.Title,
            species_id = r.SpeciesId, item_id = r.ItemId,
            release_date = r.ReleaseDate?.ToString("yyyy-MM-dd"),
        }, "mysteryGift.parsed"));
    }
    catch (BusinessException ex)
    {
        return Results.BadRequest(ApiResponse<object>.Error(400, ex.MessageKey ?? "business.exception", ex.Message));
    }
    catch (Exception ex)
    {
        return Results.BadRequest(ApiResponse<object>.Error(400, "common.unexpectedError", ex.Message));
    }
});

// ── /v1/wc/inject — 注入 WC 到存档（SIDECAR-API §2.4；引擎=MysteryGiftEngine.Inject，P0）──
app.MapPost("/v1/wc/inject", (ParseService parse, IPkhexStringProvider strings, WcInjectSidecarRequest req) =>
{
    if (string.IsNullOrEmpty(req.SaveB64) || string.IsNullOrEmpty(req.WcRawB64) || string.IsNullOrEmpty(req.CardType))
        return Results.BadRequest(ApiResponse<SaveApplyResult>.Error(400, "mysteryGift.dataRequired"));
    try
    {
        var data = Convert.FromBase64String(req.SaveB64);
        var sav = ParseService.OpenSaveFile(data, req.Filename ?? "save.sav");
        var wcBytes = Convert.FromBase64String(req.WcRawB64);
        var (slot, dto) = MysteryGiftEngine.Inject(sav, wcBytes, req.CardType, req.GameVersion ?? "", req.Slot, strings);

        var newData = ParseService.FinalizeSaveBytes(sav, data);
        ParseService.OpenSaveFile(newData, req.Filename ?? "save.sav");
        var saveDto = parse.ParseSaveFile(newData, req.Filename ?? "save.sav");

        return Results.Ok(ApiResponse<SaveApplyResult>.Ok(
            new SaveApplyResult { DataB64 = Convert.ToBase64String(newData), Dto = saveDto },
            "mysteryGift.injectSuccess"));
    }
    catch (BusinessException ex)
    {
        return Results.BadRequest(ApiResponse<SaveApplyResult>.Error(400, ex.MessageKey ?? "business.exception", ex.Message));
    }
    catch (Exception ex)
    {
        return Results.BadRequest(ApiResponse<SaveApplyResult>.Error(400, "common.unexpectedError", ex.Message));
    }
});

// ── /v1/saves/wc-slots — 列出存档已注入 wonder card 槽位（引擎=MysteryGiftEngine.ListSlots，P0）──
app.MapPost("/v1/saves/wc-slots", (ParseService parse, IPkhexStringProvider strings, SaveParseRequest req) =>
{
    if (string.IsNullOrEmpty(req.DataB64))
        return Results.BadRequest(ApiResponse<List<MysteryGiftSlotDto>>.Error(400, "mysteryGift.dataRequired"));
    try
    {
        var data = Convert.FromBase64String(req.DataB64);
        var sav = ParseService.OpenSaveFile(data, req.Filename ?? "save.sav");
        var slots = MysteryGiftEngine.ListSlots(sav, strings);
        return Results.Ok(ApiResponse<List<MysteryGiftSlotDto>>.Ok(slots));
    }
    catch (BusinessException ex)
    {
        return Results.BadRequest(ApiResponse<List<MysteryGiftSlotDto>>.Error(400, ex.MessageKey ?? "business.exception", ex.Message));
    }
    catch (Exception ex)
    {
        return Results.BadRequest(ApiResponse<List<MysteryGiftSlotDto>>.Error(400, "common.unexpectedError", ex.Message));
    }
});

// ── /v1/saves/wc-remove — 移除指定槽位（引擎=MysteryGiftEngine.RemoveSlot，P0）──
app.MapPost("/v1/saves/wc-remove", (ParseService parse, WcRemoveSidecarRequest req) =>
{
    if (string.IsNullOrEmpty(req.DataB64))
        return Results.BadRequest(ApiResponse<SaveApplyResult>.Error(400, "mysteryGift.dataRequired"));
    try
    {
        var data = Convert.FromBase64String(req.DataB64);
        var sav = ParseService.OpenSaveFile(data, req.Filename ?? "save.sav");
        MysteryGiftEngine.RemoveSlot(sav, req.Slot ?? 0);

        var newData = ParseService.FinalizeSaveBytes(sav, data);
        ParseService.OpenSaveFile(newData, req.Filename ?? "save.sav");
        var saveDto = parse.ParseSaveFile(newData, req.Filename ?? "save.sav");
        return Results.Ok(ApiResponse<SaveApplyResult>.Ok(
            new SaveApplyResult { DataB64 = Convert.ToBase64String(newData), Dto = saveDto },
            "mysteryGift.removeSuccess"));
    }
    catch (BusinessException ex)
    {
        return Results.BadRequest(ApiResponse<SaveApplyResult>.Error(400, ex.MessageKey ?? "business.exception", ex.Message));
    }
    catch (Exception ex)
    {
        return Results.BadRequest(ApiResponse<SaveApplyResult>.Error(400, "common.unexpectedError", ex.Message));
    }
});

// ── /v1/saves/wc-clear — 清空全部槽位 + received flags（引擎=MysteryGiftEngine.ClearAll，P0）──
app.MapPost("/v1/saves/wc-clear", (ParseService parse, SaveParseRequest req) =>
{
    if (string.IsNullOrEmpty(req.DataB64))
        return Results.BadRequest(ApiResponse<SaveApplyResult>.Error(400, "mysteryGift.dataRequired"));
    try
    {
        var data = Convert.FromBase64String(req.DataB64);
        var sav = ParseService.OpenSaveFile(data, req.Filename ?? "save.sav");
        MysteryGiftEngine.ClearAll(sav);

        var newData = ParseService.FinalizeSaveBytes(sav, data);
        ParseService.OpenSaveFile(newData, req.Filename ?? "save.sav");
        var saveDto = parse.ParseSaveFile(newData, req.Filename ?? "save.sav");
        return Results.Ok(ApiResponse<SaveApplyResult>.Ok(
            new SaveApplyResult { DataB64 = Convert.ToBase64String(newData), Dto = saveDto },
            "mysteryGift.clearSuccess"));
    }
    catch (BusinessException ex)
    {
        return Results.BadRequest(ApiResponse<SaveApplyResult>.Error(400, ex.MessageKey ?? "business.exception", ex.Message));
    }
    catch (Exception ex)
    {
        return Results.BadRequest(ApiResponse<SaveApplyResult>.Error(400, "common.unexpectedError", ex.Message));
    }
});

// ── /v1/emu/sync-validate — 模拟器存档校验+解析（SIDECAR-API §2.5）──
app.MapPost("/v1/emu/sync-validate", (ParseService parse, SaveParseRequest req) =>
{
    if (string.IsNullOrEmpty(req.DataB64))
        return Results.BadRequest(ApiResponse<object>.Error(400, "emulator.saveDataRequired"));
    try
    {
        var data = Convert.FromBase64String(req.DataB64);
        var sav = ParseService.OpenSaveFile(data, req.Filename ?? "emu.sav");
        var dto = parse.ParseSaveFile(data, req.Filename ?? "emu.sav");
        return Results.Ok(ApiResponse<object>.Ok(new
        {
            valid = true,
            generation = dto.Generation,
            game_version = dto.GameVersion,
            trainer_name = dto.TrainerName,
            pokemon_count = dto.PokemonCount,
        }, "emulator.saveValid"));
    }
    catch (BusinessException ex)
    {
        return Results.BadRequest(ApiResponse<object>.Error(400, ex.MessageKey ?? "business.exception", ex.Message));
    }
    catch (Exception ex)
    {
        return Results.BadRequest(ApiResponse<object>.Error(400, "emulator.saveInvalid", ex.Message));
    }
});

app.Run();

internal record PkmParseRequest(string? PkmB64);
internal record QrGenerateSidecarRequest(string? PkmDataBase64);
internal record SaveParseRequest(string? DataB64, string? Filename);
internal record ShowdownExportSidecarRequest(string? PkmB64, PokemonEditRequest? EditSnapshot);
internal record WcParseSidecarRequest(string? WcRawB64, string? CardType);
internal record WcRemoveSidecarRequest(string? DataB64, string? Filename, int? Slot);
internal record WcInjectSidecarRequest(string? SaveB64, string? Filename, string? WcRawB64, string? CardType, string? GameVersion, int? Slot);
internal record SaveApplyRequest(string? DataB64, string? Filename, SaveEdit? Edit);
internal record SaveEdit(string? Type, int? BoxA, int? BoxB, int? BoxIndex, int? SlotIndex, string? SortBy, string? PkmB64, BagDto? Bag, TrainerInfoDto? Trainer, PokedexDto? Pokedex, string? Action, GenToolsDto? GenTools);
internal record BankExtractRequest(string? SaveB64, string? Filename, int? BoxIndex, int? SlotIndex);
internal record EvolveSidecarRequest(
    string? PkmB64, string? SaveB64, string? Filename,
    int? TargetSpecies, int? TargetForm, bool? AlsoCreateShedinja,
    int? BoxIndex, int? SlotIndex, bool? IsParty,
    Dictionary<string, object?>? EditSnapshot);
