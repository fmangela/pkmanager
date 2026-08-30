using System.Globalization;
using Dapper;
using Microsoft.AspNetCore.Hosting;
using Npgsql;
using PKHeX.Core;
using PkManager.Server.Helpers;
using PkManager.Server.Localization;
using PkManager.Server.Models.Entity;
using PkManager.Server.Models.Request;
using PkManager.Server.Models.Response;
using SaveFileEntity = PkManager.Server.Models.Entity.SaveFile;

namespace PkManager.Server.Services;

/// <summary>
/// 存档文件管理服务 — 存档存储于文件系统，DB 只存路径和元数据。
/// 每次写入前自动备份（保留最近 5 份）。
/// </summary>
public class SaveFileService
{
    private readonly string _baseSaveDir;

    private readonly NpgsqlConnection _db;
    private readonly ParseService _parseService;
    private readonly LegalityCacheService _legalityCache;
    private readonly IPkhexStringProvider _pkhexStrings;
    private readonly IBackendMessageLocalizer _messages;

    public SaveFileService(NpgsqlConnection db, ParseService parseService,
        IWebHostEnvironment env, LegalityCacheService legalityCache, IPkhexStringProvider pkhexStrings,
        IBackendMessageLocalizer messages)
    {
        _db = db;
        _parseService = parseService;
        _legalityCache = legalityCache;
        _pkhexStrings = pkhexStrings;
        _messages = messages;
        _baseSaveDir = Path.Combine(env.ContentRootPath, "data", "saves");
    }

    private string Text(string key, params object?[] args) => _messages.Get(key, args);

    // ═══ 文件系统辅助 ════════════════════════════════════

    private string GetSaveDir(Guid userId, Guid saveFileId) =>
        Path.Combine(_baseSaveDir, userId.ToString(), saveFileId.ToString());

    private string GetSavePath(Guid userId, Guid saveFileId) =>
        Path.Combine(GetSaveDir(userId, saveFileId), "save.sav");

    private string GetBackupDir(Guid userId, Guid saveFileId) =>
        Path.Combine(GetSaveDir(userId, saveFileId), "backups");

    private static PKHeX.Core.SaveFile ValidateWrittenSave(byte[] data, string? fileName = null)
    {
        try
        {
            return ParseService.OpenSaveFile(data, fileName);
        }
        catch (BusinessException)
        {
            throw BusinessException.FromKey("save.saveReparseFailed", 400);
        }
    }

    /// <summary>
    /// 读取存档二进制 — 规范路径优先，兼容旧 save_path，并在可行时同步修复 DB。
    /// 规范路径始终由 ContentRootPath/data/saves/{userId}/{saveFileId}/save.sav 派生。
    /// </summary>
    public byte[] ReadSaveBytes(SaveFileEntity entity, Guid userId)
    {
        var canonical = GetSavePath(userId, entity.Id);

        // 1. 规范路径优先
        if (File.Exists(canonical))
        {
            if (!string.Equals(entity.SavePath, canonical, StringComparison.Ordinal))
                RepairSavePath(entity.Id, canonical);
            entity.SavePath = canonical;
            return File.ReadAllBytes(canonical);
        }

        // 2. 旧 entity.SavePath（跨机器迁移兼容 — 文件还未迁移到规范路径）
        if (!string.IsNullOrEmpty(entity.SavePath) && !string.Equals(entity.SavePath, canonical, StringComparison.Ordinal) && File.Exists(entity.SavePath))
        {
            var legacyData = File.ReadAllBytes(entity.SavePath);
            try
            {
                var dir = Path.GetDirectoryName(canonical);
                if (!string.IsNullOrEmpty(dir))
                    Directory.CreateDirectory(dir);
                File.Copy(entity.SavePath, canonical, overwrite: true);
                RepairSavePath(entity.Id, canonical);
                entity.SavePath = canonical;
            }
            catch
            {
                // 迁移失败不影响读取，继续返回旧路径数据。
            }
            return legacyData;
        }

        // 3. DB 回退（旧数据兼容）
        if (entity.RawSaveData is { Length: > 0 })
            return entity.RawSaveData;

        return Array.Empty<byte>();
    }

    /// <summary>
    /// 写入存档到文件系统 — 始终写入规范路径，自动修复 DB 中的过期 save_path。
    /// </summary>
    public async Task WriteSaveBytes(SaveFileEntity entity, Guid userId, byte[] data)
    {
        var canonical = GetSavePath(userId, entity.Id);
        Directory.CreateDirectory(Path.GetDirectoryName(canonical)!);
        await File.WriteAllBytesAsync(canonical, data);

        if (entity.SavePath != canonical)
        {
            await _db.ExecuteAsync(
                "UPDATE save_files SET save_path = @P WHERE id = @Id",
                new { P = canonical, Id = entity.Id });
            entity.SavePath = canonical;
        }

        await _db.ExecuteAsync(
            "UPDATE save_files SET file_size = @S, is_modified = TRUE, updated_at = NOW() WHERE id = @Id",
            new { S = (long)data.Length, Id = entity.Id });
    }

    /// <summary>规范存档路径（纯计算，不查 DB，无副作用）</summary>
    public string GetCanonicalSavePath(Guid userId, Guid saveFileId)
        => GetSavePath(userId, saveFileId);

    /// <summary>
    /// 一次性迁移：将 DB 中所有过期的绝对 save_path 重写为当前规范路径。
    /// 仅在启动时调用一次。
    /// </summary>
    public async Task MigrateSavePaths()
    {
        var rows = await _db.QueryAsync<SaveFileEntity>(
            "SELECT id, user_id, save_path FROM save_files WHERE save_path IS NOT NULL");
        var updated = 0;
        foreach (var row in rows)
        {
            var canonical = GetSavePath(row.UserId, row.Id);
            if (!string.Equals(row.SavePath, canonical, StringComparison.Ordinal))
            {
                await _db.ExecuteAsync(
                    "UPDATE save_files SET save_path = @P WHERE id = @Id",
                    new { P = canonical, Id = row.Id });
                updated++;
            }
        }
        if (updated > 0)
            System.Diagnostics.Debug.WriteLine($"[SaveFileService] Migrated {updated} stale save_path(s) to canonical.");
    }

    private void RepairSavePath(Guid saveFileId, string canonical)
    {
        try
        {
            _db.Execute(
                "UPDATE save_files SET save_path = @P WHERE id = @Id",
                new { P = canonical, Id = saveFileId });
        }
        catch
        {
            // 修复失败不影响读写主流程
        }
    }

