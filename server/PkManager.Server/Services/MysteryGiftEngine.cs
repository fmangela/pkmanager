using PKHeX.Core;
using PkManager.Server.Helpers;
using PkManager.Server.Models.Response;

namespace PkManager.Server.Services;

/// <summary>
/// 配信（Wonder Card）引擎核心（纯 PKHeX 运算，无 DB）— [P0] 提取自 MysteryGiftService / WonderCardImporter。
/// sidecar 通过 /v1/wc/* 复用；DB（wonder_cards 表读写）归 Next.js + Prisma。
/// </summary>
public static class MysteryGiftEngine
{
    /// <summary>WC 元数据解析结果</summary>
    public sealed record WcParseResult(
        int CardId, string Title, int? SpeciesId, int? ItemId, DateOnly? ReleaseDate);

    /// <summary>解析 WC 二进制 → 元数据（MysteryGift.GetMysteryGift + 元数据提取）</summary>
    public static WcParseResult Parse(byte[] bytes, string cardType)
    {
        var ext = "." + cardType.TrimStart('.').ToLowerInvariant();
        var gift = MysteryGift.GetMysteryGift(bytes, ext)
            ?? throw BusinessException.FromKey("mysteryGift.parseFailed", 500);

        return new WcParseResult(
            CardId: gift.CardID,
            Title: gift.CardTitle?.Replace('　', ' ').Trim() ?? string.Empty,
            SpeciesId: gift.Species > 0 ? (int)gift.Species : null,
            ItemId: gift.ItemID > 0 ? gift.ItemID : null,
            ReleaseDate: ExtractDate(gift));
    }

    /// <summary>注入 WC 到存档（找空槽/指定槽；标记已接收位）→ (槽位, DTO)</summary>
    public static (int Slot, MysteryGiftSlotDto Dto) Inject(
        PKHeX.Core.SaveFile sav, byte[] wcBytes, string cardType, string gameVersion,
        int? slot, IPkhexStringProvider pkhexStrings)
    {
        var storage = sav is IMysteryGiftStorageProvider provider ? provider.MysteryGiftStorage : null;
        if (storage == null)
            throw BusinessException.FromKey("mysteryGift.unsupportedVersion", 400);

        // 版本兼容性校验（与旧 GetCompatibleGameTags 一致）
        if (!GetCompatibleGameTags(sav).Contains(gameVersion))
            throw BusinessException.FromKey("mysteryGift.incompatibleGameVersion", 400, gameVersion);

        var ext = "." + cardType.TrimStart('.').ToLowerInvariant();
        var gift = MysteryGift.GetMysteryGift(wcBytes, ext)
            ?? throw BusinessException.FromKey("mysteryGift.parseFailed", 500);

        var targetSlot = slot ?? FindEmptySlot(storage);
        if (targetSlot < 0)
            throw BusinessException.FromKey("mysteryGift.noEmptySlot", 400);

        storage.SetMysteryGift(targetSlot, gift);

        // 标记"已接收"标志位 — 防止游戏内重复领取或卡片不显示
        if (sav is IMysteryGiftFlags flags)
            flags.SetMysteryGiftReceivedFlag(gift.CardID, true);

        return (targetSlot, ToSlotDto(targetSlot, gift, pkhexStrings));
    }

    private static DateOnly? ExtractDate(MysteryGift gift)
    {
        var prop = gift.GetType().GetProperty("Date");
        if (prop?.GetValue(gift) is DateOnly d)
            return d;
        return null;
    }

    private static IMysteryGiftStorage? GetMysteryGiftStorage(PKHeX.Core.SaveFile sav) =>
        sav is IMysteryGiftStorageProvider provider ? provider.MysteryGiftStorage : null;

    private static bool IsEmpty(DataMysteryGift gift) => gift.IsEmpty;

    private static int FindEmptySlot(IMysteryGiftStorage storage)
    {
        for (var i = 0; i < storage.GiftCountMax; i++)
        {
            var gift = storage.GetMysteryGift(i);
            if (gift is null || IsEmpty(gift)) return i;
        }
        return -1;
    }

