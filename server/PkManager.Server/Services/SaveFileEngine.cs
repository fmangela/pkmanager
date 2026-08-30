using System.Globalization;
using PKHeX.Core;
using PkManager.Server.Helpers;
using PkManager.Server.Localization; // IBackendMessageLocalizer（训练家区块依赖）
using PkManager.Server.Models.Response; // BagDto/PouchDto/BagItemDto/BagCapability

namespace PkManager.Server.Services;

/// <summary>
/// 存档引擎核心（纯 PKHeX 运算，无 DB/文件系统依赖）。
/// 从 SaveFileService 提取（docs/SIDECAR-EXTRACTION.md §1.1），供 sidecar 零 Npgsql 复用。
/// PkManager.Server 的实例方法委托至此（行为不变）；sidecar 直接调用静态方法。
/// </summary>
public static class SaveFileEngine
{
    /// <summary>写入 PKM 到 box 槽位（拖放允许覆盖）</summary>
    public static PKM? WritePkmToBoxSlot(SaveFile sav, int targetBoxIndex, int targetSlotIndex, PKM pkm, bool allowOverwrite = false)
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

    /// <summary>交换两个箱子</summary>
    public static void SwapBoxes(SaveFile sav, int boxA, int boxB)
    {
        if (boxA == boxB) return;
        var dataA = sav.GetBoxData(boxA);
        var dataB = sav.GetBoxData(boxB);
        sav.SetBoxData(dataB, boxA);
        sav.SetBoxData(dataA, boxB);
    }

    /// <summary>按条件排序全部箱子</summary>
    public static void SortAllBoxes(SaveFile sav, string? sortBy, IPkhexStringProvider pkhexStrings)
    {
        var sortMethod = GetBoxSortMethod(sortBy, pkhexStrings);
        for (int boxIndex = 0; boxIndex < sav.BoxCount; boxIndex++)
            sav.SortBoxes(boxIndex, boxIndex, sortMethod);
    }

    /// <summary>按条件排序单个箱子</summary>
    public static void SortBox(SaveFile sav, int boxIndex, string? sortBy, IPkhexStringProvider pkhexStrings)
    {
        if ((uint)boxIndex >= sav.BoxCount)
            throw BusinessException.FromKey("save.boxIndexInvalid", 400);
        sav.SortBoxes(boxIndex, boxIndex, GetBoxSortMethod(sortBy, pkhexStrings));
    }

    /// <summary>写入槽位（允许覆盖语义与旧实现一致）</summary>
    public static void WriteBoxSlot(SaveFile sav, int boxIndex, int slotIndex, PKM pkm)
    {
        var boxData = sav.GetBoxData(boxIndex);
        if (slotIndex < boxData.Length)
        {
            boxData[slotIndex] = sav.GetCompatiblePKM(pkm);
            sav.SetBoxData(boxData, boxIndex);
        }
    }

    /// <summary>清空槽位</summary>
    public static void ClearBoxSlot(SaveFile sav, int boxIndex, int slotIndex)
    {
        var boxData = sav.GetBoxData(boxIndex);
        if (slotIndex < boxData.Length)
        {
            boxData[slotIndex] = sav.BlankPKM;
            sav.SetBoxData(boxData, boxIndex);
        }
    }

    private static Func<IEnumerable<PKM>, int, IEnumerable<PKM>> GetBoxSortMethod(string? sortBy, IPkhexStringProvider pkhexStrings)
    {
        var normalized = sortBy?.Trim().ToLowerInvariant();
        return normalized switch
        {
            "species" => (list, _) => list.OrderBySpecies(),
            "level" => (list, _) => list.OrderByDescendingLevel(),
            "shiny" => (list, _) => list.OrderByCustom(pk => pk.IsShiny ? 0 : 1, pk => pk.Species),
            "name" => (list, _) => OrderByName(list, pkhexStrings),
            _ => throw BusinessException.FromKey("save.sortModeUnsupported", 400),
        };
    }