    // ═══ 查询 ═══════════════════════════════════════════

    public async Task<List<SaveFileDto>> GetUserSaves(Guid userId)
    {
        var saves = await _db.QueryAsync<SaveFileEntity>(
            "SELECT * FROM save_files WHERE user_id = @UserId ORDER BY updated_at DESC",
            new { UserId = userId });
        return saves.Select(MapToDto).ToList();
    }

    public async Task<SaveFileDetailDto> GetSaveDetail(Guid saveFileId, Guid userId)
    {
        var saveFile = await LoadSaveFileEntity(saveFileId, userId);
        await _db.ExecuteAsync(
            "UPDATE save_files SET last_accessed_at = NOW() WHERE id = @Id",
            new { Id = saveFileId });

        var rawData = ReadSaveBytes(saveFile, userId);

        SaveFileDetailDto parsed;
        try
        {
            parsed = _parseService.ParseSaveFile(rawData, saveFile.Filename);
            // 优先使用 DB 中已归一化的具体版本号（SyncSave 时通过 NormalizeOrKeepExisting 存入），
            // PKHeX 重新解析可能再次返回复合版本（如 DP=62）
            if (saveFile.GameVersion != null)
            {
                parsed.GameVersion = saveFile.GameVersion.Value;
                parsed.GameVersionName = GetVersionNameSafe(saveFile.GameVersion);
            }
        }
        catch (BusinessException)
        {
            parsed = new SaveFileDetailDto
            {
                Filename = saveFile.Filename,
                FileSize = saveFile.FileSize,
                Generation = saveFile.Generation,
                GameVersion = saveFile.GameVersion,
                GameVersionName = GetVersionNameSafe(saveFile.GameVersion),
                TrainerName = saveFile.TrainerName,
                TrainerId = saveFile.TrainerId,
                SecretId = saveFile.SecretId,
                PlayTime = saveFile.PlayTime,
                BoxCount = saveFile.BoxCount,
                PokemonCount = saveFile.PokemonCount,
                Boxes = new(),
                Party = new()
            };
        }

        parsed.SaveFileId = saveFile.Id;
        parsed.IsModified = saveFile.IsModified;
        parsed.CreatedAt = saveFile.CreatedAt;
        parsed.UpdatedAt = saveFile.UpdatedAt;
        return parsed;
    }

    public async Task<SaveFileDetailDto> CreateNewGame(Guid userId, string gameId)
    {
        var gameInfo = gameId switch
        {
            "pkm_sapphire" => (generation: 3, version: 1, nameKey: "save.newGameName.pkm_sapphire"),
            "pkm_ruby" => (generation: 3, version: 2, nameKey: "save.newGameName.pkm_ruby"),
            "pkm_emerald" => (generation: 3, version: 3, nameKey: "save.newGameName.pkm_emerald"),
            "pkm_firered" => (generation: 3, version: 4, nameKey: "save.newGameName.pkm_firered"),
            "pkm_leafgreen" => (generation: 3, version: 5, nameKey: "save.newGameName.pkm_leafgreen"),
            "pkm_diamond" => (generation: 4, version: 10, nameKey: "save.newGameName.pkm_diamond"),
            "pkm_pearl" => (generation: 4, version: 11, nameKey: "save.newGameName.pkm_pearl"),
            "pkm_platinum" => (generation: 4, version: 12, nameKey: "save.newGameName.pkm_platinum"),
            "pkm_heartgold" => (generation: 4, version: 7, nameKey: "save.newGameName.pkm_heartgold"),
            "pkm_soulsilver" => (generation: 4, version: 8, nameKey: "save.newGameName.pkm_soulsilver"),
            "pkm_white" => (generation: 5, version: 20, nameKey: "save.newGameName.pkm_white"),
            "pkm_black" => (generation: 5, version: 21, nameKey: "save.newGameName.pkm_black"),
            "pkm_white2" => (generation: 5, version: 22, nameKey: "save.newGameName.pkm_white2"),
            "pkm_black2" => (generation: 5, version: 23, nameKey: "save.newGameName.pkm_black2"),
            _ => throw BusinessException.FromKey("save.unknownGame", 400, gameId)
        };

        var saveFileId = Guid.NewGuid();
        var gameName = Text(gameInfo.nameKey);
        var filename = $"{gameName} - {DateTime.Now:yyyy-MM-dd HH:mm}";

        // 统一流程：创建空占位记录，由模拟器首次游戏内保存时通过 sync-save 填充存档数据
        // 不再使用 PKHeX 预创建空白存档（NDS Gen4/5 的 SAV4/SAV5 无公开构造函数会导致崩溃）
        var parsed = new SaveFileDetailDto
        {
            Filename = filename,
            FileSize = 0L,
            Generation = gameInfo.generation,
            GameVersion = gameInfo.version,
            GameVersionName = gameName,
            Boxes = new(),
            Party = new()
        };

        await _db.ExecuteAsync(@"
            INSERT INTO save_files (id, user_id, filename, file_size, generation, game_version,
                trainer_name, trainer_id, secret_id, play_time, box_count, pokemon_count,
                is_valid_save, raw_save_data)
            VALUES (@Id, @UserId, @Filename, @FileSize, @Generation, @GameVersion,
                @TrainerName, @TrainerId, @SecretId, @PlayTime, @BoxCount, @PokemonCount,
                @IsValidSave, @RawSaveData)",
            new
            {
                Id = saveFileId, UserId = userId, Filename = filename,
                FileSize = 0L, Generation = gameInfo.generation, GameVersion = gameInfo.version,
                TrainerName = (string?)null, TrainerId = (int?)null, SecretId = (int?)null,
                PlayTime = 0, BoxCount = 0, PokemonCount = 0,
                IsValidSave = true, RawSaveData = Array.Empty<byte>()
            });

        parsed.SaveFileId = saveFileId;
        return parsed;
    }

    // ═══ 上传 / 删除 ══════════════════════════════════════