    private static List<string> GetCompatibleGameTags(PKHeX.Core.SaveFile sav)
    {
        var ver = sav.Version;
        return ver switch
        {
            GameVersion.X => new List<string> { "X", "Y", "XY" },
            GameVersion.Y => new List<string> { "X", "Y", "XY" },
            GameVersion.AS => new List<string> { "OR", "AS", "ORAS" },
            GameVersion.OR => new List<string> { "OR", "AS", "ORAS" },
            GameVersion.SN => new List<string> { "S", "M", "SM" },
            GameVersion.MN => new List<string> { "S", "M", "SM" },
            GameVersion.UM => new List<string> { "US", "UM", "USUM" },
            GameVersion.US => new List<string> { "US", "UM", "USUM" },
            _ => new List<string>(),
        };
    }

    private static MysteryGiftSlotDto ToSlotDto(int slot, DataMysteryGift gift, IPkhexStringProvider pkhexStrings)
    {
        var speciesName = string.Empty;
        if (gift.Species > 0)
        {
            try { speciesName = pkhexStrings.GetStrings().Species[gift.Species]; }
            catch { /* 越界则忽略 */ }
        }
        return new MysteryGiftSlotDto
        {
            Slot = slot,
            CardId = gift.CardID,
            Title = gift.CardTitle?.Replace('　', ' ').Trim() ?? string.Empty,
            SpeciesId = gift.Species > 0 ? (int)gift.Species : null,
            SpeciesName = speciesName,
            ItemId = gift.ItemID > 0 ? gift.ItemID : null,
            CardType = gift.Extension?.TrimStart('.').ToLowerInvariant() ?? string.Empty,
            IsItem = gift.IsItem,
            IsEntity = gift.IsEntity,
        };
    }

    /// <summary>
    /// 列出存档已注入的 wonder card 槽位（引擎读存档，无 DB）
    /// </summary>
    public static List<MysteryGiftSlotDto> ListSlots(PKHeX.Core.SaveFile sav, IPkhexStringProvider pkhexStrings)
    {
        var storage = GetStorage(sav);
        if (storage is null)
            throw BusinessException.FromKey("mysteryGift.unsupportedVersion", 400);

        var result = new List<MysteryGiftSlotDto>();
        for (var i = 0; i < storage.GiftCountMax; i++)
        {
            var gift = storage.GetMysteryGift(i);
            if (gift is null || gift.IsEmpty) continue;
            result.Add(ToSlotDto(i, gift, pkhexStrings));
        }
        return result;
    }

    /// <summary>
    /// 移除指定槽位（空卡覆盖；sav 原地变更，由调用方回写字节）
    /// </summary>
    public static void RemoveSlot(PKHeX.Core.SaveFile sav, int slot)
    {
        var storage = GetStorage(sav)
            ?? throw BusinessException.FromKey("mysteryGift.unsupportedVersion", 400);
        if (slot < 0 || slot >= storage.GiftCountMax)
            throw BusinessException.FromKey("mysteryGift.invalidSlot", 400);

        storage.SetMysteryGift(slot, CreateEmptyGift(storage));
    }

    /// <summary>
    /// 清空全部槽位 + 清除已接收位图（sav 原地变更）
    /// </summary>
    public static void ClearAll(PKHeX.Core.SaveFile sav)
    {
        var storage = GetStorage(sav)
            ?? throw BusinessException.FromKey("mysteryGift.unsupportedVersion", 400);

        var emptyGift = CreateEmptyGift(storage);
        for (var i = 0; i < storage.GiftCountMax; i++)
            storage.SetMysteryGift(i, emptyGift);

        if (sav is IMysteryGiftFlags flags)
            flags.ClearReceivedFlags();
    }

    private static IMysteryGiftStorage? GetStorage(PKHeX.Core.SaveFile sav) =>
        sav is IMysteryGiftStorageProvider provider ? provider.MysteryGiftStorage : null;

    private static DataMysteryGift CreateEmptyGift(IMysteryGiftStorage storage)
    {
        var sample = storage.GetMysteryGift(0);
        var type = sample?.GetType() ?? typeof(WC6);
        // WC6/WC7 均有 `: this(new byte[Size])` 无参构造（PKHeX 26.x 主构造函数为 Memory<byte>，byte[] 反射会失败）
        var emptyCtor = type.GetConstructor(Type.EmptyTypes);
        if (emptyCtor != null)
            return (DataMysteryGift)emptyCtor.Invoke(null);
        var size = (int)(type.GetField("Size")?.GetRawConstantValue() ?? 0x108);
        var memCtor = type.GetConstructor(new[] { typeof(Memory<byte>) });
        if (memCtor != null)
            return (DataMysteryGift)memCtor.Invoke(new object[] { new byte[size] });
        return (DataMysteryGift)Activator.CreateInstance(type, new object[] { new byte[size] })!;
    }
}