    private static IEnumerable<PKM> OrderByName(IEnumerable<PKM> list, IPkhexStringProvider pkhexStrings)
    {
        var speciesNames = pkhexStrings.GetStrings().Species;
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

    // ═══ 背包（Bag）═══ [P0] 提取自 SaveFileService.GetBag/SaveBag，引擎核心只依赖 sav

    /// <summary>读取背包 DTO（capability 检测：取第一个 pouch 的第一个 item，空背包不误判）</summary>
    public static BagDto GetBag(SaveFile sav)
    {
        var inventory = sav.Inventory;
        var capability = new BagCapability { MaxItemID = sav.MaxItemID };
        var sampleItem = inventory.Pouches.SelectMany(p => p.Items).FirstOrDefault();
        if (sampleItem != null)
        {
            capability.HasFavorite = sampleItem is IItemFavorite;
            capability.HasNewFlag = sampleItem is IItemNewFlag;
            capability.HasFreeSpace = sampleItem is IItemFreeSpace;
        }

        var pouches = new List<PouchDto>();
        foreach (var pouch in inventory.Pouches)
        {
            var pouchDto = new PouchDto
            {
                Type = pouch.Type.ToString(),
                MaxCount = pouch.MaxCount,
                Items = pouch.Items.Select(item =>
                {
                    var dto = new BagItemDto { Index = item.Index, Count = item.Count };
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

    /// <summary>应用背包变更 DTO → sav.Inventory（ID 越界清空、数量非负钳制，逻辑与旧实现一致）</summary>
    public static void SaveBag(SaveFile sav, BagDto dto)
    {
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

                var idx = src.Index;
                if (idx != 0 && (idx < 0 || idx > maxItemID))
                    idx = 0; // 非法道具 ID → 清空槽位
                dest.Index = idx;

                dest.Count = Math.Max(0, src.Count);

                if (src.IsFavorite.HasValue && dest is IItemFavorite fav)
                    fav.IsFavorite = src.IsFavorite.Value;
                if (src.IsNew.HasValue && dest is IItemNewFlag nf)
                    nf.IsNew = src.IsNew.Value;
                if (src.IsFreeSpace.HasValue && dest is IItemFreeSpace fs)
                    fs.IsFreeSpace = src.IsFreeSpace.Value;
            }
        }

        // 关键：把袋子内容序列化回存档原始数据（修改 Items 只改了内存快照，必须 CopyTo）
        inventory.CopyTo(sav);
    }
    /// <summary>读取训练家完整信息（capability 驱动）— [P0] 提取自 SaveFileService</summary>
    public static TrainerInfoDto GetTrainerInfo(SaveFile sav, IBackendMessageLocalizer messages)
    {

        // — capability 检测 — 使用强类型适配器替代反射
        var cap = new TrainerCapability
        {
            HasCoins = PkhexSaveAdapters.GetCoin(sav) != null,
            HasBP = PkhexSaveAdapters.GetBP(sav) != null,
            HasLeaguePoints = PkhexSaveAdapters.GetLeaguePoints(sav) != null,
            HasBadges = PkhexSaveAdapters.GetBadges(sav) != null,
            HasGameSync = sav is IGameSync,
            HasTrainerCard = sav is SAV8SWSH,
            HasCardNumber = sav is SAV8SWSH,
            MaxStringLengthTrainer = sav.MaxStringLengthTrainer,
            MaxMoney = sav.MaxMoney,
            TrainerIDFormat = (int)sav.TrainerIDDisplayFormat,
        };

        if (cap.HasBadges)
        {
            var (count, names) = GetBadgeInfo(sav, messages);
            cap.BadgeCount = count;
            cap.BadgeNames = names;
        }

        if (cap.HasCoins)
            cap.MaxCoins = sav.MaxCoins;

        var dto = new TrainerInfoDto
        {
            Capability = cap,
            OT = sav.OT,
            TID16 = sav.TID16,
            SID16 = sav.SID16,
            DisplayTID = sav.DisplayTID,
            DisplaySID = sav.DisplaySID,
            Gender = sav.Gender,
            Language = sav.Language,
            LanguageName = GetLanguageName(sav.Language, messages),
            PlayedHours = sav.PlayedHours,
            PlayedMinutes = sav.PlayedMinutes,
            PlayedSeconds = sav.PlayedSeconds,
            Generation = sav.Generation,
            GameVersionName = GameInfo.GetVersionName(sav.Version),
        };

        dto.Money = sav.Money;
        dto.Coins = PkhexSaveAdapters.GetCoin(sav);
        dto.BP = PkhexSaveAdapters.GetBP(sav);
        dto.LeaguePoints = (int?)PkhexSaveAdapters.GetLeaguePoints(sav);
        dto.Badges = PkhexSaveAdapters.GetBadges(sav);
        dto.CardNumber = PkhexSaveAdapters.GetCardNumber(sav);
        dto.GameSyncID = PkhexSaveAdapters.GetGameSyncID(sav);

        return dto;
    }
    /// <summary>保存训练家信息（带钳制校验）— [P0] 提取自 SaveFileService</summary>
    public static void SaveTrainerInfo(SaveFile sav, TrainerInfoDto dto)
    {

        // 基本字段 — 带钳制校验
        sav.OT = dto.OT ?? "";
        sav.TID16 = Math.Clamp(dto.TID16, (ushort)0, (ushort)65535);
        sav.SID16 = Math.Clamp(dto.SID16, (ushort)0, (ushort)65535);
        sav.Gender = dto.Gender <= 1 ? dto.Gender : (byte)0;
        sav.Language = dto.Language is >= 1 and <= 10 ? dto.Language : 2;
        sav.PlayedHours = Math.Clamp(dto.PlayedHours, 0, 999);
        sav.PlayedMinutes = Math.Clamp(dto.PlayedMinutes, 0, 59);
        sav.PlayedSeconds = Math.Clamp(dto.PlayedSeconds, 0, 59);

        if (dto.Money.HasValue)
            sav.Money = Math.Clamp(dto.Money.Value, 0u, (uint)sav.MaxMoney);

        // — 货币 — 使用强类型适配器
        var cap = dto.Capability;
        if (cap.HasCoins && dto.Coins.HasValue)
            PkhexSaveAdapters.SetCoin(sav, Math.Clamp(dto.Coins.Value, 0, sav.MaxCoins));
        if (cap.HasBP && dto.BP.HasValue)
            PkhexSaveAdapters.SetBP(sav, Math.Clamp(dto.BP.Value, 0, 99999));
        if (cap.HasLeaguePoints && dto.LeaguePoints.HasValue)
            PkhexSaveAdapters.SetLeaguePoints(sav, (uint)Math.Clamp(dto.LeaguePoints.Value, 0, 99999999));

        // — 徽章 —
        if (cap.HasBadges && dto.Badges.HasValue && cap.BadgeCount > 0)
        {
            var maxMask = (1 << cap.BadgeCount) - 1;
            PkhexSaveAdapters.SetBadges(sav, dto.Badges.Value & maxMask);
        }

        // — 训练家卡片 —
        if (cap.HasCardNumber && dto.CardNumber != null)
            PkhexSaveAdapters.SetCardNumber(sav, dto.CardNumber);

    }
    private static (int count, string[] names) GetBadgeInfo(SaveFile sav, IBackendMessageLocalizer messages)
    {
        var version = sav.Version;
        var kanto = BadgeNames("kanto", messages);
        var johto = BadgeNames("johto", messages);
        var hoenn = BadgeNames("hoenn", messages);
        var sinnoh = BadgeNames("sinnoh", messages);
        var kalos = BadgeNames("kalos", messages);
        var galar = BadgeNames("galar", messages);

        return version switch
        {
            // Gen1 RBY/G — Kanto only, 8 badges
            GameVersion.RD or GameVersion.GN or GameVersion.BU or GameVersion.YW => (8, kanto),

            // Gen2 GSC — 8 Johto + 8 Kanto = 16
            GameVersion.GD or GameVersion.SI or GameVersion.C => (16, [..johto, ..kanto]),

            // Gen3 RS/E — Hoenn 8
            GameVersion.S or GameVersion.R or GameVersion.E => (8, hoenn),
            // Gen3 FRLG — Kanto 8
            GameVersion.FR or GameVersion.LG => (8, kanto),
            // Gen3 CXD — Colosseum/XD, no traditional badges but HasBadges may be true
            GameVersion.CXD => (0, []),

            // Gen4 DP/Pt — Sinnoh 8
            GameVersion.D or GameVersion.P or GameVersion.Pt => (8, sinnoh),
            // Gen4 HGSS — 8 Johto + 8 Kanto = 16
            GameVersion.HG or GameVersion.SS => (16, [..johto, ..kanto]),

            // Gen6 XY — Kalos 8
            GameVersion.X or GameVersion.Y => (8, kalos),
            // Gen6 ORAS — Hoenn 8
            GameVersion.OR or GameVersion.AS => (8, hoenn),

            // Gen8 SwSh — Galar 8
            GameVersion.SW or GameVersion.SH => (8, galar),
            // Gen8 BDSP — Sinnoh 8
            GameVersion.BD or GameVersion.SP => (8, sinnoh),

            // Default — try to infer from generation
            _ => sav.Generation switch
            {
                1 => (8, kanto),
                3 => (8, hoenn),
                _ => (PkhexSaveAdapters.GetBadges(sav) != null ? 8 : 0, []),
            },
        };
    }
    private static string[] BadgeNames(string region, IBackendMessageLocalizer messages) =>
        Enumerable.Range(0, 8)
            .Select(i => messages.Get($"save.badge.{region}.{i}"))
            .ToArray();
    private static string? GetLanguageName(int langId, IBackendMessageLocalizer messages) => langId switch
    {
        1 => messages.Get("common.language.ja"),
        2 => messages.Get("common.language.en"),
        3 => messages.Get("common.language.fr"),
        4 => messages.Get("common.language.it"),
        5 => messages.Get("common.language.de"),
        7 => messages.Get("common.language.es"),
        8 => messages.Get("common.language.ko"),
        9 => messages.Get("common.language.zhHans"),
        10 => messages.Get("common.language.zhHant"),
        _ => langId > 0 ? $"Language {langId}" : null,
    };

    private static readonly HashSet<string> AllowedPokedexBatchActions = new(StringComparer.OrdinalIgnoreCase)
        { "seenAll", "caughtAll", "clearAll" };

    private static readonly LanguageID[] Gen4DexLanguages =
    [
        LanguageID.Japanese,
        LanguageID.English,
        LanguageID.French,
        LanguageID.Italian,
        LanguageID.German,
        LanguageID.Spanish,
    ];

    private static (int visibleMax, bool supported, string? reason) GetDexVisibility(
        int generation, int gameVersion, IBackendMessageLocalizer messages)
    {
        // LA (PKHeX version = 47) — 研究任务体系，V1 不支持
        if (gameVersion == 47)
            return (0, false, messages.Get("save.pokedex.unsupportedLegendsArceus"));

        // V1 其余存档均支持；visibleMax=0 表示"使用 MaxSpeciesID"
        return (0, true, null);
    }
    /// <summary>获取存档图鉴 — [P0] 提取自 SaveFileService（GameVersion/Generation 取自 sav）</summary>
    public static PokedexDto GetPokedex(SaveFile sav, IBackendMessageLocalizer messages)
    {
        var gameVersion = (int)sav.Version;
        var generation = sav.Generation;
        var zukan4 = sav is SAV4 s4 ? s4.Dex : null;

        var (visibleMax, isSupported, reason) = GetDexVisibility(generation, gameVersion, messages);

        var entries = new List<PokedexEntryDto>();
        var maxSpecies = sav.MaxSpeciesID;
        for (ushort i = 1; i <= maxSpecies; i++)
        {
            entries.Add(new PokedexEntryDto
            {
                Species = i,
                Seen = sav.GetSeen(i),
                Caught = sav.GetCaught(i),
                SeenGender = zukan4 != null ? GetSeenGenderState(zukan4, i) : null,
                DisplayFormValues = zukan4 != null ? GetDisplayFormValues(zukan4, i) : null,
                SpindaPID = zukan4 != null && i == 327 ? zukan4.SpindaPID : null,
                LanguageFlags = zukan4 != null && sav is SAV4HGSS ? GetLanguageFlags(zukan4, i) : null,
            });
        }

        return new PokedexDto
        {
            HasPokeDex = sav.HasPokeDex,
            GameVersion = gameVersion,
            Generation = generation,
            VisibleSpeciesMax = visibleMax,
            IsSupported = isSupported,
            UnsupportedReason = reason,
            TotalSpecies = maxSpecies,
            SeenCount = sav.SeenCount,
            CaughtCount = sav.CaughtCount,
            PercentSeen = sav.PercentSeen,
            PercentCaught = sav.PercentCaught,
            Entries = entries,
        };
    }
    /// <summary>保存图鉴变更（去重/范围校验/caught⇒seen 归一化）— [P0] 提取自 SaveFileService</summary>
    public static void SavePokedex(SaveFile sav, PokedexDto dto)
    {
        // 空值保护（ASP.NET 自动 400 已禁用，需手动校验）
        if (dto == null)
            throw BusinessException.FromKey("save.requestBodyRequired", 400);

        var maxSpecies = sav.MaxSpeciesID;
        var zukan4 = sav is SAV4 s4 ? s4.Dex : null;

        if (dto.Entries == null || dto.Entries.Count == 0)
            throw BusinessException.FromKey("save.pokedexEntriesRequired", 400);

        // 去重：按 species 取最后一条
        var deduped = dto.Entries
            .GroupBy(e => e.Species)
            .ToDictionary(g => g.Key, g => g.Last());

        foreach (var (species, entry) in deduped)
        {
            if (species < 1 || species > maxSpecies)
                throw BusinessException.FromKey("save.speciesOutOfRange", 400, species, maxSpecies);

            // 语义归一化：caught ⇒ seen / !seen ⇒ !caught
            if (entry.Caught) entry.Seen = true;
            if (!entry.Seen) entry.Caught = false;

            sav.SetSeen(species, entry.Seen);
            sav.SetCaught(species, entry.Caught);
            SetDexFlags(sav, species, entry.Seen, entry.Caught);

            if (zukan4 == null)
                continue;

            if (!entry.Seen)
            {
                zukan4.ClearSeen(species);
                zukan4.ClearDexEntryAll(species);
                if (species == 327)
                    zukan4.SpindaPID = 0;
                continue;
            }

            if (entry.SeenGender.HasValue)
                ApplySeenGender(zukan4, species, entry.SeenGender.Value);

            if (entry.DisplayFormValues != null)
                zukan4.SetForms(species, entry.DisplayFormValues.Select(v => (byte)Math.Clamp(v, 0, 255)).ToArray());

            if (species == 327 && entry.SpindaPID.HasValue)
                zukan4.SpindaPID = entry.SpindaPID.Value;

            if (sav is SAV4HGSS && entry.LanguageFlags.HasValue)
                ApplyLanguageFlags(zukan4, species, entry.LanguageFlags.Value);
        }

    }
    /// <summary>图鉴批量操作（seenAll/caughtAll/clearAll）— [P0] 提取自 SaveFileService</summary>
    public static PokedexDto BatchPokedex(SaveFile sav, string action, IBackendMessageLocalizer messages)
    {
        // 手动判空 + 白名单校验（ASP.NET 自动 400 已禁用）
        if (string.IsNullOrWhiteSpace(action))
            throw BusinessException.FromKey("save.batchActionRequired", 400);
        var normalized = action.Trim();
        if (!AllowedPokedexBatchActions.Contains(normalized))
            throw BusinessException.FromKey("save.batchActionUnsupported", 400, action);

        var max = sav.MaxSpeciesID;
        var zukan4 = sav is SAV4 s4 ? s4.Dex : null;

        switch (normalized.ToLowerInvariant())
        {
            case "seenall":
                for (ushort i = 1; i <= max; i++)
                {
                    sav.SetSeen(i, true);
                    SetDexFlags(sav, i, true, false);
                    if (zukan4 != null)
                        zukan4.SetSeen(i, true);
                }
                break;
            case "caughtall":
                for (ushort i = 1; i <= max; i++)
                {
                    sav.SetSeen(i, true);
                    sav.SetCaught(i, true);
                    SetDexFlags(sav, i, true, true);
                    if (zukan4 != null)
                        zukan4.SetDexEntryAll(i, shinyToo: false);
                }
                break;
            case "clearall":
                for (ushort i = 1; i <= max; i++)
                {
                    sav.SetSeen(i, false);
                    sav.SetCaught(i, false);
                    SetDexFlags(sav, i, false, false);
                    zukan4?.ClearDexEntryAll(i);
                }
                if (zukan4 != null)
                    zukan4.SpindaPID = 0;
                break;
        }

        return GetPokedex(sav, messages);
    }
    /// <summary>
    /// 世代正确的图鉴写入（修复：SaveFile.SetSeen/SetCaught 基类为空操作，Gen5/6/7 需走各自 Zukan；
    /// Gen4 走 zukan4 路径——由调用方单独处理，本方法不动 Gen4）
    /// </summary>
    private static void SetDexFlags(SaveFile sav, ushort species, bool seen, bool caught)
    {
        switch (sav)
        {
            case SAV5 s5:
                s5.Zukan.SetSeen(species, 0, seen); // Zukan5 无 (species, bool) 重载，region 0 = 全国图鉴
                s5.Zukan.SetCaught(species, caught);
                break;
            case SAV6XY s6xy:
                s6xy.Zukan.SetSeen(species, seen);
                s6xy.Zukan.SetCaught(species, caught);
                break;
            case SAV6AO s6ao:
                s6ao.Zukan.SetSeen(species, seen);
                s6ao.Zukan.SetCaught(species, caught);
                break;
            case SAV7 s7:
                s7.Zukan.SetSeen(species, seen);
                s7.Zukan.SetCaught(species, caught);
                break;
        }
    }

    private static int? GetSeenGenderState(Zukan4 zukan, ushort species)
    {
        if (!zukan.GetSeen(species))
            return 0;

        var first = zukan.GetSeenGenderFirst(species);
        var second = zukan.GetSeenGenderSecond(species);
        if (zukan.GetSeenSingleGender(species))
            return first == 1 ? 2 : 1;

        return 3;
    }
    private static int[]? GetDisplayFormValues(Zukan4 zukan, ushort species)
    {
        var values = zukan.GetForms(species);
        return values.Length == 0 ? null : values.Select(v => (int)v).ToArray();
    }
    private static int GetLanguageFlags(Zukan4 zukan, ushort species)
    {
        int flags = 0;
        for (int i = 0; i < Gen4DexLanguages.Length; i++)
        {
            if (zukan.GetLanguageBitIndex(species, i))
                flags |= 1 << i;
        }
        return flags;
    }
    private static void ApplyLanguageFlags(Zukan4 zukan, ushort species, int flags)
    {
        for (int i = 0; i < Gen4DexLanguages.Length; i++)
        {
            var enabled = (flags & (1 << i)) != 0;
            zukan.SetLanguage(species, (int)Gen4DexLanguages[i], enabled);
        }
    }
    private static void ApplySeenGender(Zukan4 zukan, ushort species, int seenGender)
    {
        switch (seenGender)
        {
            case <= 0:
                zukan.SetSeenGenderNeither(species);
                break;
            case 1:
                zukan.SetSeenGender(species, 0);
                break;
            case 2:
                zukan.SetSeenGender(species, 1);
                break;
            default:
                zukan.SetSeenGenderFirst(species, 0);
                zukan.SetSeenGenderSecond(species, 1);
                break;
        }
    }

    private sealed record OPowerMeta(
        string Key, string Category,
        OPower6FieldType? FieldType, OPower6BattleType? BattleType,
        OPower6Index IdxLv1, OPower6Index IdxLv2, OPower6Index IdxLv3,
        OPower6Index? IdxS, OPower6Index? IdxMax);

    private static readonly OPowerMeta[] OPowerMetaTable =
    [
        // ── Field (10) ──
        new("hatching",    "field", OPower6FieldType.Hatching,    null, OPower6Index.Hatching1,    OPower6Index.Hatching2,    OPower6Index.Hatching3,    OPower6Index.HatchingS, OPower6Index.HatchingMAX),
        new("bargain",     "field", OPower6FieldType.Bargain,     null, OPower6Index.Bargain1,     OPower6Index.Bargain2,     OPower6Index.Bargain3,     OPower6Index.BargainS,  OPower6Index.BargainMAX),
        new("prizeMoney",  "field", OPower6FieldType.PrizeMoney,  null, OPower6Index.PrizeMoney1,  OPower6Index.PrizeMoney2,  OPower6Index.PrizeMoney3,  OPower6Index.PrizeMoneyS, OPower6Index.PrizeMoneyMAX),
        new("experience",  "field", OPower6FieldType.Experience,  null, OPower6Index.Experience1,  OPower6Index.Experience2,  OPower6Index.Experience3,  OPower6Index.ExperienceS, OPower6Index.ExperienceMAX),
        new("capture",     "field", OPower6FieldType.Capture,     null, OPower6Index.Capture1,     OPower6Index.Capture2,     OPower6Index.Capture3,     OPower6Index.CaptureS,   OPower6Index.CaptureMAX),
        new("encounter",   "field", OPower6FieldType.Encounter,   null, OPower6Index.Encounter1,   OPower6Index.Encounter2,   OPower6Index.Encounter3,   null, null),
        new("stealth",     "field", OPower6FieldType.Stealth,     null, OPower6Index.Stealth1,     OPower6Index.Stealth2,     OPower6Index.Stealth3,     null, null),
        new("hpRestoring", "field", OPower6FieldType.HPRestoring, null, OPower6Index.HPRestoring1, OPower6Index.HPRestoring2, OPower6Index.HPRestoring3, null, null),
        new("ppRestoring", "field", OPower6FieldType.PPRestoring, null, OPower6Index.PPRestoring1, OPower6Index.PPRestoring2, OPower6Index.PPRestoring3, null, null),
        new("befriending", "field", OPower6FieldType.Befriending, null, OPower6Index.Befriending1, OPower6Index.Befriending2, OPower6Index.Befriending3, OPower6Index.BefriendingS, OPower6Index.BefriendingMAX),
        // ── Battle (7) ──
        new("attack",      "battle", null, OPower6BattleType.Attack,     OPower6Index.Attack1,       OPower6Index.Attack2,       OPower6Index.Attack3,       null, null),
        new("defense",     "battle", null, OPower6BattleType.Defense,    OPower6Index.Defense1,      OPower6Index.Defense2,      OPower6Index.Defense3,      null, null),
        new("spAttack",    "battle", null, OPower6BattleType.Sp_Attack,  OPower6Index.SpecialAttack1,  OPower6Index.SpecialAttack2,  OPower6Index.SpecialAttack3,  null, null),
        new("spDefense",   "battle", null, OPower6BattleType.Sp_Defense, OPower6Index.SpecialDefense1, OPower6Index.SpecialDefense2, OPower6Index.SpecialDefense3, null, null),
        new("speed",       "battle", null, OPower6BattleType.Speed,      OPower6Index.Speed1,        OPower6Index.Speed2,        OPower6Index.Speed3,        null, null),
        new("critical",    "battle", null, OPower6BattleType.Critical,   OPower6Index.Critical1,     OPower6Index.Critical2,     OPower6Index.Critical3,     null, null),
        new("accuracy",    "battle", null, OPower6BattleType.Accuracy,   OPower6Index.Accuracy1,     OPower6Index.Accuracy2,     OPower6Index.Accuracy3,     null, null),
    ];

    /// <summary>
    /// 获取存档世代专属工具数据。
    /// 当前覆盖 RTC（Gen3 RS/Emerald）、O-Power / Holo Caster（Gen6 XY/ORAS）、
    /// Zygarde / Festa / Pelago / Totem（Gen7 SM/USUM）、Rotom Dex（Gen7 USUM）。
    /// </summary>
    /// <summary>获取世代工具（RTC Gen3 / O-Power·HoloCaster Gen6 / DreamWorld Gen5 / Zygarde·Festa·Pelago·Totem·RotomDex Gen7）— [P0] 提取自 SaveFileService</summary>
    public static GenToolsDto GetGenTools(SaveFile sav, IBackendMessageLocalizer messages)
    {
        var dto = new GenToolsDto();
        var cap = new GenToolsCapability();

        // ── RTC (Gen3 Hoenn) ──
        var (clockInitial, clockElapsed) = PkhexSaveAdapters.GetRTC3(sav);
        cap.HasRtc = clockInitial != null;

        if (cap.HasRtc)
        {
            dto.RtcEntries =
            [
                new Rtc3EntryDto
                {
                    Key = "initial", Label = messages.Get("save.genTools.rtc.initial"),
                    Day = clockInitial!.Day, Hour = clockInitial.Hour,
                    Minute = clockInitial.Minute, Second = clockInitial.Second,
                },
                new Rtc3EntryDto
                {
                    Key = "elapsed", Label = messages.Get("save.genTools.rtc.elapsed"),
                    Day = clockElapsed!.Day, Hour = clockElapsed.Hour,
                    Minute = clockElapsed.Minute, Second = clockElapsed.Second,
                },
            ];
        }

        // ── O-Power (Gen6 XY/ORAS) ──
        var oPower = PkhexSaveAdapters.GetOPower(sav);
        cap.HasOPowers = oPower != null;

        if (oPower != null)
        {
            var entries = new List<OPowerTypeEntryDto>(OPowerMetaTable.Length);
            foreach (var m in OPowerMetaTable)
            {
                var entry = new OPowerTypeEntryDto
                {
                    Key = m.Key,
                    Name = messages.Get($"save.genTools.opower.{m.Key}"),
                    Category = m.Category,
                    Level1 = m.FieldType != null
                        ? oPower.GetLevel1(m.FieldType.Value)
                        : oPower.GetLevel1(m.BattleType!.Value),
                    Level2 = m.FieldType != null
                        ? oPower.GetLevel2(m.FieldType.Value)
                        : oPower.GetLevel2(m.BattleType!.Value),
                    Level1Unlocked = oPower.GetState(m.IdxLv1) == OPowerFlagState.Unlocked,
                    Level2Unlocked = oPower.GetState(m.IdxLv2) == OPowerFlagState.Unlocked,
                    Level3Unlocked = oPower.GetState(m.IdxLv3) == OPowerFlagState.Unlocked,
                    HasLevelS = m.IdxS != null,
                    LevelSUnlocked = m.IdxS != null && oPower.GetState(m.IdxS.Value) == OPowerFlagState.Unlocked,
                    HasLevelMax = m.IdxMax != null,
                    LevelMaxUnlocked = m.IdxMax != null && oPower.GetState(m.IdxMax.Value) == OPowerFlagState.Unlocked,
                };
                entries.Add(entry);
            }
            dto.OPower = new OPowerDto
            {
                Points = oPower.Points,
                EnableUnlocked = oPower.GetState(OPower6Index.Enable) == OPowerFlagState.Unlocked,
                FullRecoveryUnlocked = oPower.GetState(OPower6Index.FullRecovery) == OPowerFlagState.Unlocked,
                Entries = entries,
            };
        }

        // ── Zygarde Cell (Gen7 SM/USUM) ──
        var eventWork = PkhexSaveAdapters.GetEventWork7(sav);
        cap.HasZygardeCells = eventWork != null;

        if (eventWork != null)
        {
            var totalCount = eventWork.TotalZygardeCellCount;
            var cells = new List<ZygardeCellDto>(totalCount);
            int collectedCount = 0;
            for (int i = 0; i < totalCount; i++)
            {
                bool collected = eventWork.GetZygardeCell(i) != 0;
                if (collected) collectedCount++;
                cells.Add(new ZygardeCellDto { Index = i, Collected = collected });
            }
            dto.Zygarde = new ZygardeDto
            {
                CollectedCount = collectedCount,
                TotalCount = totalCount,
                Cells = cells,
            };
        }

        // ── Dream World / Entralink / C-Gear (Gen5 BW/B2W2) — 只读 ──
        var entreeForest = PkhexSaveAdapters.GetEntreeForest(sav);
        cap.HasEntreeForest = entreeForest != null;
        if (entreeForest != null)
        {
            dto.EntreeForest = new EntreeForestDto
            {
                TotalSlots = entreeForest.Value.totalSlots,
                OccupiedSlots = entreeForest.Value.occupiedSlots,
                Unlock9thArea = entreeForest.Value.unlock9thArea,
                Unlock38Areas = entreeForest.Value.unlock38Areas,
                Slots = entreeForest.Value.slots.Select(slot => new EntreeSlotDto
                {
                    Index = slot.index,
                    Species = slot.species,
                    Move = slot.move,
                    Gender = slot.gender,
                    Form = slot.form,
                    IsOccupied = slot.species != 0,
                    IsInvisible = slot.invisible,
                    Area = slot.area,
                }).ToList(),
            };
        }

        var entralink = PkhexSaveAdapters.GetEntralink(sav);
        cap.HasEntralink = entralink != null;
        if (entralink != null)
        {
            dto.Entralink = new EntralinkDto
            {
                WhiteForestLevel = entralink.Value.whiteForestLevel,
                BlackCityLevel = entralink.Value.blackCityLevel,
                MissionsComplete = entralink.Value.missionsComplete,
                PassPower1 = entralink.Value.passPower1,
                PassPower2 = entralink.Value.passPower2,
                PassPower3 = entralink.Value.passPower3,
            };
        }

        var cgearSkin = PkhexSaveAdapters.GetSkinInfo(sav);
        cap.HasCGearSkin = cgearSkin != null;
        if (cgearSkin != null)
        {
            dto.CGearSkin = new CGearSkinDto
            {
                HasCGearSkin = cgearSkin.Value.hasCGearSkin,
                Checksum = cgearSkin.Value.checksum,
                DataSize = cgearSkin.Value.dataSize,
            };
        }

        // ── Holo Caster (Gen6 XY/ORAS) — 只读 ──
        cap.HasHoloCaster = sav is SAV6XY or SAV6AO;
        if (cap.HasHoloCaster)
        {
            dto.HoloCaster = new HoloCasterDto
            {
                DataPresent = PkhexSaveAdapters.HasHoloCasterData(sav),
            };
        }

        // ── Festa (Gen7 SM/USUM) — 只读 ──
        var festa = PkhexSaveAdapters.GetFesta(sav);
        cap.HasFesta = festa != null;
        if (festa != null)
        {
            dto.Festa = new FestaDto
            {
                FestaCoins = festa.Value.coins,
                TotalFestaCoins = festa.Value.totalCoins,
                FestaRank = festa.Value.rank,
            };
        }

        // ── Pelago (Gen7 SM/USUM) — 只读 ──
        var pelago = PkhexSaveAdapters.GetPelago(sav);
        cap.HasPelago = pelago != null;
        if (pelago != null)
        {
            dto.Pelago = new PelagoDto
            {
                OccupiedSlots = pelago.Value.occupied,
                TotalSlots = pelago.Value.total,
                BeanCounts = [.. pelago.Value.beans],
                Visits = pelago.Value.visits,
                EggsHatched = pelago.Value.eggs,
                TreasureHunts = pelago.Value.hunts,
            };
        }

        // ── Totem Stamps (Gen7 SM/USUM) — 只读 ──
        var totem = PkhexSaveAdapters.GetTotemStamps(sav);
        cap.HasTotemStamps = totem != null;
        if (totem != null)
        {
            var earnedStamps = new List<TotemStampItem>(15);
            uint bits = totem.Value.stamps;
            for (int i = 0; i < 15; i++)
            {
                earnedStamps.Add(new TotemStampItem
                {
                    Name = messages.Get($"save.genTools.totemStamp.{i}"),
                    Earned = (bits & (1u << i)) != 0,
                });
            }
            dto.TotemStamps = new TotemStampsDto
            {
                StickersCollected = totem.Value.stickers,
                Stamps = earnedStamps,
            };
        }

        // ── Rotom Dex (Gen7 USUM) — 只读 ──
        var rotom = PkhexSaveAdapters.GetRotomDex(sav);
        cap.HasRotomDex = rotom != null;
        if (rotom != null)
        {
            dto.RotomDex = new RotomDexDto
            {
                Affection = rotom.Value.affection,
                RotoLoto1 = rotom.Value.loto1,
                RotoLoto2 = rotom.Value.loto2,
                Nickname = rotom.Value.nickname,
            };
        }

        dto.Capability = cap;
        return dto;
    }

    /// <summary>
    /// 保存世代专属工具数据 — RTC + O-Power + Zygarde Cell。
    /// 只读字段（HoloCaster/Festa/Pelago/TotemStamps/RotomDex）不参与保存。
    /// </summary>
    /// <summary>保存世代工具 — [P0] 提取自 SaveFileService</summary>
    public static void SaveGenTools(SaveFile sav, GenToolsDto dto, IBackendMessageLocalizer messages)
    {
        // 空值保护（ASP.NET 自动 400 已禁用，需手动校验）
        if (dto == null)
            throw BusinessException.FromKey("save.requestBodyRequired", 400);


        // ── RTC (Gen3 Hoenn) ──
        if (dto.RtcEntries is { Count: > 0 })
        {
            var (clockInitial, clockElapsed) = PkhexSaveAdapters.GetRTC3(sav);
            foreach (var entry in dto.RtcEntries)
            {
                RTC3? target = entry.Key switch
                {
                    "initial" => clockInitial,
                    "elapsed" => clockElapsed,
                    _ => null,
                };
                if (target == null) continue;
                target.Day    = Math.Clamp(entry.Day,    0, 65535);
                target.Hour   = Math.Clamp(entry.Hour,   0, 23);
                target.Minute = Math.Clamp(entry.Minute, 0, 59);
                target.Second = Math.Clamp(entry.Second, 0, 59);
            }
        }

        // ── O-Power (Gen6 XY/ORAS) ──
        if (dto.OPower != null)
        {
            var oPower = PkhexSaveAdapters.GetOPower(sav);
            if (oPower != null)
            {
                // Points
                oPower.Points = (byte)Math.Clamp(dto.OPower.Points, 0, 255);
                // Enable + FullRecovery
                oPower.SetState(OPower6Index.Enable,
                    dto.OPower.EnableUnlocked ? OPowerFlagState.Unlocked : OPowerFlagState.Locked);
                oPower.SetState(OPower6Index.FullRecovery,
                    dto.OPower.FullRecoveryUnlocked ? OPowerFlagState.Unlocked : OPowerFlagState.Locked);
                // Entries — 仅按已知 key 匹配，未知 key 忽略
                if (dto.OPower.Entries is { Count: > 0 })
                {
                    foreach (var entry in dto.OPower.Entries)
                    {
                        var meta = Array.Find(OPowerMetaTable, m => m.Key == entry.Key);
                        if (meta == null) continue; // 忽略未知 key
                        // Level
                        byte lv1 = (byte)Math.Clamp(entry.Level1, 0, 3);
                        byte lv2 = (byte)Math.Clamp(entry.Level2, 0, 3);
                        if (meta.FieldType != null)
                        {
                            oPower.SetLevel1(meta.FieldType.Value, lv1);
                            oPower.SetLevel2(meta.FieldType.Value, lv2);
                        }
                        else if (meta.BattleType != null)
                        {
                            oPower.SetLevel1(meta.BattleType.Value, lv1);
                            oPower.SetLevel2(meta.BattleType.Value, lv2);
                        }
                        // Flags — 通过 SetState + OPowerFlagState 枚举写入
                        oPower.SetState(meta.IdxLv1,
                            entry.Level1Unlocked ? OPowerFlagState.Unlocked : OPowerFlagState.Locked);
                        oPower.SetState(meta.IdxLv2,
                            entry.Level2Unlocked ? OPowerFlagState.Unlocked : OPowerFlagState.Locked);
                        oPower.SetState(meta.IdxLv3,
                            entry.Level3Unlocked ? OPowerFlagState.Unlocked : OPowerFlagState.Locked);
                        if (meta.IdxS != null)
                            oPower.SetState(meta.IdxS.Value,
                                entry.LevelSUnlocked ? OPowerFlagState.Unlocked : OPowerFlagState.Locked);
                        if (meta.IdxMax != null)
                            oPower.SetState(meta.IdxMax.Value,
                                entry.LevelMaxUnlocked ? OPowerFlagState.Unlocked : OPowerFlagState.Locked);
                    }
                }
            }
        }

        // ── Zygarde Cell (Gen7 SM/USUM) ──
        if (dto.Zygarde != null)
        {
            var eventWork = PkhexSaveAdapters.GetEventWork7(sav);
            if (eventWork != null && dto.Zygarde.Cells is { Count: > 0 })
            {
                uint maxCells = (uint)eventWork.TotalZygardeCellCount;

                // 1) 写入每个 cell（忽略越界 index）
                foreach (var cell in dto.Zygarde.Cells)
                {
                    if ((uint)cell.Index >= maxCells) continue;
                    eventWork.SetZygardeCell(cell.Index, cell.Collected ? (ushort)1 : (ushort)0);
                }

                // 2) 遍历全量 cell 重新统计 ZygardeCellCount，不信任 dto 前端计数值
                ushort actualCollected = 0;
                for (int i = 0; i < (int)maxCells; i++)
                {
                    if (eventWork.GetZygardeCell(i) != 0)
                        actualCollected++;
                }
                eventWork.ZygardeCellCount = actualCollected;

                // 3) ZygardeCellTotal (index 161) 保持原值不修改
            }
        }

    }
}