    public async Task<SaveFileDetailDto> UploadSave(Guid userId, byte[] rawData, string filename)
    {
        var parsed = _parseService.ParseSaveFile(rawData, filename);
        var saveFileId = Guid.NewGuid();

        // 写入文件系统
        var savePath = GetSavePath(userId, saveFileId);
        Directory.CreateDirectory(Path.GetDirectoryName(savePath)!);
        await File.WriteAllBytesAsync(savePath, rawData);

        // 归一化游戏版本号（PKHeX 可能返回复合版本如 DP=62）
        var normalizedVersion = Helpers.GameVersionNormalizer.Normalize(parsed.GameVersion);

        await _db.ExecuteAsync(@"
            INSERT INTO save_files (id, user_id, filename, file_size, generation, game_version,
                trainer_name, trainer_id, secret_id, play_time, box_count, pokemon_count,
                is_valid_save, raw_save_data, save_path)
            VALUES (@Id, @UserId, @Filename, @FileSize, @Generation, @GameVersion,
                @TrainerName, @TrainerId, @SecretId, @PlayTime, @BoxCount, @PokemonCount,
                @IsValidSave, @RawSaveData, @SavePath)",
            new { Id = saveFileId, UserId = userId, parsed.Filename, parsed.FileSize, parsed.Generation,
                GameVersion = normalizedVersion, parsed.TrainerName, parsed.TrainerId, parsed.SecretId,
                parsed.PlayTime, parsed.BoxCount, parsed.PokemonCount,
                IsValidSave = true, RawSaveData = Array.Empty<byte>(), SavePath = savePath });

        parsed.SaveFileId = saveFileId;
        return parsed;
    }

    public async Task DeleteSave(Guid saveFileId, Guid userId)
    {
        var sf = await LoadSaveFileEntity(saveFileId, userId);
        // 清理文件系统
        var canonicalDir = Path.GetDirectoryName(GetSavePath(userId, saveFileId));
        if (canonicalDir != null && Directory.Exists(canonicalDir))
        {
            Directory.Delete(canonicalDir, true);
        }
        if (!string.IsNullOrEmpty(sf.SavePath))
        {
            var legacyDir = Path.GetDirectoryName(sf.SavePath);
            if (!string.IsNullOrEmpty(legacyDir) && legacyDir != canonicalDir && Directory.Exists(legacyDir))
                Directory.Delete(legacyDir, true);
        }
        await _db.ExecuteAsync(
            "DELETE FROM save_files WHERE id = @Id AND user_id = @UserId",
            new { Id = saveFileId, UserId = userId });
    }

    // ═══ 修改操作 ═══════════════════════════════════════

    public async Task MoveSlot(Guid saveFileId, Guid userId,
        int fromBox, int fromSlot, int toBox, int toSlot)
    {
        var (sf, sav) = await LoadSave(saveFileId, userId);
        if (fromBox == toBox)
        {
            var boxData = sav.GetBoxData(fromBox);
            (boxData[fromSlot], boxData[toSlot]) = (boxData[toSlot], boxData[fromSlot]);
            sav.SetBoxData(boxData, fromBox);
        }
        else
        {
            var boxA = sav.GetBoxData(fromBox);
            var boxB = sav.GetBoxData(toBox);
            (boxA[fromSlot], boxB[toSlot]) = (boxB[toSlot], boxA[fromSlot]);
            sav.SetBoxData(boxA, fromBox);
            sav.SetBoxData(boxB, toBox);
        }
        await WriteBackSave(sf, userId, sav);
    }

    /// <summary>
    /// 共享 helper: 将 PKM 写入存档箱子槽位（含 GetCompatiblePKM 兼容转换）
    /// </summary>
    /// <param name="allowOverwrite">true=允许覆盖已占用槽位（拖放等显式选择场景）</param>
    /// <returns>写入后的兼容 PKM 对象（null 表示失败）</returns>
    public PKM? WritePkmToBoxSlot(PKHeX.Core.SaveFile sav, int targetBoxIndex, int targetSlotIndex, PKM pkm, bool allowOverwrite = false)
    {
        var boxData = sav.GetBoxData(targetBoxIndex);
        if (targetSlotIndex < 0 || targetSlotIndex >= boxData.Length)
            throw BusinessException.FromKey("save.slotIndexInvalid", 400);

        if (!allowOverwrite && boxData[targetSlotIndex].Species != 0)
            throw BusinessException.FromKey("save.targetSlotOccupied", 400);

        var compat = sav.GetCompatiblePKM(pkm);
        if (compat == null)
            throw BusinessException.FromKey("save.pkmIncompatible", 400);

        boxData[targetSlotIndex] = compat;
        sav.SetBoxData(boxData, targetBoxIndex);
        return compat;
    }

    public async Task MoveFromBank(Guid saveFileId, Guid userId,
        Guid bankPokemonId, int targetBoxIndex, int targetSlotIndex)
    {
        var (sf, sav) = await LoadSave(saveFileId, userId);
        var bankPkm = await _db.QueryFirstOrDefaultAsync<BankPokemon>(
            "SELECT * FROM bank_pokemon WHERE id = @Id AND user_id = @UserId",
            new { Id = bankPokemonId, UserId = userId })
            ?? throw BusinessException.FromKey("bank.notFound", 404);

        if (string.IsNullOrEmpty(bankPkm.PkmDataBase64))
            throw BusinessException.FromKey("save.bankRecordMissing", 400);

        var pkm = EntityFormat.GetFromBytes(Convert.FromBase64String(bankPkm.PkmDataBase64))
            ?? throw BusinessException.FromKey("parse.rebuildFailed", 400);

        // 共享 helper（allowOverwrite: 拖放是用户显式选择，允许覆盖已占用槽位）
        WritePkmToBoxSlot(sav, targetBoxIndex, targetSlotIndex, pkm, allowOverwrite: true);

        // 先写存档（失败则银行记录不动）
        await WriteBackSave(sf, userId, sav);

        // 写成功后再删银行记录；删除失败宁可留重复不丢数据
        await _db.ExecuteAsync("DELETE FROM bank_pokemon WHERE id = @Id", new { Id = bankPkm.Id });
        _legalityCache.InvalidateBank(userId);
    }

    public async Task SwapBoxes(Guid saveFileId, Guid userId, int boxA, int boxB)
    {
        if (boxA == boxB) return;
        var (sf, sav) = await LoadSave(saveFileId, userId);
        var dataA = sav.GetBoxData(boxA);
        var dataB = sav.GetBoxData(boxB);
        sav.SetBoxData(dataB, boxA);
        sav.SetBoxData(dataA, boxB);
        await WriteBackSave(sf, userId, sav);
    }

    public async Task SortAllBoxes(Guid saveFileId, Guid userId, string? sortBy)
    {
        var (sf, sav) = await LoadSave(saveFileId, userId);
        var sortMethod = GetBoxSortMethod(sortBy);

        for (int boxIndex = 0; boxIndex < sav.BoxCount; boxIndex++)
            sav.SortBoxes(boxIndex, boxIndex, sortMethod);

        await WriteBackSave(sf, userId, sav);
    }

    public async Task SortBox(Guid saveFileId, Guid userId, int boxIndex, string? sortBy)
    {
        var (sf, sav) = await LoadSave(saveFileId, userId);
        if ((uint)boxIndex >= sav.BoxCount)
            throw BusinessException.FromKey("save.boxIndexInvalid", 400);

        sav.SortBoxes(boxIndex, boxIndex, GetBoxSortMethod(sortBy));
        await WriteBackSave(sf, userId, sav);
    }

    public async Task WriteBoxSlot(Guid saveFileId, Guid userId, int boxIndex, int slotIndex, PKM pkm)
    {
        var (sf, sav) = await LoadSave(saveFileId, userId);
        var boxData = sav.GetBoxData(boxIndex);
        if (slotIndex < boxData.Length)
        {
            boxData[slotIndex] = sav.GetCompatiblePKM(pkm);
            sav.SetBoxData(boxData, boxIndex);
            await WriteBackSave(sf, userId, sav);
        }
    }

    public async Task ClearBoxSlot(Guid saveFileId, Guid userId, int boxIndex, int slotIndex)
    {
        var (sf, sav) = await LoadSave(saveFileId, userId);
        var boxData = sav.GetBoxData(boxIndex);
        if (slotIndex < boxData.Length)
        {
            boxData[slotIndex] = sav.BlankPKM;
            sav.SetBoxData(boxData, boxIndex);
            await WriteBackSave(sf, userId, sav);
        }
    }

    public PKM? ReadBoxSlot(Guid saveFileId, Guid userId, int boxIndex, int slotIndex)
    {
        var saveFile = LoadSaveFileEntityAsync(saveFileId, userId).Result;
        var rawData = ReadSaveBytes(saveFile, userId);
        PKHeX.Core.SaveFile sav;
        try
        {
            sav = ParseService.OpenSaveFile(rawData, saveFile.Filename);
        }
        catch (BusinessException)
        {
            return null;
        }
        var boxData = sav.GetBoxData(boxIndex);
        if (slotIndex >= boxData.Length) return null;
        var pkm = boxData[slotIndex];
        return pkm.Species > 0 && pkm.Valid ? pkm : null;
    }

    public PKM? ReadPartySlot(Guid saveFileId, Guid userId, int slotIndex)
    {
        var saveFile = LoadSaveFileEntityAsync(saveFileId, userId).Result;
        var rawData = ReadSaveBytes(saveFile, userId);
        PKHeX.Core.SaveFile sav;
        try
        {
            sav = ParseService.OpenSaveFile(rawData, saveFile.Filename);
        }
        catch (BusinessException)
        {
            return null;
        }
        if (slotIndex < 0 || slotIndex >= 6) return null;
        var pkm = sav.GetPartySlotAtIndex(slotIndex);
        return pkm != null && pkm.Species > 0 && pkm.Valid ? pkm : null;
    }

    public (int boxIndex, int slotIndex)? FindPokemonSlot(Guid saveFileId, Guid userId, Guid pokemonDbId) => null;

    // ═══ 备份管理（文件系统）══════════════════════════════

    public async Task<List<SaveBackupDto>> ListBackups(Guid saveFileId, Guid userId)
    {
        await LoadSaveFileEntity(saveFileId, userId);
        var backups = await _db.QueryAsync<SaveBackupEntity>(
            "SELECT * FROM save_backups WHERE save_file_id = @Id ORDER BY created_at DESC LIMIT 5",
            new { Id = saveFileId });

        return backups.Select(b =>
        {
            var dto = new SaveBackupDto { Id = b.Id, SaveFileId = b.SaveFileId, Label = b.Label, CreatedAt = b.CreatedAt };
            try
            {
                var data = ReadBackupBytes(b);
                if (data.Length > 0)
                {
                    var sav = ParseService.OpenSaveFile(data, b.BackupPath ?? b.Label);
                    dto.TrainerName = sav.OT;
                    dto.PokemonCount = sav.BoxCount > 0
                        ? Enumerable.Range(0, sav.BoxCount).Sum(box =>
                            sav.GetBoxData(box).Count(pkm => pkm.Species > 0 && pkm.Valid))
                            + Enumerable.Range(0, 6).Count(i => { var p = sav.GetPartySlotAtIndex(i); return p != null && p.Species > 0; })
                        : 0;
                    dto.PlayTime = $"{(int)sav.PlayedHours}h {(int)sav.PlayedMinutes}m";
                    dto.GameVersion = GameInfo.GetVersionName(sav.Version);
                    dto.BoxCount = sav.BoxCount;
                }
            }
            catch { /* keep defaults */ }
            return dto;
        }).ToList();
    }

    /// <summary>创建备份（写入前自动调用）— 文件系统 + 保留最近 5 份</summary>
    public async Task CreateBackup(Guid saveFileId, Guid userId, string? label = null)
    {
        var sf = await LoadSaveFileEntity(saveFileId, userId);
        var rawData = ReadSaveBytes(sf, userId);
        if (rawData.Length == 0) return; // 空存档不备份

        var backupId = Guid.NewGuid();
        var backupDir = GetBackupDir(userId, saveFileId);
        Directory.CreateDirectory(backupDir);
        var backupPath = Path.Combine(backupDir, $"{DateTime.Now:yyyyMMdd-HHmmss}_{backupId.ToString()[..8]}.sav");

        await File.WriteAllBytesAsync(backupPath, rawData);

        await _db.ExecuteAsync(
            "INSERT INTO save_backups (id, save_file_id, label, backup_path, raw_save_data) VALUES (@Id, @SfId, @Label, @Path, @Data)",
            new { Id = backupId, SfId = saveFileId, Label = label ?? Text("save.backupLabel.default", DateTime.Now), Path = backupPath, Data = Array.Empty<byte>() });

        // 保留最近 5 份
        var oldBackups = await _db.QueryAsync<SaveBackupEntity>(
            "SELECT * FROM save_backups WHERE save_file_id = @Id ORDER BY created_at DESC OFFSET 5",
            new { Id = saveFileId });
        foreach (var old in oldBackups)
        {
            if (!string.IsNullOrEmpty(old.BackupPath) && File.Exists(old.BackupPath))
                File.Delete(old.BackupPath);
            await _db.ExecuteAsync("DELETE FROM save_backups WHERE id = @Id", new { old.Id });
        }
    }

    public async Task RestoreBackup(Guid saveFileId, Guid userId, Guid backupId)
    {
        var sf = await LoadSaveFileEntity(saveFileId, userId);
        var backup = await _db.QueryFirstOrDefaultAsync<SaveBackupEntity>(
            "SELECT * FROM save_backups WHERE id = @Id AND save_file_id = @SfId",
            new { Id = backupId, SfId = saveFileId })
            ?? throw BusinessException.FromKey("save.backupNotFound", 404);

        var data = ReadBackupBytes(backup);
        if (data.Length == 0)
            throw BusinessException.FromKey("save.backupUnavailable", 400);

        // 恢复前先备份当前
        await CreateBackup(saveFileId, userId, Text("save.backupLabel.beforeRestore"));
        await WriteSaveBytes(sf, userId, data);
        _legalityCache.InvalidateSave(saveFileId);
    }

    // ═══ 下载 / 扫描 ════════════════════════════════════

    public async Task<(byte[] data, string filename)> GetDownloadData(Guid saveFileId, Guid userId)
    {
        var saveFile = await LoadSaveFileEntity(saveFileId, userId);
        return (ReadSaveBytes(saveFile, userId), saveFile.Filename);
    }

    public async Task<BatchLegalityReportDto> BatchLegalityScan(
        Guid saveFileId, Guid userId, PokemonEditService pokemonEditService)
    {
        var saveFile = await LoadSaveFileEntity(saveFileId, userId);
        var rawData = ReadSaveBytes(saveFile, userId);
        var hash = ComputeContentHash(rawData);

        // 查缓存
        var cached = _legalityCache.GetSaveReport(saveFileId, hash);
        if (cached != null) return cached;

        var sav = ParseService.OpenSaveFile(rawData, saveFile.Filename);
        var report = pokemonEditService.BatchScan(sav);

        _legalityCache.SetSaveReport(saveFileId, report, hash);
        return report;
    }

    private static string ComputeContentHash(byte[] data)
    {
        using var sha = System.Security.Cryptography.SHA256.Create();
        return Convert.ToBase64String(sha.ComputeHash(data));
    }

    // ═══ 背包编辑（Bag Editor）════════════════════════════

    /// <summary>
    /// 获取存档背包 — 返回 capability 驱动的多 Pouch 道具列表
    /// </summary>
    public async Task<BagDto> GetBag(Guid saveFileId, Guid userId)
    {
        var (_, sav) = await LoadSave(saveFileId, userId);
        // PKHeX v24.3.10: Inventory 返回 IReadOnlyList&lt;InventoryPouch&gt;，Items 直接引用原始数据
        var inventory = sav.Inventory;

        // — capability 检测：通过第一个非空 item 的实际类型判断 —
        var capability = new BagCapability
        {
            MaxItemID = sav.MaxItemID,
        };
        // capability 检测：取第一个 pouch 的第一个 item（即使 index=0 也暴露正确接口）。
        // 不用非空 item 过滤，因为空存档/空背包会误判为全部 false。
        var sampleItem = inventory.Pouches
            .SelectMany(p => p.Items)
            .FirstOrDefault();
        if (sampleItem != null)
        {
            capability.HasFavorite = sampleItem is IItemFavorite;
            capability.HasNewFlag = sampleItem is IItemNewFlag;
            capability.HasFreeSpace = sampleItem is IItemFreeSpace;
        }

        // — 映射 Pouch 列表 —
        var pouches = new List<PouchDto>();
        foreach (var pouch in inventory.Pouches)
        {
            var pouchDto = new PouchDto
            {
                Type = pouch.Type.ToString(),
                MaxCount = pouch.MaxCount,
                Items = pouch.Items.Select(item =>
                {
                    var dto = new BagItemDto
                    {
                        Index = item.Index,
                        Count = item.Count,
                    };
                    if (capability.HasFavorite && item is IItemFavorite fav)
                        dto.IsFavorite = fav.IsFavorite;
                    if (capability.HasNewFlag && item is IItemNewFlag nf)
                        dto.IsNew = nf.IsNew;
                    if (capability.HasFreeSpace && item is IItemFreeSpace fs)
                        dto.IsFreeSpace = fs.IsFreeSpace;
                    return dto;
                }).ToList(),
            };
            pouches.Add(pouchDto);
        }

        return new BagDto { Capability = capability, Pouches = pouches };
    }

    /// <summary>
    /// 保存背包变更 — 将 DTO 写回 PKHeX Inventory 并持久化存档。
    /// InventoryPouch.Items 直接引用原始存档数据，修改即修改存档。
    /// </summary>
    public async Task SaveBag(Guid saveFileId, Guid userId, BagDto dto)
    {
        var (sf, sav) = await LoadSave(saveFileId, userId);
        var inventory = sav.Inventory;
        var maxItemID = sav.MaxItemID;

        foreach (var pouchDto in dto.Pouches)
        {
            if (!Enum.TryParse<InventoryType>(pouchDto.Type, out var invType))
                continue;

            var pouch = inventory.Pouches.FirstOrDefault(p => p.Type == invType);
            if (pouch == null)
                continue; // 该存档不支持此 Pouch 类型，跳过

            var items = pouch.Items;
            for (int i = 0; i < Math.Min(pouchDto.Items.Count, items.Length); i++)
            {
                var src = pouchDto.Items[i];
                var dest = items[i];

                // 校验道具 ID：0 表示空格，否则必须在有效范围内
                var idx = src.Index;
                if (idx != 0 && (idx < 0 || idx > maxItemID))
                    idx = 0; // 非法道具 ID → 清空槽位
                dest.Index = idx;

                // 数量：只保证非负，不做袋子级上限钳制。
                // PKHeX 按道具限制（如 Z-Ring 在 KeyItems 袋限 2、TM 和 TR 规则不同），
                // 袋子 MaxCount 不能代表所有道具的上限。
                dest.Count = Math.Max(0, src.Count);

                if (src.IsFavorite.HasValue && dest is IItemFavorite fav)
                    fav.IsFavorite = src.IsFavorite.Value;
                if (src.IsNew.HasValue && dest is IItemNewFlag nf)
                    nf.IsNew = src.IsNew.Value;
                if (src.IsFreeSpace.HasValue && dest is IItemFreeSpace fs)
                    fs.IsFreeSpace = src.IsFreeSpace.Value;
            }
        }

        // 关键：把袋子内容序列化回存档原始数据。
        // InventoryPouch.Items 只是在 GetPouch 时从原始字节读出的快照；
        // 修改 Items 只改了内存对象，必须通过 SetPouch → 每个 pouch 写回 sav.Data 对应偏移。
        inventory.CopyTo(sav);

        await WriteBackSave(sf, userId, sav);
    }

    // ═══ 训练家信息（Trainer Info）════════════════════════

    /// <summary>
    /// 获取训练家完整信息 — capability 驱动
    /// </summary>
    public async Task<TrainerInfoDto> GetTrainerInfo(Guid saveFileId, Guid userId)
    {
        var (_, sav) = await LoadSave(saveFileId, userId);
        return SaveFileEngine.GetTrainerInfo(sav, _messages); // [P0] 引擎核心已提取至 SaveFileEngine
    }

    /// <summary>
    /// 保存训练家信息
    /// </summary>
    public async Task SaveTrainerInfo(Guid saveFileId, Guid userId, TrainerInfoDto dto)
    {
        var (sf, sav) = await LoadSave(saveFileId, userId);
        SaveFileEngine.SaveTrainerInfo(sav, dto); // [P0] 引擎核心已提取至 SaveFileEngine
        await WriteBackSave(sf, userId, sav);
    }

    // ═══ 图鉴编辑（Pokédex Editor）═════════════════════

    /// <summary>后端集中判定图鉴可见范围与支持状态 — 唯一数据源，前端不自行映射</summary>


    /// <summary>
    /// 获取存档图鉴 — 返回 capability 和 seen/caught 条目列表
    /// </summary>
    public async Task<PokedexDto> GetPokedex(Guid saveFileId, Guid userId)
    {
        var (_, sav) = await LoadSave(saveFileId, userId);
        return SaveFileEngine.GetPokedex(sav, _messages); // [P0] 引擎核心已提取至 SaveFileEngine
    }

    /// <summary>
    /// 保存图鉴变更 — 带去重、物种范围校验、caught⇒seen 归一化
    /// </summary>
    public async Task SavePokedex(Guid saveFileId, Guid userId, PokedexDto dto)
    {
        var (sf, sav) = await LoadSave(saveFileId, userId);
        SaveFileEngine.SavePokedex(sav, dto); // [P0] 引擎核心已提取至 SaveFileEngine
        await WriteBackSave(sf, userId, sav);
    }

    /// <summary>
    /// 图鉴批量操作 — seenAll / caughtAll / clearAll
    /// </summary>


    public async Task<PokedexDto> BatchPokedex(Guid saveFileId, Guid userId, string action)
    {
        var (sf, sav) = await LoadSave(saveFileId, userId);
        var result = SaveFileEngine.BatchPokedex(sav, action, _messages); // [P0] 引擎核心已提取至 SaveFileEngine
        await WriteBackSave(sf, userId, sav);
        return result;
    }





    private static readonly LanguageID[] Gen4DexLanguages =
    [
        LanguageID.Japanese,
        LanguageID.English,
        LanguageID.French,
        LanguageID.Italian,
        LanguageID.German,
        LanguageID.Spanish,
    ];







    // ═══ 世代专属工具（Gen Tools）════════════════════════

    /// <summary>
    /// O-Power 元数据 — 将 DTO key ↔ 中文名 ↔ 分类 ↔ PKHeX 枚举绑定在一起。
    /// 读写均由此表驱动，不手写 if/switch。
    /// </summary>
    public async Task<GenToolsDto> GetGenTools(Guid saveFileId, Guid userId)
    {
        var (_, sav) = await LoadSave(saveFileId, userId);
        return SaveFileEngine.GetGenTools(sav, _messages); // [P0] 引擎核心已提取至 SaveFileEngine
    }    public async Task SaveGenTools(Guid saveFileId, Guid userId, GenToolsDto dto)
    {
        var (sf, sav) = await LoadSave(saveFileId, userId);
        SaveFileEngine.SaveGenTools(sav, dto, _messages); // [P0] 引擎核心已提取至 SaveFileEngine
        await WriteBackSave(sf, userId, sav);
    }

    // ── Trainer 辅助（GetBadgeInfo/BadgeNames/GetLanguageName 已移至 SaveFileEngine，P0 复用）──

    /// <summary>根据游戏版本返回 (徽章总数, 按 bit 顺序的徽章名称列表)</summary>




    // ═══ 内部辅助 ═════════════════════════════════════════

    private async Task<SaveFileEntity> LoadSaveFileEntity(Guid saveFileId, Guid userId) =>
        await _db.QueryFirstOrDefaultAsync<SaveFileEntity>(
            "SELECT * FROM save_files WHERE id = @Id AND user_id = @UserId",
            new { Id = saveFileId, UserId = userId })
            ?? throw BusinessException.FromKey("save.notFound", 404);

    private Task<SaveFileEntity> LoadSaveFileEntityAsync(Guid saveFileId, Guid userId) =>
        LoadSaveFileEntity(saveFileId, userId);

    internal async Task<(SaveFileEntity, PKHeX.Core.SaveFile)> LoadSave(Guid saveFileId, Guid userId)
    {
        var sf = await LoadSaveFileEntity(saveFileId, userId);
        var rawData = ReadSaveBytes(sf, userId);
        var sav = ParseService.OpenSaveFile(rawData, sf.Filename);
        return (sf, sav);
    }

    /// <summary>写入存档：先自动备份，再写入文件系统</summary>
    internal async Task WriteBackSave(SaveFileEntity sf, Guid userId, PKHeX.Core.SaveFile sav)
    {
        // 写入前自动备份
        await CreateBackup(sf.Id, userId, Text("save.backupLabel.beforeEdit"));
        var originalData = ReadSaveBytes(sf, userId);
        var data = ParseService.FinalizeSaveBytes(sav, originalData);
        ValidateWrittenSave(data, sf.Filename);
        await WriteSaveBytes(sf, userId, data);
        _legalityCache.InvalidateSave(sf.Id);
    }

    private byte[] ReadBackupBytes(SaveBackupEntity backup)
    {
        if (!string.IsNullOrEmpty(backup.BackupPath) && File.Exists(backup.BackupPath))
            return File.ReadAllBytes(backup.BackupPath);
        if (backup.RawSaveData is { Length: > 0 })
            return backup.RawSaveData;
        return Array.Empty<byte>();
    }

    private Func<IEnumerable<PKM>, int, IEnumerable<PKM>> GetBoxSortMethod(string? sortBy)
    {
        var normalized = sortBy?.Trim().ToLowerInvariant();
        return normalized switch
        {
            "species" => (list, _) => list.OrderBySpecies(),
            "level" => (list, _) => list.OrderByDescendingLevel(),
            "shiny" => (list, _) => list.OrderByCustom(pk => pk.IsShiny ? 0 : 1, pk => pk.Species),
            "name" => (list, _) => OrderByName(list),
            _ => throw BusinessException.FromKey("save.sortModeUnsupported", 400),
        };
    }

    private IEnumerable<PKM> OrderByName(IEnumerable<PKM> list)
    {
        var speciesNames = _pkhexStrings.GetStrings().Species;
        var max = speciesNames.Count - 1;
        var comparer = StringComparer.Create(CultureInfo.GetCultureInfo("zh-CN"), true);

        string GetSortName(PKM pk)
        {
            if (pk.IsNicknamed && !string.IsNullOrWhiteSpace(pk.Nickname))
                return pk.Nickname;
            if (pk.Species > 0 && pk.Species <= max)
                return speciesNames[pk.Species];
            return pk.Nickname ?? string.Empty;
        }

        return list
            .OrderBy(pk => pk.Species == 0)
            .ThenBy(pk => pk.IsEgg)
            .ThenBy(GetSortName, comparer)
            .ThenBy(pk => pk.Species)
            .ThenBy(pk => pk.Form)
            .ThenBy(pk => pk.Gender)
            .ThenBy(pk => pk.IsNicknamed);
    }

    // ═══ 映射 ═════════════════════════════════════════════

    private static SaveFileDto MapToDto(SaveFileEntity entity) => new()
    {
        SaveFileId = entity.Id, Filename = entity.Filename, FileSize = entity.FileSize,
        Generation = entity.Generation, GameVersion = entity.GameVersion,
        GameVersionName = GetVersionNameSafe(entity.GameVersion),
        TrainerName = entity.TrainerName, TrainerId = entity.TrainerId, SecretId = entity.SecretId,
        PlayTime = entity.PlayTime, BoxCount = entity.BoxCount, PokemonCount = entity.PokemonCount,
        IsModified = entity.IsModified, CreatedAt = entity.CreatedAt, UpdatedAt = entity.UpdatedAt
    };

    private static string? GetVersionNameSafe(int? version)
    {
        if (version == null) return null;
        try { return GameInfo.GetVersionName((GameVersion)version.Value); }
        catch { return $"Version {version}"; }
    }

    // ═══ 高级搜索 ═══════════════════════════════════════════

    internal async Task<PokemonSearchResultDto> SearchSave(Guid saveFileId, Guid userId,
        PokemonSearchRequest request)
    {
        var (sf, sav) = await LoadSave(saveFileId, userId);
        var strings = _pkhexStrings.GetStrings();

        var allMatches = new List<PokemonSearchItemDto>();

        // Party slots
        for (int i = 0; i < 6; i++)
        {
            var pkm = sav.GetPartySlotAtIndex(i);
            if (pkm == null || pkm.Species == 0) continue;
            if (MatchesFilter(pkm, request, strings))
            {
                allMatches.Add(MapSearchItem(pkm, strings, isParty: true, slotIndex: i));
            }
        }

        // Box slots
        for (int box = 0; box < sav.BoxCount; box++)
        {
            var boxData = sav.GetBoxData(box);
            for (int slot = 0; slot < boxData.Length; slot++)
            {
                var pkm = boxData[slot];
                if (pkm.Species == 0) continue;
                if (MatchesFilter(pkm, request, strings))
                {
                    allMatches.Add(MapSearchItem(pkm, strings, isParty: false, boxIndex: box, slotIndex: slot));
                }
            }
        }

        var total = allMatches.Count;
        var paged = allMatches
            .Skip((request.Page - 1) * request.PageSize)
            .Take(request.PageSize)
            .ToList();

        return new PokemonSearchResultDto
        {
            Total = total,
            Page = request.Page,
            PageSize = request.PageSize,
            Items = paged,
        };
    }

    /// <summary>内存过滤器 — 直接访问 PKM 属性，无反射，无 LegalityAnalysis。</summary>
    internal static bool MatchesFilter(PKM pk, PokemonSearchRequest f, GameStrings strings)
    {
        // Tier 1: 快速整型比较
        if (f.SpeciesId.HasValue && pk.Species != f.SpeciesId.Value) return false;
        if (f.MinLevel.HasValue && pk.CurrentLevel < f.MinLevel.Value) return false;
        if (f.MaxLevel.HasValue && pk.CurrentLevel > f.MaxLevel.Value) return false;
        if (f.IsShiny.HasValue && pk.IsShiny != f.IsShiny.Value) return false;
        if (f.IsEgg.HasValue && pk.IsEgg != f.IsEgg.Value) return false;
        if (f.Gender.HasValue && (int)pk.Gender != f.Gender.Value) return false;
        if (f.Nature.HasValue && (int)pk.Nature != f.Nature.Value) return false;
        if (f.Ability.HasValue && pk.Ability != f.Ability.Value) return false;
        if (f.HeldItem.HasValue && pk.HeldItem != f.HeldItem.Value) return false;
        if (f.Ball.HasValue && pk.Ball != f.Ball.Value) return false;
        if (f.OriginGame.HasValue && (int)pk.Version != f.OriginGame.Value) return false;
        if (f.Language.HasValue && pk.Language != f.Language.Value) return false;

        // Tier 2: IV 范围
        if (f.MinIV_HP.HasValue && pk.IV_HP < f.MinIV_HP.Value) return false;
        if (f.MaxIV_HP.HasValue && pk.IV_HP > f.MaxIV_HP.Value) return false;
        if (f.MinIV_ATK.HasValue && pk.IV_ATK < f.MinIV_ATK.Value) return false;
        if (f.MaxIV_ATK.HasValue && pk.IV_ATK > f.MaxIV_ATK.Value) return false;
        if (f.MinIV_DEF.HasValue && pk.IV_DEF < f.MinIV_DEF.Value) return false;
        if (f.MaxIV_DEF.HasValue && pk.IV_DEF > f.MaxIV_DEF.Value) return false;
        if (f.MinIV_SPA.HasValue && pk.IV_SPA < f.MinIV_SPA.Value) return false;
        if (f.MaxIV_SPA.HasValue && pk.IV_SPA > f.MaxIV_SPA.Value) return false;
        if (f.MinIV_SPD.HasValue && pk.IV_SPD < f.MinIV_SPD.Value) return false;
        if (f.MaxIV_SPD.HasValue && pk.IV_SPD > f.MaxIV_SPD.Value) return false;
        if (f.MinIV_SPE.HasValue && pk.IV_SPE < f.MinIV_SPE.Value) return false;
        if (f.MaxIV_SPE.HasValue && pk.IV_SPE > f.MaxIV_SPE.Value) return false;
        if (f.MinIVTotal.HasValue || f.MaxIVTotal.HasValue)
        {
            int ivTotal = pk.IV_HP + pk.IV_ATK + pk.IV_DEF + pk.IV_SPA + pk.IV_SPD + pk.IV_SPE;
            if (f.MinIVTotal.HasValue && ivTotal < f.MinIVTotal.Value) return false;
            if (f.MaxIVTotal.HasValue && ivTotal > f.MaxIVTotal.Value) return false;
        }

        // Tier 3: EV 范围
        if (f.MinEV_HP.HasValue && pk.EV_HP < f.MinEV_HP.Value) return false;
        if (f.MaxEV_HP.HasValue && pk.EV_HP > f.MaxEV_HP.Value) return false;
        if (f.MinEV_ATK.HasValue && pk.EV_ATK < f.MinEV_ATK.Value) return false;
        if (f.MaxEV_ATK.HasValue && pk.EV_ATK > f.MaxEV_ATK.Value) return false;
        if (f.MinEV_DEF.HasValue && pk.EV_DEF < f.MinEV_DEF.Value) return false;
        if (f.MaxEV_DEF.HasValue && pk.EV_DEF > f.MaxEV_DEF.Value) return false;
        if (f.MinEV_SPA.HasValue && pk.EV_SPA < f.MinEV_SPA.Value) return false;
        if (f.MaxEV_SPA.HasValue && pk.EV_SPA > f.MaxEV_SPA.Value) return false;
        if (f.MinEV_SPD.HasValue && pk.EV_SPD < f.MinEV_SPD.Value) return false;
        if (f.MaxEV_SPD.HasValue && pk.EV_SPD > f.MaxEV_SPD.Value) return false;
        if (f.MinEV_SPE.HasValue && pk.EV_SPE < f.MinEV_SPE.Value) return false;
        if (f.MaxEV_SPE.HasValue && pk.EV_SPE > f.MaxEV_SPE.Value) return false;
        if (f.MinEVTotal.HasValue || f.MaxEVTotal.HasValue)
        {
            int evTotal = pk.EV_HP + pk.EV_ATK + pk.EV_DEF + pk.EV_SPA + pk.EV_SPD + pk.EV_SPE;
            if (f.MinEVTotal.HasValue && evTotal < f.MinEVTotal.Value) return false;
            if (f.MaxEVTotal.HasValue && evTotal > f.MaxEVTotal.Value) return false;
        }

        // Tier 4: 招式
        if (f.RequiredMoves is { Count: > 0 })
        {
            foreach (var m in f.RequiredMoves)
                if (!pk.HasMove((ushort)m)) return false;
        }
        if (f.AnyMoves is { Count: > 0 })
        {
            if (!f.AnyMoves.Any(m => pk.HasMove((ushort)m))) return false;
        }

        // Tier 5: 训练家
        if (!string.IsNullOrEmpty(f.OT_Name))
        {
            if (!pk.OriginalTrainerName.Contains(f.OT_Name, StringComparison.OrdinalIgnoreCase))
                return false;
        }
        if (f.TID.HasValue && pk.TID16 != f.TID.Value) return false;

        // Tier 6: 文本搜索（物种名/昵称）
        if (!string.IsNullOrEmpty(f.SearchText))
        {
            var speciesName = pk.Species >= 0 && pk.Species < strings.Species.Count
                ? strings.Species[pk.Species] : null;
            var nickMatch = pk.Nickname.Contains(f.SearchText, StringComparison.OrdinalIgnoreCase);
            var speciesMatch = speciesName != null
                && speciesName.Contains(f.SearchText, StringComparison.OrdinalIgnoreCase);
            if (!nickMatch && !speciesMatch)
                return false;
        }

        return true;
    }

    private PokemonSearchItemDto MapSearchItem(PKM pk, GameStrings strings,
        bool isParty, int slotIndex, int? boxIndex = null)
    {
        return new PokemonSearchItemDto
        {
            SpeciesId = pk.Species,
            SpeciesName = GetSafeString(strings.Species, pk.Species, $"#{pk.Species}"),
            Nickname = pk.Nickname,
            Level = pk.CurrentLevel,
            Nature = (int)pk.Nature,
            NatureName = GetSafeString(strings.Natures, (int)pk.Nature, $"Nature {(int)pk.Nature}"),
            Ability = pk.Ability,
            AbilityName = GetSafeString(strings.Ability, pk.Ability, $"Ability {pk.Ability}"),
            HeldItem = pk.HeldItem > 0 ? pk.HeldItem : null,
            HeldItemName = pk.HeldItem > 0 ? GetSafeString(strings.Item, pk.HeldItem, "") : null,
            IsShiny = pk.IsShiny,
            IsEgg = pk.IsEgg,
            PkmDataBase64 = ParseService.GetPkmBase64(pk),
            BoxIndex = boxIndex,
            SlotIndex = slotIndex,
            IsParty = isParty,
            LocationLabel = isParty
                ? Text("save.search.location.party", slotIndex + 1)
                : Text("save.search.location.box", boxIndex!.Value + 1, slotIndex + 1),
        };
    }

    private static string GetSafeString(IReadOnlyList<string> list, int index, string fallback)
    {
        if (index >= 0 && index < list.Count)
        {
            var s = list[index];
            if (!string.IsNullOrEmpty(s)) return s;
        }
        return fallback;
    }
}
